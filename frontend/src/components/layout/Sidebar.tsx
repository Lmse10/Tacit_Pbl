import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { approvalApi } from '../../services';
import { useTranslation } from 'react-i18next';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  ownerOnly?: boolean;
  featured?: boolean;
  allowedRoles?: ('owner' | 'successor' | 'employee' | 'admin')[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, allowedRoles: ['owner', 'successor'] },
  { to: '/knowledge', label: 'Knowledge Base', icon: BookOpen, allowedRoles: ['owner', 'successor'] },
  { to: '/submit', label: 'Submit Knowledge', icon: FilePlus2, allowedRoles: ['owner', 'successor'] },
  { to: '/approvals', label: 'Approval Queue', icon: CheckSquare, ownerOnly: true },
  { to: '/entities', label: 'Entities', icon: Building2, allowedRoles: ['owner', 'successor', 'employee'] },
  { to: '/chatbot', label: 'AI Chatbot', icon: Sparkles, featured: true, allowedRoles: ['owner', 'successor', 'employee'] },
];

const SIDEBAR_STORAGE_KEY = 'tacit_sidebar_collapsed';

function getInitials(email?: string): string {
  if (!email) return 'U';
  const name = email.split('@')[0] || 'U';
  const parts = name.split(/[._-]/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function formatRoleLabel(role: string | null): string {
  if (!role) return 'Member';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { role, activeBusiness, user } = useAuth();
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pendingCount, setPendingCount] = useState<number>(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    if (role !== 'owner') return;
    let active = true;
    approvalApi
      .getPending()
      .then((res) => {
        if (active) setPendingCount((res.records ?? []).length);
      })
      .catch(() => {
        if (active) setPendingCount(0);
      });
    return () => {
      active = false;
    };
  }, [role]);

  const visibleItems = NAV_ITEMS.filter(
    (item) =>
      (!item.ownerOnly || role === 'owner') &&
      (!item.allowedRoles || (role !== null && item.allowedRoles.includes(role)))
  );

  const initials = getInitials(user?.email);

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`sidebar ${isOpen ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}
        aria-label={t('Primary navigation')}
      >
        {/* Top Workspace Branding Card */}
        <div className="sidebar-brand">
          <div className="sidebar-workspace-card">
            <span className="sidebar-logo-badge">
              <Sparkles size={17} />
            </span>
            {!collapsed && (
              <div className="sidebar-workspace-text">
                <span className="sidebar-workspace-title">TACIT</span>
                <span className="sidebar-workspace-sub">
                  {t('Workspace • {{role}} View', { role: t(formatRoleLabel(role)) })}
                </span>
              </div>
            )}
            {!collapsed && <ChevronDown size={14} className="sidebar-workspace-chevron" />}
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
            title={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label={t('Close navigation')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {!collapsed && <div className="sidebar-section-label">{t('Workspace')}</div>}
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const showPendingBadge = item.to === '/approvals' && pendingCount > 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''} ${item.featured ? 'featured' : ''}`
                }
                title={collapsed ? t(item.label) : undefined}
              >
                <span className="sidebar-link-icon">
                  <Icon size={18} />
                </span>
                {!collapsed && <span className="sidebar-link-label">{t(item.label)}</span>}

                {!collapsed && showPendingBadge && (
                  <span className="sidebar-amber-badge">{pendingCount}</span>
                )}

                {!collapsed && item.featured && (
                  <ArrowRight size={14} className="sidebar-featured-arrow" />
                )}

                {collapsed && (
                  <span className="sidebar-tooltip" role="tooltip">
                    {t(item.label)}
                  </span>
                )}

                <span className="sidebar-active-dot" aria-hidden="true" />
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom Account Card */}
        <div className="sidebar-footer">
          <div className="sidebar-account-card">
            <div className="sidebar-avatar">
              <span>{initials}</span>
              {collapsed && <span className="sidebar-online-dot" aria-hidden="true" />}
            </div>
            {!collapsed && (
              <>
                <div className="sidebar-account-info">
                  <div className="sidebar-account-biz">
                    {activeBusiness ? activeBusiness.name : t('No active business')}
                  </div>
                  <div className="sidebar-account-email">
                    {user?.email || t('Authenticated user')}
                  </div>
                  {role && <span className="sidebar-account-role">{t(role)}</span>}
                </div>
                <ChevronRight size={14} className="sidebar-account-arrow" />
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
