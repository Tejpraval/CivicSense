/**
 * Mock Notification Service
 * Mirrors server/src/controllers/notificationController.js behavior for offline/mock development
 */
import { getStoredUser } from '../apiClient.js';

const STORAGE_KEY_NOTIFICATIONS = 'civicsense_mock_notifications';

const delay = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

const getInitialSeedNotifications = (userId, role) => {
  const now = Date.now();
  const hour = 3600 * 1000;

  if (role === 'field_worker') {
    return [
      {
        _id: 'notif_fw_01',
        recipient: userId,
        recipientRole: 'field_worker',
        type: 'work_dispatched',
        title: 'New Work Order Dispatched: ASN-2026-0012',
        message: 'You have been assigned to repair damaged drainage grate on Indiranagar 100ft Road. Due: Tomorrow.',
        priority: 'high',
        relatedEntity: { entityType: 'assignment', entityId: 'asn_001' },
        actionUrl: '/field/tasks',
        isRead: false,
        readAt: null,
        idempotencyKey: `mock_fw_01_${userId}`,
        createdAt: new Date(now - 45 * 60 * 1000).toISOString()
      },
      {
        _id: 'notif_fw_02',
        recipient: userId,
        recipientRole: 'field_worker',
        type: 'resolution_rejected',
        title: 'Rework Required: ASN-2026-0008',
        message: 'Resolution was rejected by supervisor: "After photos are blurry and debris remains near curb. Please clear thoroughly and resubmit."',
        priority: 'high',
        relatedEntity: { entityType: 'assignment', entityId: 'asn_002' },
        actionUrl: '/field/tasks',
        isRead: false,
        readAt: null,
        idempotencyKey: `mock_fw_02_${userId}`,
        createdAt: new Date(now - 3 * hour).toISOString()
      },
      {
        _id: 'notif_fw_03',
        recipient: userId,
        recipientRole: 'field_worker',
        type: 'resolution_verified',
        title: 'Resolution Verified: ASN-2026-0004',
        message: 'Your repair resolution for ASN-2026-0004 has been verified and approved by the supervisor.',
        priority: 'medium',
        relatedEntity: { entityType: 'assignment', entityId: 'asn_003' },
        actionUrl: '/field/tasks',
        isRead: true,
        readAt: new Date(now - 5 * hour).toISOString(),
        idempotencyKey: `mock_fw_03_${userId}`,
        createdAt: new Date(now - 24 * hour).toISOString()
      }
    ];
  }

  if (role === 'supervisor' || role === 'authority' || role === 'admin') {
    return [
      {
        _id: 'notif_sup_01',
        recipient: userId,
        recipientRole: role,
        type: 'resolution_submitted',
        title: 'Resolution Submitted: ASN-2026-0010',
        message: 'Field worker Rajesh Kumar submitted repair evidence for ASN-2026-0010. Ready for supervisor verification.',
        priority: 'high',
        relatedEntity: { entityType: 'resolution', entityId: 'res_001' },
        actionUrl: '/supervisor/verifications',
        isRead: false,
        readAt: null,
        idempotencyKey: `mock_sup_01_${userId}`,
        createdAt: new Date(now - 20 * 60 * 1000).toISOString()
      },
      {
        _id: 'notif_sup_02',
        recipient: userId,
        recipientRole: role,
        type: 'work_overdue',
        title: 'Overdue Assignment Warning: ASN-2026-0005',
        message: 'Assignment ASN-2026-0005 assigned to Suresh Nair is overdue (due: Yesterday). Current status: in_progress.',
        priority: 'high',
        relatedEntity: { entityType: 'assignment', entityId: 'asn_005' },
        actionUrl: '/authority/incidents',
        isRead: false,
        readAt: null,
        idempotencyKey: `mock_sup_02_${userId}`,
        createdAt: new Date(now - 2 * hour).toISOString()
      },
      {
        _id: 'notif_sup_03',
        recipient: userId,
        recipientRole: role,
        type: 'assignment_accepted',
        title: 'Work Order Accepted: ASN-2026-0011',
        message: 'Field worker Anil Sharma has accepted work order ASN-2026-0011.',
        priority: 'medium',
        relatedEntity: { entityType: 'assignment', entityId: 'asn_004' },
        actionUrl: '/authority/incidents',
        isRead: true,
        readAt: new Date(now - 4 * hour).toISOString(),
        idempotencyKey: `mock_sup_03_${userId}`,
        createdAt: new Date(now - 6 * hour).toISOString()
      }
    ];
  }

  // Default: Citizen
  return [
    {
      _id: 'notif_cit_01',
      recipient: userId,
      recipientRole: 'citizen',
      type: 'work_started',
      title: 'Work Started on Your Reported Issue',
      message: 'Municipal field crew has started repair work for incident INC-2026-0034 relating to your report (CS-20260915-R410).',
      priority: 'medium',
      relatedEntity: { entityType: 'incident', entityId: 'inc_001' },
      actionUrl: '/reports',
      isRead: false,
      readAt: null,
      idempotencyKey: `mock_cit_01_${userId}`,
      createdAt: new Date(now - 15 * 60 * 1000).toISOString()
    },
    {
      _id: 'notif_cit_02',
      recipient: userId,
      recipientRole: 'citizen',
      type: 'resolution_verified',
      title: 'Issue Resolved: Broken Main Pipeline',
      message: 'The civic issue reported in your report (CS-20260914-W892) has been resolved and verified by municipal authorities.',
      priority: 'medium',
      relatedEntity: { entityType: 'incident', entityId: 'inc_002' },
      actionUrl: '/reports',
      isRead: true,
      readAt: new Date(now - 2 * hour).toISOString(),
      idempotencyKey: `mock_cit_02_${userId}`,
      createdAt: new Date(now - 12 * hour).toISOString()
    }
  ];
};

const getStoredNotifications = () => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_NOTIFICATIONS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveStoredNotifications = (notifications) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, JSON.stringify(notifications));
  } catch (err) {
    console.error('Failed to persist mock notifications:', err);
  }
};

const getOrSeedNotifications = () => {
  const user = getStoredUser();
  const userId = user?._id || user?.id || 'mock_user_01';
  const role = user?.role || 'citizen';

  let allNotifications = getStoredNotifications();
  let userNotifications = allNotifications.filter((n) => n.recipient === userId);

  if (userNotifications.length === 0) {
    const seeds = getInitialSeedNotifications(userId, role);
    allNotifications = [...allNotifications, ...seeds];
    saveStoredNotifications(allNotifications);
    userNotifications = seeds;
  }

  return { allNotifications, userNotifications, userId };
};

export const mockGetNotifications = async ({ page = 1, limit = 20, unreadOnly = false } = {}) => {
  await delay();
  const { userNotifications } = getOrSeedNotifications();

  let filtered = [...userNotifications];
  if (unreadOnly) {
    filtered = filtered.filter((n) => !n.isRead);
  }

  // Sort descending by createdAt
  filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const paginated = filtered.slice(skip, skip + limitNum);
  const unreadCount = userNotifications.filter((n) => !n.isRead).length;

  return {
    success: true,
    data: paginated,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: filtered.length,
      pages: Math.ceil(filtered.length / limitNum) || 1
    },
    unreadCount
  };
};

export const mockGetUnreadCount = async () => {
  await delay(100);
  const { userNotifications } = getOrSeedNotifications();
  const unreadCount = userNotifications.filter((n) => !n.isRead).length;
  return { success: true, unreadCount };
};

export const mockMarkAsRead = async (notificationId) => {
  await delay();
  const { allNotifications, userId } = getOrSeedNotifications();

  const target = allNotifications.find((n) => n._id === notificationId);
  if (!target) {
    const err = new Error('Notification not found');
    err.status = 404;
    throw err;
  }

  if (target.recipient !== userId) {
    const err = new Error('Access denied. You do not own this notification.');
    err.status = 403;
    throw err;
  }

  target.isRead = true;
  target.readAt = new Date().toISOString();

  saveStoredNotifications(allNotifications);
  return { success: true, data: target, message: 'Notification marked as read' };
};

export const mockMarkAllAsRead = async () => {
  await delay();
  const { allNotifications, userId } = getOrSeedNotifications();

  let count = 0;
  for (const n of allNotifications) {
    if (n.recipient === userId && !n.isRead) {
      n.isRead = true;
      n.readAt = new Date().toISOString();
      count++;
    }
  }

  saveStoredNotifications(allNotifications);
  return { success: true, updatedCount: count, message: 'All notifications marked as read' };
};
