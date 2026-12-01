import type { AwarenessUser } from '../pages/DocumentPage';

interface PresenceBarProps {
  users: AwarenessUser[];
  currentUserId?: string;
}

export default function PresenceBar({ users, currentUserId }: PresenceBarProps) {
  if (users.length === 0) return null;

  const otherUsers = users.filter((u) => u.clientId !== currentUserId);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <div
        className="avatar-group"
        title={users.map((u) => u.name).join(', ')}
      >
        {users.slice(0, 5).map((u, i) => (
          <div
            key={i}
            className="avatar"
            style={{
              width: 28,
              height: 28,
              fontSize: '0.6875rem',
              background: u.color,
              border: '2px solid var(--bg-secondary)',
              zIndex: users.length - i,
            }}
            title={u.name}
          >
            {u.name?.charAt(0).toUpperCase()}
          </div>
        ))}
        {users.length > 5 && (
          <div
            className="avatar"
            style={{
              width: 28,
              height: 28,
              fontSize: '0.6875rem',
              background: 'var(--bg-tertiary)',
              color: 'var(--text-secondary)',
              border: '2px solid var(--bg-secondary)',
            }}
          >
            +{users.length - 5}
          </div>
        )}
      </div>
      {otherUsers.length > 0 && (
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          {otherUsers.length} other{otherUsers.length > 1 ? 's' : ''} editing
        </span>
      )}
    </div>
  );
}
