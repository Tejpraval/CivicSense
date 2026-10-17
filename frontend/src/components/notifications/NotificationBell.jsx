import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import { formatRelativeTime } from '../../utils/formatTime';
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  ClipboardList,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  FileText,
  RotateCw,
  X
} from 'lucide-react';

/**
 * Validates that an action URL is safe for internal client navigation.
 * Disallows external URLs, protocols, protocol-relative slashes, and javascript:.
 * @param {string} url
 * @returns {boolean}
 */
const isSafeInternalUrl = (url) => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes(':') || trimmed.includes('\\')) return false;
  return trimmed.length <= 500;
};

/**
 * Maps notification types to corresponding Lucide icons and accent colors
 */
const getNotificationTypeConfig = (type) => {
  switch (type) {
    case 'work_dispatched':
      return {
        icon: ClipboardList,
        color: '#2563eb',
        bg: '#eff6ff'
      };
    case 'assignment_accepted':
      return {
        icon: Check,
        color: '#0d9488',
        bg: '#f0fdfa'
      };
    case 'work_started':
      return {
        icon: Clock,
        color: '#0284c7',
        bg: '#f0f9ff'
      };
    case 'resolution_submitted':
      return {
        icon: FileText,
        color: '#7c3aed',
        bg: '#f5f3ff'
      };
    case 'resolution_verified':
      return {
        icon: CheckCircle2,
        color: '#059669',
        bg: '#ecfdf5'
      };
    case 'resolution_rejected':
      return {
        icon: AlertTriangle,
        color: '#d97706',
        bg: '#fffbeb'
      };
    case 'work_overdue':
      return {
        icon: AlertOctagon,
        color: '#dc2626',
        bg: '#fef2f2'
      };
    default:
      return {
        icon: Bell,
        color: '#475569',
        bg: '#f1f5f9'
      };
  }
};

export default function NotificationBell() {
  const {
    notifications,
    unreadCount,
    loading,
    error,
    filterUnread,
    setFilterUnread,
    fetchNotifications,
    markAsRead,
    markAllAsRead
  } = useNotifications();

  const [isOpen, setIsOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // When opening dropdown, fetch latest notifications
  const toggleDropdown = () => {
    if (!isOpen) {
      fetchNotifications();
    }
    setIsOpen(!isOpen);
  };

  const handleFilterToggle = (unreadOnly) => {
    setFilterUnread(unreadOnly);
    fetchNotifications({ unreadOnly });
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllAsRead();
    } catch (err) {
      console.error('Failed to mark all as read', err);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleNotificationClick = async (notif) => {
    // Mark as read in background if unread
    if (!notif.isRead) {
      markAsRead(notif._id).catch(() => {});
    }

    setIsOpen(false);

    // Validate safe internal navigation
    if (notif.actionUrl && isSafeInternalUrl(notif.actionUrl)) {
      navigate(notif.actionUrl);
    }
  };

  const handleMarkSingleRead = async (e, notifId) => {
    e.stopPropagation();
    try {
      await markAsRead(notifId);
    } catch (err) {
      console.error('Failed to mark notification as read', err);
    }
  };

  const badgeText = unreadCount > 99 ? '99+' : unreadCount;

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        className="btn btn-outline"
        onClick={toggleDropdown}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
        style={{
          position: 'relative',
          padding: '0.5rem',
          borderRadius: 'var(--radius-full)',
          width: '38px',
          height: '38px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backgroundColor: isOpen ? 'var(--color-surface-hover)' : 'transparent',
          border: '1px solid var(--color-border)',
          transition: 'all 0.15s ease'
        }}
      >
        <Bell size={18} color="var(--color-text-secondary)" />
        {unreadCount > 0 && (
          <span
            className="notification-badge"
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              backgroundColor: 'var(--color-danger)',
              color: '#ffffff',
              fontSize: '0.65rem',
              fontWeight: 700,
              padding: '0.1rem 0.35rem',
              borderRadius: '9999px',
              minWidth: '18px',
              height: '18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 0 2px var(--color-surface)',
              lineHeight: 1
            }}
          >
            {badgeText}
          </span>
        )}
      </button>

      {/* Popover Dropdown Panel */}
      {isOpen && (
        <div
          className="notification-dropdown"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '380px',
            maxWidth: 'calc(100vw - 24px)',
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '520px',
            overflow: 'hidden',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'var(--color-surface-muted)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                Notifications
              </span>
              {unreadCount > 0 && (
                <span
                  style={{
                    backgroundColor: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    padding: '0.1rem 0.45rem',
                    borderRadius: 'var(--radius-full)',
                    fontSize: 'var(--font-size-xs)',
                    fontWeight: 600
                  }}
                >
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                type="button"
                onClick={handleMarkAll}
                disabled={unreadCount === 0 || markingAll}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: unreadCount > 0 && !markingAll ? 'pointer' : 'default',
                  color: unreadCount > 0 ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  padding: '0.25rem 0.4rem',
                  borderRadius: 'var(--radius-sm)'
                }}
                title="Mark all notifications as read"
              >
                <CheckCheck size={14} />
                <span>Mark all read</span>
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-text-muted)',
                  cursor: 'pointer',
                  padding: '0.2rem',
                  display: 'flex',
                  alignItems: 'center'
                }}
                aria-label="Close notifications panel"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div
            style={{
              display: 'flex',
              padding: '0.5rem 1rem',
              gap: '0.5rem',
              borderBottom: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)'
            }}
          >
            <button
              type="button"
              onClick={() => handleFilterToggle(false)}
              style={{
                background: !filterUnread ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                color: !filterUnread ? 'var(--color-text-inverse)' : 'var(--color-text-secondary)',
                border: 'none',
                borderRadius: 'var(--radius-full)',
                padding: '0.2rem 0.65rem',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => handleFilterToggle(true)}
              style={{
                background: filterUnread ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                color: filterUnread ? 'var(--color-text-inverse)' : 'var(--color-text-secondary)',
                border: 'none',
                borderRadius: 'var(--radius-full)',
                padding: '0.2rem 0.65rem',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Unread only
            </button>
          </div>

          {/* Body: Notifications List */}
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {loading && notifications.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                <RotateCw size={22} className="spin" style={{ margin: '0 auto 0.5rem auto' }} />
                <div style={{ fontSize: 'var(--font-size-xs)' }}>Loading notifications...</div>
              </div>
            ) : error ? (
              <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                <div style={{ color: 'var(--color-danger)', fontSize: 'var(--font-size-xs)', marginBottom: '0.75rem' }}>
                  {error}
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => fetchNotifications()}
                  style={{ fontSize: 'var(--font-size-xs)', padding: '0.35rem 0.75rem' }}
                >
                  <RotateCw size={12} />
                  <span>Retry</span>
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div style={{ padding: '2.5rem 1.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                <Bell size={28} style={{ margin: '0 auto 0.5rem auto', opacity: 0.4 }} />
                <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {filterUnread ? 'No unread notifications' : 'No notifications yet'}
                </div>
                <div style={{ fontSize: 'var(--font-size-xs)', marginTop: '0.25rem' }}>
                  {filterUnread
                    ? 'All your notifications are marked as read.'
                    : 'Important updates regarding your work and reports will appear here.'}
                </div>
              </div>
            ) : (
              notifications.map((notif) => {
                const config = getNotificationTypeConfig(notif.type);
                const IconComponent = config.icon;

                return (
                  <div
                    key={notif._id}
                    onClick={() => handleNotificationClick(notif)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        handleNotificationClick(notif);
                      }
                    }}
                    style={{
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      gap: '0.75rem',
                      borderBottom: '1px solid var(--color-border)',
                      backgroundColor: notif.isRead ? 'var(--color-surface)' : 'var(--color-primary-light)',
                      borderLeft: notif.isRead ? '3px solid transparent' : '3px solid var(--color-primary)',
                      cursor: 'pointer',
                      transition: 'background-color 0.15s ease',
                      position: 'relative'
                    }}
                  >
                    {/* Icon Badge */}
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: config.bg,
                        color: config.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <IconComponent size={18} />
                    </div>

                    {/* Content */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span
                          style={{
                            fontSize: 'var(--font-size-xs)',
                            fontWeight: notif.isRead ? 600 : 700,
                            color: 'var(--color-text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {notif.title}
                        </span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            color: 'var(--color-text-muted)',
                            flexShrink: 0
                          }}
                        >
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 'var(--font-size-xs)',
                          color: 'var(--color-text-secondary)',
                          marginTop: '0.25rem',
                          lineHeight: 1.4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}
                      >
                        {notif.message}
                      </div>

                      {/* Footer Meta & Actions */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: '0.4rem'
                        }}
                      >
                        {(notif.priority === 'high' || notif.priority === 'critical') && (
                          <span
                            className="badge badge-danger"
                            style={{ fontSize: '0.65rem', padding: '0.05rem 0.35rem' }}
                          >
                            {notif.priority}
                          </span>
                        )}

                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={(e) => handleMarkSingleRead(e, notif._id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--color-primary)',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              marginLeft: 'auto',
                              padding: '0.1rem 0.3rem'
                            }}
                            title="Mark as read"
                          >
                            <Check size={12} />
                            <span>Mark read</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
