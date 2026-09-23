import React, { useRef, useState } from 'react';
import { UploadCloud, X, Image as ImageIcon, AlertCircle } from 'lucide-react';

const MAX_IMAGES = 3;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function ImageUploader({ images, onImagesChange, disabled = false }) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  const formatFileSize = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const processFiles = (fileList) => {
    setUploadError(null);
    if (!fileList || fileList.length === 0) return;

    const currentCount = images.length;
    const incomingFiles = Array.from(fileList);

    if (currentCount + incomingFiles.length > MAX_IMAGES) {
      setUploadError(`You can attach a maximum of ${MAX_IMAGES} photos per report.`);
      return;
    }

    const validNewFiles = [];

    for (const file of incomingFiles) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setUploadError(`"${file.name}" has an unsupported format. Only JPEG, PNG, and WebP are allowed.`);
        return;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        setUploadError(`"${file.name}" exceeds the 5MB size limit.`);
        return;
      }

      // Attach local preview URL
      file.previewUrl = URL.createObjectURL(file);
      validNewFiles.push(file);
    }

    onImagesChange([...images, ...validNewFiles]);
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
      // Reset input value so re-selecting same file triggers change
      e.target.value = '';
    }
  };

  const handleRemoveImage = (indexToRemove) => {
    const fileToRemove = images[indexToRemove];
    if (fileToRemove && fileToRemove.previewUrl) {
      URL.revokeObjectURL(fileToRemove.previewUrl);
    }
    const updated = images.filter((_, idx) => idx !== indexToRemove);
    onImagesChange(updated);
    setUploadError(null);
  };

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <label className="form-label" style={{ marginBottom: 0 }}>
          <span>Photo Evidence <span style={{ color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)' }}>(Optional, max {MAX_IMAGES})</span></span>
        </label>
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
          {images.length} of {MAX_IMAGES} uploaded
        </span>
      </div>

      {uploadError && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 0.85rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger-border)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-xs)',
            marginBottom: '0.75rem'
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Dropzone Area (Shown if fewer than max images) */}
      {images.length < MAX_IMAGES && (
        <div
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => !disabled && fileInputRef.current?.click()}
          style={{
            border: dragActive
              ? '2px dashed var(--color-primary)'
              : '2px dashed var(--color-border)',
            backgroundColor: dragActive
              ? 'var(--color-primary-light)'
              : 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            padding: '1.5rem 1rem',
            textAlign: 'center',
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s ease',
            marginBottom: images.length > 0 ? '1rem' : '0'
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={disabled}
            onChange={handleChange}
            style={{ display: 'none' }}
          />

          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '50%',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 0.5rem auto',
              border: '1px solid var(--color-border)'
            }}
          >
            <UploadCloud size={20} />
          </div>

          <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
            Click to upload or drag & drop photo evidence
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
            JPG, PNG, or WebP up to 5MB each
          </div>
        </div>
      )}

      {/* Image Thumbnails Preview Grid */}
      {images.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: '0.85rem',
            marginTop: '0.5rem'
          }}
        >
          {images.map((file, index) => {
            const preview = file.previewUrl || (typeof file === 'string' ? file : '');
            return (
              <div
                key={index}
                style={{
                  position: 'relative',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                {preview ? (
                  <img
                    src={preview}
                    alt={file.name || `Evidence ${index + 1}`}
                    style={{
                      width: '100%',
                      height: '110px',
                      objectFit: 'cover',
                      display: 'block'
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '110px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: 'var(--color-surface-muted)',
                      color: 'var(--color-text-muted)'
                    }}
                  >
                    <ImageIcon size={28} />
                  </div>
                )}

                {/* Remove Button (44x44px accessible touch target) */}
                {!disabled && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveImage(index);
                    }}
                    title="Remove this photo"
                    aria-label={`Remove photo ${index + 1}`}
                    style={{
                      position: 'absolute',
                      top: '0',
                      right: '0',
                      width: '44px',
                      height: '44px',
                      minWidth: '44px',
                      minHeight: '44px',
                      padding: '0',
                      backgroundColor: 'transparent',
                      border: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      zIndex: 10
                    }}
                  >
                    <span
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        backgroundColor: 'rgba(0, 0, 0, 0.75)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background-color 0.15s ease'
                      }}
                    >
                      <X size={14} />
                    </span>
                  </button>
                )}

                {/* File Meta */}
                <div style={{ padding: '0.4rem 0.5rem' }}>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      color: 'var(--color-text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                    title={file.name}
                  >
                    {file.name || `Evidence ${index + 1}`}
                  </div>
                  {file.size && (
                    <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', marginTop: '0.1rem' }}>
                      {formatFileSize(file.size)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
