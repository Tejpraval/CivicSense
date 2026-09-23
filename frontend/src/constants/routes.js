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
  AUTHORITY_INCIDENT_DETAIL: (id = ':id') => `/authority/incidents/${id}`
};
