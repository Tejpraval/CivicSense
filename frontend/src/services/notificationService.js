/**
 * Notification Service
 * Connects to /api/notifications endpoints with automatic mock mode fallback
 */
import { request, isMockMode } from './apiClient.js';
import {
  mockGetNotifications,
  mockGetUnreadCount,
  mockMarkAsRead,
  mockMarkAllAsRead
} from './mock/mockNotifications.js';

/**
 * Retrieves paginated notifications for the logged-in user.
 * @param {Object} options - { page, limit, unreadOnly }
 * @returns {Promise<Object>} { success, data, pagination, unreadCount }
 */
export const getNotifications = async ({ page = 1, limit = 20, unreadOnly = false } = {}) => {
  if (isMockMode()) {
    return await mockGetNotifications({ page, limit, unreadOnly });
  }

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: String(limit)
  });

  if (unreadOnly) {
    queryParams.set('unread', 'true');
  }

  return await request(`/notifications?${queryParams.toString()}`, {
    method: 'GET'
  });
};

/**
 * Retrieves current unread count for the logged-in user.
 * @returns {Promise<number>}
 */
export const getUnreadCount = async () => {
  if (isMockMode()) {
    const res = await mockGetUnreadCount();
    return res.unreadCount;
  }

  const res = await request('/notifications/unread-count', {
    method: 'GET'
  });
  return res.unreadCount || 0;
};

/**
 * Marks a single notification as read.
 * @param {string} notificationId
 * @returns {Promise<Object>}
 */
export const markAsRead = async (notificationId) => {
  if (isMockMode()) {
    return await mockMarkAsRead(notificationId);
  }

  return await request(`/notifications/${notificationId}/read`, {
    method: 'PATCH'
  });
};

/**
 * Marks all notifications as read for the logged-in user.
 * @returns {Promise<Object>} { success, updatedCount }
 */
export const markAllAsRead = async () => {
  if (isMockMode()) {
    return await mockMarkAllAsRead();
  }

  return await request('/notifications/mark-all-read', {
    method: 'PATCH'
  });
};

/**
 * Triggers authorized evaluation of overdue assignments.
 * Allowed: supervisor, authority, admin
 * @returns {Promise<Object>}
 */
export const evaluateOverdue = async () => {
  if (isMockMode()) {
    return {
      success: true,
      data: { evaluatedCount: 1, overdueCount: 1, notificationsCreated: 1 },
      message: 'Overdue assignment evaluation completed successfully (mock)'
    };
  }

  return await request('/notifications/evaluate-overdue', {
    method: 'POST'
  });
};
