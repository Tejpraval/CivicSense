import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { AnnotationAuthProvider } from './context/AnnotationAuthContext';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/routes/ProtectedRoute';
import PublicRoute from './components/routes/PublicRoute';
import AnnotationProtectedRoute from './components/routes/AnnotationProtectedRoute';

import Login from './pages/Login';
import Register from './pages/Register';
import MyReports from './pages/MyReports';
import CreateReport from './pages/CreateReport';
import ReportDetail from './pages/ReportDetail';
import IncidentList from './pages/authority/IncidentList';
import IncidentDetail from './pages/authority/IncidentDetail';
import FieldTaskList from './pages/field/FieldTaskList';
import FieldTaskDetail from './pages/field/FieldTaskDetail';
import SupervisorVerificationQueue from './pages/supervisor/SupervisorVerificationQueue';
import SupervisorVerificationDetail from './pages/supervisor/SupervisorVerificationDetail';
import RegisterWorker from './pages/RegisterWorker';
import VerifyOtp from './pages/VerifyOtp';
import WorkerApprovalQueue from './pages/admin/WorkerApprovalQueue';
import OperationalDashboard from './pages/operations/OperationalDashboard';

// CivicEval-III Phase 7.3 Human Annotation Subsystem Pages
import AnnotationLogin from './pages/annotation/AnnotationLogin';
import AnnotationDashboard from './pages/annotation/AnnotationDashboard';
import AnnotationCaseReview from './pages/annotation/AnnotationCaseReview';
import AnnotationAdjudicationDashboard from './pages/annotation/AnnotationAdjudicationDashboard';
import AnnotationAdjudicationReview from './pages/annotation/AnnotationAdjudicationReview';
import AnnotationAuditLog from './pages/annotation/AnnotationAuditLog';

import { ROUTES } from './constants/routes';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NotificationProvider>
          <AnnotationAuthProvider>
            <Layout>
              <Routes>
                {/* Public Routes (Redirect to role default if already authenticated) */}
                <Route
                  path={ROUTES.LOGIN}
                  element={
                    <PublicRoute>
                      <Login />
                    </PublicRoute>
                  }
                />
                <Route
                  path={ROUTES.REGISTER}
                  element={
                    <PublicRoute>
                      <Register />
                    </PublicRoute>
                  }
                />
                <Route
                  path={ROUTES.REGISTER_WORKER}
                  element={
                    <PublicRoute>
                      <RegisterWorker />
                    </PublicRoute>
                  }
                />
                <Route
                  path={ROUTES.VERIFY_OTP}
                  element={<VerifyOtp />}
                />

                {/* Protected Citizen Routes */}
                <Route
                  path={ROUTES.REPORTS}
                  element={
                    <ProtectedRoute allowedRoles={['citizen', 'authority', 'admin']}>
                      <MyReports />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path={ROUTES.CREATE_REPORT}
                  element={
                    <ProtectedRoute allowedRoles={['citizen']}>
                      <CreateReport />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/reports/create"
                  element={<Navigate to={ROUTES.CREATE_REPORT} replace />}
                />
                <Route
                  path="/reports/:id"
                  element={
                    <ProtectedRoute allowedRoles={['citizen', 'authority', 'admin', 'supervisor']}>
                      <ReportDetail />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Authority Routes (Restricted to supervisor, authority and admin) */}
                <Route
                  path={ROUTES.AUTHORITY_INCIDENTS}
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <IncidentList />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/authority/incidents/:id"
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <IncidentDetail />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Field Worker Routes (M4C.7) */}
                <Route
                  path={ROUTES.FIELD_TASKS}
                  element={
                    <ProtectedRoute allowedRoles={['field_worker']}>
                      <FieldTaskList />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/field/tasks/:id"
                  element={
                    <ProtectedRoute allowedRoles={['field_worker', 'supervisor', 'authority', 'admin']}>
                      <FieldTaskDetail />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Supervisor Verification Routes (M4C.7) */}
                <Route
                  path={ROUTES.SUPERVISOR_VERIFICATIONS}
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <SupervisorVerificationQueue />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/supervisor/verifications/:id"
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <SupervisorVerificationDetail />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Worker Applications Queue (Supervisor, Authority, Admin) */}
                <Route
                  path={ROUTES.ADMIN_WORKERS}
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <WorkerApprovalQueue />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Operational Intelligence & Dashboard (Phase G) */}
                <Route
                  path={ROUTES.OPERATIONAL_DASHBOARD}
                  element={
                    <ProtectedRoute allowedRoles={['supervisor', 'authority', 'admin']}>
                      <OperationalDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/analytics"
                  element={<Navigate to={ROUTES.OPERATIONAL_DASHBOARD} replace />}
                />

                {/* CivicEval-III Phase 7.3 Human Annotation Subsystem */}
                <Route path={ROUTES.ANNOTATION_LOGIN} element={<AnnotationLogin />} />
                <Route
                  path={ROUTES.ANNOTATION_DASHBOARD}
                  element={
                    <AnnotationProtectedRoute requiredRole="annotator">
                      <AnnotationDashboard />
                    </AnnotationProtectedRoute>
                  }
                />
                <Route
                  path="/annotation/cases/:caseId"
                  element={
                    <AnnotationProtectedRoute requiredRole="annotator">
                      <AnnotationCaseReview />
                    </AnnotationProtectedRoute>
                  }
                />
                <Route
                  path={ROUTES.ANNOTATION_ADJUDICATION}
                  element={
                    <AnnotationProtectedRoute requiredRole="adjudicator">
                      <AnnotationAdjudicationDashboard />
                    </AnnotationProtectedRoute>
                  }
                />
                <Route
                  path="/annotation/adjudication/:caseId"
                  element={
                    <AnnotationProtectedRoute requiredRole="adjudicator">
                      <AnnotationAdjudicationReview />
                    </AnnotationProtectedRoute>
                  }
                />
                <Route
                  path={ROUTES.ANNOTATION_AUDIT}
                  element={
                    <AnnotationProtectedRoute>
                      <AnnotationAuditLog />
                    </AnnotationProtectedRoute>
                  }
                />

                {/* Default & Fallback Redirects */}
                <Route path={ROUTES.HOME} element={<Navigate to={ROUTES.REPORTS} replace />} />
                <Route path="*" element={<Navigate to={ROUTES.REPORTS} replace />} />
              </Routes>
            </Layout>
          </AnnotationAuthProvider>
        </NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
