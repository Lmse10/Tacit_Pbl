import type { ReactNode } from 'react';
import { AppShell } from './AppShell';

interface PagePlaceholderProps {
  title: string;
  description: string;
  endpoints: string[];
  badge?: string;
  children?: ReactNode;
}

export function PagePlaceholder({
  title,
  description,
  endpoints,
  badge,
  children,
}: PagePlaceholderProps) {
  return (
    <AppShell title={title}>
      <div className="card">
        <div className="placeholder-header">
          <div>
            <h2 className="placeholder-title">{title}</h2>
            <p className="placeholder-subtitle">{description}</p>
          </div>
          {badge && <span className="role-badge">{badge}</span>}
        </div>

        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <strong>Connected Backend Endpoints:</strong>
          <div className="endpoint-list">
            {endpoints.map((ep) => (
              <span key={ep} className="endpoint-chip">
                {ep}
              </span>
            ))}
          </div>
        </div>

        {children && <div style={{ marginTop: 20 }}>{children}</div>}
      </div>
    </AppShell>
  );
}
