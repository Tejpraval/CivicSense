import React from 'react';
import CategoryBadge from '../common/CategoryBadge';
import Button from '../common/Button';
import {
  FileText,
  MapPin,
  Image as ImageIcon,
  X,
  Send,
  ArrowLeft,
  Navigation
} from 'lucide-react';

export default function ReportReviewModal({
  isOpen,
  onClose,
  onSubmit,
  loading = false,
  reportData
}) {
  if (!isOpen || !reportData) return null;

  const { title, description, category, address, latitude, longitude, images = [] } = reportData;

  return (
    <div
      className="report-review-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: '680px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          boxShadow: 'var(--shadow-xl)',
          border: '1px solid var(--color-border)'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: 'var(--color-surface)'
          }}
        >
          <div>
            <h2 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
              Review Report Submission
            </h2>
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
              Please verify your report details and attached evidence before final submission.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close review modal"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-muted)',
              cursor: loading ? 'not-allowed' : 'pointer',
              width: '44px',
              height: '44px',
              minWidth: '44px',
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 'var(--radius-sm)',
              padding: 0
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body (Scrollable) */}
        <div
          style={{
            padding: '1.5rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem'
          }}
        >
          {/* Title & Category */}
          <div style={{ backgroundColor: 'var(--color-surface-muted)', padding: '1rem 1.25rem', borderRadius: 'var(--radius-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <CategoryBadge category={category} />
            </div>
            <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
              {title}
            </div>
          </div>

          {/* Description */}
          <div>
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
              <FileText size={14} style={{ color: 'var(--color-primary)' }} />
              <span>Description</span>
            </div>
            <div
              style={{
                fontSize: 'var(--font-size-sm)',
                lineHeight: 1.6,
                color: 'var(--color-text-primary)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md)',
                whiteSpace: 'pre-wrap'
              }}
            >
              {description}
            </div>
          </div>

          {/* Location */}
          <div>
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
              <MapPin size={14} style={{ color: 'var(--color-primary)' }} />
              <span>Location Details</span>
            </div>
            <div
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md)'
              }}
            >
              <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                {address}
              </div>
              {latitude && longitude && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
                  <Navigation size={12} style={{ color: 'var(--color-primary)' }} />
                  <span>GPS: {latitude}, {longitude}</span>
                </div>
              )}
            </div>
          </div>

          {/* Photo Evidence */}
          <div>
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
              <ImageIcon size={14} style={{ color: 'var(--color-primary)' }} />
              <span>Attached Photo Evidence ({images.length})</span>
            </div>

            {images.length > 0 ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                  gap: '0.75rem'
                }}
              >
                {images.map((img, idx) => {
                  const preview = img.previewUrl || (typeof img === 'string' ? img : '');
                  return (
                    <div
                      key={idx}
                      style={{
                        borderRadius: 'var(--radius-md)',
                        overflow: 'hidden',
                        border: '1px solid var(--color-border)',
                        backgroundColor: 'var(--color-surface-muted)'
                      }}
                    >
                      {preview ? (
                        <img
                          src={preview}
                          alt={img.name || `Evidence ${idx + 1}`}
                          style={{ width: '100%', height: '90px', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <div style={{ height: '90px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <ImageIcon size={24} style={{ color: 'var(--color-text-muted)' }} />
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: '0.65rem',
                          padding: '0.25rem 0.4rem',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          textAlign: 'center',
                          color: 'var(--color-text-secondary)'
                        }}
                      >
                        {img.name || `Photo ${idx + 1}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', fontStyle: 'italic', padding: '0.5rem 0' }}>
                No photo evidence attached. You can still submit this report.
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div
          className="modal-footer-responsive"
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid var(--color-border)',
            backgroundColor: 'var(--color-surface)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap'
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            <ArrowLeft size={16} />
            <span>Edit Report Details</span>
          </button>

          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={loading}
            icon={Send}
            onClick={onSubmit}
          >
            Confirm & Submit Report
          </Button>
        </div>
      </div>
    </div>
  );
}
