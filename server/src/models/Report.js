const mongoose = require('mongoose');

const reportCategories = [
  'roads',
  'garbage',
  'drainage',
  'water',
  'streetlights',
  'footpaths',
  'public_facilities',
  'traffic',
  'encroachment',
  'stray_animals',
  'other'
];

const reportStatuses = [
  'submitted',
  'under_review',
  'in_progress',
  'resolved',
  'rejected'
];

const reportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    referenceId: {
      type: String,
      required: [true, 'Reference ID is required'],
      unique: true,
      index: true,
      trim: true
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [150, 'Title cannot exceed 150 characters']
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters']
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: reportCategories,
        message: '{VALUE} is not a valid category'
      },
      lowercase: true,
      trim: true
    },
    location: {
      address: {
        type: String,
        required: [true, 'Location address is required'],
        trim: true
      },
      coordinates: {
        latitude: { type: Number, default: null },
        longitude: { type: Number, default: null }
      },
      geo: {
        type: {
          type: String,
          enum: ['Point'],
          default: 'Point'
        },
        coordinates: {
          type: [Number], // [longitude, latitude]
          default: [0, 0]
        }
      }
    },
    images: [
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
      }
    ],
    status: {
      type: String,
      enum: {
        values: reportStatuses,
        message: '{VALUE} is not a valid status'
      },
      default: 'submitted',
      index: true
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
      index: true
    },
    aiMetadata: {
      status: {
        type: String,
        enum: ['not_analyzed', 'processing', 'completed', 'partial_success', 'failed'],
        default: 'not_analyzed',
        index: true
      },
      triage: {
        status: {
          type: String,
          enum: ['pending', 'proposed', 'manual_review_required', 'skipped', 'failed', null],
          default: null,
          index: true
        },
        decision: { type: String, default: null },
        reason: { type: String, default: null },
        score: { type: Number, default: null },
        distanceMeters: { type: Number, default: null },
        actionType: { type: String, default: null },
        proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'ActionProposal', default: null },
        evaluatedAt: { type: Date, default: null },
        lastError: { type: String, default: null }
      },
      classification: {
        category: { type: String, default: null },
        confidence: { type: Number, default: null },
        normalizedDescription: { type: String, default: null },
        attributes: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
        model: { type: String, default: null },
        promptVersion: { type: String, default: null }
      },
      civicfix: {
        recommendation: {
          type: String,
          enum: ['PROCEED', 'REQUEST_CLARIFICATION', 'ABSTAIN', 'ESCALATE', null],
          default: null
        },
        finalReason: { type: String, default: null },
        category: { type: String, default: null },
        complaintUnderstanding: {
          categoryHint: { type: String, default: null },
          summary: { type: String, default: null },
          location: { type: String, default: null },
          issue: { type: String, default: null },
          previousComplaintMentioned: { type: Boolean, default: false },
          previousComplaintUnresolved: { type: Boolean, default: false },
          missingInformation: [{ type: String }],
          ambiguityDetected: { type: Boolean, default: false },
          unsupportedClaimDetected: { type: Boolean, default: false }
        },
        boundary: {
          status: { type: String, default: null },
          action: { type: String, default: null },
          reason: { type: String, default: null },
          allowRag: { type: Boolean, default: false }
        },
        retrieval: {
          workflowDocument: { type: String, default: null },
          score: { type: Number, default: null }
        },
        evidenceAssessment: {
          sufficiency: { type: String, default: null },
          missingInformation: [{ type: String }],
          conflictingInformation: [{ type: String }],
          evidenceSupported: { type: Boolean, default: false },
          rationale: { type: String, default: null }
        },
        evidenceGuard: {
          applied: { type: Boolean, default: false },
          reason: { type: String, default: null },
          originalSufficiency: { type: String, default: null },
          finalSufficiency: { type: String, default: null }
        },
        decision: {
          action: { type: String, default: null },
          rationale: { type: String, default: null }
        },
        decisionGuard: {
          applied: { type: Boolean, default: false },
          reason: { type: String, default: null },
          originalAction: { type: String, default: null },
          finalAction: { type: String, default: null }
        },
        taxonomyMapping: {
          civicfixCategory: { type: String, default: null },
          civicSenseCategory: { type: String, default: null },
          isExactMatch: { type: Boolean, default: false }
        },
        isStale: { type: Boolean, default: false },
        executionMetadata: {
          model: { type: String, default: null },
          pipelineVersion: { type: String, default: '1.0.0' },
          latencyMs: { type: Number, default: null },
          analyzedAt: { type: Date, default: null },
          runId: { type: String, default: null },
          visualEvidenceMode: {
            type: String,
            enum: ['consumed', 'degraded_text_only', 'text_only', 'none', null],
            default: null
          }
        }
      },
      vision: {
        status: {
          type: String,
          enum: ['not_analyzed', 'processing', 'completed', 'failed', 'unavailable'],
          default: 'not_analyzed',
          index: true
        },
        runId: { type: String, default: null },
        isStale: { type: Boolean, default: false },
        summary: { type: String, default: null },
        relevance: {
          type: String,
          enum: ['RELEVANT', 'IRRELEVANT', 'AMBIGUOUS', null],
          default: null
        },
        detectedIssue: { type: String, default: null },
        suggestedCategory: { type: String, default: null },
        categoryMatchesReport: { type: Boolean, default: null },
        contradictionDetected: { type: Boolean, default: false },
        contradictionReason: { type: String, default: null },
        attributes: [{
          name: { type: String },
          value: { type: mongoose.Schema.Types.Mixed },
          confidence: { type: Number }
        }],
        quality: {
          usability: {
            type: String,
            enum: ['USABLE', 'DEGRADED', 'UNUSABLE', null],
            default: null
          },
          isBlurry: { type: Boolean, default: false },
          isLowLight: { type: Boolean, default: false },
          isObstructed: { type: Boolean, default: false },
          qualityNotes: { type: String, default: null }
        },
        confidence: { type: Number, default: null },
        uncertaintyNotes: { type: String, default: null },
        model: { type: String, default: null },
        promptVersion: { type: String, default: null },
        failureCategory: { type: String, default: null },
        isRetryable: { type: Boolean, default: null },
        analyzedAt: { type: Date, default: null },
        errorMessage: { type: String, default: null }
      },
      analysisRunId: { type: String, default: null, index: true },
      analysisMode: {
        type: String,
        enum: ['civicfix', 'vision', 'comprehensive', null],
        default: null
      },
      processingStartedAt: { type: Date, default: null },
      analyzedAt: { type: Date, default: null },
      errorMessage: { type: String, default: null }
    }
  },

  {
    timestamps: true
  }
);

// GeoJSON 2dsphere index for location spatial queries
reportSchema.index({ 'location.geo': '2dsphere' });

module.exports = mongoose.model('Report', reportSchema);
module.exports.reportCategories = reportCategories;
module.exports.reportStatuses = reportStatuses;
