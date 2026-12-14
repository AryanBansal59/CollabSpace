import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  ArrowLeft, Share2, Wifi, WifiOff, Clock,
  MessageSquare, History, Star, Download
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDocumentStore } from '../store/documentStore';
import { documentsApi } from '../api';
import EditorToolbar from '../components/EditorToolbar';
import PresenceBar from '../components/PresenceBar';
import Sidebar from '../components/Sidebar';
import ShareModal from '../components/ShareModal';
import CommentsPanel from '../components/CommentsPanel';
import VersionHistoryModal from '../components/VersionHistoryModal';
import toast from 'react-hot-toast';

export interface AwarenessUser {
  name: string;
  color: string;
  clientId: string;
}

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, token } = useAuthStore();
  const { fetchDocument, currentDocument, updateDocument, toggleStar } = useDocumentStore();

  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [awarenessUsers, setAwarenessUsers] = useState<AwarenessUser[]>([]);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // ─── KEY FIX: Create Y.Doc synchronously so the editor never gets null ───────
  // useMemo ensures one doc per document id (not per render).
  // We keep it in a ref so cleanup can destroy it.
  const ydoc = useMemo(() => new Y.Doc(), [id]);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);

  // Fetch document metadata
  useEffect(() => {
    if (!id) return;
    fetchDocument(id);
  }, [id]);

  useEffect(() => {
    if (currentDocument) setTitle(currentDocument.title);
  }, [currentDocument]);

  // Set up IndexedDB offline persistence + WebSocket provider
  useEffect(() => {
    if (!id || !token || !ydoc) return;

    // Offline persistence — loads from IndexedDB before WS connects
    const idb = new IndexeddbPersistence(`collab-doc-${id}`, ydoc);
    idb.on('synced', () => console.log('[IDB] synced'));

    // WebSocket real-time collaboration
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:4001';
    const ws = new WebsocketProvider(`${wsUrl}/collab`, id, ydoc, {
      params: { token },
      connect: true,
    });
    providerRef.current = ws;

    ws.on('status', ({ status }: { status: string }) => {
      setConnStatus(
        status === 'connected' ? 'connected'
          : status === 'disconnected' ? 'disconnected'
          : 'connecting'
      );
    });

    if (user) {
      ws.awareness.setLocalStateField('user', {
        name: user.name,
        color: user.color,
        clientId: user._id,
      });
    }

    const syncAwareness = () => {
      const users: AwarenessUser[] = Array.from(ws.awareness.getStates().values())
        .filter((s) => s.user)
        .map((s) => s.user as AwarenessUser);
      setAwarenessUsers(users);
    };
    ws.awareness.on('change', syncAwareness);
    syncAwareness();

    setProvider(ws);

    return () => {
      ws.awareness.off('change', syncAwareness);
      ws.destroy();
      idb.destroy();
      setProvider(null);
      setConnStatus('disconnected');
    };
  }, [id, token, user, ydoc]);

  // Destroy the Y.Doc when the component unmounts
  useEffect(() => {
    return () => {
      ydoc.destroy();
    };
  }, [ydoc]);

  // ─── Editor — ydoc is ALWAYS valid here, provider added when ready ────────────
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ history: false }),
      Collaboration.configure({ document: ydoc }),
      // CollaborationCursor is added only once provider is available
      ...(provider
        ? [CollaborationCursor.configure({
            provider,
            user: { name: user?.name || 'Anonymous', color: user?.color || '#6366f1' },
          })]
        : []),
      Placeholder.configure({ placeholder: 'Start writing your document...' }),
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Image,
      Link.configure({ openOnClick: false }),
    ],
    editable: true,
    // Do NOT put ydoc in the dep array — it never changes.
    // Only re-create editor if provider or ydoc changes.
  }, [provider, ydoc]);

  const canEdit = (() => {
    if (!currentDocument || !user) return true;
    if (currentDocument.ownerId?._id === user._id) return true;
    const perm = currentDocument.permissions?.find((p) => p.userId?._id === user._id);
    if (perm) return perm.role === 'editor' || perm.role === 'owner';
    return false;
  })();

  useEffect(() => {
    if (editor && currentDocument) {
      editor.setEditable(canEdit);
    }
  }, [editor, canEdit, currentDocument]);

  const isStarred = Boolean(user && currentDocument?.starredBy?.includes(user._id));

  const handleToggleStar = async () => {
    if (!id || !user) return;
    try {
      const starred = await toggleStar(id, user._id);
      toast.success(starred ? 'Added to Starred' : 'Removed from Starred');
    } catch {
      toast.error('Failed to update star');
    }
  };

  const handleExportText = () => {
    if (!editor) return;
    const content = editor.getText();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title || 'document'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Document exported!');
  };

  const saveTitle = useCallback(async () => {
    if (!id || !title.trim() || title === currentDocument?.title) return;
    setIsSaving(true);
    try {
      await updateDocument(id, { title });
      toast.success('Title saved');
    } catch {
      toast.error('Failed to save title');
    } finally {
      setIsSaving(false);
      setIsEditingTitle(false);
    }
  }, [id, title, currentDocument]);

  const handleSaveSnapshot = async () => {
    if (!id) return;
    const label = prompt('Name this snapshot (optional):') ?? undefined;
    try {
      setIsSaving(true);
      const state = Y.encodeStateAsUpdate(ydoc);
      const base64State = btoa(String.fromCharCode(...state));
      await documentsApi.createSnapshot(id, { label, state: base64State });
      toast.success('Snapshot saved!');
    } catch {
      toast.error('Failed to save snapshot');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="app-layout">
      <Sidebar />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Document header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          padding: '0.625rem 1.25rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-secondary)',
          flexShrink: 0,
        }}>
          <button
            id="back-btn"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => navigate('/dashboard')}
            title="Back to dashboard"
          >
            <ArrowLeft size={16} />
          </button>

          {/* Title */}
          <div style={{ flex: 1, overflow: 'hidden' }}>
            {isEditingTitle ? (
              <input
                type="text"
                className="input"
                style={{ height: 32, fontSize: '1rem', fontWeight: 600, maxWidth: 400 }}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveTitle();
                  if (e.key === 'Escape') setIsEditingTitle(false);
                }}
                autoFocus
              />
            ) : (
              <button
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'text',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                  fontSize: '1rem',
                  fontFamily: 'inherit',
                  padding: '0.25rem 0.5rem',
                  borderRadius: 6,
                  maxWidth: 400,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  display: 'block',
                }}
                onClick={() => setIsEditingTitle(true)}
                title="Click to edit title"
              >
                {title || 'Untitled Document'}
              </button>
            )}
          </div>

          {/* Connection status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {connStatus === 'connected' ? (
              <><Wifi size={13} style={{ color: '#22c55e' }} /> Live</>
            ) : connStatus === 'connecting' ? (
              <><div className="spinner" style={{ width: 12, height: 12 }} /> Connecting...</>
            ) : (
              <><WifiOff size={13} style={{ color: '#f59e0b' }} /> Offline</>
            )}
          </div>

          {/* Presence */}
          <PresenceBar users={awarenessUsers} currentUserId={user?._id} />

          {/* Actions */}
          <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'center' }}>
            {!canEdit && (
              <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>View Only</span>
            )}
            <button
              className="btn btn-ghost btn-icon btn-sm"
              onClick={handleToggleStar}
              title={isStarred ? 'Unstar' : 'Star'}
            >
              <Star size={15} fill={isStarred ? '#fbbf24' : 'none'} style={{ color: isStarred ? '#fbbf24' : 'var(--text-muted)' }} />
            </button>
            <button
              className={`btn btn-sm ${showComments ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setShowComments((v) => !v)}
              title="Comments"
            >
              <MessageSquare size={14} />
              Comments
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setShowHistory(true)}
              title="Version History"
            >
              <History size={14} />
              History
            </button>
            <button
              id="snapshot-btn"
              className="btn btn-secondary btn-sm"
              onClick={handleSaveSnapshot}
              disabled={isSaving || !canEdit}
              title="Save snapshot"
            >
              <Clock size={14} />
              Snapshot
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={handleExportText}
              title="Export as .txt"
            >
              <Download size={14} />
              Export
            </button>
            <button
              id="share-btn"
              className="btn btn-primary btn-sm"
              onClick={() => setShowShareModal(true)}
            >
              <Share2 size={14} />
              Share
            </button>
          </div>
        </div>

        {/* Editor toolbar */}
        {canEdit && <EditorToolbar editor={editor} />}

        {/* Editor content + optional Comments panel */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          <div className="main-content" style={{ overflow: 'auto', flex: 1 }}>
            <div className="tiptap-editor">
              <EditorContent editor={editor} />
            </div>
          </div>
          {showComments && id && (
            <CommentsPanel documentId={id} onClose={() => setShowComments(false)} />
          )}
        </div>
      </div>

      {/* Share Modal */}
      {showShareModal && id && (
        <ShareModal
          documentId={id}
          documentTitle={title || 'Untitled Document'}
          currentDocument={currentDocument}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* Version History Modal */}
      {showHistory && id && (
        <VersionHistoryModal
          documentId={id}
          ydoc={ydoc}
          onClose={() => setShowHistory(false)}
        />
      )}
    </div>
  );
}
