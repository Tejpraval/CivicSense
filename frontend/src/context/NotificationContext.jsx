import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from './AuthContext';
import * as notificationService from '../services/notificationService';

const NotificationContext = createContext(null);

const POLLING_INTERVAL_MS = 45000; // 45 seconds

export function NotificationProvider({ children }) {
  const { isAuthenticated, user } = useAuth();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [filterUnread, setFilterUnread] = useState(false);

  const timerRef = useRef(null);
  const isFetchingRef = useRef(false);

  // Fetch unread count quietly in the background
  const fetchUnreadCount = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const count = await notificationService.getUnreadCount();
      setUnreadCount(typeof count === 'number' ? count : 0);
    } catch (err) {
      // Background polling fails silently to avoid interrupting user activity
      console.warn('[NotificationContext] Failed to fetch unread count:', err.message);
    }
  }, [isAuthenticated]);

  // Fetch full list of notifications
  const fetchNotifications = useCallback(
    async (options = {}) => {
      if (!isAuthenticated) return;
      if (isFetchingRef.current) return;

      isFetchingRef.current = true;
      setLoading(true);
      setError(null);

      try {
        const unreadOnly = options.unreadOnly !== undefined ? options.unreadOnly : filterUnread;
        const res = await notificationService.getNotifications({
          page: options.page || 1,
          limit: options.limit || 20,
          unreadOnly
        });

        if (res && res.data) {
          setNotifications(res.data);
          if (typeof res.unreadCount === 'number') {
            setUnreadCount(res.unreadCount);
          }
        }
      } catch (err) {
        console.error('[NotificationContext] Failed to fetch notifications:', err);
        setError(err.message || 'Failed to load notifications');
      } finally {
        setLoading(false);
        isFetchingRef.current = false;
      }
    },
    [isAuthenticated, filterUnread]
  );

  // Mark a single notification as read
  const markAsRead = useCallback(async (notificationId) => {
    try {
      await notificationService.markAsRead(notificationId);

      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
      );

      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('[NotificationContext] Failed to mark notification as read:', err);
      throw err;
    }
  }, []);

  // Mark all notifications as read
  const markAllAsRead = useCallback(async () => {
    try {
      await notificationService.markAllAsRead();

      setNotifications((prev) =>
        prev.map((n) => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
      );

      setUnreadCount(0);
    } catch (err) {
      console.error('[NotificationContext] Failed to mark all notifications as read:', err);
      throw err;
    }
  }, []);

  // Set up 45-second polling with visibility pause and focus refresh
  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    // Initial fetch on sign-in
    fetchUnreadCount();

    const startPolling = () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        if (typeof document !== 'undefined' && !document.hidden) {
          fetchUnreadCount();
        }
      }, POLLING_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };

    // Pause while tab is hidden, refresh immediately and resume when visible
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        fetchUnreadCount();
        startPolling();
      }
    };

    // Refresh immediately when tab receives focus
    const handleWindowFocus = () => {
      if (!document.hidden) {
        fetchUnreadCount();
      }
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [isAuthenticated, user?._id, fetchUnreadCount]);

  const value = {
    notifications,
    unreadCount,
    loading,
    error,
    filterUnread,
    setFilterUnread,
    fetchNotifications,
    fetchUnreadCount,
    markAsRead,
    markAllAsRead,
    refresh: () => {
      fetchUnreadCount();
      fetchNotifications();
    }
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
