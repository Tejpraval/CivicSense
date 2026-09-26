import React, { useState, useRef } from 'react';
import { assignmentService } from '../../services/assignmentService';
import AuthenticatedImage from '../common/AuthenticatedImage';
import {
  UploadCloud,
  AlertTriangle,
  Loader2,
  X,
  Camera,
  RotateCcw
} from 'lucide-react';

export default function FieldEvidenceUploader({
  assignmentId,
  type = 'before', // 'before' | 'after'
  existingImages = [],
  onUploadSuccess,
  disabled = false
}) {
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [caption, setCaption] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  const maxImages = 3;
  const currentCount = existingImages.length;
  const remainingSlots = Math.max(0, maxImages - currentCount);
  const isTypeBefore = type === 'before';
  const typeLabel = isTypeBefore ? 'Before Work' : 'After Work';
  const typeThemeColor = isTypeBefore ? '#b45309' : '#15803d';

  const handleFileSelect = (e) => {
    setUploadError(null);
    const files = Array.from(e.target.files || []);

    if (files.length === 0) return;

    if (files.length > remainingSlots) {
      setUploadError(`You can only upload up to ${remainingSlots} more ${typeLabel} image(s). (Max 3 total)`);
      return;
    }

    // Validate mime types
    const validMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const invalidFiles = files.filter((f) => !validMimeTypes.includes(f.type));
    if (invalidFiles.length > 0) {
      setUploadError('Only JPEG, PNG, and WebP images are allowed.');
      return;
    }

    // Validate size (max 5MB)
    const oversizedFiles = files.filter((f) => f.size > 5 * 1024 * 1024);
    if (oversizedFiles.length > 0) {
      setUploadError('One or more images exceed the 5MB file size limit.');
      return;
    }

    // Create local preview descriptions
    const previews = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      name: file.name,
      size: (file.size / 1024).toFixed(1) + ' KB'
    }));

    setSelectedFiles(previews);
  };

  const handleClearSelected = () => {
    selectedFiles.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setSelectedFiles([]);
    setCaption('');
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0 || disabled || isUploading) return;

    setIsUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('type', type);
      if (caption.trim()) {
        formData.append('caption', caption.trim());
      }

      selectedFiles.forEach((item) => {
        formData.append('images', item.file);
      });

      const response = await assignmentService.uploadEvidence(assignmentId, formData);

      // Clean up local previews
      selectedFiles.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setSelectedFiles([]);
      setCaption('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      if (onUploadSuccess) {
        onUploadSuccess(response);
      }
    } catch (err) {
      setUploadError(err.message || `Failed to upload ${typeLabel} evidence. Please retry.`);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
        padding: '1.25rem',
        marginBottom: '1.25rem'
      }}
    >
      {/* Title & Limits Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              backgroundColor: typeThemeColor
            }}
          />
          <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
            {typeLabel} Photographic Evidence
          </h4>
        </div>

        <span
          className="badge"
          style={{
            fontSize: 'var(--font-size-xs)',
            fontWeight: 700,
            backgroundColor: currentCount >= maxImages ? 'var(--color-surface-muted)' : `${typeThemeColor}15`,
            color: currentCount >= maxImages ? 'var(--color-text-muted)' : typeThemeColor,
            border: `1px solid ${typeThemeColor}40`
          }}
        >
          {currentCount} / {maxImages} Uploaded
        </span>
      </div>

      {/* Existing Uploaded Draft Images */}
      {existingImages.length > 0 && (
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
            Current Draft Evidence:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '0.5rem' }}>
            {existingImages.map((img, idx) => (
              <div
                key={idx}
                style={{
                  position: 'relative',
                  height: '100px',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  border: '1px solid var(--color-border)'
                }}
              >
                <AuthenticatedImage
                  src={img.url}
                  alt={`${typeLabel} photo ${idx + 1}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {img.caption && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      right: 0,
                      backgroundColor: 'rgba(0,0,0,0.65)',
                      color: '#ffffff',
                      fontSize: '0.65rem',
                      padding: '2px 4px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                    title={img.caption}
                  >
                    {img.caption}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload Box (if remaining slots exist and not disabled) */}
      {!disabled && remainingSlots > 0 ? (
        <div>
          {/* Selected File Previews */}
          {selectedFiles.length > 0 ? (
            <div
              style={{
                backgroundColor: 'var(--color-surface-muted)',
                padding: '0.875rem',
                borderRadius: 'var(--radius-md)',
                border: '1px dashed var(--color-primary)',
                marginBottom: '0.75rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--color-primary)' }}>
                  {selectedFiles.length} file(s) ready to upload:
                </span>
                <button
                  type="button"
                  onClick={handleClearSelected}
                  disabled={isUploading}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--color-text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.75rem',
                    minHeight: '44px',
                    padding: '0.25rem 0.5rem'
                  }}
                  aria-label="Clear selected files"
                >
                  <X size={16} />
                  <span>Clear</span>
                </button>
              </div>

              {/* Preview thumbnails */}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                {selectedFiles.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      border: '1px solid var(--color-border)',
                      position: 'relative'
                    }}
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                ))}
              </div>

              {/* Optional Caption Field */}
              <div style={{ marginBottom: '0.75rem' }}>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={`Optional caption for ${typeLabel} evidence...`}
                  maxLength={500}
                  disabled={isUploading}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--font-size-xs)',
                    backgroundColor: 'var(--color-surface)',
                    boxSizing: 'border-box',
                    minHeight: '40px'
                  }}
                />
              </div>

              {/* Upload Confirm Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleClearSelected}
                  disabled={isUploading}
                  style={{ minHeight: '44px', padding: '0.5rem 1rem' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleUpload}
                  disabled={isUploading}
                  style={{ minWidth: '130px', minHeight: '44px', padding: '0.5rem 1rem' }}
                >
                  {isUploading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud size={14} />
                      <span>Upload Evidence</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                multiple
                onChange={handleFileSelect}
                style={{ display: 'none' }}
                id={`evidence-file-input-${type}-${assignmentId}`}
              />
              <label
                htmlFor={`evidence-file-input-${type}-${assignmentId}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1.25rem',
                  border: '1.5px dashed var(--color-border-strong)',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-surface-muted)',
                  cursor: 'pointer',
                  textAlign: 'center',
                  transition: 'border-color 0.15s ease',
                  minHeight: '110px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', color: typeThemeColor }}>
                  <Camera size={22} />
                  <UploadCloud size={22} />
                </div>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                  Take Photo or Select {typeLabel} Images
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Up to {remainingSlots} image{remainingSlots > 1 ? 's' : ''} (JPEG, PNG, WebP &bull; Max 5MB each)
                </span>
              </label>
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontStyle: 'italic', textAlign: 'center', padding: '0.5rem 0' }}>
          {disabled
            ? 'Evidence upload is only available when assignment is In Progress or Needs Rework.'
            : `Maximum capacity reached (3 of 3 ${typeLabel} photos).`}
        </div>
      )}

      {/* Error Alert & Retry */}
      {uploadError && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '0.625rem 0.75rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger-border)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--font-size-xs)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span style={{ wordBreak: 'break-word' }}>{uploadError}</span>
          </div>
          {selectedFiles.length > 0 && (
            <button
              type="button"
              onClick={handleUpload}
              disabled={isUploading}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-danger)',
                fontWeight: 700,
                fontSize: '0.75rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                minHeight: '44px',
                padding: '0.25rem 0.5rem'
              }}
            >
              <RotateCcw size={14} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
