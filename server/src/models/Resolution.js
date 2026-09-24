const mongoose = require('mongoose');

const resolutionVerificationStatuses = [
  'pending_supervisor',
  'verified',
  'rejected_by_supervisor'
];

const citizenFeedbackStatuses = [
  'pending',
  'confirmed',
  'disputed',
  'closed_by_policy'
];

const resolutionClosureStatuses = [
  'open',
  'closed'
];

const evidenceImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: [true, 'Image URL is required'],
      trim: true
    },
    originalName: {
      type: String,
      default: ''
    },
    mimeType: {
      type: String,
      default: ''
    },
    size: {
      type: Number,
      default: 0
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const resolutionSchema = new mongoose.Schema(
  {
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: [true, 'Incident ID is required'],
      index: true
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      required: [true, 'Assignment ID is required'],
      index: true
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Submitted by user ID is required'],
      index: true
    },
    summary: {
      type: String,
      required: [true, 'Summary is required'],
      trim: true,
      maxlength: [2000, 'Summary cannot exceed 2000 characters']
    },
    beforeImages: [evidenceImageSchema],
    afterImages: [evidenceImageSchema],
    verificationStatus: {
      type: String,
      enum: {
        values: resolutionVerificationStatuses,
        message: '{VALUE} is not a valid verification status'
      },
      default: 'pending_supervisor',
      index: true
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verificationNotes: {
      type: String,
      trim: true,
      default: null,
      maxlength: [2000, 'Verification notes cannot exceed 2000 characters']
    },
    citizenFeedback: {
      status: {
        type: String,
        enum: {
          values: citizenFeedbackStatuses,
          message: '{VALUE} is not a valid citizen feedback status'
        },
        default: 'pending',
        index: true
      },
      respondedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
      },
      respondedAt: {
        type: Date,
        default: null
      },
      feedbackRating: {
        type: Number,
        min: [1, 'Feedback rating must be at least 1'],
        max: [5, 'Feedback rating cannot exceed 5'],
        default: null
      },
      disputeReason: {
        type: String,
        trim: true,
        default: null,
        maxlength: [2000, 'Dispute reason cannot exceed 2000 characters']
      }
    },
    closureStatus: {
      type: String,
      enum: {
        values: resolutionClosureStatuses,
        message: '{VALUE} is not a valid closure status'
      },
      default: 'open',
      index: true
    },
    aiVerificationAssistance: {
      confidenceScore: {
        type: Number,
        default: null
      },
      detectedChanges: {
        type: String,
        default: null
      },
      isPlausibleFix: {
        type: Boolean,
        default: null
      },
      analyzedAt: {
        type: Date,
        default: null
      }
    }
  },
  {
    timestamps: true
  }
);

// Indexes
resolutionSchema.index({ incidentId: 1, verificationStatus: 1 });
resolutionSchema.index({ assignmentId: 1, verificationStatus: 1 });
resolutionSchema.index({ createdAt: -1 });

const Resolution = mongoose.model('Resolution', resolutionSchema);

module.exports = Resolution;
module.exports.resolutionVerificationStatuses = resolutionVerificationStatuses;
module.exports.citizenFeedbackStatuses = citizenFeedbackStatuses;
module.exports.resolutionClosureStatuses = resolutionClosureStatuses;
