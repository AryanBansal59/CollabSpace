import { useState, useEffect } from 'react';
import {
  X, Link2, Copy, Check, Mail, UserPlus,
  Globe, Lock, Eye, Edit2, Trash2, Crown
} from 'lucide-react';
import { documentsApi } from '../api';
import type { Document } from '../store/documentStore';
import toast from 'react-hot-toast';

type Role = 'viewer' | 'editor' | 'owner';

interface Collaborator {
  userId: { _id: string; name: string; email?: string; color: string };
  role: Role;
}

interface ShareModalProps {
  documentId: string;
  documentTitle: string;
  currentDocument: Document | null;
  onClose: () => void;
}

export default function ShareModal({ documentId, documentTitle, currentDocument, onClose }: ShareModalProps) {
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [isPublic, setIsPublic] = useState(currentDocument?.isPublic ?? false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'viewer' | 'editor'>('editor');
  const [inviting, setInviting] = useState(false);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [generatingLink, setGeneratingLink] = useState(false);

  useEffect(() => {
    if (currentDocument) {
      setIsPublic(currentDocument.isPublic);
      // Cast permissions from document store type
      const perms = (currentDocument.permissions || []) as Collaborator[];
      setCollaborators(perms);
    }
  }, [currentDocument]);

  const generateShareLink = async () => {
    setGeneratingLink(true);
    try {
      const res = await documentsApi.share(documentId);
      setShareUrl(res.data.shareUrl);
    } catch {
      toast.error('Failed to generate share link');
    } finally {
      setGeneratingLink(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) {
      await generateShareLink();
    }
    const urlToCopy = shareUrl || `${window.location.origin}/share/${documentId}`;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopied(true);
      toast.success('Link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  const togglePublic = async () => {
    const newVal = !isPublic;
    try {
      await documentsApi.update(documentId, { isPublic: newVal });
      setIsPublic(newVal);
      toast.success(newVal ? 'Document is now public' : 'Document is now private');
    } catch {
      toast.error('Failed to update visibility');
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await documentsApi.invite(documentId, { email: inviteEmail.trim(), role: inviteRole });
      toast.success(`Invited ${inviteEmail}`);
      setInviteEmail('');
      // Update collaborator list from response
      if (res.data.permissions) {
        setCollaborators(res.data.permissions);
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || 'Failed to invite user');
    } finally {
      setInviting(false);
    }
  };

  const handleRemove = async (userId: string) => {
    try {
      const updatedPerms = collaborators
        .filter((c) => c.userId._id !== userId)
        .map((c) => ({ userId: c.userId._id, role: c.role }));
      await documentsApi.updatePermissions(documentId, updatedPerms);
      setCollaborators((prev) => prev.filter((c) => c.userId._id !== userId));
      toast.success('Collaborator removed');
    } catch {
      toast.error('Failed to remove collaborator');
    }
  };

  const handleRoleChange = async (userId: string, role: Role) => {
    try {
      const updatedPerms = collaborators.map((c) =>
        c.userId._id === userId ? { userId: c.userId._id, role } : { userId: c.userId._id, role: c.role }
      );
      await documentsApi.updatePermissions(documentId, updatedPerms);
      setCollaborators((prev) =>
        prev.map((c) => (c.userId._id === userId ? { ...c, role } : c))
      );
      toast.success('Role updated');
    } catch {
      toast.error('Failed to update role');
    }
  };

  const roleIcon = (role: Role) => {
    if (role === 'owner') return <Crown size={12} style={{ color: '#fbbf24' }} />;
    if (role === 'editor') return <Edit2 size={12} style={{ color: '#6366f1' }} />;
    return <Eye size={12} style={{ color: '#94a3b8' }} />;
  };

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(4px)',
          zIndex: 1000,
        }}
        onClick={onClose}
      />

      {/* Modal */}
      <div style={{
        position: 'fixed',
        top: '50%', left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(520px, 95vw)',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-default)',
        borderRadius: 16,
        padding: '1.75rem',
        zIndex: 1001,
        boxShadow: 'var(--shadow-lg)',
        animation: 'fadeIn 0.2s ease',
        maxHeight: '90vh',
        overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <div>
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: '0.25rem' }}>
              Share "{documentTitle}"
            </h2>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
              Invite collaborators or share a link
            </p>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Invite by email */}
        <div style={{
          background: 'var(--bg-tertiary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 10,
          padding: '1rem',
          marginBottom: '1rem',
        }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserPlus size={15} style={{ color: 'var(--accent-primary)' }} />
            Invite people
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flex: 1 }}>
              <input
                type="email"
                className="input"
                placeholder="colleague@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleInvite(); }}
                style={{ flex: 1 }}
              />
              <select
                className="input"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'viewer' | 'editor')}
                style={{ width: 110, flex: 'none' }}
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
            <button
              className="btn btn-primary btn-sm"
              onClick={handleInvite}
              disabled={inviting || !inviteEmail.trim()}
              style={{ flexShrink: 0 }}
            >
              {inviting ? <div className="spinner" style={{ width: 14, height: 14 }} /> : <Mail size={14} />}
              Invite
            </button>
          </div>
        </div>

        {/* Collaborators list */}
        {collaborators.length > 0 && (
          <div style={{ marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
              People with access
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
              {collaborators.map((collab) => (
                <div
                  key={collab.userId._id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.5rem 0.625rem',
                    borderRadius: 8,
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    className="avatar"
                    style={{ width: 30, height: 30, fontSize: '0.75rem', background: collab.userId.color, flexShrink: 0 }}
                  >
                    {collab.userId.name?.charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {collab.userId.name}
                    </div>
                    {collab.userId.email && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {collab.userId.email}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    {roleIcon(collab.role)}
                    {collab.role !== 'owner' ? (
                      <>
                        <select
                          className="input"
                          value={collab.role}
                          onChange={(e) => handleRoleChange(collab.userId._id, e.target.value as Role)}
                          style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', height: 28, width: 90 }}
                        >
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                        </select>
                        <button
                          className="btn btn-danger btn-icon btn-sm"
                          style={{ width: 26, height: 26, padding: '0.2rem' }}
                          onClick={() => handleRemove(collab.userId._id)}
                          title="Remove"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 500 }}>Owner</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '1rem 0' }} />

        {/* Share link */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.625rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Link2 size={14} style={{ color: 'var(--accent-primary)' }} />
            Share link
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <div style={{
              flex: 1,
              padding: '0.5rem 0.75rem',
              background: 'var(--bg-tertiary)',
              border: '1px solid var(--border-default)',
              borderRadius: 8,
              fontSize: '0.8125rem',
              color: shareUrl ? 'var(--text-secondary)' : 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {shareUrl || 'Click "Get link" to generate a share URL…'}
            </div>
            {!shareUrl && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={generateShareLink}
                disabled={generatingLink}
              >
                {generatingLink ? <div className="spinner" style={{ width: 14, height: 14 }} /> : <Link2 size={14} />}
                Get link
              </button>
            )}
            <button
              className="btn btn-secondary btn-sm"
              onClick={copyLink}
              style={{ flexShrink: 0 }}
            >
              {copied ? <Check size={14} style={{ color: '#22c55e' }} /> : <Copy size={14} />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>

        {/* Public toggle */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.75rem 1rem',
            background: 'var(--bg-tertiary)',
            borderRadius: 10,
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            {isPublic
              ? <Globe size={16} style={{ color: '#22c55e' }} />
              : <Lock size={16} style={{ color: 'var(--text-muted)' }} />}
            <div>
              <div style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                {isPublic ? 'Public — anyone with the link can view' : 'Private — only invited people'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {isPublic ? 'Make private to restrict access' : 'Make public so anyone can open it'}
              </div>
            </div>
          </div>
          <button
            className={`btn btn-sm ${isPublic ? 'btn-danger' : 'btn-secondary'}`}
            onClick={togglePublic}
          >
            {isPublic ? 'Make Private' : 'Make Public'}
          </button>
        </div>
      </div>
    </>
  );
}
