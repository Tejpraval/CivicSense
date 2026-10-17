/**
 * In-browser mock storage engine for CivicSense
 * Used ONLY when VITE_USE_MOCK_API=true is explicitly configured.
 */

const STORAGE_KEY_REPORTS = 'civicsense_mock_reports';
const STORAGE_KEY_USERS = 'civicsense_mock_users';

const INITIAL_MOCK_REPORTS = [
  {
    _id: 'rep_001',
    referenceId: 'CS-20260915-R410',
    userId: 'user_citizen_01',
    title: 'Severe Pothole Cluster near Metro Station Gate 2',
    description: 'Multiple deep potholes spanning the main vehicular lane. Poses severe hazards to two-wheelers during rainy conditions.',
    category: 'roads',
    location: {
      address: 'Outer Ring Road, Near Metro Gate 2, Indiranagar',
      coordinates: {
        latitude: 12.9784,
        longitude: 77.6408
      }
    },
    status: 'in_progress',
    images: [
      {
        url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%23334155"/><circle cx="300" cy="200" r="90" fill="%231e293b"/><path d="M230 180 Q270 150 330 170 T380 210 Q320 240 260 220 Z" fill="%230f172a"/><text x="300" y="350" font-size="16" fill="%23f8fafc" text-anchor="middle" font-weight="bold" font-family="sans-serif">POTHOLE ASPHALT DAMAGE - FIELD EVIDENCE</text></svg>',
        originalName: 'pothole_asphalt_damage_01.jpg',
        mimeType: 'image/jpeg',
        size: 248100,
        uploadedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
      },
      {
        url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%23475569"/><rect x="150" y="120" width="300" height="160" rx="10" fill="%231e293b"/><text x="300" y="210" font-size="16" fill="%23f8fafc" text-anchor="middle" font-weight="bold" font-family="sans-serif">WIDE ANGLE METRO GATE PERSPECTIVE</text></svg>',
        originalName: 'metro_station_approach_02.jpg',
        mimeType: 'image/jpeg',
        size: 195400,
        uploadedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
      }
    ],
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    _id: 'rep_002',
    referenceId: 'CS-20260914-W892',
    userId: 'user_citizen_01',
    title: 'Broken Main Pipeline Flooding Pedestrian Walkway',
    description: 'Clean municipal water pipe ruptured under the walkway. Continuous stream causing water stagnation and pedestrian blockage.',
    category: 'water',
    location: {
      address: '14th Cross, 5th Main, Sector 3, HSR Layout',
      coordinates: {
        latitude: 12.9116,
        longitude: 77.6389
      }
    },
    status: 'under_review',
    createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    _id: 'rep_003',
    referenceId: 'CS-20260910-G104',
    userId: 'user_citizen_01',
    title: 'Overflowing Community Garbage Dump at Park Corner',
    description: 'Sanitation bins have not been cleared for 4 days. Stray animals scattering waste onto the adjacent children park entrance.',
    category: 'garbage',
    location: {
      address: 'Corner of 2nd Avenue and 7th Cross, Koramangala 4th Block',
      coordinates: {
        latitude: 12.9345,
        longitude: 77.6245
      }
    },
    status: 'resolved',
    createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    _id: 'rep_004',
    referenceId: 'CS-20260915-S923',
    userId: 'user_citizen_01',
    title: 'Non-Functional Streetlights on Residential Boulevard',
    description: 'Four consecutive streetlights out along the boulevard stretch. The street becomes pitch dark after 7 PM.',
    category: 'streetlights',
    location: {
      address: 'Lake View Boulevard, Bellandur',
      coordinates: {
        latitude: 12.9260,
        longitude: 77.6762
      }
    },
    status: 'submitted',
    createdAt: new Date().toISOString()
  }
];

const memoryStore = new Map();

const safeGetItem = (key) => {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
    return memoryStore.get(key) || null;
  } catch (e) {
    return memoryStore.get(key) || null;
  }
};

const safeSetItem = (key, val) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, val);
    } else {
      memoryStore.set(key, val);
    }
  } catch (e) {
    memoryStore.set(key, val);
  }
};

export const getMockReports = () => {
  try {
    const raw = safeGetItem(STORAGE_KEY_REPORTS);
    if (!raw) {
      safeSetItem(STORAGE_KEY_REPORTS, JSON.stringify(INITIAL_MOCK_REPORTS));
      return INITIAL_MOCK_REPORTS;
    }
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read mock reports from storage', err);
    return INITIAL_MOCK_REPORTS;
  }
};

export const saveMockReports = (reports) => {
  safeSetItem(STORAGE_KEY_REPORTS, JSON.stringify(reports));
};

export const getMockUsers = () => {
  try {
    const raw = safeGetItem(STORAGE_KEY_USERS);
    if (!raw) {
      const defaultUsers = [
        {
          _id: 'user_citizen_01',
          name: 'Caleb Demo Citizen',
          email: 'citizen@example.com',
          password: 'Password123',
          role: 'citizen',
          createdAt: new Date().toISOString()
        }
      ];
      safeSetItem(STORAGE_KEY_USERS, JSON.stringify(defaultUsers));
      return defaultUsers;
    }
    return JSON.parse(raw);
  } catch (err) {
    return [];
  }
};

export const saveMockUsers = (users) => {
  safeSetItem(STORAGE_KEY_USERS, JSON.stringify(users));
};
