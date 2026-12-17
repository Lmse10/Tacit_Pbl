import {
  BookOpen,
  Building2,
  CheckSquare,
  FilePlus2,
  LayoutDashboard,
  MessageSquare,
  Sparkles,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  ownerOnly?: boolean;
  allowedRoles?: ('owner' | 'successor' | 'employee' | 'admin')[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, allowedRoles: ['owner', 'successor'] },
  { to: '/knowledge', label: 'Knowledge Base', icon: BookOpen, allowedRoles: ['owner', 'successor'] },
  { to: '/submit', label: 'Submit Knowledge', icon: FilePlus2, allowedRoles: ['owner', 'successor'] },
  { to: '/approvals', label: 'Approval Queue', icon: CheckSquare, ownerOnly: true },
  { to: '/entities', label: 'Entities', icon: Building2, allowedRoles: ['owner', 'successor', 'employee'] },
  { to: '/chatbot', label: 'AI Chatbot', icon: MessageSquare, allowedRoles: ['owner', 'successor', 'employee'] },
];

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { role, activeBusiness } = useAuth();

  const visibleItems = NAV_ITEMS.filter(
    (item) =>
      (!item.ownerOnly || role === 'owner') &&
      (!item.allowedRoles || (role !== null && item.allowedRoles.includes(role)))
  );

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${isOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <span className="sidebar-logo-badge">
              <Sparkles size={18} />
            </span>
            <span>TACIT</span>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Workspace</div>
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''}`
                }
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div>{activeBusiness ? activeBusiness.name : 'No active business'}</div>
          {activeBusiness?.business_type && (
            <div style={{ marginTop: 2, opacity: 0.8 }}>
              {activeBusiness.business_type}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
