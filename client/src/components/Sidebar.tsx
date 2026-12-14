import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Zap, Plus, FileText, Layout, Settings, LogOut,
  ChevronDown, ChevronRight, FolderOpen, Search,
  Users, Star, Clock
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDocumentStore } from '../store/documentStore';
import type { Document } from '../store/documentStore';
import { workspacesApi } from '../api';
import SearchModal from './SearchModal';
import WorkspaceModal from './WorkspaceModal';
import ProfileModal from './ProfileModal';
import toast from 'react-hot-toast';

interface Workspace {
  _id: string;
  name: string;
}

export default function Sidebar() {
  const { user, logout } = useAuthStore();
  const { documents, createDocument } = useDocumentStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  useEffect(() => {
    workspacesApi.list().then((res) => setWorkspaces(res.data.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleNewDoc = async (type: 'doc' | 'board' = 'doc') => {
    if (creating) return;
    setCreating(true);
    try {
      const doc = await createDocument({ title: 'Untitled Document', type });
      const path = type === 'board' ? `/whiteboard/${doc._id}` : `/document/${doc._id}`;
      navigate(path);
      toast.success('Document created!');
    } catch {
      toast.error('Failed to create document');
    } finally {
      setCreating(false);
    }
  };

  const recentDocs = documents.slice(0, 8);

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div style={{
        padding: '1.25rem 1rem 1rem',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.625rem',
      }}>
        <div style={{
          width: 32,
          height: 32,
          background: 'var(--accent-gradient)',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          <Zap size={16} color="white" />
        </div>
        <span style={{ fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.02em' }}>
          CollabSpace
        </span>
      </div>

      {/* Search */}
      <div style={{ padding: '0.75rem 0.75rem 0.5rem' }}>
        <button
          className="btn btn-secondary"
          style={{ width: '100%', justifyContent: 'space-between', gap: '0.625rem', fontSize: '0.8125rem' }}
          onClick={() => setShowSearch(true)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)' }}>
            <Search size={14} />
            Search docs...
          </span>
          <kbd style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', background: 'var(--bg-primary)', padding: '0.1rem 0.35rem', borderRadius: 4 }}>
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* New doc buttons */}
      <div style={{ padding: '0.25rem 0.75rem 0.5rem', display: 'flex', gap: '0.5rem' }}>
        <button
          id="new-doc-btn"
          className="btn btn-primary btn-sm"
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={() => handleNewDoc('doc')}
          disabled={creating}
        >
          <Plus size={14} />
          New Doc
        </button>
        <button
          id="new-board-btn"
          className="btn btn-secondary btn-sm"
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={() => handleNewDoc('board')}
          disabled={creating}
        >
          <Plus size={14} />
          Board
        </button>
      </div>

      {/* Nav items */}
      <nav style={{ padding: '0.25rem 0.5rem', flex: 0 }}>
        {[
          { icon: Clock, label: 'Recent', path: '/dashboard?filter=recent' },
          { icon: Star, label: 'Starred', path: '/dashboard?filter=starred' },
          { icon: Users, label: 'Shared with me', path: '/dashboard?filter=shared' },
        ].map(({ icon: Icon, label, path }) => (
          <Link
            key={label}
            to={path}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              padding: '0.4375rem 0.625rem',
              borderRadius: 7,
              textDecoration: 'none',
              fontSize: '0.8125rem',
              color: 'var(--text-secondary)',
              transition: 'all 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'var(--bg-hover)';
              e.currentTarget.style.color = 'var(--text-primary)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = 'var(--text-secondary)';
            }}
          >
            <Icon size={15} />
            {label}
          </Link>
        ))}
      </nav>

      <div className="divider" style={{ margin: '0.5rem 0' }} />

      {/* Workspaces */}
      <div style={{ padding: '0 0.5rem 0.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: '0.25rem' }}>
          <button
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.375rem',
              padding: '0.25rem 0.625rem',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              flex: 1,
            }}
            onClick={() => setWorkspaceOpen((v) => !v)}
          >
            {workspaceOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            Workspaces
          </button>
          <button
            className="btn btn-ghost btn-icon btn-sm"
            style={{ width: 22, height: 22, padding: 0 }}
            onClick={() => setShowWorkspaceModal(true)}
            title="New workspace"
          >
            <Plus size={12} />
          </button>
        </div>
        {workspaceOpen && (
          <div style={{ marginTop: '0.125rem' }}>
            {workspaces.length === 0 ? (
              <div style={{ padding: '0.375rem 0.875rem', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                No workspaces yet
              </div>
            ) : (
              workspaces.map((ws) => (
                <div
                  key={ws._id}
                  onClick={() => navigate(`/dashboard?workspaceId=${ws._id}`)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.4375rem 0.625rem',
                    borderRadius: 7,
                    fontSize: '0.8125rem',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--bg-hover)';
                    e.currentTarget.style.color = 'var(--text-primary)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = 'var(--text-secondary)';
                  }}
                >
                  <FolderOpen size={14} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ws.name}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="divider" style={{ margin: '0.5rem 0' }} />

      {/* Recent documents */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 0.5rem' }}>
        <div style={{
          padding: '0.25rem 0.625rem',
          fontSize: '0.6875rem',
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
          marginBottom: '0.25rem',
        }}>
          Recent
        </div>
        {recentDocs.map((doc: Document) => {
          const path = doc.type === 'board' ? `/whiteboard/${doc._id}` : `/document/${doc._id}`;
          const isActive = location.pathname === path;
          return (
            <Link
              key={doc._id}
              to={path}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.4375rem 0.625rem',
                borderRadius: 7,
                textDecoration: 'none',
                fontSize: '0.8125rem',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                background: isActive ? 'var(--bg-hover)' : 'transparent',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = 'var(--bg-tertiary)';
                  e.currentTarget.style.color = 'var(--text-primary)';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }
              }}
            >
              {doc.type === 'board'
                ? <Layout size={14} style={{ flexShrink: 0 }} />
                : <FileText size={14} style={{ flexShrink: 0 }} />
              }
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {doc.title || 'Untitled'}
              </span>
            </Link>
          );
        })}
      </div>

      {/* User footer */}
      <div style={{
        padding: '0.75rem 1rem',
        borderTop: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.625rem',
      }}>
        <div
          className="avatar"
          style={{ background: user?.color || 'var(--accent-primary)' }}
        >
          {user?.name?.charAt(0).toUpperCase()}
        </div>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user?.name}
          </div>
          <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user?.email}
          </div>
        </div>
        <button className="btn btn-ghost btn-icon" onClick={() => setShowProfileModal(true)} title="Settings">
          <Settings size={15} />
        </button>
        <button
          id="logout-btn"
          className="btn btn-ghost btn-icon"
          onClick={() => { logout(); navigate('/login'); }}
          title="Logout"
        >
          <LogOut size={15} />
        </button>
      </div>

      {showSearch && <SearchModal onClose={() => setShowSearch(false)} />}
      {showWorkspaceModal && (
        <WorkspaceModal
          onCreated={(ws) => setWorkspaces((prev) => [ws, ...prev])}
          onClose={() => setShowWorkspaceModal(false)}
        />
      )}
      {showProfileModal && <ProfileModal onClose={() => setShowProfileModal(false)} />}
    </aside>
  );
}
