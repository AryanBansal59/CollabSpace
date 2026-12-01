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

interface SharedDoc {
  _id: string;
  title: string;
  type: 'doc' | 'board';
  ownerId: { name: string; color: string };
}

const GUEST_COLORS = ['#f97316','#22c55e','#3b82f6','#ec4899','#8b5cf6','#14b8a6'];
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

  useEffect(() => {
    if (!shareToken) return;
    api.get(`/documents/shared/${shareToken}`)
      .then((res) => setDoc(res.data.data))
      .catch(() => setError('This link is invalid or the document is private.'));
  }, [shareToken]);

  useEffect(() => {
    if (!doc) return;

    const yd = new Y.Doc();
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:4001';
    const ws = new WebsocketProvider(
      `${wsUrl}/collab`,
      doc._id,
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

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ history: false }),
        ...(ydoc ? [Collaboration.configure({ document: ydoc })] : []),
        ...(provider
          ? [CollaborationCursor.configure({ provider, user: { name: guestName, color: guestColor } })]
          : []),
        Placeholder.configure({ placeholder: 'Document content will appear here…' }),
        Underline,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Image,
        Link2.configure({ openOnClick: false }),
      ],
      editable: false, // guests are view-only unless they're logged in
    },
    [ydoc, provider]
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
        <p style={{ color: 'var(--text-muted)' }}>Loading shared document…</p>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column' }}>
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

        <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>View Only</span>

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

      {/* Document content */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        <div className="tiptap-editor">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
