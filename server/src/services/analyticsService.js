const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const Incident = require('../models/Incident');
const Report = require('../models/Report');
const User = require('../models/User');

const STANDARD_DEPARTMENTS = [
  'Roads & Infrastructure',
  'Water Supply & Drainage',
  'Solid Waste Management',
  'Public Health & Sanitation',
  'Electrical & Street Lighting',
  'Parks & Recreation',
  'General Civic Works'
];

/**
 * Validates and normalizes date ranges with presets.
 * Returns { start: Date|null, end: Date|null, range: string, dateField: string }
 */
const parseDateFilter = (query = {}) => {
  const { startDate, endDate, range = '30d', dateField = 'createdAt' } = query;
  let start = null;
  let end = null;
  const now = new Date();

  // Validate allowed dateField for cohort filtering
  const allowedDateFields = ['createdAt', 'completedAt', 'verifiedAt'];
  const sanitizedDateField = allowedDateFields.includes(dateField) ? dateField : 'createdAt';

  if (range && range !== 'custom') {
    switch (range) {
      case '7d':
        start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        end = now;
        break;
      case '30d':
        start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        end = now;
        break;
      case '90d':
        start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        end = now;
        break;
      case 'year':
        start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        end = now;
        break;
      case 'all':
        start = null;
        end = null;
        break;
      default:
        // Default to 30d if unrecognized preset
        start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        end = now;
        break;
    }
  }

  if (startDate) {
    const s = new Date(startDate);
    if (isNaN(s.getTime())) {
      const err = new Error('Invalid startDate format. Please provide a valid ISO date string (YYYY-MM-DD)');
      err.statusCode = 400;
      throw err;
    }
    start = s;
  }

  if (endDate) {
    const e = new Date(endDate);
    if (isNaN(e.getTime())) {
      const err = new Error('Invalid endDate format. Please provide a valid ISO date string (YYYY-MM-DD)');
      err.statusCode = 400;
      throw err;
    }
    if (endDate.length <= 10) {
      e.setUTCHours(23, 59, 59, 999);
    }
    end = e;
  }

  if (start && end && start > end) {
    const err = new Error('startDate must be before or equal to endDate');
    err.statusCode = 400;
    throw err;
  }

  return {
    start,
    end,
    range: start && end ? 'custom' : range,
    dateField: sanitizedDateField
  };
};

/**
 * Resolves department boundary based on authenticated user role.
 * Admins have cross-department citywide authority.
 * Supervisors and Authorities are strictly scoped to their assigned municipal department.
 */
const resolveDepartmentScope = (user, requestedDept) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (user.role === 'citizen' || user.role === 'field_worker') {
    const err = new Error('Access denied. Privileged operational intelligence requires supervisory or administrative authority.');
    err.statusCode = 403;
    throw err;
  }

  // If user is an authority or supervisor, require an assigned municipal department
  if (['authority', 'supervisor'].includes(user.role)) {
    const userDept = (user.department || '').trim();
    if (!userDept) {
      const err = new Error('Access denied. Department-scoped operational roles require an assigned municipal department.');
      err.statusCode = 403;
      throw err;
    }
    // Correctly provisioned supervisor/authority is strictly scoped to their assigned department.
    // Client-provided query parameters or context MUST NOT grant or override scope.
    return userDept;
  }

  // Admin: Explicitly authorized for cross-department citywide oversight
  if (user.role === 'admin') {
    if (requestedDept && typeof requestedDept === 'string' && requestedDept.trim() && requestedDept.trim() !== 'all') {
      return requestedDept.trim();
    }
    return null;
  }

  // Any other role fails closed
  const err = new Error('Access denied. Your account role is not authorized to access operational intelligence.');
  err.statusCode = 403;
  throw err;
};

/**
 * Helper to calculate median from an array of numbers.
 */
const calculateMedian = (numbers = []) => {
  if (!numbers || numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1));
  }
  return Number(sorted[mid].toFixed(1));
};

/**
 * 1. Operational Overview
 * Summarizes operational volume, active backlog, completion, verification, citizen closure, and durations.
 */
const getOperationalOverview = async (query = {}, user) => {
  const scopedDept = resolveDepartmentScope(user, query.department);
  const { start, end, range, dateField } = parseDateFilter(query);

  // Assignment match query
  const assignmentMatch = {};
  if (scopedDept) {
    assignmentMatch.department = scopedDept;
  }
  if (start || end) {
    assignmentMatch[dateField] = {};
    if (start) assignmentMatch[dateField].$gte = start;
    if (end) assignmentMatch[dateField].$lte = end;
  }

  // Incident match query
  const incidentMatch = {};
  if (scopedDept) {
    incidentMatch.assignedDepartment = scopedDept;
  }
  if (start || end) {
    incidentMatch.createdAt = {};
    if (start) incidentMatch.createdAt.$gte = start;
    if (end) incidentMatch.createdAt.$lte = end;
  }

  // Report match query (global volume in time period)
  const reportMatch = {};
  if (start || end) {
    reportMatch.createdAt = {};
    if (start) reportMatch.createdAt.$gte = start;
    if (end) reportMatch.createdAt.$lte = end;
  }

  const now = new Date();

  // Aggregate Assignments
  const assignmentFacet = await Assignment.aggregate([
    { $match: assignmentMatch },
    {
      $facet: {
        totalAssignments: [{ $count: 'count' }],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        overdueActive: [
          {
            $match: {
              status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
              dueDate: { $ne: null, $lt: now }
            }
          },
          { $count: 'count' }
        ],
        completionDurations: [
          {
            $match: {
              status: 'work_completed',
              completedAt: { $ne: null },
              createdAt: { $ne: null }
            }
          },
          {
            $project: {
              durationHours: {
                $divide: [{ $subtract: ['$completedAt', '$createdAt'] }, 1000 * 60 * 60]
              }
            }
          },
          { $match: { durationHours: { $gte: 0 } } },
          {
            $group: {
              _id: null,
              avgHours: { $avg: '$durationHours' },
              durations: { $push: '$durationHours' },
              count: { $sum: 1 }
            }
          }
        ],
        departmentBacklog: [
          {
            $group: {
              _id: { $ifNull: ['$department', 'Unassigned'] },
              total: { $sum: 1 },
              active: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
                    1,
                    0
                  ]
                }
              },
              completed: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'work_completed'] }, 1, 0]
                }
              },
              overdue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
                        { $ne: ['$dueDate', null] },
                        { $lt: ['$dueDate', now] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              }
            }
          },
          { $sort: { active: -1, total: -1 } }
        ]
      }
    }
  ]);

  // Aggregate Resolutions matching cohort
  const resolutionPipeline = [];
  if (start || end) {
    const resDateMatch = {};
    if (start) resDateMatch.$gte = start;
    if (end) resDateMatch.$lte = end;
    resolutionPipeline.push({ $match: { createdAt: resDateMatch } });
  }

  // Join Assignment to apply department scoping if needed
  resolutionPipeline.push(
    {
      $lookup: {
        from: 'assignments',
        localField: 'assignmentId',
        foreignField: '_id',
        as: 'assignment'
      }
    },
    { $unwind: { path: '$assignment', preserveNullAndEmptyArrays: true } }
  );

  if (scopedDept) {
    resolutionPipeline.push({
      $match: {
        'assignment.department': scopedDept
      }
    });
  }

  resolutionPipeline.push({
    $facet: {
      totalResolutions: [{ $count: 'count' }],
      byVerificationStatus: [
        { $group: { _id: '$verificationStatus', count: { $sum: 1 } } }
      ],
      byClosureStatus: [
        { $group: { _id: '$closureStatus', count: { $sum: 1 } } }
      ],
      byCitizenFeedbackStatus: [
        { $group: { _id: '$citizenFeedback.status', count: { $sum: 1 } } }
      ],
      reworkCases: [
        {
          $match: {
            $or: [
              { currentCycle: { $gt: 1 } },
              { 'submissionHistory.0': { $exists: true } },
              { verificationStatus: 'rejected_by_supervisor' }
            ]
          }
        },
        { $count: 'count' }
      ],
      ratings: [
        {
          $match: {
            'citizenFeedback.feedbackRating': { $ne: null, $gte: 1, $lte: 5 }
          }
        },
        {
          $group: {
            _id: null,
            avgRating: { $avg: '$citizenFeedback.feedbackRating' },
            ratingsCount: { $sum: 1 }
          }
        }
      ],
      verificationDurations: [
        {
          $match: {
            verificationStatus: 'verified',
            verifiedAt: { $ne: null },
            createdAt: { $ne: null }
          }
        },
        {
          $project: {
            durationHours: {
              $divide: [{ $subtract: ['$verifiedAt', '$createdAt'] }, 1000 * 60 * 60]
            }
          }
        },
        { $match: { durationHours: { $gte: 0 } } },
        {
          $group: {
            _id: null,
            avgHours: { $avg: '$durationHours' },
            count: { $sum: 1 }
          }
        }
      ]
    }
  });

  const [resFacets, incidentCounts, reportCount] = await Promise.all([
    Resolution.aggregate(resolutionPipeline),
    Incident.aggregate([
      { $match: incidentMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Report.countDocuments(reportMatch)
  ]);

  // Extract Assignment Facets
  const aFacet = assignmentFacet[0] || {};
  const totalAssignments = aFacet.totalAssignments?.[0]?.count || 0;
  const statusMap = (aFacet.byStatus || []).reduce((acc, curr) => {
    acc[curr._id] = curr.count;
    return acc;
  }, {});

  const activeAssignments =
    (statusMap.assigned || 0) +
    (statusMap.accepted || 0) +
    (statusMap.in_progress || 0) +
    (statusMap.rework_required || 0);

  const awaitingAcceptance = statusMap.assigned || 0;
  const inProgress = (statusMap.accepted || 0) + (statusMap.in_progress || 0);
  const reworkRequired = statusMap.rework_required || 0;
  const completedAssignments = statusMap.work_completed || 0;
  const cancelledAssignments = statusMap.cancelled || 0;
  const overdueActive = aFacet.overdueActive?.[0]?.count || 0;

  const durationData = aFacet.completionDurations?.[0] || null;
  const avgCompletionHours = durationData?.avgHours != null ? Number(durationData.avgHours.toFixed(1)) : null;
  const medianCompletionHours = durationData ? calculateMedian(durationData.durations) : null;

  // Extract Resolution Facets
  const rFacet = resFacets[0] || {};
  const totalResolutions = rFacet.totalResolutions?.[0]?.count || 0;
  const verificationMap = (rFacet.byVerificationStatus || []).reduce((acc, curr) => {
    acc[curr._id] = curr.count;
    return acc;
  }, {});
  const closureMap = (rFacet.byClosureStatus || []).reduce((acc, curr) => {
    acc[curr._id] = curr.count;
    return acc;
  }, {});
  const citizenFeedbackMap = (rFacet.byCitizenFeedbackStatus || []).reduce((acc, curr) => {
    acc[curr._id] = curr.count;
    return acc;
  }, {});

  const awaitingVerification = verificationMap.pending_supervisor || 0;
  const verifiedResolutions = verificationMap.verified || 0;
  const rejectedBySupervisor = verificationMap.rejected_by_supervisor || 0;
  const closedResolutions = closureMap.closed || 0;
  const citizenConfirmed = citizenFeedbackMap.confirmed || 0;
  const citizenDisputed = citizenFeedbackMap.disputed || 0;
  const citizenReopened = citizenFeedbackMap.reopened || 0;

  const reworkCount = rFacet.reworkCases?.[0]?.count || 0;
  // Calculate rework rate against evaluated resolutions
  const evaluatedCount = verifiedResolutions + rejectedBySupervisor;
  const reworkRate = evaluatedCount > 0
    ? Number(((reworkCount / evaluatedCount) * 100).toFixed(1))
    : 0;

  const avgVerificationHours = rFacet.verificationDurations?.[0]?.avgHours != null
    ? Number(rFacet.verificationDurations[0].avgHours.toFixed(1))
    : null;

  const avgCitizenRating = rFacet.ratings?.[0]?.avgRating != null
    ? Number(rFacet.ratings[0].avgRating.toFixed(2))
    : null;
  const citizenRatingsCount = rFacet.ratings?.[0]?.ratingsCount || 0;

  // Incident counts
  const totalIncidents = incidentCounts.reduce((acc, curr) => acc + curr.count, 0);
  const incidentStatusMap = incidentCounts.reduce((acc, curr) => {
    acc[curr._id] = curr.count;
    return acc;
  }, {});

  return {
    period: {
      range,
      startDate: start ? start.toISOString() : null,
      endDate: end ? end.toISOString() : null,
      dateField
    },
    scope: {
      department: scopedDept || 'All Departments',
      userRole: user.role
    },
    workload: {
      totalAssignments,
      activeAssignments,
      awaitingAcceptance,
      inProgress,
      reworkRequired,
      completedAssignments,
      cancelledAssignments,
      overdueActive,
      overdueRate: activeAssignments > 0 ? Number(((overdueActive / activeAssignments) * 100).toFixed(1)) : 0
    },
    verificationAndClosure: {
      totalResolutions,
      awaitingVerification,
      verifiedResolutions,
      rejectedBySupervisor,
      closedResolutions,
      citizenConfirmed,
      citizenDisputed,
      citizenReopened,
      reworkCount,
      reworkRate
    },
    efficiency: {
      avgCompletionHours,
      medianCompletionHours,
      avgVerificationHours,
      avgCitizenRating,
      citizenRatingsCount
    },
    civicVolume: {
      totalReports: reportCount,
      totalIncidents,
      incidentsByStatus: incidentStatusMap
    },
    departmentBacklog: aFacet.departmentBacklog || [],
    lastUpdated: new Date().toISOString(),
    dataQuality: {
      isReliable: true,
      sampleSize: totalAssignments,
      hasSufficientData: totalAssignments >= 3
    }
  };
};

/**
 * 2. Department Performance & Backlog
 * Calculates per-department workload, completion velocity, rework rate, and citizen ratings.
 */
const getDepartmentPerformance = async (query = {}, user) => {
  const scopedDept = resolveDepartmentScope(user, query.department);
  const { start, end, range, dateField } = parseDateFilter(query);

  const assignmentMatch = {};
  if (scopedDept) {
    assignmentMatch.department = scopedDept;
  }
  if (start || end) {
    assignmentMatch[dateField] = {};
    if (start) assignmentMatch[dateField].$gte = start;
    if (end) assignmentMatch[dateField].$lte = end;
  }

  const now = new Date();

  // Aggregate assignments by department
  const assignmentAgg = await Assignment.aggregate([
    { $match: assignmentMatch },
    {
      $group: {
        _id: { $ifNull: ['$department', 'Unassigned'] },
        totalAssignments: { $sum: 1 },
        activeAssignments: {
          $sum: {
            $cond: [
              { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
              1,
              0
            ]
          }
        },
        awaitingAcceptance: {
          $sum: {
            $cond: [{ $eq: ['$status', 'assigned'] }, 1, 0]
          }
        },
        inProgress: {
          $sum: {
            $cond: [{ $in: ['$status', ['accepted', 'in_progress']] }, 1, 0]
          }
        },
        completedAssignments: {
          $sum: {
            $cond: [{ $eq: ['$status', 'work_completed'] }, 1, 0]
          }
        },
        reworkRequired: {
          $sum: {
            $cond: [{ $eq: ['$status', 'rework_required'] }, 1, 0]
          }
        },
        overdueAssignments: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
                  { $ne: ['$dueDate', null] },
                  { $lt: ['$dueDate', now] }
                ]
              },
              1,
              0
            ]
          }
        },
        durations: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'work_completed'] },
                  { $ne: ['$completedAt', null] },
                  { $ne: ['$createdAt', null] }
                ]
              },
              { $divide: [{ $subtract: ['$completedAt', '$createdAt'] }, 1000 * 60 * 60] },
              '$$REMOVE'
            ]
          }
        }
      }
    }
  ]);

  // Aggregate resolutions by assignment department
  const resMatch = {};
  if (start || end) {
    resMatch.createdAt = {};
    if (start) resMatch.createdAt.$gte = start;
    if (end) resMatch.createdAt.$lte = end;
  }

  const resolutionAgg = await Resolution.aggregate([
    ...(Object.keys(resMatch).length ? [{ $match: resMatch }] : []),
    {
      $lookup: {
        from: 'assignments',
        localField: 'assignmentId',
        foreignField: '_id',
        as: 'assignment'
      }
    },
    { $unwind: { path: '$assignment', preserveNullAndEmptyArrays: true } },
    ...(scopedDept ? [{ $match: { 'assignment.department': scopedDept } }] : []),
    {
      $group: {
        _id: { $ifNull: ['$assignment.department', 'Unassigned'] },
        totalResolutions: { $sum: 1 },
        pendingVerification: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'pending_supervisor'] }, 1, 0]
          }
        },
        verifiedResolutions: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0]
          }
        },
        rejectedBySupervisor: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'rejected_by_supervisor'] }, 1, 0]
          }
        },
        closedResolutions: {
          $sum: {
            $cond: [{ $eq: ['$closureStatus', 'closed'] }, 1, 0]
          }
        },
        reworkCount: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $gt: ['$currentCycle', 1] },
                  { $gt: [{ $size: { $ifNull: ['$submissionHistory', []] } }, 0] },
                  { $eq: ['$verificationStatus', 'rejected_by_supervisor'] }
                ]
              },
              1,
              0
            ]
          }
        },
        ratings: {
          $push: {
            $cond: [
              {
                $and: [
                  { $ne: ['$citizenFeedback.feedbackRating', null] },
                  { $gte: ['$citizenFeedback.feedbackRating', 1] },
                  { $lte: ['$citizenFeedback.feedbackRating', 5] }
                ]
              },
              '$citizenFeedback.feedbackRating',
              '$$REMOVE'
            ]
          }
        }
      }
    }
  ]);

  // Aggregate active field worker count per department
  const workerAgg = await User.aggregate([
    {
      $match: {
        role: 'field_worker',
        approvalStatus: 'approved',
        isActive: true,
        ...(scopedDept ? { department: scopedDept } : {})
      }
    },
    {
      $group: {
        _id: { $ifNull: ['$department', 'Unassigned'] },
        workerCount: { $sum: 1 }
      }
    }
  ]);

  // Build maps for merging
  const resMap = resolutionAgg.reduce((acc, curr) => {
    acc[curr._id] = curr;
    return acc;
  }, {});

  const workerMap = workerAgg.reduce((acc, curr) => {
    acc[curr._id] = curr.workerCount;
    return acc;
  }, {});

  const deptMap = {};

  // Seed standard departments if global or matching
  const deptsToInclude = scopedDept
    ? [scopedDept]
    : Array.from(new Set([...STANDARD_DEPARTMENTS, ...assignmentAgg.map((a) => a._id)]));

  for (const dept of deptsToInclude) {
    deptMap[dept] = {
      department: dept,
      totalAssignments: 0,
      activeAssignments: 0,
      awaitingAcceptance: 0,
      inProgress: 0,
      completedAssignments: 0,
      reworkRequired: 0,
      overdueAssignments: 0,
      overdueRate: 0,
      pendingVerification: 0,
      verifiedResolutions: 0,
      rejectedBySupervisor: 0,
      closedResolutions: 0,
      reworkCount: 0,
      reworkRate: 0,
      avgCompletionHours: null,
      medianCompletionHours: null,
      avgCitizenRating: null,
      citizenRatingsCount: 0,
      activeWorkersCount: workerMap[dept] || 0
    };
  }

  // Populate assignment metrics
  for (const a of assignmentAgg) {
    const dept = a._id;
    if (!deptMap[dept]) {
      deptMap[dept] = {
        department: dept,
        totalAssignments: 0,
        activeAssignments: 0,
        awaitingAcceptance: 0,
        inProgress: 0,
        completedAssignments: 0,
        reworkRequired: 0,
        overdueAssignments: 0,
        overdueRate: 0,
        pendingVerification: 0,
        verifiedResolutions: 0,
        rejectedBySupervisor: 0,
        closedResolutions: 0,
        reworkCount: 0,
        reworkRate: 0,
        avgCompletionHours: null,
        medianCompletionHours: null,
        avgCitizenRating: null,
        citizenRatingsCount: 0,
        activeWorkersCount: workerMap[dept] || 0
      };
    }

    const d = deptMap[dept];
    d.totalAssignments = a.totalAssignments;
    d.activeAssignments = a.activeAssignments;
    d.awaitingAcceptance = a.awaitingAcceptance;
    d.inProgress = a.inProgress;
    d.completedAssignments = a.completedAssignments;
    d.reworkRequired = a.reworkRequired;
    d.overdueAssignments = a.overdueAssignments;
    d.overdueRate = a.activeAssignments > 0
      ? Number(((a.overdueAssignments / a.activeAssignments) * 100).toFixed(1))
      : 0;

    const validDurations = (a.durations || []).filter((h) => h >= 0);
    if (validDurations.length > 0) {
      const sum = validDurations.reduce((acc, v) => acc + v, 0);
      d.avgCompletionHours = Number((sum / validDurations.length).toFixed(1));
      d.medianCompletionHours = calculateMedian(validDurations);
    }
  }

  // Populate resolution and feedback metrics
  for (const r of resolutionAgg) {
    const dept = r._id;
    if (deptMap[dept]) {
      const d = deptMap[dept];
      d.pendingVerification = r.pendingVerification;
      d.verifiedResolutions = r.verifiedResolutions;
      d.rejectedBySupervisor = r.rejectedBySupervisor;
      d.closedResolutions = r.closedResolutions;
      d.reworkCount = r.reworkCount;

      const evalCount = r.verifiedResolutions + r.rejectedBySupervisor;
      d.reworkRate = evalCount > 0 ? Number(((r.reworkCount / evalCount) * 100).toFixed(1)) : 0;

      const ratings = r.ratings || [];
      if (ratings.length > 0) {
        const sumRating = ratings.reduce((acc, v) => acc + v, 0);
        d.avgCitizenRating = Number((sumRating / ratings.length).toFixed(2));
        d.citizenRatingsCount = ratings.length;
      }
    }
  }

  const departmentsList = Object.values(deptMap).sort((a, b) => {
    // Sort by active workload descending, then total assignments descending
    if (b.activeAssignments !== a.activeAssignments) {
      return b.activeAssignments - a.activeAssignments;
    }
    return b.totalAssignments - a.totalAssignments;
  });

  return {
    period: {
      range,
      startDate: start ? start.toISOString() : null,
      endDate: end ? end.toISOString() : null,
      dateField
    },
    scope: {
      department: scopedDept || 'All Departments',
      userRole: user.role
    },
    totalDepartments: departmentsList.length,
    departments: departmentsList
  };
};

/**
 * 3. Worker Operations & Workload Metrics
 * Provides individual field-worker operational workload and outcome visibility with privacy guarantees.
 */
const getWorkerPerformance = async (query = {}, user) => {
  const scopedDept = resolveDepartmentScope(user, query.department);
  const { start, end, range, dateField } = parseDateFilter(query);

  const {
    workerId: targetWorkerId,
    page = 1,
    limit = 20,
    sortBy = 'totalAssigned',
    sortOrder = 'desc',
    search
  } = query;

  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  // Build Worker matching query
  const workerMatch = {
    role: 'field_worker'
  };

  if (scopedDept) {
    workerMatch.department = scopedDept;
  }

  if (targetWorkerId) {
    if (mongoose.Types.ObjectId.isValid(targetWorkerId)) {
      workerMatch._id = new mongoose.Types.ObjectId(targetWorkerId);
    } else {
      workerMatch.workerId = targetWorkerId.trim();
    }
  }

  if (search && search.trim()) {
    const sTerm = search.trim();
    workerMatch.$or = [
      { name: { $regex: sTerm, $options: 'i' } },
      { workerId: { $regex: sTerm, $options: 'i' } },
      { email: { $regex: sTerm, $options: 'i' } }
    ];
  }

  // Find matching workers
  const matchingWorkers = await User.find(workerMatch)
    .select('_id name email mobileNumber department workerId approvalStatus isActive createdAt')
    .lean();

  if (matchingWorkers.length === 0) {
    return {
      period: {
        range,
        startDate: start ? start.toISOString() : null,
        endDate: end ? end.toISOString() : null
      },
      pagination: {
        total: 0,
        page: parsedPage,
        limit: parsedLimit,
        pages: 0
      },
      workers: []
    };
  }

  const workerIds = matchingWorkers.map((w) => w._id);

  // Assignment match for these workers
  const aMatch = {
    assignedWorkerId: { $in: workerIds }
  };
  if (start || end) {
    aMatch[dateField] = {};
    if (start) aMatch[dateField].$gte = start;
    if (end) aMatch[dateField].$lte = end;
  }

  const now = new Date();

  // Aggregate assignments per worker
  const workerAssignmentAgg = await Assignment.aggregate([
    { $match: aMatch },
    {
      $group: {
        _id: '$assignedWorkerId',
        totalAssigned: { $sum: 1 },
        activeTasks: {
          $sum: {
            $cond: [
              { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
              1,
              0
            ]
          }
        },
        awaitingAcceptance: {
          $sum: {
            $cond: [{ $eq: ['$status', 'assigned'] }, 1, 0]
          }
        },
        inProgress: {
          $sum: {
            $cond: [{ $in: ['$status', ['accepted', 'in_progress']] }, 1, 0]
          }
        },
        completedTasks: {
          $sum: {
            $cond: [{ $eq: ['$status', 'work_completed'] }, 1, 0]
          }
        },
        reworkRequired: {
          $sum: {
            $cond: [{ $eq: ['$status', 'rework_required'] }, 1, 0]
          }
        },
        overdueTasks: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ['$status', ['assigned', 'accepted', 'in_progress', 'rework_required']] },
                  { $ne: ['$dueDate', null] },
                  { $lt: ['$dueDate', now] }
                ]
              },
              1,
              0
            ]
          }
        },
        lastAssignedAt: { $max: '$createdAt' },
        lastCompletedAt: { $max: '$completedAt' },
        durations: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'work_completed'] },
                  { $ne: ['$completedAt', null] },
                  { $ne: ['$createdAt', null] }
                ]
              },
              { $divide: [{ $subtract: ['$completedAt', '$createdAt'] }, 1000 * 60 * 60] },
              '$$REMOVE'
            ]
          }
        }
      }
    }
  ]);

  // Resolution aggregation per worker (submittedBy)
  const rMatch = {
    submittedBy: { $in: workerIds }
  };
  if (start || end) {
    rMatch.createdAt = {};
    if (start) rMatch.createdAt.$gte = start;
    if (end) rMatch.createdAt.$lte = end;
  }

  const workerResolutionAgg = await Resolution.aggregate([
    { $match: rMatch },
    {
      $group: {
        _id: '$submittedBy',
        pendingVerification: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'pending_supervisor'] }, 1, 0]
          }
        },
        verifiedTasks: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0]
          }
        },
        rejectedBySupervisor: {
          $sum: {
            $cond: [{ $eq: ['$verificationStatus', 'rejected_by_supervisor'] }, 1, 0]
          }
        },
        closedTasks: {
          $sum: {
            $cond: [{ $eq: ['$closureStatus', 'closed'] }, 1, 0]
          }
        },
        reworkCount: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $gt: ['$currentCycle', 1] },
                  { $gt: [{ $size: { $ifNull: ['$submissionHistory', []] } }, 0] },
                  { $eq: ['$verificationStatus', 'rejected_by_supervisor'] }
                ]
              },
              1,
              0
            ]
          }
        },
        ratings: {
          $push: {
            $cond: [
              {
                $and: [
                  { $ne: ['$citizenFeedback.feedbackRating', null] },
                  { $gte: ['$citizenFeedback.feedbackRating', 1] },
                  { $lte: ['$citizenFeedback.feedbackRating', 5] }
                ]
              },
              '$citizenFeedback.feedbackRating',
              '$$REMOVE'
            ]
          }
        }
      }
    }
  ]);

  // Index metrics by workerId
  const aMap = workerAssignmentAgg.reduce((acc, curr) => {
    acc[curr._id.toString()] = curr;
    return acc;
  }, {});

  const rMap = workerResolutionAgg.reduce((acc, curr) => {
    acc[curr._id.toString()] = curr;
    return acc;
  }, {});

  // Build combined worker performance objects
  let combinedWorkers = matchingWorkers.map((w) => {
    const wIdStr = w._id.toString();
    const a = aMap[wIdStr] || {};
    const r = rMap[wIdStr] || {};

    const totalAssigned = a.totalAssigned || 0;
    const activeTasks = a.activeTasks || 0;
    const awaitingAcceptance = a.awaitingAcceptance || 0;
    const inProgress = a.inProgress || 0;
    const completedTasks = a.completedTasks || 0;
    const overdueTasks = a.overdueTasks || 0;
    const overdueRate = activeTasks > 0 ? Number(((overdueTasks / activeTasks) * 100).toFixed(1)) : 0;

    const pendingVerification = r.pendingVerification || 0;
    const verifiedTasks = r.verifiedTasks || 0;
    const rejectedBySupervisor = r.rejectedBySupervisor || 0;
    const closedTasks = r.closedTasks || 0;
    const reworkCount = r.reworkCount || a.reworkRequired || 0;

    const evaluatedResolutions = verifiedTasks + rejectedBySupervisor;
    const reworkRate = evaluatedResolutions > 0
      ? Number(((reworkCount / evaluatedResolutions) * 100).toFixed(1))
      : 0;

    const validDurations = (a.durations || []).filter((h) => h >= 0);
    const avgCompletionHours = validDurations.length > 0
      ? Number((validDurations.reduce((sum, h) => sum + h, 0) / validDurations.length).toFixed(1))
      : null;
    const medianCompletionHours = calculateMedian(validDurations);

    const ratings = r.ratings || [];
    const avgCitizenRating = ratings.length > 0
      ? Number((ratings.reduce((sum, v) => sum + v, 0) / ratings.length).toFixed(2))
      : null;

    return {
      _id: w._id,
      workerId: w.workerId || 'Pending ID',
      name: w.name,
      email: w.email,
      department: w.department || 'Unassigned',
      approvalStatus: w.approvalStatus,
      isActive: w.isActive,
      workload: {
        totalAssigned,
        activeTasks,
        awaitingAcceptance,
        inProgress,
        completedTasks,
        overdueTasks,
        overdueRate
      },
      outcomes: {
        pendingVerification,
        verifiedTasks,
        rejectedBySupervisor,
        closedTasks,
        reworkCount,
        reworkRate
      },
      qualityAndSpeed: {
        avgCompletionHours,
        medianCompletionHours,
        avgCitizenRating,
        ratingsCount: ratings.length
      },
      activity: {
        lastAssignedAt: a.lastAssignedAt || null,
        lastCompletedAt: a.lastCompletedAt || null,
        joinedAt: w.createdAt
      }
    };
  });

  // Sorting
  const dir = sortOrder === 'asc' ? 1 : -1;
  combinedWorkers.sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return dir * a.name.localeCompare(b.name);
      case 'department':
        return dir * a.department.localeCompare(b.department);
      case 'activeTasks':
        return dir * (a.workload.activeTasks - b.workload.activeTasks);
      case 'completedTasks':
        return dir * (a.workload.completedTasks - b.workload.completedTasks);
      case 'verifiedTasks':
        return dir * (a.outcomes.verifiedTasks - b.outcomes.verifiedTasks);
      case 'overdueTasks':
        return dir * (a.workload.overdueTasks - b.workload.overdueTasks);
      case 'reworkRate':
        return dir * (a.outcomes.reworkRate - b.outcomes.reworkRate);
      case 'avgCitizenRating': {
        const rA = a.qualityAndSpeed.avgCitizenRating != null ? a.qualityAndSpeed.avgCitizenRating : -1;
        const rB = b.qualityAndSpeed.avgCitizenRating != null ? b.qualityAndSpeed.avgCitizenRating : -1;
        return dir * (rA - rB);
      }
      case 'avgCompletionHours': {
        const hA = a.qualityAndSpeed.avgCompletionHours != null ? a.qualityAndSpeed.avgCompletionHours : 999999;
        const hB = b.qualityAndSpeed.avgCompletionHours != null ? b.qualityAndSpeed.avgCompletionHours : 999999;
        return dir * (hA - hB);
      }
      case 'totalAssigned':
      default:
        return dir * (a.workload.totalAssigned - b.workload.totalAssigned);
    }
  });

  const total = combinedWorkers.length;
  const startIndex = (parsedPage - 1) * parsedLimit;
  const paginatedWorkers = combinedWorkers.slice(startIndex, startIndex + parsedLimit);

  return {
    period: {
      range,
      startDate: start ? start.toISOString() : null,
      endDate: end ? end.toISOString() : null,
      dateField
    },
    scope: {
      department: scopedDept || 'All Departments',
      userRole: user.role
    },
    pagination: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.ceil(total / parsedLimit) || 1
    },
    workers: paginatedWorkers
  };
};

/**
 * 4. Operational Time-Series Trends
 * Computes daily or weekly historical trends for dispatches, completions, verifications, and closures.
 */
const getTimeSeriesTrends = async (query = {}, user) => {
  const scopedDept = resolveDepartmentScope(user, query.department);
  const { start, end, range } = parseDateFilter(query);
  const interval = query.interval === 'week' ? 'week' : 'day';

  // Boundaries for time series: default to past 30 days if not set
  const effectiveEnd = end || new Date();
  const effectiveStart = start || new Date(effectiveEnd.getTime() - 30 * 24 * 60 * 60 * 1000);

  const dateGrouping = interval === 'week'
    ? {
        year: { $isoWeekYear: '$eventDate' },
        week: { $isoWeek: '$eventDate' }
      }
    : {
        $dateToString: { format: '%Y-%m-%d', date: '$eventDate' }
      };

  // 1. Assignments Dispatched by createdAt
  const aMatch = {
    createdAt: { $gte: effectiveStart, $lte: effectiveEnd }
  };
  if (scopedDept) aMatch.department = scopedDept;

  const assignmentsCreatedAgg = await Assignment.aggregate([
    { $match: aMatch },
    { $project: { eventDate: '$createdAt' } },
    {
      $group: {
        _id: dateGrouping,
        count: { $sum: 1 }
      }
    }
  ]);

  // 2. Work Completed by completedAt
  const compMatch = {
    completedAt: { $ne: null, $gte: effectiveStart, $lte: effectiveEnd }
  };
  if (scopedDept) compMatch.department = scopedDept;

  const workCompletedAgg = await Assignment.aggregate([
    { $match: compMatch },
    { $project: { eventDate: '$completedAt' } },
    {
      $group: {
        _id: dateGrouping,
        count: { $sum: 1 }
      }
    }
  ]);

  // 3. Resolutions Verified by verifiedAt
  const verifiedPipeline = [
    {
      $match: {
        verificationStatus: 'verified',
        verifiedAt: { $ne: null, $gte: effectiveStart, $lte: effectiveEnd }
      }
    }
  ];
  if (scopedDept) {
    verifiedPipeline.push(
      {
        $lookup: {
          from: 'assignments',
          localField: 'assignmentId',
          foreignField: '_id',
          as: 'assignment'
        }
      },
      { $unwind: '$assignment' },
      { $match: { 'assignment.department': scopedDept } }
    );
  }
  verifiedPipeline.push(
    { $project: { eventDate: '$verifiedAt' } },
    {
      $group: {
        _id: dateGrouping,
        count: { $sum: 1 }
      }
    }
  );
  const resolutionsVerifiedAgg = await Resolution.aggregate(verifiedPipeline);

  // 4. Resolutions Closed by citizen confirmation / closure
  const closedPipeline = [
    {
      $match: {
        closureStatus: 'closed',
        updatedAt: { $gte: effectiveStart, $lte: effectiveEnd }
      }
    }
  ];
  if (scopedDept) {
    closedPipeline.push(
      {
        $lookup: {
          from: 'assignments',
          localField: 'assignmentId',
          foreignField: '_id',
          as: 'assignment'
        }
      },
      { $unwind: '$assignment' },
      { $match: { 'assignment.department': scopedDept } }
    );
  }
  closedPipeline.push(
    {
      $project: {
        eventDate: {
          $ifNull: ['$citizenFeedback.respondedAt', '$updatedAt']
        }
      }
    },
    {
      $group: {
        _id: dateGrouping,
        count: { $sum: 1 }
      }
    }
  );
  const resolutionsClosedAgg = await Resolution.aggregate(closedPipeline);

  // 5. Rework Cases Triggered
  const reworkPipeline = [
    {
      $match: {
        $or: [
          { currentCycle: { $gt: 1 } },
          { verificationStatus: 'rejected_by_supervisor' }
        ],
        updatedAt: { $gte: effectiveStart, $lte: effectiveEnd }
      }
    }
  ];
  if (scopedDept) {
    reworkPipeline.push(
      {
        $lookup: {
          from: 'assignments',
          localField: 'assignmentId',
          foreignField: '_id',
          as: 'assignment'
        }
      },
      { $unwind: '$assignment' },
      { $match: { 'assignment.department': scopedDept } }
    );
  }
  reworkPipeline.push(
    { $project: { eventDate: '$updatedAt' } },
    {
      $group: {
        _id: dateGrouping,
        count: { $sum: 1 }
      }
    }
  );
  const reworkAgg = await Resolution.aggregate(reworkPipeline);

  // Helper map to lookup counts by date key
  const toMap = (arr) => {
    return arr.reduce((acc, curr) => {
      const key = typeof curr._id === 'object' ? `${curr._id.year}-W${String(curr._id.week).padStart(2, '0')}` : String(curr._id);
      acc[key] = curr.count;
      return acc;
    }, {});
  };

  const createdMap = toMap(assignmentsCreatedAgg);
  const completedMap = toMap(workCompletedAgg);
  const verifiedMap = toMap(resolutionsVerifiedAgg);
  const closedMap = toMap(resolutionsClosedAgg);
  const reworkMap = toMap(reworkAgg);

  // Construct continuous timeline array
  const timeline = [];
  const curr = new Date(effectiveStart);

  if (interval === 'day') {
    while (curr <= effectiveEnd) {
      const dateKey = curr.toISOString().slice(0, 10);
      timeline.push({
        date: dateKey,
        label: new Date(curr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        dispatched: createdMap[dateKey] || 0,
        completed: completedMap[dateKey] || 0,
        verified: verifiedMap[dateKey] || 0,
        closed: closedMap[dateKey] || 0,
        rework: reworkMap[dateKey] || 0
      });
      curr.setUTCDate(curr.getUTCDate() + 1);
    }
  } else {
    // Weekly timeline
    const seenWeeks = new Set();
    while (curr <= effectiveEnd) {
      // Calculate ISO week
      const tempDate = new Date(curr.getTime());
      tempDate.setHours(0, 0, 0, 0);
      tempDate.setDate(tempDate.getDate() + 3 - ((tempDate.getDay() + 6) % 7));
      const week1 = new Date(tempDate.getFullYear(), 0, 4);
      const weekNumber = 1 + Math.round(((tempDate.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
      const weekKey = `${tempDate.getFullYear()}-W${String(weekNumber).padStart(2, '0')}`;

      if (!seenWeeks.has(weekKey)) {
        seenWeeks.add(weekKey);
        timeline.push({
          date: weekKey,
          label: `Week ${weekNumber}, ${tempDate.getFullYear()}`,
          dispatched: createdMap[weekKey] || 0,
          completed: completedMap[weekKey] || 0,
          verified: verifiedMap[weekKey] || 0,
          closed: closedMap[weekKey] || 0,
          rework: reworkMap[weekKey] || 0
        });
      }
      curr.setUTCDate(curr.getUTCDate() + 7);
    }
  }

  return {
    period: {
      range,
      interval,
      startDate: effectiveStart.toISOString(),
      endDate: effectiveEnd.toISOString()
    },
    scope: {
      department: scopedDept || 'All Departments',
      userRole: user.role
    },
    totalDataPoints: timeline.length,
    timeline
  };
};

/**
 * 5. City-Level Intelligence (Phase F)
 * Transparent spatial hotspot clustering, repeated repair failure identification,
 * and sample-size-aware worker evaluation.
 */
const getCityLevelIntelligence = async (query = {}, user) => {
  const scopedDept = resolveDepartmentScope(user, query.department);
  const { start, end, range } = parseDateFilter(query);

  const incidentMatch = {};
  if (scopedDept) incidentMatch.assignedDepartment = scopedDept;
  if (start || end) {
    incidentMatch.createdAt = {};
    if (start) incidentMatch.createdAt.$gte = start;
    if (end) incidentMatch.createdAt.$lte = end;
  }

  // 1. Spatial Clustering & Recurring Complaints Hotspots
  const incidents = await Incident.find({
    ...incidentMatch,
    'location.coordinates.latitude': { $ne: null, $gte: -90, $lte: 90 },
    'location.coordinates.longitude': { $ne: null, $gte: -180, $lte: 180 }
  })
    .select('referenceId title category status priority location assignedDepartment createdAt')
    .lean();

  const unmappedCount = await Incident.countDocuments({
    ...incidentMatch,
    $or: [
      { 'location.coordinates.latitude': null },
      { 'location.coordinates.longitude': null }
    ]
  });

  const clusterMap = {};

  incidents.forEach((inc) => {
    const lat = inc.location?.coordinates?.latitude;
    const lon = inc.location?.coordinates?.longitude;
    const gridKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;

    if (!clusterMap[gridKey]) {
      clusterMap[gridKey] = {
        gridKey,
        approxCoordinates: {
          latitude: Number(lat.toFixed(2)),
          longitude: Number(lon.toFixed(2))
        },
        primaryAddress: inc.location?.address || `Sector (${gridKey})`,
        incidentCount: 0,
        categories: {},
        incidents: [],
        isRecurringHotspot: false
      };
    }

    const cluster = clusterMap[gridKey];
    cluster.incidentCount++;
    cluster.categories[inc.category] = (cluster.categories[inc.category] || 0) + 1;
    cluster.incidents.push({
      referenceId: inc.referenceId,
      title: inc.title,
      category: inc.category,
      status: inc.status,
      createdAt: inc.createdAt
    });
    if (cluster.incidentCount >= 2) {
      cluster.isRecurringHotspot = true;
    }
  });

  const hotspots = Object.values(clusterMap)
    .sort((a, b) => b.incidentCount - a.incidentCount)
    .slice(0, 15);

  // 2. Repeated Repair Failures & Chronic Issues
  const reworkResolutions = await Resolution.find({
    $or: [
      { currentCycle: { $gt: 1 } },
      { 'submissionHistory.0': { $exists: true } },
      { verificationStatus: 'rejected_by_supervisor' },
      { 'citizenFeedback.status': { $in: ['disputed', 'reopened'] } }
    ]
  })
    .populate({
      path: 'assignmentId',
      select: 'assignmentReferenceId department incidentId assignedWorkerId'
    })
    .populate('submittedBy', 'name workerId department')
    .limit(20)
    .lean();

  const chronicIssues = reworkResolutions
    .filter((resDoc) => !scopedDept || resDoc.assignmentId?.department === scopedDept)
    .map((resDoc) => ({
      resolutionId: resDoc._id,
      assignmentRef: resDoc.assignmentId?.assignmentReferenceId || 'N/A',
      department: resDoc.assignmentId?.department || 'Unassigned',
      currentCycle: resDoc.currentCycle || 1,
      verificationStatus: resDoc.verificationStatus,
      closureStatus: resDoc.closureStatus,
      citizenStatus: resDoc.citizenFeedback?.status || 'pending',
      summary: resDoc.summary || 'Repair resolution in multiple cycles'
    }));

  // 3. Transparent Worker Sample Size Confidence
  const workerPerf = await getWorkerPerformance(query, user);
  const evaluatedWorkers = (workerPerf.workers || []).map((w) => {
    const verifiedTasks = w.outcomes.verifiedTasks || 0;
    let confidenceLevel = 'insufficient_sample';
    let sampleExplanation = 'Sample size too small (<3 verified tasks) for comparative ranking';

    if (verifiedTasks >= 10) {
      confidenceLevel = 'reliable_sample';
      sampleExplanation = 'Robust sample size (10+ verified tasks)';
    } else if (verifiedTasks >= 3) {
      confidenceLevel = 'moderate_sample';
      sampleExplanation = 'Preliminary sample size (3-9 verified tasks); interpret with caution';
    }

    return {
      _id: w._id,
      workerId: w.workerId,
      name: w.name,
      department: w.department,
      verifiedTasks,
      reworkRate: w.outcomes.reworkRate,
      reworkCount: w.outcomes.reworkCount,
      avgCompletionHours: w.qualityAndSpeed.avgCompletionHours,
      avgCitizenRating: w.qualityAndSpeed.avgCitizenRating,
      confidenceLevel,
      sampleExplanation
    };
  });

  return {
    period: {
      range,
      startDate: start ? start.toISOString() : null,
      endDate: end ? end.toISOString() : null
    },
    scope: {
      department: scopedDept || 'All Departments',
      userRole: user.role
    },
    spatialHotspots: {
      totalGeolocatedIncidents: incidents.length,
      unmappedIncidentsCount: unmappedCount,
      hotspotClusters: hotspots
    },
    chronicDefects: {
      totalChronicCases: chronicIssues.length,
      cases: chronicIssues
    },
    workerFairnessAnalysis: {
      totalEvaluatedWorkers: evaluatedWorkers.length,
      workers: evaluatedWorkers
    },
    methodology: {
      spatialClustering: 'Grid-based spatial binning (~1.1km latitude/longitude resolution). Requires valid, verified GPS coordinates.',
      reworkDefinition: 'Cases where currentCycle > 1, submission history exists, supervisor rejected, or citizen disputed/reopened.',
      fairnessPolicy: 'Workers with fewer than 3 verified tasks are marked "insufficient_sample" to prevent misleading performance rankings.'
    }
  };
};

module.exports = {
  getOperationalOverview,
  getDepartmentPerformance,
  getWorkerPerformance,
  getTimeSeriesTrends,
  getCityLevelIntelligence,
  parseDateFilter,
  resolveDepartmentScope,
  STANDARD_DEPARTMENTS
};
