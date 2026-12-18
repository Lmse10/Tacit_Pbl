import { useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AmbientBackground } from './AmbientBackground';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useTranslation } from 'react-i18next';

interface AppShellProps {
  title: string;
  children: ReactNode;
}

export function AppShell({ title, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { businessError } = useAuth();
  const { t } = useTranslation();

  return (
    <>
      <AmbientBackground />
      <div className="app-shell">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="app-main">
        <Header title={title} onOpenSidebar={() => setSidebarOpen(true)} />

        <main className="app-content">
          {businessError && (
            <div className="alert alert-warning" style={{ marginBottom: 20 }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>{t('Business profile warning:')}</strong> {businessError}
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
    </>
  );
}
