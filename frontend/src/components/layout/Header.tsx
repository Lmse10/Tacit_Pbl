import { Building, LogOut, Menu } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from './LanguageSwitcher';

interface HeaderProps {
  title: string;
  onOpenSidebar: () => void;
}

export function Header({ title, onOpenSidebar }: HeaderProps) {
  const { user, activeBusiness, role, signOut } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          className="header-menu-btn"
          onClick={onOpenSidebar}
          aria-label={t('Open navigation')}
        >
          <Menu size={20} />
        </button>
        <h1 className="header-title">{t(title)}</h1>
      </div>

      <div className="header-right">
        <LanguageSwitcher />
        {activeBusiness && (
          <div className="header-business-pill">
            <Building size={14} />
            <span>{activeBusiness.name}</span>
            {role && <span className="role-badge">{t(role)}</span>}
          </div>
        )}

        {user?.email && <span className="user-email">{user.email}</span>}

        <button type="button" className="btn btn-outline" onClick={handleSignOut}>
          <LogOut size={16} />
          <span>{t('Sign out')}</span>
        </button>
      </div>
    </header>
  );
}
