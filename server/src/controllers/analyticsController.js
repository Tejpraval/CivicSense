const analyticsService = require('../services/analyticsService');

/**
 * GET /api/analytics/overview
 * Also aliased as GET /api/analytics/summary
 * Returns global/department operational overview metrics.
 */
const getOverview = async (req, res, next) => {
  try {
    const data = await analyticsService.getOperationalOverview(req.query, req.user);
    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/analytics/departments
 * Returns per-department performance, backlog, and citizen feedback ratings.
 */
const getDepartments = async (req, res, next) => {
  try {
    const data = await analyticsService.getDepartmentPerformance(req.query, req.user);
    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/analytics/workers
 * Returns field worker workload, verified outcomes, rework rates, and citizen satisfaction ratings.
 */
const getWorkers = async (req, res, next) => {
  try {
    const data = await analyticsService.getWorkerPerformance(req.query, req.user);
    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/analytics/trends
 * Returns continuous daily or weekly time-series trends for operational events.
 */
const getTrends = async (req, res, next) => {
  try {
    const data = await analyticsService.getTimeSeriesTrends(req.query, req.user);
    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/analytics/city-intelligence
 * Returns transparent city-level spatial hotspots, chronic defects, and worker fairness metrics.
 */
const getCityIntelligence = async (req, res, next) => {
  try {
    const data = await analyticsService.getCityLevelIntelligence(req.query, req.user);
    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getOverview,
  getDepartments,
  getWorkers,
  getTrends,
  getCityIntelligence
};
