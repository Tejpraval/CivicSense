/**
 * Operational Analytics & Intelligence Service
 * Handles communication with /api/analytics endpoints.
 * Permitted for supervisor, authority, and admin roles.
 */
import { request, isMockMode } from './apiClient.js';

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

// Mock Data Generator for isolated frontend development/testing
const getMockAnalyticsData = () => {
  const departments = [
    {
      department: 'Roads & Infrastructure',
      totalAssignments: 42,
      activeAssignments: 14,
      awaitingAcceptance: 3,
      inProgress: 9,
      completedAssignments: 26,
      reworkRequired: 2,
      overdueAssignments: 3,
      overdueRate: 21.4,
      pendingVerification: 4,
      verifiedResolutions: 22,
      rejectedBySupervisor: 2,
      closedResolutions: 19,
      reworkCount: 3,
      reworkRate: 12.5,
      avgCompletionHours: 28.4,
      medianCompletionHours: 24.0,
      avgCitizenRating: 4.6,
      citizenRatingsCount: 15,
      activeWorkersCount: 8
    },
    {
      department: 'Water Supply & Drainage',
      totalAssignments: 38,
      activeAssignments: 11,
      awaitingAcceptance: 2,
      inProgress: 8,
      completedAssignments: 25,
      reworkRequired: 1,
      overdueAssignments: 1,
      overdueRate: 9.1,
      pendingVerification: 3,
      verifiedResolutions: 22,
      rejectedBySupervisor: 1,
      closedResolutions: 20,
      reworkCount: 2,
      reworkRate: 8.7,
      avgCompletionHours: 19.2,
      medianCompletionHours: 16.5,
      avgCitizenRating: 4.8,
      citizenRatingsCount: 18,
      activeWorkersCount: 7
    },
    {
      department: 'Solid Waste Management',
      totalAssignments: 29,
      activeAssignments: 6,
      awaitingAcceptance: 1,
      inProgress: 5,
      completedAssignments: 22,
      reworkRequired: 0,
      overdueAssignments: 0,
      overdueRate: 0,
      pendingVerification: 2,
      verifiedResolutions: 20,
      rejectedBySupervisor: 0,
      closedResolutions: 18,
      reworkCount: 1,
      reworkRate: 4.8,
      avgCompletionHours: 12.8,
      medianCompletionHours: 11.0,
      avgCitizenRating: 4.4,
      citizenRatingsCount: 12,
      activeWorkersCount: 6
    },
    {
      department: 'Electrical & Street Lighting',
      totalAssignments: 21,
      activeAssignments: 5,
      awaitingAcceptance: 1,
      inProgress: 4,
      completedAssignments: 15,
      reworkRequired: 0,
      overdueAssignments: 1,
      overdueRate: 20.0,
      pendingVerification: 1,
      verifiedResolutions: 14,
      rejectedBySupervisor: 0,
      closedResolutions: 13,
      reworkCount: 0,
      reworkRate: 0,
      avgCompletionHours: 16.5,
      medianCompletionHours: 14.0,
      avgCitizenRating: 4.7,
      citizenRatingsCount: 10,
      activeWorkersCount: 5
    },
    {
      department: 'Public Health & Sanitation',
      totalAssignments: 18,
      activeAssignments: 4,
      awaitingAcceptance: 0,
      inProgress: 4,
      completedAssignments: 14,
      reworkRequired: 0,
      overdueAssignments: 0,
      overdueRate: 0,
      pendingVerification: 2,
      verifiedResolutions: 12,
      rejectedBySupervisor: 1,
      closedResolutions: 11,
      reworkCount: 1,
      reworkRate: 7.7,
      avgCompletionHours: 22.0,
      medianCompletionHours: 18.0,
      avgCitizenRating: 4.3,
      citizenRatingsCount: 8,
      activeWorkersCount: 4
    },
    {
      department: 'Parks & Recreation',
      totalAssignments: 12,
      activeAssignments: 3,
      awaitingAcceptance: 1,
      inProgress: 2,
      completedAssignments: 9,
      reworkRequired: 0,
      overdueAssignments: 0,
      overdueRate: 0,
      pendingVerification: 1,
      verifiedResolutions: 8,
      rejectedBySupervisor: 0,
      closedResolutions: 7,
      reworkCount: 0,
      reworkRate: 0,
      avgCompletionHours: 34.0,
      medianCompletionHours: 30.0,
      avgCitizenRating: 4.5,
      citizenRatingsCount: 6,
      activeWorkersCount: 3
    },
    {
      department: 'General Civic Works',
      totalAssignments: 9,
      activeAssignments: 2,
      awaitingAcceptance: 0,
      inProgress: 2,
      completedAssignments: 7,
      reworkRequired: 0,
      overdueAssignments: 0,
      overdueRate: 0,
      pendingVerification: 0,
      verifiedResolutions: 7,
      rejectedBySupervisor: 0,
      closedResolutions: 6,
      reworkCount: 0,
      reworkRate: 0,
      avgCompletionHours: 26.5,
      medianCompletionHours: 22.0,
      avgCitizenRating: 4.2,
      citizenRatingsCount: 4,
      activeWorkersCount: 2
    }
  ];

  const workers = [
    {
      _id: 'wrk_01',
      workerId: 'WRK-2026-0001',
      name: 'Ramesh Kumar',
      email: 'ramesh.k@cityworks.gov',
      department: 'Roads & Infrastructure',
      approvalStatus: 'approved',
      isActive: true,
      workload: {
        totalAssigned: 18,
        activeTasks: 5,
        awaitingAcceptance: 1,
        inProgress: 4,
        completedTasks: 13,
        overdueTasks: 1,
        overdueRate: 20.0
      },
      outcomes: {
        pendingVerification: 2,
        verifiedTasks: 11,
        rejectedBySupervisor: 1,
        closedTasks: 10,
        reworkCount: 1,
        reworkRate: 8.3
      },
      qualityAndSpeed: {
        avgCompletionHours: 26.5,
        medianCompletionHours: 22.0,
        avgCitizenRating: 4.8,
        ratingsCount: 9
      },
      activity: {
        lastAssignedAt: new Date(Date.now() - 4 * 3600000).toISOString(),
        lastCompletedAt: new Date(Date.now() - 24 * 3600000).toISOString(),
        joinedAt: '2026-01-15T00:00:00.000Z'
      }
    },
    {
      _id: 'wrk_02',
      workerId: 'WRK-2026-0002',
      name: 'Priya Sharma',
      email: 'priya.s@cityworks.gov',
      department: 'Water Supply & Drainage',
      approvalStatus: 'approved',
      isActive: true,
      workload: {
        totalAssigned: 16,
        activeTasks: 4,
        awaitingAcceptance: 1,
        inProgress: 3,
        completedTasks: 12,
        overdueTasks: 0,
        overdueRate: 0
      },
      outcomes: {
        pendingVerification: 1,
        verifiedTasks: 11,
        rejectedBySupervisor: 0,
        closedTasks: 10,
        reworkCount: 0,
        reworkRate: 0
      },
      qualityAndSpeed: {
        avgCompletionHours: 18.2,
        medianCompletionHours: 15.0,
        avgCitizenRating: 4.9,
        ratingsCount: 10
      },
      activity: {
        lastAssignedAt: new Date(Date.now() - 6 * 3600000).toISOString(),
        lastCompletedAt: new Date(Date.now() - 18 * 3600000).toISOString(),
        joinedAt: '2026-01-18T00:00:00.000Z'
      }
    },
    {
      _id: 'wrk_03',
      workerId: 'WRK-2026-0003',
      name: 'Anil Desai',
      email: 'anil.d@cityworks.gov',
      department: 'Solid Waste Management',
      approvalStatus: 'approved',
      isActive: true,
      workload: {
        totalAssigned: 14,
        activeTasks: 3,
        awaitingAcceptance: 0,
        inProgress: 3,
        completedTasks: 11,
        overdueTasks: 0,
        overdueRate: 0
      },
      outcomes: {
        pendingVerification: 1,
        verifiedTasks: 10,
        rejectedBySupervisor: 0,
        closedTasks: 9,
        reworkCount: 1,
        reworkRate: 9.1
      },
      qualityAndSpeed: {
        avgCompletionHours: 14.1,
        medianCompletionHours: 12.0,
        avgCitizenRating: 4.5,
        ratingsCount: 7
      },
      activity: {
        lastAssignedAt: new Date(Date.now() - 12 * 3600000).toISOString(),
        lastCompletedAt: new Date(Date.now() - 36 * 3600000).toISOString(),
        joinedAt: '2026-02-01T00:00:00.000Z'
      }
    },
    {
      _id: 'wrk_04',
      workerId: 'WRK-2026-0004',
      name: 'Sunita Patil',
      email: 'sunita.p@cityworks.gov',
      department: 'Electrical & Street Lighting',
      approvalStatus: 'approved',
      isActive: true,
      workload: {
        totalAssigned: 11,
        activeTasks: 2,
        awaitingAcceptance: 0,
        inProgress: 2,
        completedTasks: 9,
        overdueTasks: 1,
        overdueRate: 50.0
      },
      outcomes: {
        pendingVerification: 1,
        verifiedTasks: 8,
        rejectedBySupervisor: 0,
        closedTasks: 7,
        reworkCount: 0,
        reworkRate: 0
      },
      qualityAndSpeed: {
        avgCompletionHours: 17.8,
        medianCompletionHours: 15.5,
        avgCitizenRating: 4.7,
        ratingsCount: 6
      },
      activity: {
        lastAssignedAt: new Date(Date.now() - 20 * 3600000).toISOString(),
        lastCompletedAt: new Date(Date.now() - 48 * 3600000).toISOString(),
        joinedAt: '2026-02-10T00:00:00.000Z'
      }
    }
  ];

  // Generate 14-day timeline
  const timeline = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 3600000);
    const dateStr = d.toISOString().slice(0, 10);
    timeline.push({
      date: dateStr,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      dispatched: 8 + (i % 5),
      completed: 6 + ((i + 1) % 4),
      verified: 5 + ((i + 2) % 4),
      closed: 5 + ((i + 3) % 3),
      rework: i % 4 === 0 ? 1 : 0
    });
  }

  return {
    overview: {
      period: { range: '30d', startDate: null, endDate: null, dateField: 'createdAt' },
      scope: { department: 'All Departments', userRole: 'supervisor' },
      workload: {
        totalAssignments: 169,
        activeAssignments: 45,
        awaitingAcceptance: 8,
        inProgress: 35,
        reworkRequired: 2,
        completedAssignments: 118,
        cancelledAssignments: 6,
        overdueActive: 5,
        overdueRate: 11.1
      },
      verificationAndClosure: {
        totalResolutions: 118,
        awaitingVerification: 13,
        verifiedResolutions: 101,
        rejectedBySupervisor: 4,
        closedResolutions: 94,
        citizenConfirmed: 94,
        citizenDisputed: 3,
        citizenReopened: 2,
        reworkCount: 7,
        reworkRate: 6.7
      },
      efficiency: {
        avgCompletionHours: 23.4,
        medianCompletionHours: 19.5,
        avgVerificationHours: 7.2,
        avgCitizenRating: 4.65,
        citizenRatingsCount: 73
      },
      civicVolume: {
        totalReports: 245,
        totalIncidents: 154,
        incidentsByStatus: { open: 22, in_progress: 38, resolved: 88, rejected: 6 }
      },
      departmentBacklog: departments.map((d) => ({
        _id: d.department,
        total: d.totalAssignments,
        active: d.activeAssignments,
        completed: d.completedAssignments,
        overdue: d.overdueAssignments
      }))
    },
    departments,
    workers,
    timeline
  };
};

/**
 * Builds standard URL query string from parameters
 */
const buildQueryString = (params = {}) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '') {
      q.append(key, val);
    }
  });
  const str = q.toString();
  return str ? `?${str}` : '';
};

export const analyticsService = {
  /**
   * Operational Overview Metrics
   * Contract: GET /api/analytics/overview
   */
  async getOperationalOverview(params = {}) {
    if (isMockMode()) {
      await delay(200);
      return {
        success: true,
        data: getMockAnalyticsData().overview
      };
    }
    const endpoint = `/analytics/overview${buildQueryString(params)}`;
    return await request(endpoint, { method: 'GET' });
  },

  /**
   * Department Performance & Backlog
   * Contract: GET /api/analytics/departments
   */
  async getDepartmentPerformance(params = {}) {
    if (isMockMode()) {
      await delay(200);
      const mock = getMockAnalyticsData();
      return {
        success: true,
        data: {
          period: { range: params.range || '30d' },
          scope: { department: params.department || 'All Departments' },
          totalDepartments: mock.departments.length,
          departments: mock.departments
        }
      };
    }
    const endpoint = `/analytics/departments${buildQueryString(params)}`;
    return await request(endpoint, { method: 'GET' });
  },

  /**
   * Field Worker Performance & Workload
   * Contract: GET /api/analytics/workers
   */
  async getWorkerPerformance(params = {}) {
    if (isMockMode()) {
      await delay(200);
      const mock = getMockAnalyticsData();
      let filtered = mock.workers;
      if (params.search) {
        const s = params.search.toLowerCase();
        filtered = filtered.filter(
          (w) => w.name.toLowerCase().includes(s) || w.workerId.toLowerCase().includes(s)
        );
      }
      if (params.department && params.department !== 'all') {
        filtered = filtered.filter((w) => w.department === params.department);
      }
      return {
        success: true,
        data: {
          period: { range: params.range || '30d' },
          scope: { department: params.department || 'All Departments' },
          pagination: {
            total: filtered.length,
            page: parseInt(params.page, 10) || 1,
            limit: parseInt(params.limit, 10) || 20,
            pages: 1
          },
          workers: filtered
        }
      };
    }
    const endpoint = `/analytics/workers${buildQueryString(params)}`;
    return await request(endpoint, { method: 'GET' });
  },

  /**
   * Time-Series Trends
   * Contract: GET /api/analytics/trends
   */
  async getTimeSeriesTrends(params = {}) {
    if (isMockMode()) {
      await delay(200);
      const mock = getMockAnalyticsData();
      return {
        success: true,
        data: {
          period: {
            range: params.range || '30d',
            interval: params.interval || 'day'
          },
          scope: { department: params.department || 'All Departments' },
          totalDataPoints: mock.timeline.length,
          timeline: mock.timeline
        }
      };
    }
    const endpoint = `/analytics/trends${buildQueryString(params)}`;
    return await request(endpoint, { method: 'GET' });
  },

  /**
   * City-Level Intelligence & Spatial Hotspots (Phase F)
   * Contract: GET /api/analytics/city-intelligence
   */
  async getCityLevelIntelligence(params = {}) {
    if (isMockMode()) {
      await delay(250);
      return {
        success: true,
        data: {
          period: { range: params.range || '30d', startDate: null, endDate: null },
          scope: { department: params.department || 'All Departments', userRole: 'supervisor' },
          spatialHotspots: {
            totalGeolocatedIncidents: 42,
            unmappedIncidentsCount: 3,
            hotspotClusters: [
              {
                gridKey: '12.97,77.59',
                approxCoordinates: { latitude: 12.97, longitude: 77.59 },
                primaryAddress: 'MG Road Metro Junction, Central Ward',
                incidentCount: 8,
                categories: { pothole: 5, street_light: 3 },
                isRecurringHotspot: true,
                incidents: [
                  { referenceId: 'INC-2026-0012', title: 'Deep Pothole at junction', category: 'pothole', status: 'in_progress', createdAt: new Date().toISOString() },
                  { referenceId: 'INC-2026-0015', title: 'Non-functional street lamp', category: 'street_light', status: 'open', createdAt: new Date().toISOString() }
                ]
              },
              {
                gridKey: '12.93,77.62',
                approxCoordinates: { latitude: 12.93, longitude: 77.62 },
                primaryAddress: 'Koramangala 4th Block Main Road',
                incidentCount: 5,
                categories: { drainage: 3, garbage: 2 },
                isRecurringHotspot: true,
                incidents: [
                  { referenceId: 'INC-2026-0021', title: 'Drainage overflow after rain', category: 'drainage', status: 'resolved', createdAt: new Date().toISOString() }
                ]
              }
            ]
          },
          chronicDefects: {
            totalChronicCases: 2,
            cases: [
              {
                resolutionId: 'res_mock_01',
                assignmentRef: 'WO-2026-0044',
                department: 'Roads & Infrastructure',
                currentCycle: 2,
                verificationStatus: 'rejected_by_supervisor',
                closureStatus: 'open',
                citizenStatus: 'pending',
                summary: 'Asphalt patching failed compaction verification; returned for rework.'
              },
              {
                resolutionId: 'res_mock_02',
                assignmentRef: 'WO-2026-0051',
                department: 'Water Supply & Drainage',
                currentCycle: 2,
                verificationStatus: 'verified',
                closureStatus: 'open',
                citizenStatus: 'reopened',
                summary: 'Citizen reopened ticket: water leak recurring after initial pipe joint seal.'
              }
            ]
          },
          workerFairnessAnalysis: {
            totalEvaluatedWorkers: 4,
            workers: [
              {
                _id: 'wrk_01',
                workerId: 'WRK-2026-0001',
                name: 'Ramesh Kumar',
                department: 'Roads & Infrastructure',
                verifiedTasks: 11,
                reworkRate: 8.3,
                reworkCount: 1,
                avgCompletionHours: 26.5,
                avgCitizenRating: 4.8,
                confidenceLevel: 'reliable_sample',
                sampleExplanation: 'Robust sample size (10+ verified tasks)'
              },
              {
                _id: 'wrk_02',
                workerId: 'WRK-2026-0002',
                name: 'Priya Sharma',
                department: 'Water Supply & Drainage',
                verifiedTasks: 11,
                reworkRate: 0,
                reworkCount: 0,
                avgCompletionHours: 18.2,
                avgCitizenRating: 4.9,
                confidenceLevel: 'reliable_sample',
                sampleExplanation: 'Robust sample size (10+ verified tasks)'
              },
              {
                _id: 'wrk_03',
                workerId: 'WRK-2026-0003',
                name: 'Anil Desai',
                department: 'Solid Waste Management',
                verifiedTasks: 10,
                reworkRate: 9.1,
                reworkCount: 1,
                avgCompletionHours: 14.1,
                avgCitizenRating: 4.5,
                confidenceLevel: 'reliable_sample',
                sampleExplanation: 'Robust sample size (10+ verified tasks)'
              },
              {
                _id: 'wrk_04',
                workerId: 'WRK-2026-0004',
                name: 'Sunita Patil',
                department: 'Electrical & Street Lighting',
                verifiedTasks: 2,
                reworkRate: 0,
                reworkCount: 0,
                avgCompletionHours: 17.8,
                avgCitizenRating: 4.7,
                confidenceLevel: 'insufficient_sample',
                sampleExplanation: 'Sample size too small (<3 verified tasks) for comparative ranking'
              }
            ]
          },
          methodology: {
            spatialClustering: 'Grid-based spatial binning (~1.1km latitude/longitude resolution). Requires valid, verified GPS coordinates.',
            reworkDefinition: 'Cases where currentCycle > 1, submission history exists, supervisor rejected, or citizen disputed/reopened.',
            fairnessPolicy: 'Workers with fewer than 3 verified tasks are marked "insufficient_sample" to prevent misleading performance rankings.'
          }
        }
      };
    }
    const endpoint = `/analytics/city-intelligence${buildQueryString(params)}`;
    return await request(endpoint, { method: 'GET' });
  }
};
