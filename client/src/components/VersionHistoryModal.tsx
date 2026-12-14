import { useEffect, useState } from 'react';
import { X, History, RotateCcw, Clock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import * as Y from 'yjs';
import { documentsApi } from '../api';
import toast from 'react-hot-toast';

interface SnapshotItem {
  _id: string;
  version: number;
  label?: string;
  createdAt: string;
  createdBy?: {
    _id: string;
    name: string;
    color: string;
  };
}

interface VersionHistoryModalProps {
  documentId: string;
  ydoc: Y.Doc;
  onClose: () => void;
}

export default function VersionHistoryModal({ documentId, ydoc, onClose }: VersionHistoryModalProps) {
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    documentsApi
      .getSnapshots(documentId)
      .then((res) => setSnapshots(res.data.data || []))
      .catch(() => toast.error('Failed to load version history'))
      .finally(() => setLoading(false));
  }, [documentId]);

  const handleRestore = async (snapshot: SnapshotItem) => {
    if (!confirm(`Restore version v${snapshot.version}${snapshot.label ? ` (${snapshot.label})` : ''}? Current unsaved changes will be replaced.`)) {
      return;
    }
    setRestoringId(snapshot._id);
    try {
      const res = await documentsApi.restore(documentId, snapshot._id);
      const base64State: string = res.data.state;
      const binary = Uint8Array.from(atob(base64State), (c) => c.charCodeAt(0));

      // Apply snapshot state cleanly into the live Y.Doc
      Y.transact(ydoc, () => {
        Y.applyUpdate(ydoc, binary);
      });

      toast.success(`Restored version v${snapshot.version}`);
      onClose();
    } catch {
      toast.error('Failed to restore snapshot');
    } finally {
      setRestoringId(null);
    }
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
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'min(480px, 94vw)',
          maxHeight: '80vh',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-default)',
          borderRadius: 16,
          padding: '1.5rem',
          zIndex: 1001,
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <History size={18} style={{ color: 'var(--accent-primary)' }} />
            <h2 style={{ fontSize: '1.0625rem', fontWeight: 700 }}>Version History</h2>
          </div>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
              <div className="spinner" style={{ width: 24, height: 24 }} />
            </div>
          ) : snapshots.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem', fontSize: '0.875rem' }}>
              No snapshots saved yet. Click <strong>Snapshot</strong> in the header to save a checkpoint.
            </div>
          ) : (
            snapshots.map((snap) => (
              <div
                key={snap._id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem',
                  borderRadius: 10,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  className="avatar"
                  style={{
                    width: 30,
                    height: 30,
                    fontSize: '0.75rem',
                    background: snap.createdBy?.color || '#6366f1',
                    flexShrink: 0,
                  }}
                >
                  {snap.createdBy?.name?.charAt(0).toUpperCase() || 'V'}
                </div>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <span>v{snap.version}</span>
                    {snap.label && (
                      <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>
                        {snap.label}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <Clock size={11} />
                    {formatDistanceToNow(new Date(snap.createdAt), { addSuffix: true })}
                    {snap.createdBy?.name && ` · ${snap.createdBy.name}`}
                  </div>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleRestore(snap)}
                  disabled={restoringId === snap._id}
                >
                  <RotateCcw size={13} />
                  {restoringId === snap._id ? 'Restoring...' : 'Restore'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
