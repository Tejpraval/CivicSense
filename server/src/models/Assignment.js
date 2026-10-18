const mongoose = require('mongoose');
const path = require('path');
const Counter = require('./Counter');
const { incidentPriorities } = require('./Incident');

const assignmentStatuses = [
  'assigned',
  'accepted',
  'in_progress',
  'work_completed',
  'rework_required',
  'cancelled'
];

const assignmentPriorities = incidentPriorities || [
  'low',
  'medium',
  'high',
  'critical'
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

const assignmentEvidenceDraftSchema = new mongoose.Schema(
  {
    beforeImages: {
      type: [evidenceImageSchema],
      default: () => []
    },
    afterImages: {
      type: [evidenceImageSchema],
      default: () => []
    }
  },
  { _id: false }
);

const assignmentSchema = new mongoose.Schema(
  {
    assignmentReferenceId: {
      type: String,
      required: [true, 'Assignment reference ID is required'],
      unique: true,
      index: true,
      trim: true
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: [true, 'Incident ID is required'],
      index: true
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true
    },
    assignedWorkerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned by user ID is required'],
      index: true
    },
    priority: {
      type: String,
      enum: {
        values: assignmentPriorities,
        message: '{VALUE} is not a valid priority'
      },
      default: 'medium',
      index: true
    },
    status: {
      type: String,
      enum: {
        values: assignmentStatuses,
        message: '{VALUE} is not a valid assignment status'
      },
      default: 'assigned',
      index: true
    },
    instructions: {
      type: String,
      required: [true, 'Instructions are required'],
      trim: true,
      maxlength: [2000, 'Instructions cannot exceed 2000 characters']
    },
    scheduledDate: {
      type: Date,
      default: null
    },
    dueDate: {
      type: Date,
      default: null
    },
    acceptedAt: {
      type: Date,
      default: null
    },
    startedAt: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    },
    evidenceDraft: {
      type: assignmentEvidenceDraftSchema,
      default: () => ({ beforeImages: [], afterImages: [] })
    },
    crossDepartmentOverride: {
      type: Boolean,
      default: false
    },
    crossDepartmentReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: [2000, 'Cross-department override reason cannot exceed 2000 characters']
    }
  },
  {
    timestamps: true
  }
);

// Indexes
assignmentSchema.index({ incidentId: 1, status: 1 });
assignmentSchema.index({ assignedWorkerId: 1, status: 1 });
assignmentSchema.index({ department: 1 });
assignmentSchema.index({ createdAt: -1 });

/**
 * Generates a concurrency-safe unique assignment reference ID in format ASN-YYYY-XXXX.
 * Uses atomic sequence counter.
 * @returns {Promise<string>}
 */
const generateAssignmentReferenceId = async () => {
  const year = new Date().getFullYear();
  const counterId = `assignment_ref_${year}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  const seqNumber = String(counter.seq).padStart(4, '0');
  return `ASN-${year}-${seqNumber}`;
};

const Assignment = mongoose.model('Assignment', assignmentSchema);

module.exports = Assignment;
module.exports.assignmentStatuses = assignmentStatuses;
module.exports.assignmentPriorities = assignmentPriorities;
module.exports.generateAssignmentReferenceId = generateAssignmentReferenceId;
module.exports.evidenceImageSchema = evidenceImageSchema;
