import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { annotationClient } from '../../services/annotationClient';
import {
  Shield,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Search,
  LogOut,
  ArrowRight,
  Eye,
  FileText,
  BarChart3,
  RefreshCw,
  ExternalLink
} from 'lucide-react';

export default function AnnotationAdjudicationDashboard() {
  const { annotator, logout, isAdjudicator } = useAnnotationAuth();
  const navigate = useNavigate();

  const [cases, setCases] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'READY' | 'GATED' | 'ADJUDICATED' | 'PENDING_CONSENSUS'
  const [search, setSearch] = useState('');

  const loadData = async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const [casesRes, sumRes] = await Promise.all([
        annotationClient.getAdjudicationCases(),
        annotationClient.getSummary()
      ]);

      if (casesRes.success) {
        setCases(casesRes.cases || []);
      }
      if (sumRes.success) {
        setSummary(sumRes.summary || null);
      }
    } catch (err) {
      console.error('Error fetching adjudication data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/annotation/login');
  };

  // Compute metrics
  const totalCases = cases.length;
  const readyCases = cases.filter((c) => c.stage_a_ready).length;
  const gatedCases = cases.filter((c) => !c.stage_a_ready).length;
  const adjudicatedCases = cases.filter((c) => c.adjudicated).length;
  const pendingConsensusCases = cases.filter((c) => c.stage_a_ready && !c.adjudicated).length;

  const filteredCases = cases.filter((c) => {
    if (filter === 'READY' && !c.stage_a_ready) return false;
    if (filter === 'GATED' && c.stage_a_ready) return false;
    if (filter === 'ADJUDICATED' && !c.adjudicated) return false;
    if (filter === 'PENDING_CONSENSUS' && (!c.stage_a_ready || c.adjudicated)) return false;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchId = c.case_id.toLowerCase().includes(q);
      const matchCity = (c.urban_locality || '').toLowerCase().includes(q);
      const matchPortal = (c.source_portal || '').toLowerCase().includes(q);
      const matchPattern = (c.agreement_pattern || '').toLowerCase().includes(q);
      return matchId || matchCity || matchPortal || matchPattern;
    }
    return true;
  });

  if (loading) {
    return (
      <div style={{ maxWidth: '1200px', margin: '60px auto', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ color: '#475569', fontSize: '1.1rem' }}>Loading CivicEval-III Adjudication Oversight Panel...</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1280px', margin: '24px auto', padding: '0 20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Top Banner / Session Bar */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: '#0f172a',
        color: '#f8fafc',
        padding: '16px 24px',
        borderRadius: '12px',
        marginBottom: '24px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            background: '#818cf8',
            color: '#0f172a',
            padding: '8px',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Shield size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '700' }}>
                Stage B Adjudication Oversight Panel
              </h1>
              <span style={{
                background: '#312e81',
                color: '#c7d2fe',
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '12px',
                fontWeight: '600',
                border: '1px solid #4338ca'
              }}>
                Role: {annotator?.id || 'lead_adjudicator'}
              </span>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
              Dataset: <strong>CivicEval-III (N=240)</strong> | SHA-256 Verified | Evidence-Assisted Adjudication
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={() => loadData(true)}
            disabled={refreshing}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              cursor: refreshing ? 'not-allowed' : 'pointer'
            }}
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <Link
            to="/annotation/audit"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              textDecoration: 'none'
            }}
          >
            <FileText size={14} />
            Audit Trail
          </Link>
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#dc2626',
              color: '#fff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </div>

      {/* Protocol Gate Warning Banner */}
      <div style={{
        background: '#fffbeb',
        border: '1px solid #fde68a',
        borderRadius: '10px',
        padding: '16px 20px',
        marginBottom: '24px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px'
      }}>
        <AlertTriangle size={22} color="#b45309" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <h2 style={{ margin: '0 0 4px 0', fontSize: '0.95rem', color: '#92400e', fontWeight: '700' }}>
            Strict Two-Stage Access Control Active
          </h2>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#78350f', lineHeight: '1.4' }}>
            Stage B Adjudication Reference Evidence (official municipal parent SRs, temporal exclusion flags, and closure resolution notes)
            is <strong>permanently locked</strong> for each case until <strong>all three independent raters (rater_1, rater_2, rater_3)</strong> have finalized and locked their Stage A blinded submissions.
            Attempts to access gated cases will trigger a protocol access violation recorded in the tamper-evident audit log.
          </p>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '16px',
        marginBottom: '24px'
      }}>
        <div style={{
          background: '#ffffff',
          padding: '16px 20px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
            Total Corpus
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', marginTop: '4px' }}>
            {totalCases}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '2px' }}>
            N=240 benchmark cases
          </div>
        </div>

        <div style={{
          background: '#ffffff',
          padding: '16px 20px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: '600', textTransform: 'uppercase' }}>
            Ready for Stage B
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#16a34a', marginTop: '4px' }}>
            {readyCases}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
            All 3 raters locked
          </div>
        </div>

        <div style={{
          background: '#ffffff',
          padding: '16px 20px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '0.8rem', color: '#d97706', fontWeight: '600', textTransform: 'uppercase' }}>
            Gated (Awaiting Stage A)
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#d97706', marginTop: '4px' }}>
            {gatedCases}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
            &lt; 3 raters locked
          </div>
        </div>

        <div style={{
          background: '#ffffff',
          padding: '16px 20px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '0.8rem', color: '#2563eb', fontWeight: '600', textTransform: 'uppercase' }}>
            Consensus Completed
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#2563eb', marginTop: '4px' }}>
            {adjudicatedCases}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
            Lead panel finalized
          </div>
        </div>

        <div style={{
          background: '#ffffff',
          padding: '16px 20px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '0.8rem', color: '#7c3aed', fontWeight: '600', textTransform: 'uppercase' }}>
            Pending Adjudication
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#7c3aed', marginTop: '4px' }}>
            {pendingConsensusCases}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
            Ready & awaiting panel
          </div>
        </div>
      </div>

      {/* Rater Progress Sub-breakdown (from summary if available) */}
      {summary && (
        <div style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          padding: '16px 20px',
          marginBottom: '24px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px'
        }}>
          {['rater_1', 'rater_2', 'rater_3'].map((r) => {
            const count = summary.stage_a_progress ? summary.stage_a_progress[r] : 0;
            const pct = Math.round((count / 240) * 100);
            return (
              <div key={r} style={{ background: '#fff', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: '600', color: '#1e293b' }}>
                    {r.toUpperCase()}
                  </span>
                  <span style={{ fontSize: '0.85rem', fontWeight: '700', color: '#3b82f6' }}>
                    {count} / 240 ({pct}%)
                  </span>
                </div>
                <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: '#3b82f6', borderRadius: '3px' }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Controls & Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '20px'
      }}>
        {/* Filter Pills */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { id: 'ALL', label: `All (${totalCases})` },
            { id: 'READY', label: `Ready for Stage B (${readyCases})` },
            { id: 'GATED', label: `Gated (${gatedCases})` },
            { id: 'PENDING_CONSENSUS', label: `Awaiting Consensus (${pendingConsensusCases})` },
            { id: 'ADJUDICATED', label: `Adjudicated (${adjudicatedCases})` }
          ].map((btn) => (
            <button
              key={btn.id}
              onClick={() => setFilter(btn.id)}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: '600',
                border: filter === btn.id ? '2px solid #2563eb' : '1px solid #cbd5e1',
                background: filter === btn.id ? '#eff6ff' : '#ffffff',
                color: filter === btn.id ? '#1d4ed8' : '#475569',
                cursor: 'pointer'
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div style={{ position: 'relative', width: '300px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by ID, city, portal..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 36px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              boxSizing: 'border-box'
            }}
          />
        </div>
      </div>

      {/* Cases Table */}
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: '600' }}>
              <th style={{ padding: '14px 16px' }}>Case ID</th>
              <th style={{ padding: '14px 16px' }}>City / Locality</th>
              <th style={{ padding: '14px 16px' }}>Source Portal</th>
              <th style={{ padding: '14px 16px' }}>Stage A Status</th>
              <th style={{ padding: '14px 16px' }}>Gate Status</th>
              <th style={{ padding: '14px 16px' }}>Rater Pattern</th>
              <th style={{ padding: '14px 16px' }}>Adjudication</th>
              <th style={{ padding: '14px 16px', textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredCases.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '32px', textAlign: 'center', color: '#94a3b8' }}>
                  No cases match the selected filter.
                </td>
              </tr>
            ) : (
              filteredCases.map((c) => {
                const isReady = c.stage_a_ready;
                const isAdjudicated = c.adjudicated;

                return (
                  <tr
                    key={c.case_id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: isAdjudicated ? '#f8fafc' : '#ffffff'
                    }}
                  >
                    <td style={{ padding: '14px 16px', fontWeight: '700', color: '#0f172a' }}>
                      {c.case_id}
                    </td>
                    <td style={{ padding: '14px 16px', color: '#334155' }}>
                      {c.urban_locality}
                    </td>
                    <td style={{ padding: '14px 16px', color: '#64748b' }}>
                      {c.source_portal}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['rater_1', 'rater_2', 'rater_3'].map((r) => {
                          const locked = c.raters_locked && c.raters_locked[r];
                          return (
                            <span
                              key={r}
                              title={`${r}: ${locked ? 'Locked' : 'Pending'}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                background: locked ? '#dcfce7' : '#fee2e2',
                                color: locked ? '#15803d' : '#b91c1c'
                              }}
                            >
                              {r === 'rater_1' ? 'R1' : r === 'rater_2' ? 'R2' : 'R3'}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {isReady ? (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '12px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          background: '#dcfce7',
                          color: '#166534'
                        }}>
                          <Unlock size={12} /> Ready
                        </span>
                      ) : (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '12px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          background: '#fef3c7',
                          color: '#92400e'
                        }}>
                          <Lock size={12} /> Gated ({c.locked_count}/3)
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {isReady ? (
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background:
                            c.agreement_pattern === 'UNANIMOUS_3_0'
                              ? '#ede9fe'
                              : c.agreement_pattern === 'MAJORITY_2_1'
                              ? '#e0e7ff'
                              : '#fef3c7',
                          color:
                            c.agreement_pattern === 'UNANIMOUS_3_0'
                              ? '#6b21a8'
                              : c.agreement_pattern === 'MAJORITY_2_1'
                              ? '#3730a3'
                              : '#92400e'
                        }}>
                          {c.agreement_pattern}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                          Blinded
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {isAdjudicated ? (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          color: '#1e40af',
                          background: '#dbeafe',
                          padding: '3px 8px',
                          borderRadius: '6px'
                        }}>
                          <CheckCircle2 size={12} /> {c.consensus_decision}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                          Pending
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                      <Link
                        to={`/annotation/adjudication/${c.case_id}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          textDecoration: 'none',
                          background: isReady ? '#2563eb' : '#f1f5f9',
                          color: isReady ? '#ffffff' : '#64748b',
                          cursor: 'pointer'
                        }}
                      >
                        {isReady ? (
                          <>
                            <Eye size={13} /> {isAdjudicated ? 'View Panel' : 'Adjudicate'}
                          </>
                        ) : (
                          <>
                            <Lock size={13} /> Inspect Gate
                          </>
                        )}
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
