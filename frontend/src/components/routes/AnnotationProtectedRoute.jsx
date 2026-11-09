import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { ROUTES } from '../../constants/routes';

export default function AnnotationProtectedRoute({ children, requiredRole = null }) {
  const { annotator, isAuthenticated, loading } = useAnnotationAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh', fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ color: '#64748b' }}>Verifying research annotation session credentials...</p>
      </div>
    );
  }

  if (!isAuthenticated || !annotator) {
    return <Navigate to={ROUTES.ANNOTATION_LOGIN} state={{ from: location }} replace />;
  }

  if (requiredRole) {
    if (requiredRole === 'adjudicator' && annotator.role !== 'adjudicator') {
      return <Navigate to={ROUTES.ANNOTATION_DASHBOARD} replace />;
    }
    if ((requiredRole === 'rater' || requiredRole === 'annotator') && annotator.role !== 'annotator') {
      return <Navigate to={ROUTES.ANNOTATION_ADJUDICATION} replace />;
    }
  }

  return children;
}
