const mongoose = require('mongoose');
const { reportCategories } = require('./Report');

const incidentStatuses = [
  'open',
  'investigating',
  'in_progress',
  'resolved',
  'rejected'
];

const incidentPriorities = [
  'low',
  'medium',
  'high',
  'critical'
];

const incidentSchema = new mongoose.Schema(
  {
    referenceId: {
      type: String,
      required: [true, 'Incident reference ID is required'],
      unique: true,
      index: true,
      trim: true
    },
    title: {
      type: String,
      required: [true, 'Incident title is required'],
      trim: true,
      maxlength: [150, 'Incident title cannot exceed 150 characters']
    },
    category: {
      type: String,
      required: [true, 'Incident category is required'],
      enum: {
        values: reportCategories,
        message: '{VALUE} is not a valid category'
      },
      lowercase: true,
      trim: true,
      index: true
    },
    status: {
      type: String,
      enum: {
        values: incidentStatuses,
        message: '{VALUE} is not a valid incident status'
      },
      default: 'open',
      index: true
    },
    priority: {
      type: String,
      enum: {
        values: incidentPriorities,
        message: '{VALUE} is not a valid incident priority'
      },
      default: 'medium',
      index: true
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
    primaryReportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      required: [true, 'Primary report ID is required'],
      index: true
    },
    reportIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Report',
        required: true
      }
    ],
    assignedDepartment: {
      type: String,
      trim: true,
      default: null
    },
    activeAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      default: null,
      index: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator User ID is required'],
      index: true
    },
    confirmedAt: {
      type: Date,
      default: Date.now
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    rejectedAt: {
      type: Date,
      default: null
    },
    reopenCount: {
      type: Number,
      default: 0
    },
    lastReopenedAt: {
      type: Date,
      default: null
    },
    lastReopenedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reopenReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: [2000, 'Reopen reason cannot exceed 2000 characters']
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Virtual field for reportCount
incidentSchema.virtual('reportCount').get(function () {
  return Array.isArray(this.reportIds) ? this.reportIds.length : 0;
});

// Indexes
incidentSchema.index({ 'location.geo': '2dsphere' });
incidentSchema.index({ status: 1, priority: 1 });
incidentSchema.index({ reportIds: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
module.exports.incidentStatuses = incidentStatuses;
module.exports.incidentPriorities = incidentPriorities;
