import { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Link2 from '@tiptap/extension-link';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { Zap, Wifi, WifiOff } from 'lucide-react';
import api from '../api/client';
import PresenceBar from '../components/PresenceBar';
import type { AwarenessUser } from './DocumentPage';
import type { DrawPath } from './WhiteboardPage';

interface SharedDoc {
  _id: string;
  title: string;
  type: 'doc' | 'board';
  ownerId: { name: string; color: string };
}

const GUEST_COLORS = ['#f97316', '#22c55e', '#3b82f6', '#ec4899', '#8b5cf6', '#14b8a6'];
const guestColor = GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)];

export default function SharedDocumentPage() {
  const { token: shareToken } = useParams<{ token: string }>();
  const [doc, setDoc] = useState<SharedDoc | null>(null);
  const [error, setError] = useState('');
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [awarenessUsers, setAwarenessUsers] = useState<AwarenessUser[]>([]);
  const [guestName] = useState(() => `Guest ${Math.floor(Math.random() * 900 + 100)}`);

  const [ydoc, setYdoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathsRef = useRef<Y.Array<DrawPath> | null>(null);

  useEffect(() => {
    if (!shareToken) return;
    api.get(`/documents/shared/${shareToken}`)
      .then((res) => setDoc(res.data.data))
      .catch(() => setError('This link is invalid or the document is private.'));
  }, [shareToken]);

  const redrawBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas || !pathsRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    pathsRef.current.toArray().forEach((path) => {
      if (path.points.length < 2) return;
      ctx.beginPath();
      ctx.strokeStyle = path.color;
      ctx.lineWidth = path.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (path.tool === 'pen' || path.tool === 'eraser') {
        if (path.tool === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.strokeStyle = 'rgba(0,0,0,1)';
        }
        ctx.moveTo(path.points[0], path.points[1]);
        for (let i = 2; i < path.points.length; i += 2) {
          ctx.lineTo(path.points[i], path.points[i + 1]);
        }
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      } else if (path.tool === 'rectangle') {
        const [x1, y1, x2, y2] = path.points;
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      } else if (path.tool === 'circle') {
        const [x1, y1, x2, y2] = path.points;
        const rx = Math.abs(x2 - x1) / 2;
        const ry = Math.abs(y2 - y1) / 2;
        ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (path.tool === 'line') {
        ctx.moveTo(path.points[0], path.points[1]);
        ctx.lineTo(path.points[path.points.length - 2], path.points[path.points.length - 1]);
        ctx.stroke();
      } else if (path.tool === 'text' && path.text) {
        const fontSize = Math.max(14, path.strokeWidth * 4);
        ctx.font = `600 ${fontSize}px Inter, sans-serif`;
        ctx.fillStyle = path.color;
        ctx.fillText(path.text, path.points[0], path.points[1]);
      }
    });
  };

  useEffect(() => {
    if (!doc) return;

    const yd = new Y.Doc();
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:4001';
    const roomName = doc.type === 'board' ? `board-${doc._id}` : doc._id;
    const ws = new WebsocketProvider(
      `${wsUrl}/collab`,
      roomName,
      yd,
      { params: { shareToken: shareToken! }, connect: true }
    );

    ws.on('status', ({ status }: { status: string }) => {
      if (status === 'connected') setConnStatus('connected');
      else if (status === 'disconnected') setConnStatus('disconnected');
      else setConnStatus('connecting');
    });

    ws.awareness.setLocalStateField('user', {
      name: guestName,
      color: guestColor,
      clientId: `guest-${Date.now()}`,
    });

    const updateAwareness = () => {
      const states = Array.from(ws.awareness.getStates().values());
      setAwarenessUsers(states.filter((s) => s.user).map((s) => s.user as AwarenessUser));
    };
    ws.awareness.on('change', updateAwareness);
    updateAwareness();

    if (doc.type === 'board') {
      const paths = yd.getArray<DrawPath>('paths');
      pathsRef.current = paths;
      paths.observe(() => redrawBoard());
    }

    setYdoc(yd);
    setProvider(ws);

    return () => {
      ws.awareness.off('change', updateAwareness);
      ws.destroy();
      yd.destroy();
      setYdoc(null);
      setProvider(null);
    };
  }, [doc]);

  useEffect(() => {
    if (doc?.type !== 'board') return;
    const updateSize = () => {
      const canvas = canvasRef.current;
      if (!canvas || !canvas.parentElement) return;
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;
      redrawBoard();
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [doc, ydoc]);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ history: false }),
        ...(ydoc && doc?.type === 'doc' ? [Collaboration.configure({ document: ydoc })] : []),
        ...(provider && doc?.type === 'doc'
          ? [CollaborationCursor.configure({ provider, user: { name: guestName, color: guestColor } })]
          : []),
        Placeholder.configure({ placeholder: 'Document content will appear here…' }),
        Underline,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Image,
        Link2.configure({ openOnClick: false }),
      ],
      editable: false,
    },
    [ydoc, provider, doc?.type]
  );

  if (error) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', gap: '1rem' }}>
        <div style={{ fontSize: '3rem' }}>🔒</div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Access Denied</h1>
        <p style={{ color: 'var(--text-muted)' }}>{error}</p>
        <Link to="/login" className="btn btn-primary">Sign in to access documents</Link>
      </div>
    );
  }

  if (!doc || !ydoc || !provider) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', flexDirection: 'column', gap: '1rem' }}>
        <div className="spinner" style={{ width: 36, height: 36 }} />
        <p style={{ color: 'var(--text-muted)' }}>Loading shared {doc?.type === 'board' ? 'board' : 'document'}…</p>
      </div>
    );
  }

  return (
    <div style={{ height: '100vh', background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Top bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '0.75rem',
        padding: '0.625rem 1.5rem',
        background: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
      }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none', color: 'var(--text-primary)' }}>
          <div style={{ width: 28, height: 28, background: 'var(--accent-gradient)', borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Zap size={14} color="white" />
          </div>
          <span style={{ fontWeight: 700, fontSize: '0.9375rem' }}>CollabSpace</span>
        </Link>

        <div style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />

        <span style={{ fontWeight: 600, fontSize: '0.9375rem', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {doc.title}
        </span>

        <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>
          {doc.type === 'board' ? 'Board · View Only' : 'View Only'}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          {connStatus === 'connected'
            ? <><Wifi size={13} style={{ color: '#22c55e' }} /> Live</>
            : connStatus === 'connecting'
              ? <><div className="spinner" style={{ width: 12, height: 12 }} /> Connecting…</>
              : <><WifiOff size={13} style={{ color: '#f59e0b' }} /> Offline</>
          }
        </div>

        <PresenceBar users={awarenessUsers} />

        <Link to="/login" className="btn btn-primary btn-sm">Sign in to edit</Link>
      </div>

      {/* Content */}
      {doc.type === 'board' ? (
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', background: 'var(--bg-primary)' }} />
        </div>
      ) : (
        <div style={{ flex: 1, overflow: 'auto' }}>
          <div className="tiptap-editor">
            <EditorContent editor={editor} />
          </div>
        </div>
      )}
    </div>
  );
}
