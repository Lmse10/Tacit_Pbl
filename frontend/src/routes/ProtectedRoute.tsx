import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { BusinessRole } from '../types';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: BusinessRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { session, role, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="auth-page">
        <div className="card" style={{ textAlign: 'center', minWidth: 260 }}>
          Loading session...
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && role && !allowedRoles.includes(role)) {
    const fallback = role === 'employee' ? '/chatbot' : '/dashboard';
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
