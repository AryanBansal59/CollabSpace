import { useEffect, useState } from 'react';
import { X, MessageSquare, CheckCircle2, RotateCcw, Trash2, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { commentsApi } from '../api';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';

interface CommentItem {
  _id: string;
  body: string;
  resolved: boolean;
  createdAt: string;
  userId: {
    _id: string;
    name: string;
    email?: string;
    color: string;
  };
}

interface CommentsPanelProps {
  documentId: string;
  onClose: () => void;
}

export default function CommentsPanel({ documentId, onClose }: CommentsPanelProps) {
  const { user } = useAuthStore();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newBody, setNewBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open');

  const fetchComments = async () => {
    setLoading(true);
    try {
      const res = await commentsApi.list(documentId);
      setComments(res.data.data || []);
    } catch {
      toast.error('Failed to load comments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComments();
  }, [documentId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await commentsApi.create({ documentId, body: newBody.trim() });
      setComments((prev) => [...prev, res.data.data]);
      setNewBody('');
    } catch {
      toast.error('Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleResolve = async (id: string) => {
    try {
      const res = await commentsApi.resolve(id);
      const updated: CommentItem = res.data.data;
      setComments((prev) => prev.map((c) => (c._id === id ? updated : c)));
    } catch {
      toast.error('Failed to update comment');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await commentsApi.delete(id);
      setComments((prev) => prev.filter((c) => c._id !== id));
      toast.success('Comment deleted');
    } catch {
      toast.error('Failed to delete comment');
    }
  };

  const filtered = comments.filter((c) => {
    if (filter === 'open') return !c.resolved;
    if (filter === 'resolved') return c.resolved;
    return true;
  });

  return (
    <aside
      style={{
        width: 320,
        flexShrink: 0,
        background: 'var(--bg-secondary)',
        borderLeft: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.875rem 1rem',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.9375rem' }}>
          <MessageSquare size={16} style={{ color: 'var(--accent-primary)' }} />
          Comments ({comments.filter((c) => !c.resolved).length})
        </div>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} title="Close comments">
          <X size={16} />
        </button>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: '0.25rem', padding: '0.5rem 1rem', borderBottom: '1px solid var(--border-subtle)' }}>
        {(['open', 'resolved', 'all'] as const).map((tab) => (
          <button
            key={tab}
            className={`btn btn-sm ${filter === tab ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
            onClick={() => setFilter(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Comment list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.75rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
            <div className="spinner" style={{ width: 24, height: 24 }} />
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8125rem', padding: '2rem 0.5rem' }}>
            No {filter === 'all' ? '' : filter} comments yet.
          </div>
        ) : (
          filtered.map((c) => (
            <div
              key={c._id}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: '0.75rem',
                opacity: c.resolved ? 0.65 : 1,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.375rem' }}>
                <div
                  className="avatar"
                  style={{ width: 24, height: 24, fontSize: '0.6875rem', background: c.userId?.color || '#6366f1', flexShrink: 0 }}
                >
                  {c.userId?.name?.charAt(0).toUpperCase() || '?'}
                </div>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.userId?.name || 'User'}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                    {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                  </div>
                </div>
                <button
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={() => handleToggleResolve(c._id)}
                  title={c.resolved ? 'Reopen' : 'Resolve'}
                >
                  {c.resolved
                    ? <RotateCcw size={13} style={{ color: '#f59e0b' }} />
                    : <CheckCircle2 size={13} style={{ color: '#22c55e' }} />}
                </button>
                {c.userId?._id === user?._id && (
                  <button
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={() => handleDelete(c._id)}
                    title="Delete comment"
                    style={{ color: '#f87171' }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              <p style={{ fontSize: '0.8125rem', color: 'var(--text-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {c.body}
              </p>
            </div>
          ))
        )}
      </div>

      {/* Add comment form */}
      <form
        onSubmit={handleAdd}
        style={{
          padding: '0.75rem 1rem',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          gap: '0.5rem',
          alignItems: 'flex-end',
        }}
      >
        <textarea
          className="input"
          rows={2}
          placeholder="Add a comment..."
          value={newBody}
          onChange={(e) => setNewBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleAdd(e);
            }
          }}
          style={{ resize: 'none', fontSize: '0.8125rem' }}
        />
        <button
          type="submit"
          className="btn btn-primary btn-icon"
          disabled={submitting || !newBody.trim()}
          title="Post comment"
        >
          <Send size={15} />
        </button>
      </form>
    </aside>
  );
}
