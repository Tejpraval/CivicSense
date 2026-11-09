import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { annotationClient } from '../../services/annotationClient';
import {
  Shield,
  FileText,
  ArrowLeft,
  RefreshCw,
  Search,
  Filter,
  Download,
  AlertOctagon,
  CheckCircle,
  Clock,
  User,
  Hash
} from 'lucide-react';

export default function AnnotationAuditLog() {
  const { annotator, isAdjudicator } = useAnnotationAuth();
  const navigate = useNavigate();

  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [actorFilter, setActorFilter] = useState('ALL');

  const fetchLogs = async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const res = await annotationClient.getAuditLogs(200);
      if (res.success && res.logs) {
        setLogs(res.logs);
      }
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filteredLogs = logs.filter((log) => {
    if (eventFilter !== 'ALL' && log.event !== eventFilter) return false;
    if (actorFilter !== 'ALL' && log.actor !== actorFilter) return false;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchActor = (log.actor || '').toLowerCase().includes(q);
      const matchEvent = (log.event || '').toLowerCase().includes(q);
      const matchCase = (log.case_id || '').toLowerCase().includes(q);
      const matchStatus = (log.status || '').toLowerCase().includes(q);
      const matchDetails = JSON.stringify(log.details || {}).toLowerCase().includes(q);
      return matchActor || matchEvent || matchCase || matchStatus || matchDetails;
    }
    return true;
  });

  const getEventBadge = (event, status) => {
    if (event.includes('DENIED') || status === 'DENIED') {
      return { bg: '#fee2e2', text: '#b91c1c', border: '#fca5a5' };
    }
    if (event.includes('SUBMIT') || event.includes('CONSENSUS')) {
      return { bg: '#dbeafe', text: '#1d4ed8', border: '#bfdbfe' };
    }
    if (event.includes('PERMITTED') || status === 'LOCKED' || status === 'ADJUDICATED') {
      return { bg: '#dcfce7', text: '#15803d', border: '#86efac' };
    }
    return { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
  };

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `civicsense_annotation_audit_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '24px auto', padding: '0 20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Top Banner */}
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
            background: '#38bdf8',
            color: '#0f172a',
            padding: '8px',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <FileText size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '700' }}>
                Tamper-Evident Annotation Audit Log
              </h1>
              <span style={{
                background: '#0369a1',
                color: '#e0f2fe',
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '12px',
                fontWeight: '600'
              }}>
                Append-Only Stream
              </span>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
              Full provenance audit trail for Stage A submissions, access gate checks, and consensus resolutions.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={() => fetchLogs(true)}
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
            <RefreshCw size={14} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            onClick={handleExportJson}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            <Download size={14} />
            Export JSON
          </button>
          <Link
            to={isAdjudicator ? '/annotation/adjudication' : '/annotation/dashboard'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#334155',
              color: '#ffffff',
              padding: '8px 14px',
              borderRadius: '8px',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: '600'
            }}
          >
            <ArrowLeft size={14} /> Back
          </Link>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        padding: '14px 20px',
        marginBottom: '20px'
      }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: '#475569' }}>
            <Filter size={14} /> Event:
          </div>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value="ALL">All Events</option>
            <option value="SUBMIT_STAGE_A_RATING">SUBMIT_STAGE_A_RATING</option>
            <option value="ACCESS_STAGE_B_GATE_DENIED">ACCESS_STAGE_B_GATE_DENIED</option>
            <option value="ACCESS_STAGE_B_GATE_PERMITTED">ACCESS_STAGE_B_GATE_PERMITTED</option>
            <option value="SUBMIT_STAGE_B_CONSENSUS">SUBMIT_STAGE_B_CONSENSUS</option>
            <option value="LOGIN">LOGIN</option>
            <option value="RESET_ACTIVE_SESSION">RESET_ACTIVE_SESSION</option>
          </select>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: '#475569', marginLeft: '8px' }}>
            <User size={14} /> Actor:
          </div>
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value="ALL">All Actors</option>
            <option value="rater_1">rater_1</option>
            <option value="rater_2">rater_2</option>
            <option value="rater_3">rater_3</option>
            <option value="adjudicator">adjudicator</option>
            <option value="system">system</option>
          </select>
        </div>

        <div style={{ position: 'relative', width: '320px' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search audit trail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '7px 12px 7px 32px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              boxSizing: 'border-box'
            }}
          />
        </div>
      </div>

      {/* Audit Log Table */}
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: '600' }}>
              <th style={{ padding: '12px 16px', width: '170px' }}>Timestamp (UTC)</th>
              <th style={{ padding: '12px 16px', width: '220px' }}>Event</th>
              <th style={{ padding: '12px 16px', width: '110px' }}>Actor</th>
              <th style={{ padding: '12px 16px', width: '110px' }}>Case ID</th>
              <th style={{ padding: '12px 16px', width: '110px' }}>Status</th>
              <th style={{ padding: '12px 16px' }}>Structured Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                  Loading audit logs...
                </td>
              </tr>
            ) : filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: '#94a3b8' }}>
                  No audit log entries matching criteria.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log, idx) => {
                const badge = getEventBadge(log.event, log.status);
                return (
                  <tr
                    key={idx}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: idx % 2 === 0 ? '#ffffff' : '#fafafa'
                    }}
                  >
                    <td style={{ padding: '12px 16px', color: '#64748b', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                      {log.timestamp ? new Date(log.timestamp).toLocaleString() : 'N/A'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        fontWeight: '700',
                        background: badge.bg,
                        color: badge.text,
                        border: `1px solid ${badge.border}`
                      }}>
                        {log.event}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: '600', color: '#0f172a' }}>
                      {log.actor}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#2563eb', fontWeight: '600' }}>
                      {log.case_id || '—'}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: '600', color: '#334155' }}>
                      {log.status || 'OK'}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'monospace', fontSize: '0.75rem', color: '#475569' }}>
                      {log.details ? JSON.stringify(log.details) : '—'}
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
