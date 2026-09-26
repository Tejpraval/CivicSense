import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROUTES } from '../../constants/routes';
import LoadingSpinner from '../common/LoadingSpinner';

export default function ProtectedRoute({ children, allowedRoles = null }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <LoadingSpinner text="Checking authentication session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  // RBAC Role check
  if (allowedRoles && Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const userRole = user?.role || 'citizen';
    if (!allowedRoles.includes(userRole)) {
      if (userRole === 'field_worker') {
        return <Navigate to={ROUTES.FIELD_TASKS} replace />;
      }
      if (userRole === 'supervisor') {
        return <Navigate to={ROUTES.SUPERVISOR_VERIFICATIONS} replace />;
      }
      if (userRole === 'authority' || userRole === 'admin') {
        return <Navigate to={ROUTES.AUTHORITY_INCIDENTS} replace />;
      }
      return <Navigate to={ROUTES.REPORTS} replace />;
    }

  }

  return children;
}
