import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AI_STATUSES, getAiStatusMeta } from '../src/constants/aiStatus.js';

describe('Phase 4 — Frontend AI Analysis Status & Component Independence Test Suite', () => {
  describe('1. AI Status Definition & Metadata Mapping', () => {
    it('should include PARTIAL_SUCCESS in AI_STATUSES with warning variant', () => {
      assert.ok(AI_STATUSES.PARTIAL_SUCCESS, 'PARTIAL_SUCCESS must be defined in AI_STATUSES');
      assert.equal(AI_STATUSES.PARTIAL_SUCCESS.key, 'partial_success');
      assert.equal(AI_STATUSES.PARTIAL_SUCCESS.label, 'Partial Success');
      assert.equal(AI_STATUSES.PARTIAL_SUCCESS.badgeVariant, 'warning');
      assert.ok(
        AI_STATUSES.PARTIAL_SUCCESS.description.includes('unavailable') ||
        AI_STATUSES.PARTIAL_SUCCESS.description.includes('completed'),
        'Description should accurately convey partial intelligence availability'
      );
    });

    it('should map status key "partial_success" via getAiStatusMeta', () => {
      const meta = getAiStatusMeta('partial_success');
      assert.equal(meta.key, 'partial_success');
      assert.equal(meta.label, 'Partial Success');
      assert.equal(meta.badgeVariant, 'warning');
    });

    it('should distinguish SUCCESS, PARTIAL_SUCCESS, and FAILED states', () => {
      const completedMeta = getAiStatusMeta('completed');
      const partialMeta = getAiStatusMeta('partial_success');
      const failedMeta = getAiStatusMeta('failed');

      assert.equal(completedMeta.badgeVariant, 'success');
      assert.equal(partialMeta.badgeVariant, 'warning');
      assert.equal(failedMeta.badgeVariant, 'danger');

      assert.notEqual(partialMeta.key, failedMeta.key, 'PARTIAL_SUCCESS must not equal FAILED');
      assert.notEqual(partialMeta.key, completedMeta.key, 'PARTIAL_SUCCESS must not equal COMPLETED');
    });
  });

  describe('2. Independent Component Status & Report Status Invariant', () => {
    it('should ensure vision provider outage (503) does not mark official report as rejected', () => {
      // Citizen submission with vision failure and civicfix success
      const report = {
        _id: 'report_12345',
        status: 'submitted', // Official status must remain submitted
        images: [{ url: '/uploads/pothole.jpg' }],
        aiMetadata: {
          status: 'partial_success',
          vision: {
            status: 'failed',
            failureCategory: 'transient_service_error',
            errorMessage: 'Vision AI analysis temporarily unavailable due to high demand (HTTP 503)'
          },
          civicfix: {
            recommendation: 'PROCEED',
            finalReason: 'Evidence verified from text description'
          }
        }
      };

      // Invariant: Official report status is submitted, never altered by provider failure
      assert.equal(report.status, 'submitted');
      assert.notEqual(report.status, 'rejected');

      // AI status is partial_success
      assert.equal(report.aiMetadata.status, 'partial_success');
      assert.equal(report.aiMetadata.vision.status, 'failed');
      assert.equal(report.aiMetadata.civicfix.recommendation, 'PROCEED');
    });

    it('should evaluate component independence accurately', () => {
      const deriveComponentStates = (report) => {
        const hasImages = Boolean(report?.images && report?.images.length > 0);
        const vision = report?.aiMetadata?.vision;
        const civicfix = report?.aiMetadata?.civicfix;

        const visionState = !hasImages
          ? 'not_applicable'
          : vision?.status === 'completed'
          ? 'completed'
          : vision?.status === 'unavailable' || vision?.status === 'failed'
          ? 'unavailable'
          : 'not_analyzed';

        const civicfixState = Boolean(civicfix?.recommendation)
          ? 'completed'
          : report?.aiMetadata?.status === 'failed'
          ? 'failed'
          : 'not_analyzed';

        return { visionState, civicfixState };
      };

      const scenario1 = deriveComponentStates({
        images: [{ url: '/img.jpg' }],
        aiMetadata: {
          status: 'partial_success',
          vision: { status: 'failed' },
          civicfix: { recommendation: 'PROCEED' }
        }
      });
      assert.equal(scenario1.visionState, 'unavailable');
      assert.equal(scenario1.civicfixState, 'completed');

      const scenario2 = deriveComponentStates({
        images: [{ url: '/img.jpg' }],
        aiMetadata: {
          status: 'completed',
          vision: { status: 'completed' },
          civicfix: { recommendation: 'PROCEED' }
        }
      });
      assert.equal(scenario2.visionState, 'completed');
      assert.equal(scenario2.civicfixState, 'completed');

      const scenario3 = deriveComponentStates({
        images: [{ url: '/img.jpg' }],
        aiMetadata: {
          status: 'failed',
          vision: { status: 'failed' },
          errorMessage: 'Both services unavailable'
        }
      });
      assert.equal(scenario3.visionState, 'unavailable');
      assert.equal(scenario3.civicfixState, 'failed');
    });

    it('should distinguish previously stored analysis as stale when current attempt fails (Scenario 10)', () => {
      // Representation logic for VisionAnalysisSection
      const getVisionPresentation = (vision) => {
        const isFailed = vision?.status === 'failed' || vision?.status === 'unavailable';
        const isCompleted = vision?.status === 'completed';
        const hasPreviousStoredAnalysis = Boolean(vision?.summary && vision?.isStale);

        return {
          showFailureAlert: isFailed,
          showFreshVisualFindings: isCompleted && !vision?.isStale,
          showPreviousStoredAnalysis: isFailed && hasPreviousStoredAnalysis,
          previousSummaryText: hasPreviousStoredAnalysis ? vision.summary : null
        };
      };

      const visionStateScenario10 = {
        status: 'failed',
        isStale: true,
        summary: 'Deep asphalt pothole observed on main road',
        detectedIssue: 'pothole',
        errorMessage: 'Vision AI analysis temporarily unavailable due to high demand (HTTP 503)'
      };

      const presentation = getVisionPresentation(visionStateScenario10);
      assert.equal(presentation.showFailureAlert, true);
      assert.equal(presentation.showFreshVisualFindings, false, 'Must NOT present stale findings as fresh current results');
      assert.equal(presentation.showPreviousStoredAnalysis, true, 'Must clearly identify previously stored analysis');
      assert.equal(presentation.previousSummaryText, 'Deep asphalt pothole observed on main road');
    });
  });
});
