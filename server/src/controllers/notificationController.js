const notificationService = require('../services/notificationService');

/**
 * GET /api/notifications
 * Retrieves paginated notifications strictly for the authenticated user.
 * Optional query: page, limit, unread (true/false)
 */
const getNotifications = async (req, res, next) => {
  try {
    const { page, limit, unread } = req.query;
    const userId = req.user._id || req.user.id;

    const result = await notificationService.getUserNotifications(userId, {
      page,
      limit,
      unreadOnly: unread === 'true' || unread === true
    });

    res.status(200).json({
      success: true,
      data: result.notifications,
      pagination: {
        page: result.page,
        limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 20)),
        total: result.total,
        pages: result.pages
      },
      unreadCount: result.unreadCount
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/notifications/unread-count
 * Retrieves the count of unread notifications for the authenticated user.
 */
const getUnreadCount = async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const count = await notificationService.getUnreadCount(userId);

    res.status(200).json({
      success: true,
      unreadCount: count
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification as read, enforcing strict recipient ownership.
 */
const markAsRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user._id || req.user.id;

    const notification = await notificationService.markNotificationAsRead(id, userId);

    res.status(200).json({
      success: true,
      data: notification,
      message: 'Notification marked as read'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/notifications/mark-all-read
 * Marks all unread notifications as read for the authenticated user.
 */
const markAllRead = async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const result = await notificationService.markAllNotificationsAsRead(userId);

    res.status(200).json({
      success: true,
      updatedCount: result.updatedCount,
      message: 'All notifications marked as read'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/notifications/evaluate-overdue
 * Authorized manual evaluation of overdue assignments.
 * Allowed: supervisor, authority, admin
 */
const evaluateOverdue = async (req, res, next) => {
  try {
    const result = await notificationService.evaluateOverdueAssignments();

    res.status(200).json({
      success: true,
      data: result,
      message: 'Overdue assignment evaluation completed successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllRead,
  evaluateOverdue
};
