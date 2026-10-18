const mongoose = require('mongoose');
const path = require('path');

const resolutionVerificationStatuses = [
  'pending_supervisor',
  'verified',
  'rejected_by_supervisor'
];

const citizenFeedbackStatuses = [
  'pending',
  'confirmed',
  'disputed',
  'closed_by_policy',
  'reopened'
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
    filename: {
      type: String,
      default: function () {
        return this.url ? path.basename(this.url) : '';
      },
      trim: true
    },
    originalName: {
      type: String,
      default: ''
    },
    mimeType: {
      type: String,
      default: 'image/webp'
    },
    size: {
      type: Number,
      default: 0
    },
    dimensions: {
      width: { type: Number, default: null },
      height: { type: Number, default: null }
    },
    caption: {
      type: String,
      trim: true,
      maxlength: [500, 'Caption cannot exceed 500 characters'],
      default: null
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    },
    cycle: {
      type: Number,
      default: 1
    }
  },
  { _id: false }
);

const aiVerificationAssistanceSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'degraded', 'skipped'],
      default: 'pending'
    },
    summary: {
      type: String,
      default: null
    },
    detectedIssue: {
      type: String,
      default: null
    },
    detectedFix: {
      type: String,
      default: null
    },
    isPlausibleFix: {
      type: Boolean,
      default: null
    },
    confidence: {
      type: Number,
      min: 0.0,
      max: 1.0,
      default: null
    },
    quality: {
      usability: {
        type: String,
        enum: ['USABLE', 'DEGRADED', 'UNUSABLE'],
        default: 'USABLE'
      },
      isBlurry: { type: Boolean, default: false },
      isLowLight: { type: Boolean, default: false },
      isObstructed: { type: Boolean, default: false },
      qualityNotes: { type: String, default: null }
    },
    relevance: {
      type: String,
      enum: ['RELEVANT', 'IRRELEVANT', 'AMBIGUOUS'],
      default: 'RELEVANT'
    },
    contradictionDetected: {
      type: Boolean,
      default: false
    },
    contradictionReason: {
      type: String,
      default: null
    },
    uncertaintyNotes: {
      type: String,
      default: null
    },
    model: {
      type: String,
      default: null
    },
    promptVersion: {
      type: String,
      default: null
    },
    analyzedAt: {
      type: Date,
      default: null
    },
    errorMessage: {
      type: String,
      default: null
    }
  },
  { _id: false }
);

const currentSubmissionSchema = new mongoose.Schema(
  {
    cycle: {
      type: Number,
      default: 1
    },
    summary: {
      type: String,
      required: [true, 'Summary is required'],
      trim: true,
      maxlength: [2000, 'Summary cannot exceed 2000 characters']
    },
    beforeImages: [evidenceImageSchema],
    afterImages: [evidenceImageSchema],
    aiVerificationAssistance: {
      type: aiVerificationAssistanceSchema,
      default: () => ({})
    },
    submittedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const resolutionSubmissionHistorySchema = new mongoose.Schema(
  {
    cycle: {
      type: Number,
      required: true
    },
    summary: {
      type: String,
      required: true,
      trim: true
    },
    beforeImages: [evidenceImageSchema],
    afterImages: [evidenceImageSchema],
    aiVerificationAssistance: {
      type: aiVerificationAssistanceSchema,
      default: () => ({})
    },
    submittedAt: {
      type: Date,
      default: Date.now
    },
    supervisorDecision: {
      type: String,
      enum: ['rejected_by_supervisor'],
      required: true
    },
    rejectionReason: {
      type: String,
      required: true
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    reviewedAt: {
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
    currentCycle: {
      type: Number,
      default: 1
    },
    currentSubmission: {
      type: currentSubmissionSchema,
      default: null
    },
    submissionHistory: {
      type: [resolutionSubmissionHistorySchema],
      default: () => []
    },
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
      },
      comments: {
        type: String,
        trim: true,
        default: null,
        maxlength: [2000, 'Comments cannot exceed 2000 characters']
      },
      confirmationMethod: {
        type: String,
        enum: ['direct_authenticated', 'otp_verified', 'demo_otp', 'worker_presented_code'],
        default: 'direct_authenticated'
      },
      reopeningEvidence: [evidenceImageSchema]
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
      type: aiVerificationAssistanceSchema,
      default: () => ({})
    },
    repairConfirmation: {
      codeEncrypted: {
        type: String,
        default: null
      },
      generatedAt: {
        type: Date,
        default: null
      },
      expiresAt: {
        type: Date,
        default: null
      }
    }
  },
  {
    timestamps: true
  }
);

// Synchronization Hook: Ensure currentSubmission and root fields remain seamlessly synchronized
resolutionSchema.pre('save', function () {
  if (!this.currentSubmission) {
    this.currentSubmission = {
      cycle: this.currentCycle || 1,
      summary: this.summary || '',
      beforeImages: this.beforeImages || [],
      afterImages: this.afterImages || [],
      aiVerificationAssistance: this.aiVerificationAssistance || {},
      submittedAt: this.createdAt || new Date()
    };
  } else {
    // If currentSubmission was updated, sync top-level fields for backwards compatibility
    if (this.currentSubmission.summary && this.currentSubmission.summary !== this.summary) {
      this.summary = this.currentSubmission.summary;
    }
    if (this.currentSubmission.beforeImages) {
      this.beforeImages = this.currentSubmission.beforeImages;
    }
    if (this.currentSubmission.afterImages) {
      this.afterImages = this.currentSubmission.afterImages;
    }
    if (this.currentSubmission.aiVerificationAssistance) {
      this.aiVerificationAssistance = this.currentSubmission.aiVerificationAssistance;
    }
    if (this.currentSubmission.cycle) {
      this.currentCycle = this.currentSubmission.cycle;
    }
  }
});

// Indexes
resolutionSchema.index({ incidentId: 1, verificationStatus: 1 });
resolutionSchema.index({ assignmentId: 1, verificationStatus: 1 });
resolutionSchema.index({ createdAt: -1 });

const Resolution = mongoose.model('Resolution', resolutionSchema);

module.exports = Resolution;
module.exports.resolutionVerificationStatuses = resolutionVerificationStatuses;
module.exports.citizenFeedbackStatuses = citizenFeedbackStatuses;
module.exports.resolutionClosureStatuses = resolutionClosureStatuses;
module.exports.evidenceImageSchema = evidenceImageSchema;
module.exports.aiVerificationAssistanceSchema = aiVerificationAssistanceSchema;
module.exports.resolutionSubmissionHistorySchema = resolutionSubmissionHistorySchema;
