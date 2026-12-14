import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, FileText, Layout, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useDocumentStore } from '../store/documentStore';

interface SearchModalProps {
  onClose: () => void;
}

export default function SearchModal({ onClose }: SearchModalProps) {
  const navigate = useNavigate();
  const { documents } = useDocumentStore();
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const results = documents.filter((d) =>
    (d.title || 'Untitled').toLowerCase().includes(query.toLowerCase())
  );

  const openDoc = (id: string, type: 'doc' | 'board') => {
    navigate(type === 'board' ? `/whiteboard/${id}` : `/document/${id}`);
    onClose();
  };

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(4px)',
          zIndex: 1000,
        }}
        onClick={onClose}
      />
      <div
        style={{
          position: 'fixed',
          top: '18%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(540px, 94vw)',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-default)',
          borderRadius: 14,
          zIndex: 1001,
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.875rem 1rem', borderBottom: '1px solid var(--border-subtle)' }}>
          <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            type="text"
            placeholder="Search documents and whiteboards..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '0.9375rem',
              fontFamily: 'inherit',
            }}
          />
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: '0.5rem' }}>
          {results.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              No matching documents found.
            </div>
          ) : (
            results.slice(0, 15).map((doc) => (
              <button
                key={doc._id}
                onClick={() => openDoc(doc._id, doc.type)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.625rem 0.75rem',
                  borderRadius: 8,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
              >
                {doc.type === 'board'
                  ? <Layout size={16} style={{ color: '#8b5cf6', flexShrink: 0 }} />
                  : <FileText size={16} style={{ color: '#6366f1', flexShrink: 0 }} />}
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.875rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {doc.title || 'Untitled'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Updated {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
                  </div>
                </div>
                <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>
                  {doc.type}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
}
