import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCoordinates,
  getDirectionsMapUrl,
  formatCoordinates
} from '../src/utils/mapUtils.js';

describe('Phase C Milestone C.1 — External Map Navigation & Department-Aware Dispatch Tests', () => {
  describe('1. Coordinate Extraction & Normalization', () => {
    it('should extract valid coordinates from { latitude, longitude } object', () => {
      const coords = normalizeCoordinates({ latitude: 12.9716, longitude: 77.5946 });
      assert.deepEqual(coords, { latitude: 12.9716, longitude: 77.5946 });
    });

    it('should extract valid coordinates from shorthand { lat, lng } object', () => {
      const coords = normalizeCoordinates({ lat: 37.7749, lng: -122.4194 });
      assert.deepEqual(coords, { latitude: 37.7749, longitude: -122.4194 });
    });

    it('should extract valid coordinates from GeoJSON [longitude, latitude] array', () => {
      // In GeoJSON standard: [0] = longitude, [1] = latitude
      const coords = normalizeCoordinates({
        geo: {
          type: 'Point',
          coordinates: [77.5946, 12.9716]
        }
      });
      assert.deepEqual(coords, { latitude: 12.9716, longitude: 77.5946 });
    });

    it('should parse valid numeric strings into numbers', () => {
      const coords = normalizeCoordinates({ latitude: '12.9716', longitude: '77.5946' });
      assert.deepEqual(coords, { latitude: 12.9716, longitude: 77.5946 });
    });

    it('should extract coordinates from nested incident.location structure', () => {
      const incident = {
        title: 'Water pipe leak',
        location: {
          address: '100 Main St',
          coordinates: { latitude: 40.7128, longitude: -74.006 }
        }
      };
      const coords = normalizeCoordinates(incident);
      assert.deepEqual(coords, { latitude: 40.7128, longitude: -74.006 });
    });

    it('should extract coordinates from direct location object', () => {
      const location = {
        address: '100 Main St',
        coordinates: { latitude: 40.7128, longitude: -74.006 }
      };
      const coords = normalizeCoordinates(location);
      assert.deepEqual(coords, { latitude: 40.7128, longitude: -74.006 });
    });
  });

  describe('2. Invalid Coordinates & Boundary Validation', () => {
    it('should reject uninitialized default [0, 0] coordinates', () => {
      assert.equal(normalizeCoordinates([0, 0]), null);
      assert.equal(normalizeCoordinates({ latitude: 0, longitude: 0 }), null);
      assert.equal(normalizeCoordinates({ geo: { coordinates: [0, 0] } }), null);
    });

    it('should reject latitude out of valid range (-90 to 90)', () => {
      assert.equal(normalizeCoordinates({ latitude: 90.001, longitude: 50.0 }), null);
      assert.equal(normalizeCoordinates({ latitude: -91.5, longitude: 50.0 }), null);
    });

    it('should reject longitude out of valid range (-180 to 180)', () => {
      assert.equal(normalizeCoordinates({ latitude: 15.0, longitude: 180.005 }), null);
      assert.equal(normalizeCoordinates({ latitude: 15.0, longitude: -185.0 }), null);
    });

    it('should reject non-finite and missing coordinate values', () => {
      assert.equal(normalizeCoordinates(null), null);
      assert.equal(normalizeCoordinates(undefined), null);
      assert.equal(normalizeCoordinates({}), null);
      assert.equal(normalizeCoordinates({ latitude: NaN, longitude: 77.59 }), null);
      assert.equal(normalizeCoordinates({ latitude: 12.97, longitude: Infinity }), null);
      assert.equal(normalizeCoordinates({ latitude: 'invalid', longitude: 'coords' }), null);
    });
  });

  describe('3. Google Maps Navigation URL Generation', () => {
    it('should generate correctly encoded Google Maps directions URL for valid coordinates', () => {
      const url = getDirectionsMapUrl({ latitude: 12.9716, longitude: 77.5946 });
      assert.equal(
        url,
        'https://www.google.com/maps/dir/?api=1&destination=12.9716%2C77.5946'
      );
    });

    it('should extract and generate URL directly from location/incident object', () => {
      const incident = {
        location: {
          geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
        }
      };
      const url = getDirectionsMapUrl(incident);
      assert.equal(
        url,
        'https://www.google.com/maps/dir/?api=1&destination=37.7749%2C-122.4194'
      );
    });

    it('should return null when coordinates are missing or invalid (no broken links)', () => {
      assert.equal(getDirectionsMapUrl(null), null);
      assert.equal(getDirectionsMapUrl({}), null);
      assert.equal(getDirectionsMapUrl({ latitude: 0, longitude: 0 }), null);
      assert.equal(getDirectionsMapUrl({ latitude: 999, longitude: 999 }), null);
    });

    it('should format coordinates neatly for human display', () => {
      const display = formatCoordinates({ latitude: 12.971598, longitude: 77.594562 });
      assert.equal(display, '12.97160, 77.59456');

      const southernWestern = formatCoordinates({ latitude: -33.8688, longitude: -70.6693 });
      assert.equal(display !== null, true);
      assert.equal(southernWestern, '-33.86880, -70.66930');
    });
  });

  describe('4. Department Compatibility & Dispatch Partitioning', () => {
    const isWorkerCompatible = (worker, targetDept) => {
      if (!worker || !worker.department || !targetDept) return false;
      return worker.department.trim().toLowerCase() === targetDept.trim().toLowerCase();
    };

    const workers = [
      { _id: 'w1', name: 'Alice Roads', department: 'Roads & Infrastructure', workerId: 'WRK-2026-0001', isActive: true },
      { _id: 'w2', name: 'Bob Water', department: 'Water Supply & Drainage', workerId: 'WRK-2026-0002', isActive: true },
      { _id: 'w3', name: 'Charlie Roads', department: 'roads & infrastructure', workerId: 'WRK-2026-0003', isActive: true },
      { _id: 'w4', name: 'Dave Unassigned', department: null, workerId: null, isActive: true },
      { _id: 'w5', name: 'Eve Inactive', department: 'Roads & Infrastructure', workerId: 'WRK-2026-0005', isActive: false }
    ];

    it('should correctly match department case-insensitively and trim whitespace', () => {
      const target = 'Roads & Infrastructure';
      const compatible = workers.filter((w) => isWorkerCompatible(w, target));
      const incompatible = workers.filter((w) => !isWorkerCompatible(w, target));

      assert.equal(compatible.length, 3); // w1, w3, w5
      assert.deepEqual(compatible.map((w) => w._id), ['w1', 'w3', 'w5']);
      assert.equal(incompatible.length, 2); // w2, w4
      assert.deepEqual(incompatible.map((w) => w._id), ['w2', 'w4']);
    });

    it('should identify cross-department dispatch when worker department differs', () => {
      const target = 'Water Supply & Drainage';
      assert.equal(isWorkerCompatible(workers[0], target), false); // Roads -> Water
      assert.equal(isWorkerCompatible(workers[1], target), true);  // Water -> Water
      assert.equal(isWorkerCompatible(workers[3], target), false); // null -> Water
    });

    it('should validate cross-department override rules', () => {
      const validateOverride = ({ isCrossDepartment, overrideChecked, reason }) => {
        if (!isCrossDepartment) return { valid: true };
        if (!overrideChecked) {
          return { valid: false, error: 'Cross-department override must be authorized' };
        }
        if (!reason || reason.trim().length < 10) {
          return { valid: false, error: 'Operational justification must be at least 10 characters' };
        }
        if (reason.trim().length > 2000) {
          return { valid: false, error: 'Operational justification exceeds 2000 characters' };
        }
        return { valid: true };
      };

      // 1. Same department does not require override
      assert.equal(validateOverride({ isCrossDepartment: false }).valid, true);

      // 2. Cross-department without checkbox is invalid
      const resNoCheck = validateOverride({ isCrossDepartment: true, overrideChecked: false });
      assert.equal(resNoCheck.valid, false);
      assert.equal(resNoCheck.error, 'Cross-department override must be authorized');

      // 3. Cross-department with checkbox but reason too short
      const resShort = validateOverride({ isCrossDepartment: true, overrideChecked: true, reason: 'Emergency' });
      assert.equal(resShort.valid, false);
      assert.equal(resShort.error, 'Operational justification must be at least 10 characters');

      // 4. Cross-department with checkbox and adequate reason
      const resValid = validateOverride({
        isCrossDepartment: true,
        overrideChecked: true,
        reason: 'Specialized hydraulic excavation equipment required for water main burst.'
      });
      assert.equal(resValid.valid, true);
    });
  });
});
