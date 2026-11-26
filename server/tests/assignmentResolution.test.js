const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const IncidentAudit = require('../src/models/IncidentAudit');
const { generateAssignmentReferenceId } = require('../src/models/Assignment');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('M4C.2 — Data Models & Core Schemas Suite', () => {
  let citizenUser;
  let fieldWorkerUser;
  let supervisorUser;
  let authorityUser;
  let testReport;
  let testIncident;

  beforeEach(async () => {
    citizenUser = await User.create({
      name: 'Alice Citizen',
      email: 'alice@example.com',
      password: 'Password123',
      role: 'citizen'
    });

    fieldWorkerUser = await User.create({
      name: 'Bob Worker',
      email: 'bob@example.com',
      password: 'Password123',
      role: 'field_worker'
    });

    supervisorUser = await User.create({
      name: 'Sarah Supervisor',
      email: 'sarah@example.com',
      password: 'Password123',
      role: 'supervisor'
    });

    authorityUser = await User.create({
      name: 'Arthur Authority',
      email: 'arthur@example.com',
      password: 'Password123',
      role: 'authority'
    });

    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20260924-TEST',
      title: 'Water pipe leak on 5th Ave',
      description: 'Major leak creating standing water on the street.',
      category: 'water',
      location: {
        address: '5th Ave & Main St',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      status: 'in_progress'
    });

    testIncident = await Incident.create({
      referenceId: 'INC-2026-0001',
      title: 'Water pipe rupture at 5th Ave',
      category: 'water',
      status: 'open',
      priority: 'high',
      location: {
        address: '5th Ave & Main St',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'Water Supply & Sewerage Board',
      createdBy: authorityUser._id
    });
  });

  describe('1. User Role Extensions', () => {
    it('should accept field_worker and supervisor as valid roles in User model', async () => {
      expect(fieldWorkerUser.role).toBe('field_worker');
      expect(supervisorUser.role).toBe('supervisor');
      expect(citizenUser.role).toBe('citizen');
      expect(authorityUser.role).toBe('authority');
    });

    it('should reject invalid user role in User model', async () => {
      let error;
      try {
        await User.create({
          name: 'Invalid User',
          email: 'invalid@example.com',
          password: 'Password123',
          role: 'superhero'
        });
      } catch (err) {
        error = err;
      }
      expect(error).toBeDefined();
      expect(error.errors.role).toBeDefined();
    });

    it('should register citizen by default when no role is provided', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Default Role Citizen',
          email: 'default_role@example.com',
          password: 'Password123'
        });
      expect(res.statusCode).toBe(201);
      expect(res.body.data.user.role).toBe('citizen');
    });

    it('should register citizen when role=citizen is explicitly provided', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Explicit Citizen',
          email: 'explicit_citizen@example.com',
          password: 'Password123',
          role: 'citizen'
        });
      expect(res.statusCode).toBe(201);
      expect(res.body.data.user.role).toBe('citizen');
    });

    it('should reject public registration attempting privileged roles (field_worker, supervisor, authority, admin)', async () => {
      const privilegedRoles = ['field_worker', 'supervisor', 'authority', 'admin'];

      for (const role of privilegedRoles) {
        const res = await request(app)
          .post('/api/auth/register')
          .send({
            name: `Attacker ${role}`,
            email: `attacker_${role}@example.com`,
            password: 'Password123',
            role
          });

        expect(res.statusCode).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error).toBe('Validation Error');
        expect(res.body.details).toContain('Public registration is restricted to citizen accounts only');
      }
    });

    it('should allow model-level creation of all 5 roles for backend and seed provisioning', async () => {
      const roles = ['citizen', 'field_worker', 'supervisor', 'authority', 'admin'];
      for (const role of roles) {
        const user = await User.create({
          name: `Provisioned ${role}`,
          email: `provisioned_${role}@example.com`,
          password: 'Password123',
          role
        });
        expect(user.role).toBe(role);
      }
    });
  });

  describe('2. Assignment Reference ID Generation', () => {
    it('should generate concurrency-safe formatted reference IDs (ASN-YYYY-XXXX)', async () => {
      const year = new Date().getFullYear();
      const ref1 = await generateAssignmentReferenceId();
      const ref2 = await generateAssignmentReferenceId();

      expect(ref1).toMatch(new RegExp(`^ASN-${year}-\\d{4}$`));
      expect(ref2).toMatch(new RegExp(`^ASN-${year}-\\d{4}$`));
      expect(ref1).not.toBe(ref2);
    });

    it('should produce unique IDs under concurrent generation', async () => {
      const promises = Array.from({ length: 10 }, () => generateAssignmentReferenceId());
      const ids = await Promise.all(promises);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(10);
    });
  });

  describe('3. Assignment Model Validation & Defaults', () => {
    it('should create a valid assignment with default status and priority', async () => {
      const refId = await generateAssignmentReferenceId();
      const assignment = await Assignment.create({
        assignmentReferenceId: refId,
        incidentId: testIncident._id,
        department: 'Water Supply & Sewerage Board',
        assignedWorkerId: fieldWorkerUser._id,
        assignedBy: authorityUser._id,
        instructions: 'Replace damaged 4-inch pipe section and restore road surface.'
      });

      expect(assignment.assignmentReferenceId).toBe(refId);
      expect(assignment.status).toBe('assigned');
      expect(assignment.priority).toBe('medium');
      expect(assignment.instructions).toBe('Replace damaged 4-inch pipe section and restore road surface.');
      expect(assignment.assignedWorkerId.toString()).toBe(fieldWorkerUser._id.toString());
      expect(assignment.assignedBy.toString()).toBe(authorityUser._id.toString());
      expect(assignment.createdAt).toBeDefined();
    });

    it('should permit null assignedWorkerId for initial unassigned dispatch', async () => {
      const refId = await generateAssignmentReferenceId();
      const assignment = await Assignment.create({
        assignmentReferenceId: refId,
        incidentId: testIncident._id,
        department: 'Water Supply & Sewerage Board',
        assignedWorkerId: null,
        assignedBy: authorityUser._id,
        instructions: 'Pending crew assignment.'
      });

      expect(assignment.assignedWorkerId).toBeNull();
      expect(assignment.status).toBe('assigned');
    });

    it('should reject invalid assignment status and priority enums', async () => {
      const refId = await generateAssignmentReferenceId();

      await expect(
        Assignment.create({
          assignmentReferenceId: refId,
          incidentId: testIncident._id,
          department: 'Water',
          assignedBy: authorityUser._id,
          instructions: 'Fix issue',
          status: 'invalid_status'
        })
      ).rejects.toThrow();

      await expect(
        Assignment.create({
          assignmentReferenceId: `${refId}-2`,
          incidentId: testIncident._id,
          department: 'Water',
          assignedBy: authorityUser._id,
          instructions: 'Fix issue',
          priority: 'urgent_danger'
        })
      ).rejects.toThrow();
    });

    it('should reject missing required fields on Assignment', async () => {
      await expect(
        Assignment.create({
          incidentId: testIncident._id
        })
      ).rejects.toThrow();
    });

    it('should enforce instructions max length of 2000 characters', async () => {
      const refId = await generateAssignmentReferenceId();
      const longInstructions = 'A'.repeat(2001);

      await expect(
        Assignment.create({
          assignmentReferenceId: refId,
          incidentId: testIncident._id,
          department: 'Water',
          assignedBy: authorityUser._id,
          instructions: longInstructions
        })
      ).rejects.toThrow(/cannot exceed 2000 characters/i);
    });

    it('should enforce uniqueness of assignmentReferenceId', async () => {
      const refId = 'ASN-2026-9999';
      await Assignment.create({
        assignmentReferenceId: refId,
        incidentId: testIncident._id,
        department: 'Water',
        assignedBy: authorityUser._id,
        instructions: 'Initial task'
      });

      let duplicateError;
      try {
        await Assignment.create({
          assignmentReferenceId: refId,
          incidentId: testIncident._id,
          department: 'Water',
          assignedBy: authorityUser._id,
          instructions: 'Duplicate task'
        });
      } catch (err) {
        duplicateError = err;
      }
      expect(duplicateError).toBeDefined();
      expect(duplicateError.code).toBe(11000); // MongoDB duplicate key code
    });
  });

  describe('4. Resolution Model Validation & Defaults', () => {
    let testAssignment;

    beforeEach(async () => {
      const refId = await generateAssignmentReferenceId();
      testAssignment = await Assignment.create({
        assignmentReferenceId: refId,
        incidentId: testIncident._id,
        department: 'Water Supply & Sewerage Board',
        assignedWorkerId: fieldWorkerUser._id,
        assignedBy: supervisorUser._id,
        instructions: 'Repair the water line.'
      });
    });

    it('should create a valid Resolution with default statuses and subdocuments', async () => {
      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: fieldWorkerUser._id,
        summary: 'Replaced ruptured valve and repaved trench.',
        beforeImages: [
          {
            url: '/api/resolutions/res1/evidence/before-1.webp',
            originalName: 'pothole_before.jpg',
            mimeType: 'image/webp',
            size: 154000
          }
        ],
        afterImages: [
          {
            url: '/api/resolutions/res1/evidence/after-1.webp',
            originalName: 'pothole_after.jpg',
            mimeType: 'image/webp',
            size: 162000
          }
        ]
      });

      expect(resolution.verificationStatus).toBe('pending_supervisor');
      expect(resolution.citizenFeedback.status).toBe('pending');
      expect(resolution.closureStatus).toBe('open');
      expect(resolution.beforeImages.length).toBe(1);
      expect(resolution.afterImages.length).toBe(1);
      expect(resolution.summary).toBe('Replaced ruptured valve and repaved trench.');
      expect(resolution.submittedBy.toString()).toBe(fieldWorkerUser._id.toString());
    });

    it('should reject invalid verificationStatus, citizenFeedback.status, and closureStatus', async () => {
      await expect(
        Resolution.create({
          incidentId: testIncident._id,
          assignmentId: testAssignment._id,
          submittedBy: fieldWorkerUser._id,
          summary: 'Work complete',
          verificationStatus: 'auto_verified'
        })
      ).rejects.toThrow();

      await expect(
        Resolution.create({
          incidentId: testIncident._id,
          assignmentId: testAssignment._id,
          submittedBy: fieldWorkerUser._id,
          summary: 'Work complete',
          citizenFeedback: { status: 'rejected_forever' }
        })
      ).rejects.toThrow();

      await expect(
        Resolution.create({
          incidentId: testIncident._id,
          assignmentId: testAssignment._id,
          submittedBy: fieldWorkerUser._id,
          summary: 'Work complete',
          closureStatus: 'permanently_sealed'
        })
      ).rejects.toThrow();
    });

    it('should enforce rating bounds on citizenFeedback (1 to 5)', async () => {
      await expect(
        Resolution.create({
          incidentId: testIncident._id,
          assignmentId: testAssignment._id,
          submittedBy: fieldWorkerUser._id,
          summary: 'Work complete',
          citizenFeedback: {
            status: 'confirmed',
            feedbackRating: 6
          }
        })
      ).rejects.toThrow(/cannot exceed 5/i);

      await expect(
        Resolution.create({
          incidentId: testIncident._id,
          assignmentId: testAssignment._id,
          submittedBy: fieldWorkerUser._id,
          summary: 'Work complete',
          citizenFeedback: {
            status: 'confirmed',
            feedbackRating: 0
          }
        })
      ).rejects.toThrow(/must be at least 1/i);
    });

    it('should support populating incident, assignment, and actor references', async () => {
      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: fieldWorkerUser._id,
        summary: 'Completed work order successfully.'
      });

      const populated = await Resolution.findById(resolution._id)
        .populate('incidentId', 'referenceId title category status')
        .populate('assignmentId', 'assignmentReferenceId status instructions')
        .populate('submittedBy', 'name email role');

      expect(populated.incidentId.referenceId).toBe('INC-2026-0001');
      expect(populated.assignmentId.assignmentReferenceId).toBe(testAssignment.assignmentReferenceId);
      expect(populated.submittedBy.name).toBe('Bob Worker');
      expect(populated.submittedBy.role).toBe('field_worker');
    });
  });

  describe('5. Incident Model Invariants & activeAssignmentId', () => {
    it('should preserve existing Incident.status enum without "closed"', async () => {
      const allowedStatuses = ['open', 'investigating', 'in_progress', 'resolved', 'rejected'];
      expect(Incident.incidentStatuses).toEqual(allowedStatuses);

      // Verify saving invalid status "closed" on Incident is rejected
      testIncident.status = 'closed';
      await expect(testIncident.save()).rejects.toThrow();
    });

    it('should support optional activeAssignmentId pointer on Incident', async () => {
      const refId = await generateAssignmentReferenceId();
      const assignment = await Assignment.create({
        assignmentReferenceId: refId,
        incidentId: testIncident._id,
        department: 'Water',
        assignedBy: authorityUser._id,
        instructions: 'Urgent repair'
      });

      testIncident.activeAssignmentId = assignment._id;
      await testIncident.save();

      const refreshedIncident = await Incident.findById(testIncident._id).populate('activeAssignmentId');
      expect(refreshedIncident.activeAssignmentId).toBeDefined();
      expect(refreshedIncident.activeAssignmentId.assignmentReferenceId).toBe(refId);
    });

    it('should support reopening resolved or rejected incidents (Phase 4B backward compatibility)', async () => {
      testIncident.status = 'resolved';
      testIncident.resolvedAt = new Date();
      await testIncident.save();

      expect(testIncident.status).toBe('resolved');

      // Reopen incident to investigating
      testIncident.status = 'investigating';
      await testIncident.save();

      const reloaded = await Incident.findById(testIncident._id);
      expect(reloaded.status).toBe('investigating');
    });
  });

  describe('6. IncidentAudit Action & Role Extensions', () => {
    it('should accept Phase 4C actions with various actor roles', async () => {
      const phase4cAudits = [
        {
          action: 'assignment_created',
          actorId: authorityUser._id,
          actorRole: 'authority',
          reason: 'Dispatched crew'
        },
        {
          action: 'assignment_accepted',
          actorId: fieldWorkerUser._id,
          actorRole: 'field_worker',
          reason: 'Worker accepted work order'
        },
        {
          action: 'assignment_started',
          actorId: fieldWorkerUser._id,
          actorRole: 'field_worker',
          reason: 'Worker arrived on site'
        },
        {
          action: 'work_submitted',
          actorId: fieldWorkerUser._id,
          actorRole: 'field_worker',
          reason: 'Worker uploaded resolution evidence'
        },
        {
          action: 'resolution_verified',
          actorId: supervisorUser._id,
          actorRole: 'supervisor',
          reason: 'Supervisor approved photo evidence'
        },
        {
          action: 'citizen_confirmed',
          actorId: citizenUser._id,
          actorRole: 'citizen',
          reason: 'Citizen satisfied with repair'
        },
        {
          action: 'citizen_disputed',
          actorId: citizenUser._id,
          actorRole: 'citizen',
          reason: 'Issue persists on site'
        },
        {
          action: 'resolution_closed',
          actorId: supervisorUser._id,
          actorRole: 'supervisor',
          reason: 'Resolution finalized'
        }
      ];

      for (const item of phase4cAudits) {
        const audit = await IncidentAudit.create({
          incidentId: testIncident._id,
          actorId: item.actorId,
          actorRole: item.actorRole,
          action: item.action,
          reason: item.reason
        });
        expect(audit._id).toBeDefined();
        expect(audit.action).toBe(item.action);
        expect(audit.actorRole).toBe(item.actorRole);
      }
    });

    it('should reject invalid audit action or actorRole', async () => {
      await expect(
        IncidentAudit.create({
          incidentId: testIncident._id,
          actorId: authorityUser._id,
          actorRole: 'authority',
          action: 'unrecognized_magic_action'
        })
      ).rejects.toThrow();

      await expect(
        IncidentAudit.create({
          incidentId: testIncident._id,
          actorId: authorityUser._id,
          actorRole: 'unauthorized_role',
          action: 'incident_created'
        })
      ).rejects.toThrow();
    });
  });

  describe('Department Alias Compatibility for Dispatch', () => {
    it('should allow dispatching Electrical & Street Lighting worker to Electrical & Lighting incident without override', async () => {
      const assignmentService = require('../src/services/assignmentService');

      const elecIncident = await Incident.create({
        referenceId: 'INC-ELEC-ALIAS-01',
        title: 'Broken street light',
        description: 'Street light out',
        category: 'streetlights',
        assignedDepartment: 'Electrical & Lighting',
        location: { address: 'Main Gate' },
        status: 'open',
        priority: 'medium',
        primaryReportId: testReport._id,
        createdBy: authorityUser._id,
        confirmedBy: authorityUser._id
      });

      const elecWorker = await User.create({
        name: 'David Raman',
        email: 'david.alias@example.com',
        password: 'Password123',
        role: 'field_worker',
        department: 'Electrical & Street Lighting',
        approvalStatus: 'approved',
        isActive: true,
        isMobileVerified: true
      });

      const created = await assignmentService.createAssignment(
        elecIncident._id,
        {
          department: 'Electrical & Street Lighting',
          assignedWorkerId: elecWorker._id,
          priority: 'medium',
          instructions: 'Inspect and repair streetlight fixture'
        },
        authorityUser
      );

      expect(created._id).toBeDefined();
      expect(created.assignedWorkerId.toString()).toBe(elecWorker._id.toString());
    });
  });
});
