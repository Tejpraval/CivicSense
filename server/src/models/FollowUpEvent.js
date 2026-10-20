const mongoose = require('mongoose');

const eventTypes = [
  'report_submitted',
  'report_updated',
  'incident_created',
  'incident_status_changed',
  'assignment_created',
  'assignment_accepted',
  'assignment_started',
  'assignment_completed',
  'assignment_rework_required',
  'assignment_overdue',
  'evidence_missing',
  'resolution_submitted',
  'resolution_verified',
  'resolution_rejected',
  'citizen_confirmed',
  'citizen_disputed',
  'incident_reopened',
  'worker_reassigned',
  'escalation_needed'
];

const entityTypes = ['report', 'incident', 'assignment', 'resolution', 'user'];

const eventStatuses = ['pending', 'processing', 'processed', 'failed', 'skipped'];

const followUpEventSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: eventTypes,
        message: '{VALUE} is not a valid event type'
      },
      index: true
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: {
        values: entityTypes,
        message: '{VALUE} is not a valid entity type'
      },
      index: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Entity ID is required'],
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    },
    status: {
      type: String,
      enum: {
        values: eventStatuses,
        message: '{VALUE} is not a valid event status'
      },
      default: 'pending',
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 5
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    lastAttemptAt: {
      type: Date,
      default: null
    },
    processedAt: {
      type: Date,
      default: null
    },
    error: {
      type: String,
      default: null,
      maxlength: 1000
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      unique: true,
      trim: true
    },
    rule: {
      type: String,
      trim: true,
      default: null
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    }
  },
  {
    timestamps: true
  }
);

// Compound indexes for polling queues and reconciliation queries
followUpEventSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
followUpEventSchema.index({ status: 1, lastAttemptAt: 1 });
followUpEventSchema.index({ entityType: 1, entityId: 1, eventType: 1 });
followUpEventSchema.index({ createdAt: -1 });

const FollowUpEvent = mongoose.model('FollowUpEvent', followUpEventSchema);

module.exports = FollowUpEvent;
module.exports.eventTypes = eventTypes;
module.exports.entityTypes = entityTypes;
module.exports.eventStatuses = eventStatuses;
