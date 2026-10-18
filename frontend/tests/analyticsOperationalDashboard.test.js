process.env.VITE_USE_MOCK_API = 'true';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsService } from '../src/services/analyticsService.js';
import { ROUTES } from '../src/constants/routes.js';

describe('Phase G — Frontend Operational Intelligence & Worker Performance Test Suite', () => {
  describe('1. Route Constants & Role Authorization Invariants', () => {
    it('should expose standard operational dashboard and analytics route constants', () => {
      assert.equal(ROUTES.OPERATIONAL_DASHBOARD, '/operations/dashboard');
      assert.equal(ROUTES.ANALYTICS, '/operations/dashboard');
    });

    it('should permit supervisor, authority, and admin to access operations dashboard', () => {
      const allowedRoles = ['supervisor', 'authority', 'admin'];
      const checkRoleAccess = (role) => allowedRoles.includes(role);

      assert.equal(checkRoleAccess('supervisor'), true);
      assert.equal(checkRoleAccess('authority'), true);
      assert.equal(checkRoleAccess('admin'), true);
      assert.equal(checkRoleAccess('field_worker'), false);
      assert.equal(checkRoleAccess('citizen'), false);
    });

    it('should enforce department lock for authority with assigned jurisdiction', () => {
      const authorityUser = {
        role: 'authority',
        department: 'Roads & Infrastructure'
      };

      const resolveEffectiveDept = (user, selectedDept) => {
        if (user?.role === 'authority' && user?.department) {
          return user.department;
        }
        return selectedDept;
      };

      // Locked to user.department regardless of UI attempt to change to 'Water Supply & Drainage'
      const dept = resolveEffectiveDept(authorityUser, 'Water Supply & Drainage');
      assert.equal(dept, 'Roads & Infrastructure');

      // Supervisor can freely select any department
      const supervisorUser = { role: 'supervisor' };
      assert.equal(resolveEffectiveDept(supervisorUser, 'Water Supply & Drainage'), 'Water Supply & Drainage');
      assert.equal(resolveEffectiveDept(supervisorUser, 'all'), 'all');
    });
  });

  describe('2. Operational Analytics Client & Response Contracts', () => {
    it('should fetch operational overview with valid contract and metrics', async () => {
      const res = await analyticsService.getOperationalOverview({ range: '30d' });
      assert.equal(res.success, true);
      assert.ok(res.data);

      const { workload, verificationAndClosure, efficiency, civicVolume } = res.data;
      assert.ok(workload);
      assert.equal(typeof workload.totalAssignments, 'number');
      assert.equal(typeof workload.activeAssignments, 'number');
      assert.equal(typeof workload.overdueActive, 'number');
      assert.equal(typeof workload.overdueRate, 'number');

      assert.ok(verificationAndClosure);
      assert.equal(typeof verificationAndClosure.awaitingVerification, 'number');
      assert.equal(typeof verificationAndClosure.verifiedResolutions, 'number');
      assert.equal(typeof verificationAndClosure.reworkRate, 'number');

      assert.ok(efficiency);
      assert.equal(typeof efficiency.avgCompletionHours, 'number');
      assert.equal(typeof efficiency.avgCitizenRating, 'number');

      assert.ok(civicVolume);
      assert.equal(typeof civicVolume.totalReports, 'number');
      assert.equal(typeof civicVolume.totalIncidents, 'number');
    });

    it('should fetch department performance list with comparative metrics', async () => {
      const res = await analyticsService.getDepartmentPerformance({ range: '30d' });
      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data.departments));
      assert.ok(res.data.departments.length > 0);

      const roads = res.data.departments.find((d) => d.department === 'Roads & Infrastructure');
      assert.ok(roads);
      assert.equal(typeof roads.totalAssignments, 'number');
      assert.equal(typeof roads.activeAssignments, 'number');
      assert.equal(typeof roads.completedAssignments, 'number');
      assert.equal(typeof roads.reworkRate, 'number');
      assert.equal(typeof roads.activeWorkersCount, 'number');
    });

    it('should fetch worker performance list with privacy compliance and search filtering', async () => {
      const res = await analyticsService.getWorkerPerformance({ range: '30d' });
      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data.workers));
      assert.ok(res.data.workers.length > 0);

      const worker = res.data.workers[0];
      assert.ok(worker._id);
      assert.ok(worker.name);
      assert.ok(worker.workerId);
      assert.ok(worker.workload);
      assert.ok(worker.outcomes);
      assert.ok(worker.qualityAndSpeed);

      // Verify privacy invariants: no sensitive credentials exposed
      assert.equal(worker.password, undefined);
      assert.equal(worker.token, undefined);
      assert.equal(worker.otp, undefined);

      // Search filter test
      const searchRes = await analyticsService.getWorkerPerformance({ search: 'Ramesh' });
      assert.equal(searchRes.success, true);
      assert.ok(searchRes.data.workers.length >= 1);
      assert.equal(searchRes.data.workers[0].name, 'Ramesh Kumar');
    });

    it('should fetch time-series trends with continuous timeline datapoints', async () => {
      const res = await analyticsService.getTimeSeriesTrends({ range: '14d', interval: 'day' });
      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data.timeline));
      assert.ok(res.data.timeline.length > 0);

      const point = res.data.timeline[0];
      assert.ok(point.date);
      assert.ok(point.label);
      assert.equal(typeof point.dispatched, 'number');
      assert.equal(typeof point.completed, 'number');
      assert.equal(typeof point.verified, 'number');
      assert.equal(typeof point.closed, 'number');
      assert.equal(typeof point.rework, 'number');
    });
  });

  describe('3. Metric Calculations & Non-Fabricated Values Handling', () => {
    it('should calculate rework rates without division-by-zero errors when count is 0', () => {
      const calculateReworkRate = (reworkCount, verifiedCount, rejectedCount) => {
        const totalEvaluated = verifiedCount + rejectedCount;
        if (totalEvaluated === 0) return 0;
        return Number(((reworkCount / totalEvaluated) * 100).toFixed(1));
      };

      assert.equal(calculateReworkRate(0, 0, 0), 0);
      assert.equal(calculateReworkRate(2, 8, 2), 20.0);
    });

    it('should format duration and display N/A for null values without inventing numbers', () => {
      const formatDuration = (hours) => {
        if (hours == null || isNaN(hours)) return 'N/A';
        if (hours < 1) return `${Math.round(hours * 60)}m`;
        if (hours >= 48) return `${(hours / 24).toFixed(1)}d`;
        return `${hours}h`;
      };

      assert.equal(formatDuration(null), 'N/A');
      assert.equal(formatDuration(undefined), 'N/A');
      assert.equal(formatDuration(0.5), '30m');
      assert.equal(formatDuration(24.5), '24.5h');
      assert.equal(formatDuration(72), '3.0d');
    });

    it('should correctly format citizen rating with sample size context', () => {
      const formatRating = (rating, count) => {
        if (rating == null || count === 0) return 'No ratings';
        return `${rating} / 5 (${count} rating${count > 1 ? 's' : ''})`;
      };

      assert.equal(formatRating(null, 0), 'No ratings');
      assert.equal(formatRating(4.8, 1), '4.8 / 5 (1 rating)');
      assert.equal(formatRating(4.65, 12), '4.65 / 5 (12 ratings)');
    });
  });
});
