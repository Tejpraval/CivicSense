process.env.VITE_USE_MOCK_API = 'true';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assistantService } from '../src/services/assistantService.js';
import { agentActionService } from '../src/services/agentActionService.js';
import { analyticsService } from '../src/services/analyticsService.js';

describe('Frontend Phases B-F — Assistant, Controlled Actions & City Intelligence Test Suite', () => {
  describe('1. Citizen & Officer Assistant Service (Phase E)', () => {
    it('should retrieve quick starter prompts with role context', async () => {
      const res = await assistantService.getQuickPrompts();
      assert.equal(res.success, true);
      assert.ok(res.data);
      assert.ok(Array.isArray(res.data.prompts));
      assert.ok(res.data.prompts.length >= 2);
    });

    it('should send a chat message and receive grounded response distinguishing recorded facts from recommendations', async () => {
      const res = await assistantService.chat({
        message: 'What is the status of my recent civic report?',
        conversationHistory: []
      });

      assert.equal(res.success, true);
      assert.ok(res.reply);
      assert.ok(Array.isArray(res.verifiedFacts));
      assert.ok(res.verifiedFacts.length > 0);
      assert.ok(Array.isArray(res.recommendations));
      assert.ok(res.recommendations.length > 0);
    });
  });

  describe('2. CivicOps Read-Only Agent & Controlled Action Blueprints (Phases C & D)', () => {
    it('should query the read-only CivicOps agent and retrieve grounded facts', async () => {
      const res = await agentActionService.queryAgent({
        task: 'operational_summary',
        department: 'Roads & Infrastructure'
      });

      assert.equal(res.success, true);
      assert.ok(res.data.summary);
      assert.ok(Array.isArray(res.data.recordedFacts));
      assert.ok(Array.isArray(res.data.recommendations));
    });

    it('should draft a new action proposal and verify pending approval state', async () => {
      const res = await agentActionService.proposeAction({
        actionType: 'assign_worker',
        targetEntity: {
          entityType: 'Incident',
          entityId: 'inc_test_123'
        },
        proposedPayload: {
          workerId: 'wrk_01',
          instructions: 'Fill pothole on MG Road immediately'
        },
        reasoning: 'Critical pedestrian route with pending backlog'
      });

      assert.equal(res.success, true);
      assert.ok(res.data._id);
      assert.equal(res.data.status, 'pending_approval');
      assert.equal(res.data.actionType, 'assign_worker');
    });

    it('should list proposals and filter by status', async () => {
      const res = await agentActionService.listProposals();
      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data));
      assert.ok(res.data.length > 0);
    });

    it('should review (approve) an action proposal', async () => {
      const list = await agentActionService.listProposals();
      const proposal = list.data[0];

      const reviewRes = await agentActionService.reviewProposal(proposal._id, {
        decision: 'approved',
        notes: 'Approved after verifying road crew availability'
      });

      assert.equal(reviewRes.success, true);
      assert.equal(reviewRes.data.status, 'approved');
      assert.equal(reviewRes.data.review.decision, 'approved');
    });

    it('should execute an approved action with idempotency key', async () => {
      const list = await agentActionService.listProposals();
      const proposal = list.data[0];

      const execRes = await agentActionService.executeAction(proposal._id, {
        idempotencyKey: `test_exec_${Date.now()}`
      });

      assert.equal(execRes.success, true);
      assert.equal(execRes.data.status, 'executed');
      assert.equal(execRes.data.execution.status, 'success');
    });
  });

  describe('3. City-Level Intelligence & Spatial Hotspots (Phase F)', () => {
    it('should fetch city-level intelligence with spatial hotspots and chronic defects', async () => {
      const res = await analyticsService.getCityLevelIntelligence({ range: '30d' });
      assert.equal(res.success, true);
      assert.ok(res.data);

      const { spatialHotspots, chronicDefects, workerFairnessAnalysis, methodology } = res.data;

      // 1. Spatial Hotspots
      assert.ok(spatialHotspots);
      assert.equal(typeof spatialHotspots.totalGeolocatedIncidents, 'number');
      assert.equal(typeof spatialHotspots.unmappedIncidentsCount, 'number');
      assert.ok(Array.isArray(spatialHotspots.hotspotClusters));
      assert.ok(spatialHotspots.hotspotClusters.length > 0);

      const cluster = spatialHotspots.hotspotClusters[0];
      assert.ok(cluster.gridKey);
      assert.ok(cluster.approxCoordinates);
      assert.ok(cluster.primaryAddress);
      assert.equal(typeof cluster.incidentCount, 'number');

      // 2. Chronic Defects
      assert.ok(chronicDefects);
      assert.equal(typeof chronicDefects.totalChronicCases, 'number');
      assert.ok(Array.isArray(chronicDefects.cases));

      // 3. Worker Fairness Assessment
      assert.ok(workerFairnessAnalysis);
      assert.ok(Array.isArray(workerFairnessAnalysis.workers));
      const worker = workerFairnessAnalysis.workers[0];
      assert.ok(worker.confidenceLevel);
      assert.ok(worker.sampleExplanation);

      // Verify that workers with small sample sizes are flagged correctly
      const insufficientWorker = workerFairnessAnalysis.workers.find(
        (w) => w.confidenceLevel === 'insufficient_sample'
      );
      assert.ok(insufficientWorker);
      assert.ok(insufficientWorker.verifiedTasks < 3);

      // 4. Transparent Methodology
      assert.ok(methodology);
      assert.ok(methodology.spatialClustering);
      assert.ok(methodology.reworkDefinition);
      assert.ok(methodology.fairnessPolicy);
    });
  });
});
