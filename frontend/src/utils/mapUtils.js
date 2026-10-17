/**
 * CivicSense Map & Geolocation Utilities
 * Provides resilient coordinate normalization and external directions URL generation.
 */

/**
 * Normalizes coordinates from various location and incident representations.
 * Handles:
 * 1. Object: { latitude, longitude } or { lat, lng }
 * 2. GeoJSON Point: geo: { type: 'Point', coordinates: [longitude, latitude] }
 * 3. Array: [longitude, latitude]
 *
 * Validates:
 * - Coordinates must be finite numbers.
 * - Latitude must be between -90 and 90.
 * - Longitude must be between -180 and 180.
 * - Rejects uninitialized [0, 0] placeholders when coordinates are missing.
 *
 * @param {Object | Array} target - Incident object, Location object, or coordinate array
 * @returns {{ latitude: number, longitude: number } | null}
 */
export function normalizeCoordinates(target) {
  if (!target || typeof target !== 'object') return null;

  // Direct array [longitude, latitude]
  if (Array.isArray(target) && target.length >= 2) {
    const lngVal = Number(target[0]);
    const latVal = Number(target[1]);
    if (lngVal === 0 && latVal === 0) return null;
    if (
      Number.isFinite(latVal) &&
      Number.isFinite(lngVal) &&
      latVal >= -90 &&
      latVal <= 90 &&
      lngVal >= -180 &&
      lngVal <= 180
    ) {
      return {
        latitude: Number(latVal.toFixed(6)),
        longitude: Number(lngVal.toFixed(6))
      };
    }
    return null;
  }

  const loc = target.location || target;

  let lat = null;
  let lng = null;

  // 1. Direct coordinate properties on target/location ({ latitude, longitude } or { lat, lng })
  if (loc.latitude !== undefined || loc.lat !== undefined) {
    const rawLat = loc.latitude !== undefined ? loc.latitude : loc.lat;
    const rawLng = loc.longitude !== undefined ? loc.longitude : loc.lng;
    if (rawLat !== null && rawLat !== undefined && rawLng !== null && rawLng !== undefined && rawLat !== '' && rawLng !== '') {
      lat = Number(rawLat);
      lng = Number(rawLng);
    }
  }

  // 2. Coordinates sub-object ({ latitude, longitude } or { lat, lng })
  if ((lat === null || lng === null) && loc.coordinates && typeof loc.coordinates === 'object' && !Array.isArray(loc.coordinates)) {
    const rawLat = loc.coordinates.latitude !== undefined ? loc.coordinates.latitude : loc.coordinates.lat;
    const rawLng = loc.coordinates.longitude !== undefined ? loc.coordinates.longitude : loc.coordinates.lng;

    if (rawLat !== null && rawLat !== undefined && rawLng !== null && rawLng !== undefined && rawLat !== '' && rawLng !== '') {
      lat = Number(rawLat);
      lng = Number(rawLng);
    }
  }

  // 3. Array coordinates [longitude, latitude] on loc.coordinates
  if ((lat === null || lng === null) && Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
    const first = Number(loc.coordinates[0]);
    const second = Number(loc.coordinates[1]);
    if (Number.isFinite(first) && Number.isFinite(second)) {
      lng = first;
      lat = second;
    }
  }

  // 4. GeoJSON geo.coordinates: [longitude, latitude]
  if ((lat === null || lng === null) && loc.geo && Array.isArray(loc.geo.coordinates) && loc.geo.coordinates.length >= 2) {
    const gLng = Number(loc.geo.coordinates[0]);
    const gLat = Number(loc.geo.coordinates[1]);
    if (Number.isFinite(gLng) && Number.isFinite(gLat)) {
      lng = gLng;
      lat = gLat;
    }
  }

  // Reject uninitialized [0, 0] default/placeholder
  if (lat === 0 && lng === 0) {
    return null;
  }

  // Final range and finiteness validation
  if (
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6))
    };
  }

  return null;
}

/**
 * Builds Google Maps directions navigation URL for target coordinates.
 * Universal format compatible with desktop web browsers and native mobile maps.
 *
 * @param {{ latitude: number, longitude: number } | Object} coordsOrTarget
 * @returns {string | null}
 */
export function getDirectionsMapUrl(coordsOrTarget) {
  if (!coordsOrTarget) return null;

  const coords = normalizeCoordinates(coordsOrTarget);
  if (!coords) return null;

  const { latitude, longitude } = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  // Google Maps Universal Directions URL format:
  // https://www.google.com/maps/dir/?api=1&destination=lat,lng
  const dest = encodeURIComponent(`${latitude},${longitude}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

/**
 * Formats coordinates for clean UI presentation.
 * @param {{ latitude: number, longitude: number } | Object} coordsOrTarget
 * @returns {string | null} e.g. "12.97160, 77.59460"
 */
export function formatCoordinates(coordsOrTarget) {
  if (!coordsOrTarget) return null;

  const coords = normalizeCoordinates(coordsOrTarget);
  if (!coords) return null;

  return `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
}
