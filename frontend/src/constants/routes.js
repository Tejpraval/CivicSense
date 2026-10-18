/**
 * Route Path Constants for CivicSense Frontend
 */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  REPORTS: '/reports',
  CREATE_REPORT: '/reports/new',
  REPORT_DETAIL: (id = ':id') => `/reports/${id}`,
  // Authority Routes (M4B.5)
  AUTHORITY_INCIDENTS: '/authority/incidents',
  AUTHORITY_INCIDENT_DETAIL: (id = ':id') => `/authority/incidents/${id}`,
  // Field Operations Routes (M4C.7)
  FIELD_TASKS: '/field/tasks',
  FIELD_TASK_DETAIL: (id = ':id') => `/field/tasks/${id}`,
  // Supervisor Verification Routes (M4C.7)
  SUPERVISOR_VERIFICATIONS: '/supervisor/verifications',
  SUPERVISOR_VERIFICATION_DETAIL: (id = ':id') => `/supervisor/verifications/${id}`,
  // Field Worker Onboarding & Administration (Phase B / Phase C)
  REGISTER_WORKER: '/register/worker',
  VERIFY_OTP: '/verify-otp',
  ADMIN_WORKERS: '/admin/workers',
  // Operational Intelligence & Performance (Phase G)
  OPERATIONAL_DASHBOARD: '/operations/dashboard',
  ANALYTICS: '/operations/dashboard'
};

