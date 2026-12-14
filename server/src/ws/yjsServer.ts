import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage, Server as HttpServer } from 'http';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as map from 'lib0/map';
import { verifyWsToken } from '../middleware/auth';
import DocUpdate from '../models/DocUpdate';
import CollabDocument from '../models/Document';
import mongoose from 'mongoose';

// Message types (y-websocket protocol)
const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

// In-memory store for active Yjs documents
const docs = new Map<string, Y.Doc>();
const awareness = new Map<string, awarenessProtocol.Awareness>();

// Clients grouped by document room
const rooms = new Map<string, Set<WebSocket>>();

function getOrCreateDoc(docName: string): Y.Doc {
  if (!docs.has(docName)) {
    const doc = new Y.Doc();
    docs.set(docName, doc);

    // Load persisted updates from MongoDB
    loadDocFromDB(docName, doc).catch(console.error);

    // Persist updates to MongoDB on every change
    doc.on('update', (update: Uint8Array, _origin: unknown) => {
      persistUpdate(docName, update, doc).catch(console.error);
      // Broadcast to all clients in the room
      broadcastUpdate(docName, update);
    });
  }
  return docs.get(docName)!;
}

function getOrCreateAwareness(docName: string, doc: Y.Doc): awarenessProtocol.Awareness {
  if (!awareness.has(docName)) {
    const aw = new awarenessProtocol.Awareness(doc);
    awareness.set(docName, aw);
    aw.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
      const changedClients = added.concat(updated).concat(removed);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(aw, changedClients)
      );
      const msg = encoding.toUint8Array(encoder);
      const room = rooms.get(docName);
      if (room) {
        room.forEach((ws) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(msg);
          }
        });
      }
    });
  }
  return awareness.get(docName)!;
}

async function loadDocFromDB(docName: string, doc: Y.Doc): Promise<void> {
  try {
    const updates = await DocUpdate.find({ documentId: docName }).sort({ seq: 1 });
    if (updates.length > 0) {
      Y.transact(doc, () => {
        updates.forEach((u) => {
          Y.applyUpdate(doc, u.update);
        });
      });
      console.log(`📄 Loaded ${updates.length} updates for doc: ${docName}`);
    }
  } catch (err) {
    console.error(`Failed to load doc ${docName} from DB:`, err);
  }
}

async function persistUpdate(docName: string, update: Uint8Array, doc: Y.Doc): Promise<void> {
  try {
    const lastUpdate = await DocUpdate.findOne({ documentId: docName }).sort({ seq: -1 });
    const seq = lastUpdate ? lastUpdate.seq + 1 : 1;
    await DocUpdate.create({ documentId: docName, update: Buffer.from(update), seq });

    // Compact every 50 updates into a single merged state to keep DB fast
    if (seq % 50 === 0) {
      const mergedState = Y.encodeStateAsUpdate(doc);
      await DocUpdate.deleteMany({ documentId: docName, seq: { $lte: seq } });
      await DocUpdate.create({ documentId: docName, update: Buffer.from(mergedState), seq: seq + 1 });
    }
  } catch (err) {
    console.error(`Failed to persist update for doc ${docName}:`, err);
  }
}

function broadcastUpdate(docName: string, update: Uint8Array): void {
  const room = rooms.get(docName);
  if (!room) return;
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_SYNC);
  syncProtocol.writeUpdate(encoder, update);
  const msg = encoding.toUint8Array(encoder);
  room.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  });
}

function handleMessage(
  ws: WebSocket,
  doc: Y.Doc,
  aw: awarenessProtocol.Awareness,
  data: Uint8Array,
  canEdit: boolean
) {
  const decoder = decoding.createDecoder(data);
  const encoder = encoding.createEncoder();
  const msgType = decoding.readVarUint(decoder);

  switch (msgType) {
    case MESSAGE_SYNC: {
      // Peek at sync sub-message type without consuming it
      const syncDecoder = decoding.createDecoder(data);
      decoding.readVarUint(syncDecoder); // skip MESSAGE_SYNC
      const subType = decoding.readVarUint(syncDecoder);

      // Block state-mutating sync messages (syncStep2=1, update=2) from read-only clients
      if (!canEdit && subType !== syncProtocol.messageYjsSyncStep1) {
        return;
      }

      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      const syncMsgType = syncProtocol.readSyncMessage(decoder, encoder, doc, null);
      if (syncMsgType === syncProtocol.messageYjsSyncStep1) {
        const reply = encoding.toUint8Array(encoder);
        if (reply.byteLength > 1) {
          ws.send(reply);
        }
      }
      break;
    }
    case MESSAGE_AWARENESS: {
      awarenessProtocol.applyAwarenessUpdate(aw, decoding.readVarUint8Array(decoder), ws);
      break;
    }
    default:
      console.warn('Unknown message type:', msgType);
  }
}

export function setupYjsWebSocketServer(httpServer: HttpServer, wsPort?: number) {
  const handleConnection = async (ws: WebSocket, req: IncomingMessage) => {
    // Extract document name from URL: /collab/<docId>?token=<jwt> or ?shareToken=<token>
    const host = req.headers.host || 'localhost';
    const url = new URL(req.url || '/', `http://${host}`);
    const pathParts = url.pathname.split('/').filter(Boolean);
    const docName = pathParts[pathParts.length - 1];
    const rawDocId = docName.startsWith('board-') ? docName.slice(6) : docName;

    const token = url.searchParams.get('token');
    const shareToken = url.searchParams.get('shareToken');

    let userLabel = 'guest';
    let canEdit = false;

    if (token) {
      const authResult = verifyWsToken(token);
      if (!authResult) {
        ws.close(4001, 'Unauthorized — valid JWT required');
        console.warn(`⛔ Rejected WS connection to doc ${docName} — invalid token`);
        return;
      }
      userLabel = authResult.userId;

      if (mongoose.Types.ObjectId.isValid(rawDocId)) {
        const dbDoc = await CollabDocument.findById(rawDocId).catch(() => null);
        if (dbDoc) {
          const isOwner = dbDoc.ownerId.toString() === authResult.userId;
          const perm = dbDoc.permissions.find((p) => p.userId.toString() === authResult.userId);
          const hasAccess = isOwner || Boolean(perm) || dbDoc.isPublic;
          if (!hasAccess) {
            ws.close(4003, 'Forbidden — no access to document');
            return;
          }
          canEdit = isOwner || perm?.role === 'editor';
        } else {
          canEdit = true;
        }
      } else {
        canEdit = true;
      }
    } else if (shareToken && mongoose.Types.ObjectId.isValid(rawDocId)) {
      const dbDoc = await CollabDocument.findOne({
        _id: rawDocId,
        shareToken,
        isPublic: true,
      }).catch(() => null);

      if (!dbDoc) {
        ws.close(4001, 'Unauthorized — invalid share link');
        console.warn(`⛔ Rejected WS guest connection to doc ${docName}`);
        return;
      }
      userLabel = `guest(${shareToken.slice(0, 6)})`;
      canEdit = false; // Share-link guests are always read-only
    } else {
      ws.close(4001, 'Unauthorized — valid JWT or shareToken required');
      console.warn(`⛔ Rejected WS connection to doc ${docName} — missing credentials`);
      return;
    }

    console.log(`👤 User ${userLabel} joined doc: ${docName} (canEdit=${canEdit})`);

    // Add to room
    if (!rooms.has(docName)) rooms.set(docName, new Set());
    rooms.get(docName)!.add(ws);

    const doc = getOrCreateDoc(docName);
    const aw = getOrCreateAwareness(docName, doc);

    // Send current sync state to the new client
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, doc);
    ws.send(encoding.toUint8Array(encoder));

    // Send current awareness state
    const awarenessStates = aw.getStates();
    if (awarenessStates.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(aw, Array.from(awarenessStates.keys()))
      );
      ws.send(encoding.toUint8Array(awarenessEncoder));
    }

    ws.on('message', (data: Buffer) => {
      handleMessage(ws, doc, aw, new Uint8Array(data), canEdit);
    });

    ws.on('close', () => {
      const room = rooms.get(docName);
      if (room) {
        room.delete(ws);
        if (room.size === 0) {
          rooms.delete(docName);
          console.log(`🚪 Room ${docName} is now empty`);
        }
      }

      // Remove client from awareness
      awarenessProtocol.removeAwarenessStates(aw, [doc.clientID], 'ws close');
      console.log(`👤 User ${userLabel} left doc: ${docName}`);
    });

    ws.on('error', (err) => {
      console.error(`WS error for doc ${docName}:`, err);
    });
  };

  // Attach to the main HTTP server (works on single-port hosts like Render / Railway)
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', handleConnection);

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/collab')) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });
  console.log('🔌 Yjs WebSocket attached to HTTP server (/collab)');

  // Optional dedicated WS port for local dev (e.g. ws://localhost:4001)
  if (wsPort) {
    const devWss = new WebSocketServer({ port: wsPort });
    devWss.on('connection', handleConnection);
    console.log(`🔌 Yjs WebSocket sync server also listening on ws://localhost:${wsPort}`);
  }

  return wss;
}

// Required for y-protocols import compatibility
map.setIfUndefined;
