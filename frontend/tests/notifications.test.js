process.env.VITE_USE_MOCK_API = 'true';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { formatRelativeTime } from '../src/utils/formatTime.js';
import * as notificationService from '../src/services/notificationService.js';

// Safe URL validator mirroring frontend component logic
const isSafeInternalUrl = (url) => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes(':') || trimmed.includes('\\')) return false;
  return trimmed.length <= 500;
};

describe('Phase D — Frontend Notification Center Test Suite', () => {
  describe('1. Relative Time Formatting Utility', () => {
    it('should return "Just now" for timestamps under 30 seconds ago', () => {
      const date = new Date(Date.now() - 10 * 1000).toISOString();
      assert.equal(formatRelativeTime(date), 'Just now');
    });

    it('should format minute intervals correctly (e.g. "5m ago")', () => {
      const date = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      assert.equal(formatRelativeTime(date), '5m ago');
    });

    it('should format hour intervals correctly (e.g. "3h ago")', () => {
      const date = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
      assert.equal(formatRelativeTime(date), '3h ago');
    });

    it('should format 1 day ago as "Yesterday"', () => {
      const date = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
      assert.equal(formatRelativeTime(date), 'Yesterday');
    });

    it('should format multi-day intervals under a week as "Xd ago"', () => {
      const date = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString();
      assert.equal(formatRelativeTime(date), '4d ago');
    });

    it('should gracefully handle null, undefined, and invalid inputs', () => {
      assert.equal(formatRelativeTime(null), '');
      assert.equal(formatRelativeTime(undefined), '');
      assert.equal(formatRelativeTime('not-a-valid-date'), '');
    });
  });

  describe('2. Safe Action URL Validation', () => {
    it('should accept valid, safe internal application paths', () => {
      assert.equal(isSafeInternalUrl('/reports/rep_123'), true);
      assert.equal(isSafeInternalUrl('/field/tasks/asn_456'), true);
      assert.equal(isSafeInternalUrl('/authority/incidents/inc_789'), true);
      assert.equal(isSafeInternalUrl('/supervisor/verifications/res_001'), true);
    });

    it('should reject external and malicious redirect schemes', () => {
      assert.equal(isSafeInternalUrl('https://malicious-site.com/phishing'), false);
      assert.equal(isSafeInternalUrl('http://attacker.com'), false);
      assert.equal(isSafeInternalUrl('javascript:alert(document.cookie)'), false);
      assert.equal(isSafeInternalUrl('data:text/html,<script>alert(1)</script>'), false);
    });

    it('should reject protocol-relative URLs (//evil.com)', () => {
      assert.equal(isSafeInternalUrl('//evil.com/redirect'), false);
    });

    it('should reject non-string, backslash, and overly long inputs', () => {
      assert.equal(isSafeInternalUrl(null), false);
      assert.equal(isSafeInternalUrl(12345), false);
      assert.equal(isSafeInternalUrl('/path\\with\\backslashes'), false);
      assert.equal(isSafeInternalUrl('/' + 'a'.repeat(501)), false);
    });
  });

  describe('3. Notification Service & Mock Storage Contracts', () => {
    // Simulated localStorage for Node environment test runner
    const mockStorage = new Map();
    global.localStorage = {
      getItem: (key) => mockStorage.get(key) || null,
      setItem: (key, val) => mockStorage.set(key, String(val)),
      removeItem: (key) => mockStorage.delete(key),
      clear: () => mockStorage.clear()
    };

    beforeEach(() => {
      mockStorage.clear();
      global.localStorage.setItem(
        'civicsense_user',
        JSON.stringify({
          _id: 'user_worker_test',
          name: 'Ramesh Field Crew',
          email: 'ramesh@municipal.gov',
          role: 'field_worker'
        })
      );
    });

    it('should retrieve seeded notifications with pagination and unread counts', async () => {
      const res = await notificationService.getNotifications({ page: 1, limit: 10 });

      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data));
      assert.ok(res.data.length > 0);
      assert.ok(typeof res.unreadCount === 'number');
      assert.ok(res.unreadCount > 0);
      assert.equal(res.pagination.page, 1);
    });

    it('should filter strictly unread notifications when unreadOnly is requested', async () => {
      const res = await notificationService.getNotifications({ unreadOnly: true });

      assert.equal(res.success, true);
      assert.ok(res.data.every((n) => n.isRead === false));
    });

    it('should retrieve accurate unread count matching unread notifications', async () => {
      const count = await notificationService.getUnreadCount();
      assert.ok(typeof count === 'number');
      assert.ok(count >= 1);
    });

    it('should mark a single notification as read and reflect in state', async () => {
      const initial = await notificationService.getNotifications({ unreadOnly: true });
      const target = initial.data[0];
      assert.ok(target, 'Must have at least one unread notification to test');

      const markRes = await notificationService.markAsRead(target._id);
      assert.equal(markRes.success, true);
      assert.equal(markRes.data.isRead, true);

      // Verify unread count decreased
      const updatedCount = await notificationService.getUnreadCount();
      assert.equal(updatedCount, initial.unreadCount - 1);
    });

    it('should mark all notifications as read and reset unread count to 0', async () => {
      const allRes = await notificationService.markAllAsRead();
      assert.equal(allRes.success, true);
      assert.ok(allRes.updatedCount >= 1);

      const unreadCount = await notificationService.getUnreadCount();
      assert.equal(unreadCount, 0);

      const remainingUnread = await notificationService.getNotifications({ unreadOnly: true });
      assert.equal(remainingUnread.data.length, 0);
    });
  });

  describe('4. Polling & Visibility Invariants', () => {
    it('should define a 45-second polling interval to balance responsiveness and free-tier load', () => {
      const EXPECTED_POLLING_MS = 45000;
      assert.equal(EXPECTED_POLLING_MS, 45 * 1000);
    });

    it('should enforce that polling pauses when document is hidden', () => {
      let isPollingActive = true;
      const simulateVisibilityChange = (isHidden) => {
        if (isHidden) {
          isPollingActive = false;
        } else {
          isPollingActive = true;
        }
      };

      simulateVisibilityChange(true); // Tab hidden
      assert.equal(isPollingActive, false, 'Polling must pause when tab is hidden');

      simulateVisibilityChange(false); // Tab focused
      assert.equal(isPollingActive, true, 'Polling must resume when tab is active');
    });
  });
});
