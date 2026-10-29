const mongoose = require('mongoose');
const Report = require('../models/Report');
const Incident = require('../models/Incident');
const ActionProposal = require('../models/ActionProposal');
const aiService = require('./aiService');
const incidentService = require('./incidentService');
const actionProposalService = require('./actionProposalService');

/**
 * Autonomous Triage Policy Configuration
 * Thresholds strictly follow product requirements:
 * - Likely duplicate: similarity >= 0.75, distance <= 100 meters, compatible category & active incident.
 * - Ambiguous: similarity >= 0.50 and < 0.75, or distance > 100m, or conflicting category evidence.
 * - Novel Incident: all candidates < 0.50, reliable classification and required fields.
 * - Low Confidence: incomplete evidence, unresolvable category, or missing critical fields.
 */
const DEFAULT_TRIAGE_POLICY = {
  policyVersion: '1.0.0',
  duplicateMinScore: 0.75,
  duplicateMaxDistanceMeters: 100,
  ambiguousMinScore: 0.50,
  novelMaxScore: 0.50,
  candidateLimit: 20,
  candidateMaxAgeDays: 30,
  candidateMaxDistanceMeters: 500,
  batchSize: 20
};

/**
 * Deterministic mapping from report category to municipal administrative department
 */
const CATEGORY_DEPARTMENT_MAP = {
  roads: 'Roads & Infrastructure',
  footpaths: 'Roads & Infrastructure',
  streetlights: 'Electrical & Lighting',
  water: 'Water Supply & Sewage',
  drainage: 'Water Supply & Sewage',
  garbage: 'Solid Waste Management',
  traffic: 'Traffic & Mobility',
  public_facilities: 'Public Works',
  encroachment: 'Town Planning & Enforcement',
  stray_animals: 'Public Health & Animal Welfare',
  other: 'General Administration'
};

/**
 * Lightweight distributed lock model to prevent concurrent scheduler runs across multiple backend instances
 */
const AgentLock = mongoose.models.AgentLock || mongoose.model(
  'AgentLock',
  new mongoose.Schema(
    {
      _id: { type: String, required: true },
      lockedUntil: { type: Date, default: null },
      lockedBy: { type: String, default: null }
    },
    { timestamps: true }
  )
);

/**
 * Attempts to acquire an atomic lease lock in MongoDB.
 * @param {string} lockKey
 * @param {number} leaseMs
 * @param {string|null} [instanceId=null]
 * @returns {Promise<string|false>} The active instanceId if acquired, false otherwise
 */
const acquireSchedulerLock = async (
  lockKey = 'agent_triage_cycle',
  leaseMs = 5 * 60 * 1000,
  instanceId = null
) => {
  const activeInstanceId = instanceId || `pid_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  const lockExpiry = new Date(now.getTime() + leaseMs);

  try {
    const lock = await AgentLock.findOneAndUpdate(
      {
        _id: lockKey,
        $or: [
          { lockedUntil: null },
          { lockedUntil: { $lte: now } }
        ]
      },
      {
        $set: {
          lockedUntil: lockExpiry,
          lockedBy: activeInstanceId
        }
      },
      { upsert: true, returnDocument: 'after' }
    );
    const success = Boolean(lock && lock.lockedBy === activeInstanceId);
    return success ? activeInstanceId : false;
  } catch (err) {
    // If unique key race on upsert, lock was acquired by another instance
    return false;
  }
};

/**
 * Releases the distributed lease lock with strict instance ownership verification.
 * Prevents an expired/slow worker instance from clearing a subsequent worker's lock.
 * @param {string} lockKey
 * @param {string|null} [instanceId=null]
 * @returns {Promise<boolean>}
 */
const releaseSchedulerLock = async (lockKey = 'agent_triage_cycle', instanceId = null) => {
  try {
    const filter = { _id: lockKey };
    if (instanceId) {
      filter.lockedBy = instanceId;
    }
    const result = await AgentLock.updateOne(
      filter,
      { $set: { lockedUntil: null, lockedBy: null } }
    );
    return result.modifiedCount > 0;
  } catch (err) {
    return false;
  }
};

/**
 * Verifies whether the specified lease lock is currently held by this worker instance.
 * @param {string} lockKey
 * @param {string} instanceId
 * @returns {Promise<boolean>}
 */
const isLockActive = async (lockKey, instanceId) => {
  if (!instanceId) return true;
  try {
    const lock = await AgentLock.findById(lockKey).lean();
    return Boolean(lock && lock.lockedBy === instanceId && new Date() < new Date(lock.lockedUntil));
  } catch (err) {
    return false;
  }
};

/**
 * Validates GPS coordinates according to domain safety constraints.
 */
const isValidCoordinatePair = (lat, lng) => {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    !isNaN(lat) &&
    !isNaN(lng) &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
};

/**
 * Calculates great-circle distance between two GPS coordinates in meters using the Haversine formula.
 */
const calculateHaversineDistanceMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371000.0;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/**
 * Extracts normalized coordinates from a report document.
 */
const extractCoordinates = (report) => {
  let lat = report.location?.coordinates?.latitude;
  let lng = report.location?.coordinates?.longitude;

  if ((lat == null || lng == null) && Array.isArray(report.location?.geo?.coordinates) && report.location.geo.coordinates.length === 2) {
    lng = report.location.geo.coordinates[0];
    lat = report.location.geo.coordinates[1];
  }

  const isValid = isValidCoordinatePair(lat, lng);
  return {
    latitude: isValid ? lat : null,
    longitude: isValid ? lng : null,
    isValid
  };
};

/**
 * Investigates and triages a single report document.
 * Returns structured decision and action proposal if applicable.
 *
 * @param {Object} report
 * @param {Object} [options={}]
 * @returns {Promise<Object>}
 */
const triageSingleReport = async (report, options = {}) => {
  const policy = { ...DEFAULT_TRIAGE_POLICY, ...(options.policy || {}) };
  const user = options.user || null;
  const dryRun = Boolean(options.dryRun);

  // 1. Eligibility validation
  if (!report || !report._id) {
    return { status: 'skipped', reason: 'Invalid report document' };
  }

  if (report.status !== 'submitted') {
    return { status: 'skipped', reason: `Report status is '${report.status}', expected 'submitted'` };
  }

  if (report.incidentId) {
    return { status: 'skipped', reason: `Report is already linked to incident ${report.incidentId}` };
  }

  // Check for existing pending or active action proposals targeting this report
  const existingProposal = await ActionProposal.findOne({
    $or: [
      { 'targetEntity.entityType': 'report', 'targetEntity.entityId': report._id },
      { 'parameters.reportId': report._id.toString() },
      { 'parameters.primaryReportId': report._id.toString() }
    ],
    status: { $in: ['pending_approval', 'approved', 'executing', 'executed'] }
  }).lean();

  if (existingProposal) {
    return {
      status: 'skipped',
      reason: `Report already has an active action proposal (${existingProposal._id}) with status '${existingProposal.status}'`,
      proposalId: existingProposal._id
    };
  }

  // 2. Location evidence inspection
  const coords = extractCoordinates(report);
  const address = report.location?.address;

  // 3. Classification analysis
  let category = report.category;
  let classificationConfidence = 0.85;
  let classificationModel = 'existing_submission';
  let classificationFailed = false;

  try {
    if (report.aiMetadata?.classification?.category && report.aiMetadata?.classification?.confidence) {
      category = report.aiMetadata.classification.category;
      classificationConfidence = report.aiMetadata.classification.confidence;
      classificationModel = report.aiMetadata.classification.model || 'cached_ai_classification';
    } else {
      const analysis = await aiService.classifyReport(report);
      if (analysis?.category) {
        category = analysis.category;
        classificationConfidence = typeof analysis.confidence === 'number' ? analysis.confidence : 0.80;
        classificationModel = analysis.model || 'fastapi_classify';
      }
    }
  } catch (err) {
    classificationFailed = true;
    // Degraded mode: use existing user-submitted category if valid in schema
    if (report.category && Report.reportCategories.includes(report.category)) {
      category = report.category;
      classificationConfidence = 0.50; // lowered confidence for fallback
      classificationModel = 'fallback_deterministic';
    } else {
      category = null;
    }
  }

  // If category is not in allowed categories or classification completely failed with no valid category
  if (!category || !Report.reportCategories.includes(category)) {
    const decisionResult = {
      reportId: report._id,
      decision: 'LOW_CONFIDENCE',
      status: 'ambiguous',
      reason: 'Report lacks valid or resolvable municipal category; flagged for manual operator review.',
      classificationEvidence: { failed: classificationFailed }
    };

    if (!dryRun) {
      await Report.updateOne(
        { _id: report._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'manual_review_required',
              decision: 'LOW_CONFIDENCE',
              reason: decisionResult.reason,
              score: null,
              distanceMeters: null,
              actionType: null,
              proposalId: null,
              evaluatedAt: new Date(),
              lastError: null
            }
          }
        }
      ).catch(() => {});
    }

    return decisionResult;
  }

  const department = CATEGORY_DEPARTMENT_MAP[category] || 'General Administration';

  // 4. Candidate retrieval and similarity scoring
  let candidateResult;
  try {
    candidateResult = await incidentService.getCandidatesForReport(report._id, {
      maxDistanceMeters: policy.candidateMaxDistanceMeters,
      maxAgeDays: policy.candidateMaxAgeDays,
      limit: policy.candidateLimit
    });
  } catch (err) {
    console.warn(`[agentTriageService] Candidate retrieval failed for report ${report._id}:`, err.message);
    candidateResult = { ranked_candidates: [] };
  }

  const rankedCandidates = candidateResult.ranked_candidates || [];

  // Filter candidates that are already linked to an existing active incident
  const candidatesWithIncidents = [];
  for (const rc of rankedCandidates) {
    let candidateReport = rc.report;
    if (!candidateReport && rc.candidate_id) {
      candidateReport = await Report.findById(rc.candidate_id).lean();
    } else if (candidateReport && !candidateReport.incidentId && rc.candidate_id) {
      // Re-fetch to ensure fresh incidentId state
      const fresh = await Report.findById(rc.candidate_id).lean();
      if (fresh) candidateReport = fresh;
    }

    if (candidateReport && candidateReport.incidentId) {
      const incident = await Incident.findById(candidateReport.incidentId).lean();
      if (incident && !['resolved', 'rejected'].includes(incident.status)) {
        candidatesWithIncidents.push({
          ...rc,
          report: candidateReport,
          incident
        });
      }
    }
  }

  // 5. Apply Triage Decision Matrix
  const topCandidate = candidatesWithIncidents[0] || null;
  const topCandidateScore = topCandidate ? (topCandidate.composite_score ?? 0) : 0;
  let topDistanceMeters = topCandidate ? topCandidate.distance_meters : null;

  // If distance_meters was not provided by candidate search but coordinates are present on both reports, derive deterministically
  if (topDistanceMeters == null && topCandidate?.report && coords.isValid) {
    const candCoords = extractCoordinates(topCandidate.report);
    if (candCoords.isValid) {
      topDistanceMeters = calculateHaversineDistanceMeters(
        coords.latitude,
        coords.longitude,
        candCoords.latitude,
        candCoords.longitude
      );
    }
  }

  const hasDistanceEvidence = typeof topDistanceMeters === 'number' && !isNaN(topDistanceMeters);

  // Check 5A: Likely Duplicate
  if (
    topCandidate &&
    topCandidateScore >= policy.duplicateMinScore &&
    hasDistanceEvidence &&
    topDistanceMeters <= policy.duplicateMaxDistanceMeters &&
    (topCandidate.report?.category === category || topCandidate.incident?.category === category)
  ) {
    const targetIncident = topCandidate.incident;
    const reasonText = `Autonomous Triage: High-confidence duplicate detected (similarity: ${topCandidateScore.toFixed(2)}, distance: ${Math.round(topDistanceMeters)}m, category match: '${category}'). Recommended linking to Incident ${targetIncident.referenceId}.`;
    const idempotencyKey = `proposal:link_report:report:${report._id}:incident:${targetIncident._id}`;

    let proposal = null;
    if (!dryRun) {
      proposal = await actionProposalService.proposeAction({
        actionType: 'link_report',
        targetEntity: { entityType: 'report', entityId: report._id },
        parameters: {
          reportId: report._id,
          reportReferenceId: report.referenceId || null,
          reportTitle: report.title || null,
          reportDescription: report.description || null,
          reportAddress: report.location?.address || null,
          reportCategory: report.category || null,
          targetIncidentId: targetIncident._id,
          targetIncidentReferenceId: targetIncident.referenceId || null,
          targetIncidentTitle: targetIncident.title || null,
          targetIncidentDescription: targetIncident.description || null,
          targetIncidentCategory: targetIncident.category || null,
          similarityScore: topCandidateScore,
          distanceMeters: topDistanceMeters,
          evidence: {
            topCandidateReportId: topCandidate.candidate_id,
            reasons: topCandidate.reasons || [],
            componentScores: topCandidate.component_scores || {},
            model: candidateResult.model || 'all-MiniLM-L6-v2'
          }
        },
        reason: reasonText,
        user,
        origin: 'autonomous_agent',
        metadata: {
          policyVersion: policy.policyVersion,
          decision: 'LIKELY_DUPLICATE',
          score: topCandidateScore,
          distanceMeters: topDistanceMeters,
          targetIncidentId: targetIncident._id,
          targetIncidentReferenceId: targetIncident.referenceId
        },
        idempotencyKey
      });

      await Report.updateOne(
        { _id: report._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'proposed',
              decision: 'LIKELY_DUPLICATE',
              reason: reasonText,
              score: topCandidateScore,
              distanceMeters: topDistanceMeters,
              actionType: 'link_report',
              proposalId: proposal?._id || null,
              evaluatedAt: new Date(),
              lastError: null
            }
          }
        }
      ).catch(() => {});
    }

    return {
      reportId: report._id,
      reportReferenceId: report.referenceId || null,
      decision: 'LIKELY_DUPLICATE',
      actionType: 'link_report',
      status: 'proposed',
      targetIncidentId: targetIncident._id,
      targetIncidentReferenceId: targetIncident.referenceId,
      score: topCandidateScore,
      distanceMeters: topDistanceMeters,
      proposalId: proposal?._id || null,
      reason: reasonText
    };
  }

  // Check 5B: Ambiguous (score >= 0.50, or high score with distance > 100m or conflicting category)
  const anyAmbiguousCandidate = rankedCandidates.find((rc) => (rc.composite_score ?? 0) >= policy.ambiguousMinScore);
  const isDistanceTooFar = topCandidate && topCandidateScore >= policy.duplicateMinScore && (!hasDistanceEvidence || topDistanceMeters > policy.duplicateMaxDistanceMeters);
  const isCategoryMismatch = topCandidate && topCandidateScore >= policy.duplicateMinScore && (topCandidate.report?.category !== category && topCandidate.incident?.category !== category);

  // Active candidate incident exists in spatial search radius, but similarity scoring was degraded/fallback/low-confidence
  const isFallbackWithActiveIncident = Boolean(
    topCandidate &&
    (candidateResult.model === 'fallback-offline' ||
     topCandidate.tier === 'LOW_CONFIDENCE' ||
     topCandidate.reasons?.some((r) => typeof r === 'string' && (r.includes('fallback') || r.includes('offline') || r.includes('unreachable') || r.includes('unconfigured'))))
  );

  if (anyAmbiguousCandidate || isDistanceTooFar || isCategoryMismatch || isFallbackWithActiveIncident) {
    let ambiguityReason = 'Candidate similarity in ambiguous range [0.50 - 0.75); manual supervisory verification recommended.';
    if (isFallbackWithActiveIncident) {
      ambiguityReason = `Active incident (${topCandidate.incident?.referenceId || 'nearby'}) detected within candidate radius, but AI similarity service was offline/degraded; flagged for manual review to prevent duplicate incident creation.`;
    } else if (isDistanceTooFar) {
      ambiguityReason = `High semantic similarity (${topCandidateScore.toFixed(2)}) but distance (${hasDistanceEvidence ? Math.round(topDistanceMeters) + 'm' : 'unknown'}) exceeds safe auto-link threshold of ${policy.duplicateMaxDistanceMeters}m.`;
    } else if (isCategoryMismatch) {
      ambiguityReason = `High similarity (${topCandidateScore.toFixed(2)}) but category mismatch (report: '${category}' vs candidate: '${topCandidate.report?.category || topCandidate.incident?.category}'); requires operator review.`;
    }

    const decisionResult = {
      reportId: report._id,
      decision: 'AMBIGUOUS',
      status: 'ambiguous',
      score: topCandidateScore || (anyAmbiguousCandidate?.composite_score ?? 0),
      distanceMeters: topDistanceMeters,
      reason: ambiguityReason
    };

    if (!dryRun) {
      await Report.updateOne(
        { _id: report._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'manual_review_required',
              decision: 'AMBIGUOUS',
              reason: ambiguityReason,
              score: decisionResult.score,
              distanceMeters: topDistanceMeters,
              actionType: null,
              proposalId: null,
              evaluatedAt: new Date(),
              lastError: null
            }
          }
        }
      ).catch(() => {});
    }

    return decisionResult;
  }

  // Check 5C: Potentially New Incident (all candidates < 0.50 and classification/location sufficient)
  const maxAnyCandidateScore = rankedCandidates.reduce((max, rc) => Math.max(max, rc.composite_score ?? 0), 0);

  if (maxAnyCandidateScore < policy.novelMaxScore) {
    if (!report.title || !category || (!address && !coords.isValid)) {
      const decisionResult = {
        reportId: report._id,
        decision: 'LOW_CONFIDENCE',
        status: 'ambiguous',
        reason: 'Report lacks sufficient location or title data to safely propose a new municipal incident.'
      };

      if (!dryRun) {
        await Report.updateOne(
          { _id: report._id },
          {
            $set: {
              'aiMetadata.triage': {
                status: 'manual_review_required',
                decision: 'LOW_CONFIDENCE',
                reason: decisionResult.reason,
                score: null,
                distanceMeters: null,
                actionType: null,
                proposalId: null,
                evaluatedAt: new Date(),
                lastError: null
              }
            }
          }
        ).catch(() => {});
      }

      return decisionResult;
    }

    const recommendedPriority = 'medium';
    const reasonText = `Autonomous Triage: Novel incident detected (max candidate similarity: ${maxAnyCandidateScore.toFixed(2)} < ${policy.novelMaxScore}). Recommended creating a new incident under ${department} with ${recommendedPriority} priority.`;
    const idempotencyKey = `proposal:create_incident:report:${report._id}`;

    let proposal = null;
    if (!dryRun) {
      proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: report._id },
        parameters: {
          reportId: report._id,
          reportReferenceId: report.referenceId || null,
          reportDescription: report.description || null,
          title: report.title,
          category,
          priority: recommendedPriority,
          assignedDepartment: department,
          location: {
            address: address || 'Report location',
            coordinates: coords.isValid ? { latitude: coords.latitude, longitude: coords.longitude } : null
          },
          classificationEvidence: {
            category,
            confidence: classificationConfidence,
            model: classificationModel,
            fallbackUsed: classificationFailed
          }
        },
        reason: reasonText,
        user,
        origin: 'autonomous_agent',
        metadata: {
          policyVersion: policy.policyVersion,
          decision: 'POTENTIALLY_NEW_INCIDENT',
          maxCandidateScore: maxAnyCandidateScore,
          category,
          department,
          priority: recommendedPriority
        },
        idempotencyKey
      });

      await Report.updateOne(
        { _id: report._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'proposed',
              decision: 'POTENTIALLY_NEW_INCIDENT',
              reason: reasonText,
              score: maxAnyCandidateScore,
              distanceMeters: null,
              actionType: 'create_incident',
              proposalId: proposal?._id || null,
              evaluatedAt: new Date(),
              lastError: null
            }
          }
        }
      ).catch(() => {});
    }

    return {
      reportId: report._id,
      reportReferenceId: report.referenceId || null,
      decision: 'POTENTIALLY_NEW_INCIDENT',
      actionType: 'create_incident',
      status: 'proposed',
      category,
      department,
      priority: recommendedPriority,
      proposalId: proposal?._id || null,
      reason: reasonText
    };
  }

  // Check 5D: Fallback safe manual review
  const fallbackResult = {
    reportId: report._id,
    decision: 'LOW_CONFIDENCE',
    status: 'ambiguous',
    reason: 'Evidence inconclusive or conflicting; abstaining from automated proposal.'
  };

  if (!dryRun) {
    await Report.updateOne(
      { _id: report._id },
      {
        $set: {
          'aiMetadata.triage': {
            status: 'manual_review_required',
            decision: 'LOW_CONFIDENCE',
            reason: fallbackResult.reason,
            score: null,
            distanceMeters: null,
            actionType: null,
            proposalId: null,
            evaluatedAt: new Date(),
            lastError: null
          }
        }
      }
    ).catch(() => {});
  }

  return fallbackResult;
};

/**
 * Scans and triages a bounded batch of untriaged reports.
 *
 * @param {Object} [options={}]
 * @param {number} [options.batchSize=20]
 * @param {number} [options.maxAgeDays=30]
 * @param {boolean} [options.dryRun=false]
 * @param {Object} [options.user=null]
 * @returns {Promise<Object>}
 */
const triageUntriagedReports = async (options = {}) => {
  const batchSize = Math.min(100, Math.max(1, parseInt(options.batchSize, 10) || DEFAULT_TRIAGE_POLICY.batchSize));
  const startTime = Date.now();
  const dryRun = Boolean(options.dryRun);
  const lockInstanceId = options.lockInstanceId || null;

  // Query untriaged reports, excluding those already marked as needing manual review
  // to prevent queue starvation and infinite re-processing of ambiguous cases.
  const eligibleReports = await Report.find({
    status: 'submitted',
    incidentId: null,
    'aiMetadata.triage.status': { $ne: 'manual_review_required' }
  })
    .sort({ createdAt: 1 })
    .limit(batchSize)
    .lean();

  const results = {
    scanned: eligibleReports.length,
    proposedNewIncidents: 0,
    proposedLinks: 0,
    ambiguous: 0,
    skipped: 0,
    failed: 0,
    proposals: [],
    details: []
  };

  for (const rep of eligibleReports) {
    // If lease lock has expired during a long batch, halt further mutations to prevent split-brain execution
    if (lockInstanceId) {
      const lockValid = await isLockActive('agent_triage_cycle', lockInstanceId);
      if (!lockValid) {
        console.warn(`[agentTriageService] Lease lock expired for instance ${lockInstanceId}; terminating triage cycle.`);
        results.lockLost = true;
        break;
      }
    }

    try {
      const decision = await triageSingleReport(rep, options);
      results.details.push(decision);

      if (decision.status === 'proposed') {
        if (decision.actionType === 'create_incident') {
          results.proposedNewIncidents++;
        } else if (decision.actionType === 'link_report') {
          results.proposedLinks++;
        }
        if (decision.proposalId) {
          results.proposals.push(decision.proposalId);
        }
      } else if (decision.status === 'ambiguous') {
        results.ambiguous++;
      } else if (decision.status === 'skipped') {
        results.skipped++;
      }
    } catch (err) {
      console.error(`[agentTriageService] Processing failure for report ${rep._id}:`, err.message);
      results.failed++;
      results.details.push({
        reportId: rep._id,
        status: 'failed',
        error: err.message
      });

      if (!dryRun) {
        await Report.updateOne(
          { _id: rep._id },
          {
            $set: {
              'aiMetadata.triage': {
                status: 'failed',
                lastError: err.message,
                evaluatedAt: new Date()
              }
            }
          }
        ).catch(() => {});
      }
    }
  }

  results.durationMs = Date.now() - startTime;
  results.completedAt = new Date().toISOString();

  return results;
};

/**
 * Runs a complete autonomous triage cycle with cross-instance distributed locking.
 *
 * @param {Object} [options={}]
 * @returns {Promise<Object>}
 */
const runTriageCycle = async (options = {}) => {
  const lockInstanceId = await acquireSchedulerLock('agent_triage_cycle', 5 * 60 * 1000);
  if (!lockInstanceId) {
    return {
      status: 'locked',
      message: 'Autonomous triage cycle is already in progress on another worker instance.',
      scanned: 0,
      proposedNewIncidents: 0,
      proposedLinks: 0,
      ambiguous: 0,
      skipped: 0,
      failed: 0
    };
  }

  try {
    const cycleResult = await triageUntriagedReports({ ...options, lockInstanceId });
    return {
      status: 'completed',
      ...cycleResult
    };
  } finally {
    await releaseSchedulerLock('agent_triage_cycle', lockInstanceId);
  }
};

/**
 * Retrieves triage queue status and operational metrics.
 *
 * @returns {Promise<Object>}
 */
const getTriageStatus = async () => {
  const [untriagedCount, pendingProposalsCount, executedProposalsCount, manualReviewCount] = await Promise.all([
    Report.countDocuments({
      status: 'submitted',
      incidentId: null,
      'aiMetadata.triage.status': { $ne: 'manual_review_required' }
    }),
    ActionProposal.countDocuments({ origin: 'autonomous_agent', status: 'pending_approval' }),
    ActionProposal.countDocuments({ origin: 'autonomous_agent', status: 'executed' }),
    Report.countDocuments({ status: 'submitted', incidentId: null, 'aiMetadata.triage.status': 'manual_review_required' })
  ]);

  return {
    untriagedReportsCount: untriagedCount,
    manualReviewReportsCount: manualReviewCount,
    pendingAgentProposalsCount: pendingProposalsCount,
    executedAgentProposalsCount: executedProposalsCount,
    policyVersion: DEFAULT_TRIAGE_POLICY.policyVersion,
    thresholds: {
      duplicateMinScore: DEFAULT_TRIAGE_POLICY.duplicateMinScore,
      duplicateMaxDistanceMeters: DEFAULT_TRIAGE_POLICY.duplicateMaxDistanceMeters,
      ambiguousMinScore: DEFAULT_TRIAGE_POLICY.ambiguousMinScore,
      novelMaxScore: DEFAULT_TRIAGE_POLICY.novelMaxScore
    }
  };
};

/**
 * Resolves the list of report categories that map to a given municipal department.
 * Returns null if department is null (e.g. citywide admin oversight).
 * @param {string|null} department
 * @returns {string[]|null}
 */
const getCategoriesForDepartment = (department) => {
  if (!department) return null;
  const deptNormalized = department.trim().toLowerCase();
  return Object.entries(CATEGORY_DEPARTMENT_MAP)
    .filter(([_, dept]) => dept.toLowerCase() === deptNormalized)
    .map(([cat]) => cat);
};

/**
 * Retrieves reports flagged for manual supervisory review with strict server-side department scoping.
 *
 * @param {Object} [options={}]
 * @param {Object} options.user - Authenticated user object
 * @param {string} [options.department] - Optional requested department (admin only, or matching supervisor dept)
 * @param {number} [options.page=1]
 * @param {number} [options.limit=50]
 * @returns {Promise<Object>}
 */
const getManualReviewQueue = async (options = {}) => {
  const { user, department: requestedDept, page, limit } = options;

  // 1. Authentication & Role Validation
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (!['supervisor', 'authority', 'admin'].includes(user.role)) {
    const err = new Error('Access denied. Privileged operational review requires supervisory or administrative authority.');
    err.statusCode = 403;
    throw err;
  }

  // 2. Pagination Validation
  if (page !== undefined && page !== null && page !== '') {
    const pageNum = Number(page);
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      const err = new Error('Page must be a positive integer greater than or equal to 1');
      err.statusCode = 400;
      throw err;
    }
  }

  if (limit !== undefined && limit !== null && limit !== '') {
    const limitNum = Number(limit);
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
      const err = new Error('Limit must be an integer between 1 and 100');
      err.statusCode = 400;
      throw err;
    }
  }

  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const skip = (parsedPage - 1) * parsedLimit;

  // 3. Department Scoping Enforcement
  let effectiveDepartment = null;

  if (['supervisor', 'authority'].includes(user.role)) {
    const userDept = (user.department || '').trim();
    if (!userDept) {
      const err = new Error('Access denied. Department-scoped operational roles require an assigned municipal department.');
      err.statusCode = 403;
      throw err;
    }

    // Server-side strict department scope:
    // If client requested a department outside their assigned department, deny access (403).
    // Client-supplied department parameter MUST NEVER grant access beyond user's assigned department.
    if (requestedDept && typeof requestedDept === 'string' && requestedDept.trim().toLowerCase() !== userDept.toLowerCase()) {
      const err = new Error(`Access denied. You cannot access reports outside your assigned department (${userDept}).`);
      err.statusCode = 403;
      throw err;
    }

    effectiveDepartment = userDept;
  } else if (user.role === 'admin') {
    // Admin: authorized for cross-department citywide access, or can filter by requested department
    if (requestedDept && typeof requestedDept === 'string' && requestedDept.trim() && requestedDept.trim().toLowerCase() !== 'all') {
      effectiveDepartment = requestedDept.trim();
    } else {
      effectiveDepartment = null;
    }
  }

  const filter = {
    status: 'submitted',
    incidentId: null,
    'aiMetadata.triage.status': 'manual_review_required'
  };

  if (effectiveDepartment) {
    const scopedCategories = getCategoriesForDepartment(effectiveDepartment);
    filter.category = { $in: scopedCategories };
  }

  // 4. Query with Privacy Projection
  // Excludes citizen personal data (e.g. userId) while preserving municipal review context
  const [total, reports] = await Promise.all([
    Report.countDocuments(filter),
    Report.find(filter)
      .select('referenceId title description category location images status createdAt aiMetadata.triage aiMetadata.classification')
      .sort({ 'aiMetadata.triage.evaluatedAt': -1, createdAt: 1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean()
  ]);

  return {
    total,
    page: parsedPage,
    limit: parsedLimit,
    pages: Math.ceil(total / parsedLimit) || 1,
    department: effectiveDepartment || 'All Departments',
    reports
  };
};

module.exports = {
  DEFAULT_TRIAGE_POLICY,
  CATEGORY_DEPARTMENT_MAP,
  getCategoriesForDepartment,
  triageSingleReport,
  triageUntriagedReports,
  runTriageCycle,
  getTriageStatus,
  getManualReviewQueue,
  acquireSchedulerLock,
  releaseSchedulerLock,
  isLockActive,
  extractCoordinates,
  isValidCoordinatePair
};
