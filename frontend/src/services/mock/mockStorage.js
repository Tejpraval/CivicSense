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

export const getMockReports = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REPORTS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_REPORTS, JSON.stringify(INITIAL_MOCK_REPORTS));
      return INITIAL_MOCK_REPORTS;
    }
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read mock reports from storage', err);
    return INITIAL_MOCK_REPORTS;
  }
};

export const saveMockReports = (reports) => {
  localStorage.setItem(STORAGE_KEY_REPORTS, JSON.stringify(reports));
};

export const getMockUsers = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USERS);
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
      localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(defaultUsers));
      return defaultUsers;
    }
    return JSON.parse(raw);
  } catch (err) {
    return [];
  }
};

export const saveMockUsers = (users) => {
  localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(users));
};
