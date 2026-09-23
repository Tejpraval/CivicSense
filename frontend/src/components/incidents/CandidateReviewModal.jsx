import React, { useState, useEffect, useCallback } from 'react';
import { incidentService } from '../../services/incidentService';
import CandidateCard from './CandidateCard';
import CreateIncidentModal from './CreateIncidentModal';
import LinkToIncidentModal from './LinkToIncidentModal';
import LoadingSpinner from '../common/LoadingSpinner';
import ErrorAlert from '../common/ErrorAlert';
import EmptyState from '../common/EmptyState';
import Button from '../common/Button';
import {
  X,
  SearchCheck,
  Sparkles,
  AlertTriangle,
  Layers,
  MapPin,
  PlusCircle
} from 'lucide-react';

export default function CandidateReviewModal({
  isOpen = false,
  onClose,
  targetReport,
  activeIncidentId = null,
  onCandidateLinked = null,
  onIncidentCreated = null
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [candidateData, setCandidateData] = useState(null);

  // Sub-modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);

  const fetchCandidates = useCallback(async () => {
    if (!targetReport?._id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await incidentService.getCandidates(targetReport._id);
      setCandidateData(data);
    } catch (err) {
      console.error('Failed to retrieve candidates', err);
      setError(err.message || 'Unable to load candidate reports for this issue.');
    } finally {
      setLoading(false);
    }
  }, [targetReport?._id]);

  useEffect(() => {
    if (isOpen) {
      fetchCandidates();
    }
  }, [isOpen, fetchCandidates]);

  if (!isOpen || !targetReport) return null;

  const rankedCandidates = candidateData?.ranked_candidates || [];
  const isDegraded = candidateData?.model === 'fallback-offline';
  const hasCoordinates = candidateData?.has_valid_coordinates !== false;

  // Handlers
  const handleOpenCreateIncident = (candidate = null) => {
    setSelectedCandidate(candidate);
    setCreateModalOpen(true);
  };

  const handleOpenLinkModal = (candidate) => {
    setSelectedCandidate(candidate);
    setLinkModalOpen(true);
  };

  const handleLinkSuccess = async () => {
    setLinkModalOpen(false);
    setSelectedCandidate(null);
    if (onCandidateLinked) onCandidateLinked();
    await fetchCandidates();
  };

  const handleCreateSuccess = (newIncident) => {
    setCreateModalOpen(false);
    if (onIncidentCreated) {
      onIncidentCreated(newIncident);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Incident Candidate Review"
      className="vision-modal-overlay"
      onClick={() => onClose()}
    >
      <div
        className="vision-modal-content"
        style={{
          maxWidth: '920px',
          width: '95%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--color-bg)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: 'var(--color-surface)',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--color-primary-border)'
              }}
            >
              <SearchCheck size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, margin: 0 }}>
                Candidate Report Discovery & Similarity Review
              </h2>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Target Report: <strong style={{ color: 'var(--color-text-primary)' }}>{targetReport.referenceId || targetReport._id}</strong> — {targetReport.title}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {!activeIncidentId && !targetReport.incidentId && (
              <Button
                size="sm"
                variant="primary"
                icon={PlusCircle}
                onClick={() => handleOpenCreateIncident(null)}
                style={{ minHeight: '38px' }}
              >
                Create Incident from Target
              </Button>
            )}
            <button
              type="button"
              className="vision-modal-close-btn"
              onClick={onClose}
              aria-label="Close Candidate Review"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
          {/* Degraded State Alert */}
          {isDegraded && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-warning-bg)',
                border: '1px solid var(--color-warning-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-warning)',
                fontSize: 'var(--font-size-xs)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '1.25rem'
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <div>
                <strong>Advisory Service Offline:</strong> The AI Similarity microservice is currently unreachable.
                Displaying basic spatial proximity candidates. Semantic text and visual corroboration scoring are temporarily unavailable.
              </div>
            </div>
          )}

          {/* Missing Coordinate Note */}
          {!hasCoordinates && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-surface-muted)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--font-size-xs)',
                color: 'var(--color-text-secondary)',
                marginBottom: '1.25rem'
              }}
            >
              Note: This target report does not have valid GPS coordinates. Candidates are evaluated using temporal window and category filters.
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div style={{ padding: '3rem 0' }}>
              <LoadingSpinner text="Querying geospatial index and scoring semantic similarity..." size={28} />
            </div>
          )}

          {/* Error */}
          {error && !loading && (
            <ErrorAlert message={error} onRetry={fetchCandidates} />
          )}

          {/* Empty Results */}
          {!loading && !error && rankedCandidates.length === 0 && (
            <div className="card" style={{ padding: '2.5rem 1.5rem', textAlign: 'center' }}>
              <EmptyState
                icon={SearchCheck}
                title="No Matching Candidate Reports"
                description="No unlinked civic reports found within 200 meters and 30 days of this submission. You can still establish a standalone incident from this report."
                action={
                  !activeIncidentId && !targetReport.incidentId ? (
                    <Button
                      variant="primary"
                      icon={PlusCircle}
                      onClick={() => handleOpenCreateIncident(null)}
                      style={{ marginTop: '1rem' }}
                    >
                      Create Incident from This Report
                    </Button>
                  ) : null
                }
              />
            </div>
          )}

          {/* Ranked Candidates List */}
          {!loading && !error && rankedCandidates.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                  Found {rankedCandidates.length} Potentially Related {rankedCandidates.length === 1 ? 'Report' : 'Reports'}
                </span>
                <span className="text-xs text-muted">
                  Ranked by composite AI similarity evidence (descending)
                </span>
              </div>

              {rankedCandidates.map((candidate) => (
                <CandidateCard
                  key={candidate.candidate_id}
                  candidate={candidate}
                  targetReport={targetReport}
                  activeIncidentId={activeIncidentId || targetReport.incidentId}
                  onLink={handleOpenLinkModal}
                  onCreateIncident={() => handleOpenCreateIncident(candidate)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: 'var(--color-surface)',
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-muted)',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <span style={{ flex: 1, minWidth: '220px' }}>
            <strong>Human Decision Required:</strong> Candidate similarity is advisory. Reports are only grouped when confirmed by an authority officer.
          </span>
          <Button variant="secondary" size="sm" onClick={onClose} style={{ minHeight: '40px' }}>
            Close
          </Button>
        </div>
      </div>

      {/* Nested Create Incident Modal */}
      {createModalOpen && (
        <CreateIncidentModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          primaryReport={targetReport}
          onCreated={handleCreateSuccess}
        />
      )}

      {/* Nested Link to Incident Modal */}
      {linkModalOpen && (
        <LinkToIncidentModal
          isOpen={linkModalOpen}
          onClose={() => setLinkModalOpen(false)}
          candidateReport={selectedCandidate?.report}
          incidentId={activeIncidentId || targetReport.incidentId}
          onLinked={handleLinkSuccess}
        />
      )}
    </div>
  );
}
