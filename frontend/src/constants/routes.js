/**
 * Route Path Constants for CivicSense Frontend
 */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  REPORTS: '/reports',
  CREATE_REPORT: '/reports/new',
  REPORT_DETAIL: (id = ':id') => `/reports/${id}`
};
