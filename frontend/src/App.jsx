import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/routes/ProtectedRoute';
import PublicRoute from './components/routes/PublicRoute';

import Login from './pages/Login';
import Register from './pages/Register';
import MyReports from './pages/MyReports';
import CreateReport from './pages/CreateReport';
import ReportDetail from './pages/ReportDetail';
import IncidentList from './pages/authority/IncidentList';
import IncidentDetail from './pages/authority/IncidentDetail';

import { ROUTES } from './constants/routes';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Routes>
            {/* Public Routes (Redirect to /reports if already authenticated) */}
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

            {/* Protected Citizen Routes (Redirect to /login if unauthenticated) */}
            <Route
              path={ROUTES.REPORTS}
              element={
                <ProtectedRoute>
                  <MyReports />
                </ProtectedRoute>
              }
            />
            <Route
              path={ROUTES.CREATE_REPORT}
              element={
                <ProtectedRoute>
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
                <ProtectedRoute>
                  <ReportDetail />
                </ProtectedRoute>
              }
            />

            {/* Protected Authority Routes (Restricted to authority and admin) */}
            <Route
              path={ROUTES.AUTHORITY_INCIDENTS}
              element={
                <ProtectedRoute allowedRoles={['authority', 'admin']}>
                  <IncidentList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/authority/incidents/:id"
              element={
                <ProtectedRoute allowedRoles={['authority', 'admin']}>
                  <IncidentDetail />
                </ProtectedRoute>
              }
            />

            {/* Default & Fallback Redirects */}
            <Route path={ROUTES.HOME} element={<Navigate to={ROUTES.REPORTS} replace />} />
            <Route path="*" element={<Navigate to={ROUTES.REPORTS} replace />} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  );
}
