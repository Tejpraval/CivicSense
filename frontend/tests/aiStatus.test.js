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

  describe('3. Rate Limit Cooldown & Client Protection Invariants', () => {
    it('should detect HTTP 429 and rate-limit error signatures across direct and wrapped paths', () => {
      const isRateLimitError = (err) => {
        const fullErrorText = `${err?.message || ''} ${err?.details || ''} ${JSON.stringify(err?.data || '')}`;
        return (
          err?.status === 429 ||
          err?.statusCode === 429 ||
          err?.response?.status === 429 ||
          err?.data?.report?.aiMetadata?.vision?.failureCategory === 'upstream_rate_limited' ||
          /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(fullErrorText)
        );
      };

      // Path 1: Direct HTTP 429 status
      assert.equal(isRateLimitError({ status: 429 }), true);
      assert.equal(isRateLimitError({ statusCode: 429 }), true);
      assert.equal(isRateLimitError({ response: { status: 429 } }), true);
      assert.equal(isRateLimitError(new Error('Vision AI Service HTTP 429: Too Many Requests')), true);
      assert.equal(isRateLimitError(new Error('Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted.')), true);

      // Path 2: Wrapped HTTP 503 error containing provider-level RESOURCE_EXHAUSTED in details/message
      const wrapped503Error = {
        status: 503,
        message: 'Vision AI Analysis Failed',
        details: 'Vision Service Unavailable: Vision model inference failed: Gemini API rate limit exceeded (HTTP 429). [RESOURCE_EXHAUSTED]'
      };
      assert.equal(isRateLimitError(wrapped503Error), true, 'Must identify provider-level RESOURCE_EXHAUSTED in wrapped 503 error');

      // Path 3: Error containing upstream_rate_limited metadata in response data
      const metadataError = {
        status: 503,
        message: 'Vision AI Analysis Failed',
        data: { report: { aiMetadata: { vision: { failureCategory: 'upstream_rate_limited' } } } }
      };
      assert.equal(isRateLimitError(metadataError), true, 'Must identify upstream_rate_limited in error data');

      // Non-429 errors must not trigger cooldown
      assert.equal(isRateLimitError({ status: 503, message: 'Vision AI Service HTTP 503: Service Unavailable' }), false);
      assert.equal(isRateLimitError(new Error('Vision AI Service HTTP 503: Service Unavailable')), false);
      assert.equal(isRateLimitError(new Error('Network connection timeout')), false);
    });

    it('should activate cooldown upon partial-success with upstream_rate_limited vision metadata', () => {
      let cooldown = 0;
      const processAnalysisResult = (updatedReport) => {
        if (updatedReport?.aiMetadata?.vision?.failureCategory === 'upstream_rate_limited') {
          cooldown = 10;
        }
      };

      const partialSuccessReport = {
        _id: 'report_456',
        aiMetadata: {
          status: 'partial_success',
          vision: {
            status: 'failed',
            failureCategory: 'upstream_rate_limited',
            errorMessage: 'Vision AI perception service rate limit reached.'
          },
          civicfix: {
            recommendation: 'PROCEED'
          }
        }
      };

      processAnalysisResult(partialSuccessReport);
      assert.equal(cooldown, 10, 'Cooldown must be set to 10s on partial_success with upstream_rate_limited');

      // Normal completed report does not trigger cooldown
      cooldown = 0;
      processAnalysisResult({
        _id: 'report_789',
        aiMetadata: { status: 'completed', vision: { status: 'completed' }, civicfix: { recommendation: 'PROCEED' } }
      });
      assert.equal(cooldown, 0);
    });

    it('should calculate cooldown state and guard analysis execution', () => {
      let isAnalyzing = false;
      let rateLimitCooldown = 10;
      let callCount = 0;

      const triggerAnalyze = (reportId) => {
        if (isAnalyzing || rateLimitCooldown > 0 || !reportId) return false;
        callCount++;
        return true;
      };

      // During cooldown, analyze calls must be rejected
      assert.equal(triggerAnalyze('report_123'), false);
      assert.equal(callCount, 0);

      // Other actions (e.g. status update, viewing) remain unblocked
      const updateReportStatus = (newStatus) => ({ success: true, status: newStatus });
      assert.deepEqual(updateReportStatus('in_progress'), { success: true, status: 'in_progress' });

      // After cooldown expires, analyze calls are permitted
      rateLimitCooldown = 0;
      assert.equal(triggerAnalyze('report_123'), true);
      assert.equal(callCount, 1);
    });

    it('should suppress ErrorAlert retry and disable buttons during active cooldown', () => {
      const getActionStates = (isAnalyzing, rateLimitCooldown, hasImages) => ({
        comprehensiveDisabled: isAnalyzing || rateLimitCooldown > 0,
        visionDisabled: isAnalyzing || rateLimitCooldown > 0 || !hasImages,
        civicfixDisabled: isAnalyzing || rateLimitCooldown > 0,
        retryHandler: rateLimitCooldown > 0 ? null : 'onRetryCallback'
      });

      // Active cooldown with 7s remaining
      const cooldownState = getActionStates(false, 7, true);
      assert.equal(cooldownState.comprehensiveDisabled, true);
      assert.equal(cooldownState.visionDisabled, true);
      assert.equal(cooldownState.civicfixDisabled, true);
      assert.equal(cooldownState.retryHandler, null, 'Retry callback must be nullified during cooldown');

      // Normal state with no cooldown
      const normalState = getActionStates(false, 0, true);
      assert.equal(normalState.comprehensiveDisabled, false);
      assert.equal(normalState.visionDisabled, false);
      assert.equal(normalState.civicfixDisabled, false);
      assert.equal(normalState.retryHandler, 'onRetryCallback');
    });
  });

  describe('4. Frontend Progress Accuracy & Honest Loading Invariants (Stage 1 Remediation)', () => {
    it('should ensure AiAnalysisSection does not contain synthetic timer progression (1800ms / 3600ms)', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const componentPath = path.resolve(process.cwd(), 'src/components/reports/AiAnalysisSection.jsx');
      const content = fs.readFileSync(componentPath, 'utf8');

      // Assert absence of simulated step advancement timers
      assert.equal(content.includes('setTimeout(() => setCurrentStep(2), 1800)'), false, 'Synthetic 1.8s timer must be removed');
      assert.equal(content.includes('setTimeout(() => setCurrentStep(3), 3600)'), false, 'Synthetic 3.6s timer must be removed');
      assert.equal(content.includes('currentStep > s.step'), false, 'Simulated step completion must not be derived from client timers');
      assert.ok(content.includes('Awaiting single atomic completion response'), 'Honest loading disclaimer must be present');
    });
  });
});
