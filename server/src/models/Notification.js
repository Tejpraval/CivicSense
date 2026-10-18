const mongoose = require('mongoose');

const notificationTypes = [
  'work_dispatched',
  'assignment_accepted',
  'work_started',
  'resolution_submitted',
  'resolution_verified',
  'resolution_rejected',
  'work_overdue',
  'resolution_confirmed',
  'resolution_disputed',
  'incident_reopened'
];

const notificationPriorities = ['low', 'medium', 'high', 'critical'];

const recipientRoles = ['citizen', 'field_worker', 'supervisor', 'authority', 'admin'];

const relatedEntityTypes = ['assignment', 'incident', 'report', 'resolution'];

/**
 * Validates that an action URL is a safe, internal relative application path.
 * Disallows external URLs, protocols, protocol-relative slashes, and javascript:.
 * @param {string} url
 * @returns {boolean}
 */
const isSafeActionUrl = (url) => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  // Must start with a single slash
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  // Must not contain protocol schemes or javascript/data URIs
  if (trimmed.includes(':') || trimmed.includes('\\')) return false;
  // Reasonable length check
  return trimmed.length <= 500;
};

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Notification recipient is required'],
      index: true
    },
    recipientRole: {
      type: String,
      required: [true, 'Recipient role is required'],
      enum: {
        values: recipientRoles,
        message: '{VALUE} is not a valid recipient role'
      }
    },
    type: {
      type: String,
      required: [true, 'Notification type is required'],
      enum: {
        values: notificationTypes,
        message: '{VALUE} is not a valid notification type'
      },
      index: true
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [150, 'Notification title cannot exceed 150 characters']
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [1000, 'Notification message cannot exceed 1000 characters']
    },
    priority: {
      type: String,
      enum: {
        values: notificationPriorities,
        message: '{VALUE} is not a valid priority'
      },
      default: 'medium'
    },
    relatedEntity: {
      entityType: {
        type: String,
        required: [true, 'Related entity type is required'],
        enum: {
          values: relatedEntityTypes,
          message: '{VALUE} is not a valid related entity type'
        }
      },
      entityId: {
        type: mongoose.Schema.Types.ObjectId,
        required: [true, 'Related entity ID is required']
      }
    },
    actionUrl: {
      type: String,
      required: [true, 'Action URL is required'],
      trim: true,
      validate: {
        validator: isSafeActionUrl,
        message: 'Action URL must be a safe, internal relative path starting with /'
      }
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true
    },
    readAt: {
      type: Date,
      default: null
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      unique: true,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

// Compound indexes for high-frequency queries
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;
module.exports.notificationTypes = notificationTypes;
module.exports.notificationPriorities = notificationPriorities;
module.exports.recipientRoles = recipientRoles;
module.exports.relatedEntityTypes = relatedEntityTypes;
module.exports.isSafeActionUrl = isSafeActionUrl;
