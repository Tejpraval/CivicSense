const FollowUpEvent = require('../models/FollowUpEvent');
const followUpEngine = require('../services/followUpEngine');

/**
 * POST /api/follow-up/process
 * Manually or scheduler-triggered processing of pending follow-up queue.
 */
const triggerProcessEvents = async (req, res, next) => {
  try {
    const batchSize = parseInt(req.query.batchSize || req.body.batchSize, 10) || 50;
    const result = await followUpEngine.processPendingEvents({ batchSize });
    res.status(200).json({
      success: true,
      message: 'Follow-up event batch processed successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/follow-up/reconcile
 * Executes complete rule evaluation and queue processing.
 */
const triggerReconciliation = async (req, res, next) => {
  try {
    const result = await followUpEngine.reconcileAllRules();
    res.status(200).json({
      success: true,
      message: 'Full operational reconciliation completed',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/follow-up/events
 * Lists paginated follow-up events with status/eventType filters.
 */
const getEvents = async (req, res, next) => {
  try {
    const { status, eventType, entityType, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (eventType) query.eventType = eventType;
    if (entityType) query.entityType = entityType;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const total = await FollowUpEvent.countDocuments(query);
    const events = await FollowUpEvent.find(query)
      .sort({ createdAt: -1 })
      .skip((parsedPage - 1) * parsedLimit)
      .limit(parsedLimit)
      .lean();

    res.status(200).json({
      success: true,
      data: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.ceil(total / parsedLimit) || 1,
        events
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/follow-up/stats
 * Summarizes queue health and event statuses.
 */
const getEventStats = async (req, res, next) => {
  try {
    const agg = await FollowUpEvent.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);

    const stats = {
      pending: 0,
      processing: 0,
      processed: 0,
      failed: 0,
      skipped: 0,
      total: 0
    };

    agg.forEach((item) => {
      if (stats[item._id] !== undefined) {
        stats[item._id] = item.count;
      }
      stats.total += item.count;
    });

    res.status(200).json({
      success: true,
      data: stats
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  triggerProcessEvents,
  triggerReconciliation,
  getEvents,
  getEventStats
};
