const mongoose = require('mongoose');

const actionTypes = [
  'assign_worker',
  'send_notification',
  'escalate_issue',
  'request_rework',
  'update_priority',
  'create_incident',
  'link_report'
];

const targetEntityTypes = ['incident', 'assignment', 'report', 'resolution'];

const actionStatuses = [
  'pending_approval',
  'approved',
  'executing',
  'rejected',
  'executed',
  'expired',
  'failed'
];

const actionProposalSchema = new mongoose.Schema(
  {
    actionType: {
      type: String,
      required: [true, 'Action type is required'],
      enum: {
        values: actionTypes,
        message: '{VALUE} is not a valid action type'
      },
      index: true
    },
    targetEntity: {
      entityType: {
        type: String,
        required: [true, 'Target entity type is required'],
        enum: {
          values: targetEntityTypes,
          message: '{VALUE} is not a valid target entity type'
        }
      },
      entityId: {
        type: mongoose.Schema.Types.ObjectId,
        required: [true, 'Target entity ID is required'],
        index: true
      }
    },
    parameters: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Action parameters are required'],
      default: () => ({})
    },
    status: {
      type: String,
      enum: {
        values: actionStatuses,
        message: '{VALUE} is not a valid action status'
      },
      default: 'pending_approval',
      index: true
    },
    reason: {
      type: String,
      required: [true, 'Justification reason is required'],
      trim: true,
      maxlength: [1000, 'Reason cannot exceed 1000 characters']
    },
    proposedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    proposedByRole: {
      type: String,
      default: 'agent'
    },
    origin: {
      type: String,
      enum: ['manual', 'autonomous_agent', 'follow_up_remediation'],
      default: 'manual',
      index: true
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    rejectionReason: {
      type: String,
      default: null,
      maxlength: [500, 'Rejection reason cannot exceed 500 characters']
    },
    executedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    executedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true
    },
    executionResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      unique: true,
      sparse: true,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

// Compound indexes for listing pending proposals by target entity and status
actionProposalSchema.index({ status: 1, expiresAt: 1, createdAt: -1 });
actionProposalSchema.index({ 'targetEntity.entityType': 1, 'targetEntity.entityId': 1, status: 1 });

const ActionProposal = mongoose.model('ActionProposal', actionProposalSchema);

module.exports = ActionProposal;
module.exports.actionTypes = actionTypes;
module.exports.targetEntityTypes = targetEntityTypes;
module.exports.actionStatuses = actionStatuses;
