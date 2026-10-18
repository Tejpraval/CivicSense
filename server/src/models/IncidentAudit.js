const mongoose = require('mongoose');

const incidentAuditActions = [
  'incident_created',
  'report_linked',
  'report_unlinked',
  'status_changed',
  'priority_changed',
  'department_assigned',
  'incident_resolved',
  'incident_rejected',
  'assignment_created',
  'assignment_accepted',
  'assignment_started',
  'evidence_uploaded',
  'work_submitted',
  'resolution_verified',
  'resolution_rejected',
  'resolution_analysis_completed',
  'citizen_confirmed',
  'citizen_disputed',
  'resolution_closed',
  'incident_reopened'
];


const incidentAuditSchema = new mongoose.Schema(
  {
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: [true, 'Incident ID is required'],
      index: true
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Actor User ID is required']
    },
    actorRole: {
      type: String,
      required: [true, 'Actor role is required'],
      enum: ['citizen', 'field_worker', 'supervisor', 'authority', 'admin']
    },
    action: {
      type: String,
      required: [true, 'Audit action is required'],
      enum: incidentAuditActions
    },
    affectedReportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      default: null,
      index: true
    },
    beforeState: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    afterState: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    reason: {
      type: String,
      trim: true,
      default: null
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  {
    timestamps: false,
    versionKey: false
  }
);

incidentAuditSchema.index({ incidentId: 1, timestamp: -1 });

module.exports = mongoose.model('IncidentAudit', incidentAuditSchema);
module.exports.incidentAuditActions = incidentAuditActions;
