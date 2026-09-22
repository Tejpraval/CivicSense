import React, { useState, useEffect } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { getAuthToken } from '../../services/apiClient';

/**
 * AuthenticatedImage Component
 *
 * Securely loads authenticated report evidence images using existing JWT credentials.
 * Fetches the binary image stream into a Blob, creates an in-memory Object URL,
 * and automatically revokes the Object URL on unmount to prevent memory leaks.
 * Avoids passing JWTs in URL query strings and adheres to backend RBAC guards.
 */
export default function AuthenticatedImage({
  src,
  reportId,
  alt = 'Report evidence',
  className = '',
  style = {},
  fallback = null,
  onLoad = null,
  onClick = null
}) {
  const isLocal = src && (src.startsWith('blob:') || src.startsWith('data:'));
  const [blobUrl, setBlobUrl] = useState(isLocal ? src : null);
  const [loading, setLoading] = useState(Boolean(src && !isLocal));
  const [hasError, setHasError] = useState(!src);

  useEffect(() => {
    if (!src) return;

    // Client-side local previews (File / Blob / Data URL) do not require remote fetch
    if (src.startsWith('blob:') || src.startsWith('data:')) {
      return;
    }

    let isMounted = true;
    let createdObjectUrl = null;
    const controller = new AbortController();

    const fetchImage = async () => {
      setLoading(true);
      setHasError(false);

      try {
        const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
        const serverBaseUrl = rawBaseUrl.replace(/\/api\/?$/, '');

        let targetUrl = src;

        if (src.startsWith('http://') || src.startsWith('https://')) {
          targetUrl = src;
        } else if (src.startsWith('/api/')) {
          targetUrl = `${serverBaseUrl}${src}`;
        } else if (src.startsWith('/uploads/')) {
          // If reportId is available, rewrite legacy path to canonical authenticated route
          if (reportId) {
            const filename = src.split('/').pop();
            targetUrl = `${serverBaseUrl}/api/reports/${reportId}/images/${filename}`;
          } else {
            targetUrl = `${serverBaseUrl}${src}`;
          }
        } else {
          targetUrl = `${serverBaseUrl}/${src.replace(/^\//, '')}`;
        }

        const token = getAuthToken();
        const headers = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const response = await fetch(targetUrl, {
          method: 'GET',
          headers,
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error(`Authenticated image request failed: HTTP ${response.status}`);
        }

        const blob = await response.blob();
        if (!isMounted) return;

        createdObjectUrl = URL.createObjectURL(blob);
        setBlobUrl(createdObjectUrl);
        setLoading(false);
      } catch (err) {
        if (err.name === 'AbortError') return;
        if (isMounted) {
          setHasError(true);
          setLoading(false);
        }
      }
    };

    fetchImage();

    return () => {
      isMounted = false;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [src, reportId]);

  if (loading) {
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--color-surface-muted, #f1f5f9)',
          color: 'var(--color-text-muted, #64748b)',
          minHeight: '100px',
          ...style
        }}
      >
        <Loader2
          size={22}
          style={{
            animation: 'spin 1s linear infinite'
          }}
        />
      </div>
    );
  }

  if (hasError || !blobUrl) {
    if (fallback) return fallback;
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.35rem',
          backgroundColor: 'var(--color-surface-muted, #f1f5f9)',
          color: 'var(--color-text-muted, #64748b)',
          padding: '0.75rem',
          fontSize: '0.75rem',
          minHeight: '100px',
          ...style
        }}
      >
        <ImageIcon size={22} />
        <span>Image unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      className={className}
      style={style}
      onClick={onClick}
      onLoad={onLoad}
    />
  );
}
