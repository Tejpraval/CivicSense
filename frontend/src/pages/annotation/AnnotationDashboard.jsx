import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { annotationClient } from '../../services/annotationClient';
import { CheckCircle, Clock, Search, LogOut, ArrowRight, Shield, ListFilter, FileText } from 'lucide-react';

export default function AnnotationDashboard() {
  const { annotator, logout, isAdjudicator } = useAnnotationAuth();
  const navigate = useNavigate();

  const [cases, setCases] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'LOCKED'
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isAdjudicator) {
      navigate('/annotation/adjudication');
      return;
    }

    const fetchData = async () => {
      try {
        setLoading(true);
        const [seqRes, sumRes] = await Promise.all([
          annotationClient.getSequence(),
          annotationClient.getSummary()
        ]);
        if (seqRes.success) {
          setCases(seqRes.cases);
        }
        if (sumRes.success) {
          setSummary(sumRes.summary);
        }
      } catch (err) {
        console.error('Failed loading rater dashboard:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [isAdjudicator, navigate]);

  const handleLogout = () => {
    logout();
    navigate('/annotation/login');
  };

  const filteredCases = cases.filter((c) => {
    if (filter === 'PENDING' && c.is_locked) return false;
    if (filter === 'LOCKED' && !c.is_locked) return false;
    if (search) {
      const q = search.toLowerCase();
      const matchId = c.case_id.toLowerCase().includes(q);
      const matchTitle = c.title.toLowerCase().includes(q);
      const matchCat = c.category.toLowerCase().includes(q);
      const matchCity = c.urban_locality.toLowerCase().includes(q);
      return matchId || matchTitle || matchCat || matchCity;
    }
    return true;
  });

  const nextPending = cases.find((c) => !c.is_locked);
  const completedCount = cases.filter((c) => c.is_locked).length;
  const progressPercent = cases.length > 0 ? Math.round((completedCount / cases.length) * 100) : 0;

  if (loading) {
    return (
      <div style={{ maxWidth: '1100px', margin: '40px auto', padding: '0 20px', textAlign: 'center' }}>
        <p>Loading randomized evaluation queue...</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '24px auto', padding: '0 20px' }}>
      {/* Top Banner / Session Bar */}
      <div style={{
        background: 'var(--color-surface, #ffffff)',
        border: '1px solid var(--color-border, #e2e8f0)',
        borderRadius: '12px',
        padding: '20px 24px',
        marginBottom: '20px',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              background: 'var(--color-primary-light, #eff6ff)',
              color: 'var(--color-primary, #1e40af)',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 700
            }}>
              {annotator?.raterId?.toUpperCase()}
            </span>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0 }}>
              {annotator?.name}
            </h1>
          </div>
          <p style={{ color: 'var(--color-text-secondary, #475569)', fontSize: '0.85rem', margin: '4px 0 0' }}>
            Blinded Independent Evaluation Queue • Registered PRNG Permutation Sequence
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link
            to="/annotation/audit"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--color-border, #cbd5e1)',
              background: 'var(--color-surface, #ffffff)',
              color: 'var(--color-text-primary, #0f172a)',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: 500
            }}
          >
            <FileText size={16} /> Audit Trail
          </Link>
          <button
            onClick={handleLogout}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--color-danger-border, #fecaca)',
              background: 'var(--color-danger-bg, #fef2f2)',
              color: 'var(--color-danger, #dc2626)',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <LogOut size={16} /> Exit Session
          </button>
        </div>
      </div>

      {/* Progress Card */}
      <div style={{
        background: 'var(--color-surface, #ffffff)',
        border: '1px solid var(--color-border, #e2e8f0)',
        borderRadius: '12px',
        padding: '20px 24px',
        marginBottom: '24px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
            Personal Progress: {completedCount} of {cases.length} Cases Completed ({progressPercent}%)
          </div>
          {nextPending && (
            <Link
              to={`/annotation/case/${nextPending.case_id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'var(--color-primary, #1e40af)',
                color: '#ffffff',
                padding: '8px 16px',
                borderRadius: '8px',
                textDecoration: 'none',
                fontWeight: 600,
                fontSize: '0.875rem'
              }}
            >
              Continue Next: {nextPending.case_id} (Position {nextPending.sequence_index}) <ArrowRight size={16} />
            </Link>
          )}
        </div>

        {/* Progress Bar */}
        <div style={{ width: '100%', height: '10px', background: 'var(--color-surface-muted, #f1f5f9)', borderRadius: '5px', overflow: 'hidden' }}>
          <div style={{
            width: `${progressPercent}%`,
            height: '100%',
            background: progressPercent === 100 ? 'var(--color-success, #059669)' : 'var(--color-primary, #1e40af)',
            transition: 'width 0.3s ease'
          }} />
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '16px'
      }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setFilter('ALL')}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: filter === 'ALL' ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
              background: filter === 'ALL' ? 'var(--color-primary-light)' : 'var(--color-surface)',
              fontWeight: filter === 'ALL' ? 700 : 500,
              cursor: 'pointer',
              fontSize: '0.85rem'
            }}
          >
            All Cases ({cases.length})
          </button>
          <button
            onClick={() => setFilter('PENDING')}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: filter === 'PENDING' ? '2px solid var(--color-warning)' : '1px solid var(--color-border)',
              background: filter === 'PENDING' ? 'var(--color-warning-bg)' : 'var(--color-surface)',
              fontWeight: filter === 'PENDING' ? 700 : 500,
              cursor: 'pointer',
              fontSize: '0.85rem'
            }}
          >
            Pending ({cases.length - completedCount})
          </button>
          <button
            onClick={() => setFilter('LOCKED')}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: filter === 'LOCKED' ? '2px solid var(--color-success)' : '1px solid var(--color-border)',
              background: filter === 'LOCKED' ? 'var(--color-success-bg)' : 'var(--color-surface)',
              fontWeight: filter === 'LOCKED' ? 700 : 500,
              cursor: 'pointer',
              fontSize: '0.85rem'
            }}
          >
            Locked / Completed ({completedCount})
          </button>
        </div>

        <div style={{ position: 'relative', minWidth: '260px' }}>
          <Search size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Case ID, category, title..."
            style={{
              width: '100%',
              padding: '8px 12px 8px 34px',
              borderRadius: '6px',
              border: '1px solid var(--color-border, #cbd5e1)',
              fontSize: '0.85rem'
            }}
          />
        </div>
      </div>

      {/* Case List Table */}
      <div style={{
        background: 'var(--color-surface, #ffffff)',
        border: '1px solid var(--color-border, #e2e8f0)',
        borderRadius: '12px',
        overflow: 'hidden'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ background: 'var(--color-bg, #f8fafc)', borderBottom: '1px solid var(--color-border, #e2e8f0)' }}>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>#</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Case ID</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>City Locality</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Complaint Title & Category</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Candidates</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Decision</th>
              <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredCases.map((c) => (
              <tr
                key={c.case_id}
                style={{
                  borderBottom: '1px solid var(--color-border, #f1f5f9)',
                  background: c.is_locked ? 'var(--color-bg)' : 'transparent'
                }}
              >
                <td style={{ padding: '12px 16px', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                  {c.sequence_index}
                </td>
                <td style={{ padding: '12px 16px', fontWeight: 600, fontFamily: 'monospace' }}>
                  {c.case_id}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{
                    padding: '3px 8px',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    background: 'var(--color-surface-muted, #f1f5f9)',
                    color: 'var(--color-text-secondary)'
                  }}>
                    {c.urban_locality}
                  </span>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ fontWeight: 600 }}>{c.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{c.category}</div>
                </td>
                <td style={{ padding: '12px 16px', fontFamily: 'monospace' }}>
                  {c.candidate_count} candidates
                </td>
                <td style={{ padding: '12px 16px' }}>
                  {c.is_locked ? (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      color: 'var(--color-success, #059669)',
                      background: 'var(--color-success-bg, #ecfdf5)',
                      padding: '3px 8px',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600
                    }}>
                      <CheckCircle size={13} /> LOCKED
                    </span>
                  ) : (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      color: 'var(--color-warning, #d97706)',
                      background: 'var(--color-warning-bg, #fffbeb)',
                      padding: '3px 8px',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600
                    }}>
                      <Clock size={13} /> PENDING
                    </span>
                  )}
                </td>
                <td style={{ padding: '12px 16px', fontWeight: 600, fontSize: '0.8rem' }}>
                  {c.decision || '—'}
                </td>
                <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                  <Link
                    to={`/annotation/case/${c.case_id}`}
                    style={{
                      display: 'inline-block',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--color-border)',
                      background: c.is_locked ? 'var(--color-surface)' : 'var(--color-primary)',
                      color: c.is_locked ? 'var(--color-text-primary)' : '#ffffff',
                      textDecoration: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 600
                    }}
                  >
                    {c.is_locked ? 'Inspect' : 'Evaluate'}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
