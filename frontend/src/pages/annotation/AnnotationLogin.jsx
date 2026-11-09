import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { Shield, Lock, Eye, EyeOff, User, AlertCircle } from 'lucide-react';

export default function AnnotationLogin() {
  const { login } = useAnnotationAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password.trim()) {
      setError('Please provide both Evaluator ID and Password.');
      return;
    }

    setSubmitting(true);

    try {
      const res = await login(username.trim(), password.trim());
      if (res.annotator && res.annotator.role === 'adjudicator') {
        navigate('/annotation/adjudication');
      } else {
        navigate('/annotation/dashboard');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Invalid credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '48px auto', padding: '0 20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        padding: '32px',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.06)'
      }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: '#eff6ff',
            color: '#1d4ed8',
            padding: '6px 14px',
            borderRadius: '20px',
            fontSize: '0.8rem',
            fontWeight: 700,
            marginBottom: '14px'
          }}>
            <Shield size={16} /> CivicEval-III Research Study (N=240)
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: '0 0 8px', color: '#0f172a' }}>
            Human Evaluation Portal
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.875rem', margin: 0, lineHeight: '1.4' }}>
            Double-blind independent duplicate evaluation and evidence-assisted adjudication
          </p>
        </div>

        {/* Security Alert Banner */}
        <div style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          padding: '12px 14px',
          marginBottom: '20px',
          fontSize: '0.8rem',
          color: '#475569',
          lineHeight: '1.4'
        }}>
          <strong>Notice:</strong> Individual credentials must be provisioned by the research administrator. Pre-populated credentials and role switcher shortcuts are disabled to guarantee evaluator independence.
        </div>

        {/* Error Display */}
        {error && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            padding: '12px 14px',
            borderRadius: '8px',
            marginBottom: '20px',
            fontSize: '0.85rem'
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '18px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
              Evaluator ID / Username
            </label>
            <div style={{ position: 'relative' }}>
              <User size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: '#94a3b8' }} />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. rater_1 or adjudicator"
                autoComplete="username"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 38px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: '#94a3b8' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter provisioned password"
                autoComplete="current-password"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '10px 38px 10px 38px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                  boxSizing: 'border-box'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '11px',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '8px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: '0.95rem',
              fontWeight: 700,
              cursor: submitting ? 'not-allowed' : 'pointer',
              boxShadow: '0 2px 4px rgba(37, 99, 235, 0.2)'
            }}
          >
            {submitting ? 'Verifying Credentials...' : 'Sign In to Evaluation Session'}
          </button>
        </form>
      </div>
    </div>
  );
}
