import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as map from 'lib0/map';
import { verifyWsToken } from '../middleware/auth';
import DocUpdate from '../models/DocUpdate';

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
      persistUpdate(docName, update).catch(console.error);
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

async function persistUpdate(docName: string, update: Uint8Array): Promise<void> {
  try {
    const lastUpdate = await DocUpdate.findOne({ documentId: docName }).sort({ seq: -1 });
    const seq = lastUpdate ? lastUpdate.seq + 1 : 1;
    await DocUpdate.create({ documentId: docName, update: Buffer.from(update), seq });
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

function handleMessage(ws: WebSocket, doc: Y.Doc, aw: awarenessProtocol.Awareness, data: Uint8Array) {
  const decoder = decoding.createDecoder(data);
  const encoder = encoding.createEncoder();
  const msgType = decoding.readVarUint(decoder);

  switch (msgType) {
    case MESSAGE_SYNC: {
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

export function setupYjsWebSocketServer(port: number) {
  const wss = new WebSocketServer({ port });

  console.log(`🔌 Yjs WebSocket sync server running on ws://localhost:${port}`);

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    // Extract document name from URL: /collab/<docId>?token=<jwt>
    const url = new URL(req.url || '/', `ws://localhost:${port}`);
    const pathParts = url.pathname.split('/').filter(Boolean);
    const docName = pathParts[pathParts.length - 1];

    // JWT authentication
    const token = url.searchParams.get('token');
    const authResult = token ? verifyWsToken(token) : null;
    if (!authResult) {
      ws.close(4001, 'Unauthorized — valid JWT required');
      console.warn(`⛔ Rejected WS connection to doc ${docName} — invalid token`);
      return;
    }

    console.log(`👤 User ${authResult.userId} joined doc: ${docName}`);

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
      handleMessage(ws, doc, aw, new Uint8Array(data));
    });

    ws.on('close', () => {
      const room = rooms.get(docName);
      if (room) {
        room.delete(ws);
        if (room.size === 0) {
          rooms.delete(docName);
          // Keep doc in memory for a while, then optionally evict
          console.log(`🚪 Room ${docName} is now empty`);
        }
      }

      // Remove client from awareness
      awarenessProtocol.removeAwarenessStates(aw, [doc.clientID], 'ws close');
      console.log(`👤 User ${authResult.userId} left doc: ${docName}`);
    });

    ws.on('error', (err) => {
      console.error(`WS error for doc ${docName}:`, err);
    });
  });

  return wss;
}

// Required for y-protocols import compatibility
map.setIfUndefined;
