import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { reportService } from '../services/reportService';
import { REPORT_CATEGORIES } from '../constants/categories';
import { ROUTES } from '../constants/routes';
import Input from '../components/common/Input';
import Textarea from '../components/common/Textarea';
import Button from '../components/common/Button';
import ErrorAlert from '../components/common/ErrorAlert';
import CategoryBadge from '../components/common/CategoryBadge';
import ImageUploader from '../components/reports/ImageUploader';
import ReportReviewModal from '../components/reports/ReportReviewModal';
import {
  MapPin,
  Navigation,
  CheckCircle2,
  FileText,
  ArrowRight,
  Eye,
  Plus
} from 'lucide-react';

export default function CreateReport() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [images, setImages] = useState([]);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNotice, setGeoNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errorDetails, setErrorDetails] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  // Submission Acknowledgement State
  const [submittedReport, setSubmittedReport] = useState(null);

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      setGeoNotice({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }

    setGeoLoading(true);
    setGeoNotice(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatitude(lat.toString());
        setLongitude(lng.toString());
        setGeoLoading(false);
        setGeoNotice({ type: 'success', text: `Detected GPS: ${lat}, ${lng}` });
      },
      (err) => {
        console.warn('Geolocation failed:', err.message);
        setGeoLoading(false);
        setGeoNotice({
          type: 'error',
          text: 'Unable to detect location automatically. You may enter coordinates manually or leave them blank.'
        });
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const validateForm = () => {
    const errors = {};
    if (!title.trim()) {
      errors.title = 'Title is required';
    } else if (title.length > 150) {
      errors.title = 'Title cannot exceed 150 characters';
    }

    if (!description.trim()) {
      errors.description = 'Description is required';
    } else if (description.length > 2000) {
      errors.description = 'Description cannot exceed 2000 characters';
    }

    if (!category) {
      errors.category = 'Please select a civic category';
    }

    if (!address.trim()) {
      errors.address = 'Location address or landmark is required';
    }

    if (latitude && isNaN(Number(latitude))) {
      errors.latitude = 'Latitude must be a valid number';
    }
    if (longitude && isNaN(Number(longitude))) {
      errors.longitude = 'Longitude must be a valid number';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleOpenReview = (e) => {
    if (e) e.preventDefault();
    if (!validateForm()) return;
    setIsReviewOpen(true);
  };

  const handleConfirmSubmit = async () => {
    setLoading(true);
    setError(null);
    setErrorDetails(null);

    try {
      const reportPayload = {
        title: title.trim(),
        description: description.trim(),
        category,
        location: {
          address: address.trim(),
          coordinates: {
            latitude: latitude ? Number(latitude) : null,
            longitude: longitude ? Number(longitude) : null
          }
        },
        images
      };

      const created = await reportService.createReport(reportPayload);
      setIsReviewOpen(false);
      setSubmittedReport(created);
    } catch (err) {
      console.error('Failed to create report', err);
      setError(err.message || 'Failed to submit report. Please check the form and try again.');
      if (err.details) setErrorDetails(err.details);
      setIsReviewOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const handleResetForm = () => {
    setTitle('');
    setDescription('');
    setCategory('');
    setAddress('');
    setLatitude('');
    setLongitude('');
    images.forEach((img) => {
      if (img && img.previewUrl) URL.revokeObjectURL(img.previewUrl);
    });
    setImages([]);
    setFieldErrors({});
    setError(null);
    setSubmittedReport(null);
  };

  // Render Post-Submission Acknowledgement Screen
  if (submittedReport) {
    return (
      <div style={{ maxWidth: '640px', margin: '2rem auto' }}>
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'var(--color-success-bg)',
              color: 'var(--color-success)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem auto',
              border: '2px solid var(--color-success-border)'
            }}
          >
            <CheckCircle2 size={36} />
          </div>

          <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
            Report Successfully Submitted
          </h2>
          <p style={{ marginTop: '0.5rem', fontSize: 'var(--font-size-base)', color: 'var(--color-text-secondary)' }}>
            Your issue has been logged into the CivicSense platform.
          </p>

          {/* Reference ID Callout */}
          <div
            style={{
              margin: '2rem auto',
              padding: '1.25rem 2rem',
              backgroundColor: 'var(--color-surface-muted)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              maxWidth: '460px'
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              Official Reference ID
            </div>
            <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-primary)', letterSpacing: '0.03em', marginTop: '0.25rem' }}>
              {submittedReport.referenceId || submittedReport._id}
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '0.4rem' }}>
              Keep this reference ID to track progress or cite with authorities.
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap', marginTop: '1.5rem' }}>
            <Link
              to={ROUTES.REPORT_DETAIL(submittedReport._id)}
              className="btn btn-primary btn-lg"
              style={{ textDecoration: 'none' }}
            >
              <span>View Report Details</span>
              <ArrowRight size={18} />
            </Link>

            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={handleResetForm}
            >
              <Plus size={18} />
              <span>Submit Another Report</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Page Header */}
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: 'var(--font-size-3xl)', fontWeight: 800 }}>Submit a Civic Report</h1>
        <p style={{ marginTop: '0.4rem', fontSize: 'var(--font-size-base)' }}>
          Provide clear information about a civic problem in your area to help municipal services triage and resolve it.
        </p>
      </div>

      <ErrorAlert message={error} details={errorDetails} />

      {/* 2-Column Desktop Layout */}
      <div className="grid-2col">
        {/* Left Column: Form */}
        <div className="card" style={{ padding: '2rem' }}>
          <form onSubmit={handleOpenReview} noValidate>
            {/* Title */}
            <Input
              label="Issue Title"
              id="report-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (fieldErrors.title) setFieldErrors({ ...fieldErrors, title: null });
              }}
              placeholder="e.g. Broken water pipeline flooding street corner"
              hint="Max 150 characters. Be specific and concise."
              error={fieldErrors.title}
              required
              maxLength={150}
            />

            {/* Category */}
            <div className="form-group">
              <label htmlFor="report-category" className="form-label">
                <span>Category <span style={{ color: 'var(--color-danger)' }}>*</span></span>
              </label>

              <div className="category-grid">
                {REPORT_CATEGORIES.map((cat) => {
                  const isSelected = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategory(cat.id);
                        if (fieldErrors.category) setFieldErrors({ ...fieldErrors, category: null });
                      }}
                      style={{
                        padding: '0.75rem 1rem',
                        textAlign: 'left',
                        borderRadius: 'var(--radius-md)',
                        border: isSelected
                          ? '2px solid var(--color-primary)'
                          : '1px solid var(--color-border)',
                        backgroundColor: isSelected ? 'var(--color-primary-light)' : 'var(--color-surface)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', color: isSelected ? 'var(--color-primary)' : 'var(--color-text-primary)' }}>
                        {cat.label}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', lineHeight: 1.2 }}>
                        {cat.description}
                      </div>
                    </button>
                  );
                })}
              </div>
              {fieldErrors.category && <span className="form-error" style={{ marginTop: '0.5rem' }}>{fieldErrors.category}</span>}
            </div>

            {/* Description */}
            <Textarea
              label="Detailed Description"
              id="report-description"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description) setFieldErrors({ ...fieldErrors, description: null });
              }}
              placeholder="Describe what happened, any immediate hazards, duration of the issue, and visual cues..."
              rows={5}
              maxLength={2000}
              error={fieldErrors.description}
              required
            />

            {/* Location Address */}
            <Input
              label="Location / Landmark Address"
              id="report-address"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (fieldErrors.address) setFieldErrors({ ...fieldErrors, address: null });
              }}
              placeholder="e.g. Opposite Bus Shelter #4, 12th Main Road, Indiranagar"
              icon={MapPin}
              error={fieldErrors.address}
              required
            />

            {/* GPS Coordinates (Optional/Assisted) */}
            <div className="card" style={{ backgroundColor: 'var(--color-surface-muted)', padding: '1rem 1.25rem', marginBottom: '1.5rem', border: '1px solid var(--color-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Navigation size={16} style={{ color: 'var(--color-primary)' }} />
                  <span style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                    GPS Coordinates (Optional)
                  </span>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleGetLocation}
                  disabled={geoLoading}
                >
                  <Navigation size={12} className={geoLoading ? 'animate-spin' : ''} />
                  <span>{geoLoading ? 'Detecting...' : 'Use My Current Location'}</span>
                </button>
              </div>

              {geoNotice && (
                <div
                  style={{
                    fontSize: 'var(--font-size-xs)',
                    color: geoNotice.type === 'error' ? 'var(--color-danger)' : 'var(--color-success)',
                    marginBottom: '0.75rem'
                  }}
                >
                  {geoNotice.text}
                </div>
              )}

              <div className="coords-grid">
                <Input
                  label="Latitude"
                  id="report-lat"
                  type="text"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="e.g. 12.9716"
                  error={fieldErrors.latitude}
                  optional
                  style={{ marginBottom: 0 }}
                />
                <Input
                  label="Longitude"
                  id="report-lng"
                  type="text"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="e.g. 77.5946"
                  error={fieldErrors.longitude}
                  optional
                  style={{ marginBottom: 0 }}
                />
              </div>
            </div>

            {/* Photo Evidence Upload */}
            <ImageUploader
              images={images}
              onImagesChange={setImages}
              disabled={loading}
            />

            {/* Action Buttons */}
            <div className="form-actions">
              <Link to={ROUTES.REPORTS} className="btn btn-secondary">
                Cancel
              </Link>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={loading}
                icon={Eye}
              >
                Review & Submit Report
              </Button>
            </div>
          </form>
        </div>

        {/* Right Column: Live Summary & Submission Guide */}
        <div>
          <div className="card summary-preview-card">
            <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileText size={18} style={{ color: 'var(--color-primary)' }} />
              <span>Report Summary Preview</span>
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
              <div>
                <span className="text-xs text-muted" style={{ textTransform: 'uppercase', fontWeight: 600 }}>Title</span>
                <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
                  {title || <span className="text-muted" style={{ fontStyle: 'italic' }}>Pending input...</span>}
                </div>
              </div>

              <div>
                <span className="text-xs text-muted" style={{ textTransform: 'uppercase', fontWeight: 600 }}>Category</span>
                <div style={{ marginTop: '0.25rem' }}>
                  {category ? (
                    <CategoryBadge category={category} />
                  ) : (
                    <span className="text-xs text-muted" style={{ fontStyle: 'italic' }}>None selected</span>
                  )}
                </div>
              </div>

              <div>
                <span className="text-xs text-muted" style={{ textTransform: 'uppercase', fontWeight: 600 }}>Address</span>
                <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
                  {address || <span className="text-muted" style={{ fontStyle: 'italic' }}>No address specified</span>}
                </div>
              </div>

              {latitude && longitude && (
                <div>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', fontWeight: 600 }}>Coordinates</span>
                  <div style={{ fontSize: 'var(--font-size-xs)', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                    {latitude}, {longitude}
                  </div>
                </div>
              )}

              <div>
                <span className="text-xs text-muted" style={{ textTransform: 'uppercase', fontWeight: 600 }}>Evidence Photos</span>
                <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
                  {images.length > 0 ? (
                    <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
                      {images.length} {images.length === 1 ? 'photo' : 'photos'} attached
                    </span>
                  ) : (
                    <span className="text-muted" style={{ fontStyle: 'italic' }}>None attached</span>
                  )}
                </div>
              </div>
            </div>

            {/* Reporting Guidance */}
            <div
              style={{
                marginTop: '1.5rem',
                padding: '1rem',
                backgroundColor: 'var(--color-primary-light)',
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--font-size-xs)',
                color: 'var(--color-primary)'
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
                Civic Reporting Guidelines:
              </div>
              <ul style={{ paddingLeft: '1.1rem', lineHeight: 1.4 }}>
                <li>Identify exact physical landmarks.</li>
                <li>Attach clear photos showing the defect and surroundings.</li>
                <li>Avoid duplicate submissions for ongoing maintenance.</li>
                <li>Report accurate location to assist incident grouping.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Review Before Submit Modal */}
      <ReportReviewModal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        onSubmit={handleConfirmSubmit}
        loading={loading}
        reportData={{
          title,
          description,
          category,
          address,
          latitude,
          longitude,
          images
        }}
      />
    </div>
  );
}
