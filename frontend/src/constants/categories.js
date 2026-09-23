/**
 * CivicSense Report Categories
 * Strictly matches the backend validation schema in server/src/middleware/validate.js
 */
export const REPORT_CATEGORIES = [
  {
    id: 'roads',
    label: 'Roads & Potholes',
    description: 'Potholes, road cracks, asphalt damage, cave-ins',
    iconName: 'AlertTriangle',
    color: '#d97706'
  },
  {
    id: 'garbage',
    label: 'Garbage & Waste',
    description: 'Uncollected trash, illegal dumping, overflowing bins',
    iconName: 'Trash2',
    color: '#059669'
  },
  {
    id: 'water',
    label: 'Water Supply & Leakage',
    description: 'Pipe leaks, water contamination, low pressure, broken mains',
    iconName: 'Droplets',
    color: '#0284c7'
  },
  {
    id: 'streetlights',
    label: 'Street Lighting',
    description: 'Flickering lights, broken fixtures, dark corridors',
    iconName: 'Lightbulb',
    color: '#eab308'
  },
  {
    id: 'drainage',
    label: 'Drainage & Sewage',
    description: 'Blocked storm drains, overflowing sewage, stagnation',
    iconName: 'Waves',
    color: '#7c3aed'
  },
  {
    id: 'footpaths',
    label: 'Footpaths & Walkways',
    description: 'Broken tiles, encroachments, missing pedestrian curbs',
    iconName: 'Footprints',
    color: '#475569'
  }
];

export const VALID_CATEGORY_IDS = REPORT_CATEGORIES.map(c => c.id);

export const getCategoryById = (id) => {
  return REPORT_CATEGORIES.find(c => c.id === id?.toLowerCase()) || {
    id: id || 'other',
    label: id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Unknown',
    description: 'Civic issue category',
    color: '#64748b'
  };
};
