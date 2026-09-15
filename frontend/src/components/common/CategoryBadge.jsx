import React from 'react';
import { getCategoryById } from '../../constants/categories';
import { AlertTriangle, Trash2, Droplets, Lightbulb, Waves, Footprints, Tag } from 'lucide-react';

export default function CategoryBadge({ category, className = '' }) {
  const cat = getCategoryById(category);

  const getIcon = () => {
    switch (cat.id) {
      case 'roads':
        return <AlertTriangle size={12} />;
      case 'garbage':
        return <Trash2 size={12} />;
      case 'water':
        return <Droplets size={12} />;
      case 'streetlights':
        return <Lightbulb size={12} />;
      case 'drainage':
        return <Waves size={12} />;
      case 'footpaths':
        return <Footprints size={12} />;
      default:
        return <Tag size={12} />;
    }
  };

  return (
    <span
      className={`badge ${className}`}
      style={{
        backgroundColor: 'var(--color-surface-muted)',
        color: 'var(--color-text-primary)',
        border: '1px solid var(--color-border)',
        gap: '0.4rem'
      }}
      title={cat.description}
    >
      <span style={{ color: cat.color || 'var(--color-primary)' }}>
        {getIcon()}
      </span>
      <span>{cat.label}</span>
    </span>
  );
}
