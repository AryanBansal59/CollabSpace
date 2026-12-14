import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FileText, Layout, Plus, Trash2, ExternalLink, Users,
  Clock, Grid, List, Search, Globe, Lock, RefreshCw, Star
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDocumentStore } from '../store/documentStore';
import type { Document } from '../store/documentStore';
import Sidebar from '../components/Sidebar';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { healthApi } from '../api';

export default function DashboardPage() {
  const { user } = useAuthStore();
  const { documents, isLoading, fetchDocuments, createDocument, deleteDocument, toggleStar } = useDocumentStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeFilter = searchParams.get('filter') || '';
  const activeWorkspaceId = searchParams.get('workspaceId') || '';

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'doc' | 'board'>('all');
  const [serverStatus, setServerStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (activeFilter && activeFilter !== 'recent') params.filter = activeFilter;
    if (activeWorkspaceId) params.workspaceId = activeWorkspaceId;
    fetchDocuments(params);
  }, [activeFilter, activeWorkspaceId]);

  useEffect(() => {
    // Check server health
    healthApi.check()
      .then(() => setServerStatus('online'))
      .catch(() => setServerStatus('offline'));
  }, []);

  const handleCreateDoc = async (type: 'doc' | 'board') => {
    if (creating) return;
    setCreating(true);
    try {
      const doc = await createDocument({ title: 'Untitled Document', type });
      const path = type === 'board' ? `/whiteboard/${doc._id}` : `/document/${doc._id}`;
      navigate(path);
    } catch {
      toast.error('Failed to create document');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStar = async (e: React.MouseEvent, doc: Document) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return;
    try {
      const starred = await toggleStar(doc._id, user._id);
      toast.success(starred ? 'Added to Starred' : 'Removed from Starred');
    } catch {
      toast.error('Failed to update star');
    }
  };

  const handleDelete = async (e: React.MouseEvent, doc: Document) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await deleteDocument(doc._id);
      toast.success('Document deleted');
    } catch {
      toast.error('Failed to delete');
    }
  };

  const filteredDocs = documents.filter((doc) => {
    const matchesSearch = doc.title.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = filterType === 'all' || doc.type === filterType;
    return matchesSearch && matchesType;
  });

  return (
    <div className="app-layout">
      <Sidebar />

      <main className="main-content" style={{ padding: '2rem' }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <div>
              <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.25rem' }}>
                Good {getGreeting()}, {user?.name?.split(' ')[0]} 👋
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem' }}>
                {documents.length} document{documents.length !== 1 ? 's' : ''} in your workspace
              </p>
            </div>

            {/* Server status indicator */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: serverStatus === 'online' ? '#22c55e' : serverStatus === 'offline' ? '#ef4444' : '#f59e0b',
                  boxShadow: serverStatus === 'online' ? '0 0 6px #22c55e' : 'none',
                }} />
                Server {serverStatus}
              </div>
              <button
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => {
                  setServerStatus('checking');
                  fetchDocuments().then(() => {
                    healthApi.check()
                      .then(() => setServerStatus('online'))
                      .catch(() => setServerStatus('offline'));
                  });
                }}
                title="Refresh"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          {/* Quick create cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1.5rem' }}>
            <QuickCreateCard
              icon={FileText}
              title="New Document"
              description="Rich text editor with real-time collaboration"
              color="#6366f1"
              onClick={() => handleCreateDoc('doc')}
              disabled={creating}
            />
            <QuickCreateCard
              icon={Layout}
              title="New Whiteboard"
              description="Infinite canvas for shared diagrams and drawings"
              color="#8b5cf6"
              onClick={() => handleCreateDoc('board')}
              disabled={creating}
            />
          </div>
        </div>

        {/* Filters + Search + View toggle */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
        }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
            <Search size={15} style={{
              position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }} />
            <input
              id="search-docs"
              type="text"
              className="input"
              style={{ paddingLeft: '2rem', height: 36, fontSize: '0.875rem' }}
              placeholder="Search documents..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.375rem' }}>
            {(['all', 'doc', 'board'] as const).map((f) => (
              <button
                key={f}
                className={`btn btn-sm ${filterType === f ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilterType(f)}
              >
                {f === 'all' ? 'All' : f === 'doc' ? 'Documents' : 'Boards'}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.25rem', marginLeft: 'auto' }}>
            <button
              className={`btn btn-icon btn-sm ${viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setViewMode('grid')}
              title="Grid view"
            >
              <Grid size={15} />
            </button>
            <button
              className={`btn btn-icon btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setViewMode('list')}
              title="List view"
            >
              <List size={15} />
            </button>
          </div>
        </div>

        {/* Documents grid/list */}
        {isLoading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200, gap: '0.75rem', color: 'var(--text-secondary)' }}>
            <div className="spinner" />
            Loading documents...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '4rem 2rem',
            color: 'var(--text-muted)',
          }}>
            <FileText size={48} style={{ margin: '0 auto 1rem', opacity: 0.3 }} />
            <p style={{ fontSize: '1.125rem', fontWeight: 500, marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
              {searchQuery ? 'No documents match your search' : 'No documents yet'}
            </p>
            <p style={{ fontSize: '0.875rem', marginBottom: '1.5rem' }}>
              {searchQuery ? 'Try a different search term' : 'Create your first document to get started'}
            </p>
            {!searchQuery && (
              <button
                id="first-doc-btn"
                className="btn btn-primary"
                onClick={() => handleCreateDoc('doc')}
              >
                <Plus size={16} />
                Create your first document
              </button>
            )}
          </div>
        ) : (
          <div style={
            viewMode === 'grid'
              ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1rem' }
              : { display: 'flex', flexDirection: 'column', gap: '0.5rem' }
          }>
            {filteredDocs.map((doc) => (
              <DocumentCard
                key={doc._id}
                doc={doc}
                viewMode={viewMode}
                currentUserId={user?._id || ''}
                onToggleStar={handleToggleStar}
                onDelete={handleDelete}
                onClick={() => navigate(doc.type === 'board' ? `/whiteboard/${doc._id}` : `/document/${doc._id}`)}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

function QuickCreateCard({
  icon: Icon, title, description, color, onClick, disabled
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  color: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="card"
      style={{
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        textAlign: 'left',
        border: 'none',
        background: 'var(--bg-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        transition: 'all 0.2s',
        width: '100%',
      }}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={(e) => {
        if (!disabled) {
          e.currentTarget.style.borderColor = `${color}50`;
          e.currentTarget.style.boxShadow = `0 0 24px ${color}20`;
          e.currentTarget.style.transform = 'translateY(-2px)';
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'var(--border-subtle)';
        e.currentTarget.style.boxShadow = 'none';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      <div style={{
        width: 40,
        height: 40,
        background: `${color}20`,
        border: `1px solid ${color}40`,
        borderRadius: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <Icon size={20} style={{ color }} />
      </div>
      <div>
        <div style={{ fontWeight: 600, fontSize: '0.9375rem', marginBottom: '0.25rem' }}>
          {title}
        </div>
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {description}
        </div>
      </div>
    </button>
  );
}

function DocumentCard({
  doc, viewMode, currentUserId, onToggleStar, onDelete, onClick
}: {
  doc: Document;
  viewMode: 'grid' | 'list';
  currentUserId: string;
  onToggleStar: (e: React.MouseEvent, doc: Document) => void;
  onDelete: (e: React.MouseEvent, doc: Document) => void;
  onClick: () => void;
}) {
  const isOwner = doc.ownerId._id === currentUserId;
  const isStarred = Boolean(doc.starredBy?.includes(currentUserId));
  const collaborators = doc.permissions.filter(p => p.userId._id !== doc.ownerId._id);

  if (viewMode === 'list') {
    return (
      <div
        className="card"
        style={{
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          padding: '0.875rem 1rem',
        }}
        onClick={onClick}
      >
        <div style={{
          width: 36,
          height: 36,
          background: doc.type === 'board' ? 'rgba(139, 92, 246, 0.15)' : 'rgba(99, 102, 241, 0.15)',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          {doc.type === 'board'
            ? <Layout size={16} style={{ color: '#8b5cf6' }} />
            : <FileText size={16} style={{ color: '#6366f1' }} />
          }
        </div>

        <div style={{ flex: 1, overflow: 'hidden' }}>
          <div style={{ fontWeight: 500, fontSize: '0.9375rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {doc.title || 'Untitled'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', gap: '0.75rem', marginTop: '0.125rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <Clock size={11} /> {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              {doc.isPublic ? <Globe size={11} /> : <Lock size={11} />}
              {doc.isPublic ? 'Public' : 'Private'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>
            {doc.type}
          </span>
          <button
            className="btn btn-ghost btn-icon btn-sm"
            onClick={(e) => onToggleStar(e, doc)}
            title={isStarred ? 'Unstar' : 'Star'}
          >
            <Star size={14} fill={isStarred ? '#fbbf24' : 'none'} style={{ color: isStarred ? '#fbbf24' : 'var(--text-muted)' }} />
          </button>
          <button
            className="btn btn-ghost btn-icon btn-sm"
            onClick={(e) => { e.stopPropagation(); onClick(); }}
            title="Open"
          >
            <ExternalLink size={14} />
          </button>
          {isOwner && (
            <button
              className="btn btn-danger btn-icon btn-sm"
              onClick={(e) => onDelete(e, doc)}
              title="Delete"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="card"
      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '1rem' }}
      onClick={onClick}
    >
      {/* Preview area */}
      <div style={{
        height: 100,
        background: doc.type === 'board'
          ? 'linear-gradient(135deg, rgba(139,92,246,0.1), rgba(99,102,241,0.05))'
          : 'linear-gradient(135deg, rgba(99,102,241,0.1), rgba(139,92,246,0.05))',
        borderRadius: 8,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid var(--border-subtle)',
      }}>
        {doc.type === 'board'
          ? <Layout size={32} style={{ color: '#8b5cf6', opacity: 0.4 }} />
          : <FileText size={32} style={{ color: '#6366f1', opacity: 0.4 }} />
        }
      </div>

      {/* Info */}
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: '0.9375rem', marginBottom: '0.375rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {doc.title || 'Untitled'}
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.375rem', marginBottom: '0.75rem' }}>
          <Clock size={11} />
          {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {/* Owner avatar */}
            <div
              className="avatar"
              style={{ width: 24, height: 24, fontSize: '0.6875rem', background: doc.ownerId.color }}
              title={doc.ownerId.name}
            >
              {doc.ownerId.name?.charAt(0).toUpperCase()}
            </div>
            {/* Collaborators */}
            {collaborators.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Users size={12} style={{ color: 'var(--text-muted)' }} />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  +{collaborators.length}
                </span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'center' }}>
            <button
              className="btn btn-ghost btn-icon"
              style={{ width: 26, height: 26, padding: '0.2rem' }}
              onClick={(e) => onToggleStar(e, doc)}
              title={isStarred ? 'Unstar' : 'Star'}
            >
              <Star size={13} fill={isStarred ? '#fbbf24' : 'none'} style={{ color: isStarred ? '#fbbf24' : 'var(--text-muted)' }} />
            </button>
            <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>
              {doc.type}
            </span>
            {isOwner && (
              <button
                className="btn btn-danger btn-icon"
                style={{ width: 26, height: 26, padding: '0.2rem' }}
                onClick={(e) => onDelete(e, doc)}
                title="Delete"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
