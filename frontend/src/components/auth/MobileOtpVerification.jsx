import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../../services/authService';
import { ROUTES } from '../../constants/routes';
import Button from '../common/Button';
import ErrorAlert from '../common/ErrorAlert';
import {
  Smartphone,
  RefreshCw,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  Info,
  ArrowRight,
  FlaskConical
} from 'lucide-react';

export default function MobileOtpVerification({
  identifier = '',
  purpose = 'worker_verification',
  initialOtpDelivered = true,
  initialNotice = null,
  initialDevOtpCode = null,
  initialIsDevMode = false,
  onSuccess = null,
  allowChangeIdentifier = false
}) {
  const [mobileNumber, setMobileNumber] = useState(identifier);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(null);
  const [errorDetails, setErrorDetails] = useState(null);
  const [infoNotice, setInfoNotice] = useState(initialNotice);
  const [otpDelivered, setOtpDelivered] = useState(initialOtpDelivered);
  const [devOtpCode, setDevOtpCode] = useState(initialDevOtpCode);
  const [isDevMode, setIsDevMode] = useState(initialIsDevMode);
  const [isVerified, setIsVerified] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [resendCooldown, setResendCooldown] = useState(initialOtpDelivered ? 60 : 0);

  // Cooldown countdown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const handleOtpChange = (e) => {
    // Only accept digits, max 6
    const cleaned = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtpCode(cleaned);
    if (error) setError(null);
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return;
    const targetMobile = mobileNumber.trim();
    if (!targetMobile) {
      setError('Please enter a valid mobile number');
      return;
    }

    setResending(true);
    setError(null);
    setErrorDetails(null);
    setInfoNotice(null);

    try {
      const res = await authService.sendOtp({
        identifier: targetMobile,
        purpose
      });
      setOtpDelivered(true);
      setResendCooldown(60);
      if ((res.isDevMode || res.isDemoMode) && res.devOtpCode) {
        setDevOtpCode(res.devOtpCode);
        setIsDevMode(true);
        setInfoNotice(res.isDemoMode ? 'DEMO ONLY — simulated verification code generated (no SMS was sent).' : 'Simulated verification code refreshed for development testing.');
      } else {
        setInfoNotice(res.message || 'Verification code resent successfully.');
      }
    } catch (err) {
      if (err.status === 503) {
        setOtpDelivered(false);
        setIsDevMode(false);
        setDevOtpCode(null);
        setInfoNotice(
          'SMS delivery service is currently unavailable. No approved production SMS delivery provider is configured. Live SMS dispatch is disabled; please contact your municipal supervisor to complete verification.'
        );
      } else if (err.status === 429) {
        setError(err.message || 'Please wait before requesting another verification code.');
        // If message has seconds, extract
        const match = err.message && err.message.match(/(\d+)\s*second/i);
        if (match && match[1]) {
          setResendCooldown(parseInt(match[1], 10));
        } else {
          setResendCooldown(60);
        }
      } else {
        setError(err.message || 'Failed to dispatch verification code. Please try again.');
      }
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    const targetMobile = mobileNumber.trim();
    if (!targetMobile) {
      setError('Mobile number is required');
      return;
    }
    if (otpCode.length !== 6) {
      setError('Please enter the complete 6-digit verification code');
      return;
    }

    setLoading(true);
    setError(null);
    setErrorDetails(null);

    try {
      const res = await authService.verifyOtp({
        identifier: targetMobile,
        otp: otpCode,
        purpose
      });

      setIsVerified(true);
      setSuccessMessage(
        res.message || 'Mobile number verified successfully! Your application is now queued for municipal supervisor approval.'
      );
      if (typeof onSuccess === 'function') {
        onSuccess({ identifier: targetMobile, verified: true });
      }
    } catch (err) {
      setError(err.message || 'Verification failed. Please check the code and try again.');
      if (err.details) setErrorDetails(err.details);
    } finally {
      setLoading(false);
    }
  };

  if (isVerified) {
    return (
      <div
        className="card"
        style={{
          padding: '2rem',
          textAlign: 'center',
          maxWidth: '520px',
          margin: '0 auto',
          border: '1px solid var(--color-success-border)',
          backgroundColor: 'var(--color-surface)'
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: 'var(--color-success-bg)',
            color: 'var(--color-success)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem'
          }}
        >
          <CheckCircle2 size={32} />
        </div>

        <h3 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--color-text-primary)' }}>
          Mobile Verified Successfully
        </h3>

        <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', marginBottom: '1.5rem', lineHeight: 1.6 }}>
          {successMessage}
        </p>

        <div
          style={{
            padding: '1rem',
            backgroundColor: 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            textAlign: 'left',
            fontSize: 'var(--font-size-xs)',
            marginBottom: '1.5rem',
            display: 'flex',
            gap: '0.75rem',
            alignItems: 'flex-start'
          }}
        >
          <Info size={18} style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Next Step: Supervisor Review</strong>
            <p style={{ marginTop: '0.25rem', color: 'var(--color-text-muted)' }}>
              A municipal supervisor will review your application and department credentials. You will receive access to the field operations portal once your account is formally approved.
            </p>
          </div>
        </div>

        <Link to={ROUTES.LOGIN} className="btn btn-primary btn-lg" style={{ width: '100%', textDecoration: 'none', justifyContent: 'center' }}>
          <span>Return to Sign In</span>
          <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  return (
    <div
      className="card"
      style={{
        padding: '2rem',
        maxWidth: '520px',
        margin: '0 auto',
        backgroundColor: 'var(--color-surface)',
        boxShadow: 'var(--shadow-md)'
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: 'var(--color-primary-light)',
            color: 'var(--color-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem'
          }}
        >
          <Smartphone size={26} />
        </div>
        <h3 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
          Mobile Number Verification
        </h3>
        <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginTop: '0.35rem' }}>
          {isDevMode ? (
            <>
              Development Mode: Enter the simulated 6-digit code for{' '}
              <strong style={{ color: 'var(--color-text-primary)' }}>{mobileNumber}</strong> (no SMS was sent)
            </>
          ) : mobileNumber ? (
            <>
              Enter the 6-digit verification code sent to{' '}
              <strong style={{ color: 'var(--color-text-primary)' }}>{mobileNumber}</strong>
            </>
          ) : (
            'Enter your registered mobile number and verification code'
          )}
        </p>
      </div>

      {/* Development / Demo Mode Alert Banner */}
      {isDevMode && devOtpCode && (
        <div
          data-testid="dev-otp-banner"
          style={{
            padding: '1rem',
            backgroundColor: '#eff6ff',
            border: '1px solid #93c5fd',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#1e40af', fontWeight: 700, fontSize: 'var(--font-size-sm)' }}>
            <FlaskConical size={18} />
            <span>DEMO / DEVELOPMENT VERIFICATION ACTIVE</span>
          </div>
          <p style={{ fontSize: 'var(--font-size-xs)', color: '#1e3a8a', marginTop: '0.35rem', lineHeight: 1.5 }}>
            Live SMS delivery is disabled in this environment. <strong>DEMO ONLY — no SMS was sent.</strong> Use this simulated verification code to complete verification:
          </p>
          <div style={{ marginTop: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <span
              data-testid="dev-otp-code"
              style={{
                fontFamily: 'monospace',
                fontSize: '1.25rem',
                fontWeight: 800,
                letterSpacing: '0.25em',
                color: '#1d4ed8',
                backgroundColor: '#ffffff',
                padding: '0.25rem 0.65rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed #3b82f6'
              }}
            >
              {devOtpCode}
            </span>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setOtpCode(devOtpCode);
                if (error) setError(null);
              }}
              style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
            >
              Auto-fill Code
            </button>
          </div>
        </div>
      )}

      {/* Truthful SMS Delivery Unavailable Banner */}
      {!otpDelivered && !isDevMode && (
        <div
          style={{
            padding: '0.875rem 1rem',
            backgroundColor: 'var(--color-warning-bg)',
            border: '1px solid var(--color-warning-border)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem',
            display: 'flex',
            gap: '0.75rem',
            alignItems: 'flex-start',
            fontSize: 'var(--font-size-xs)',
            color: '#92400e',
            lineHeight: 1.5
          }}
        >
          <AlertTriangle size={18} style={{ color: 'var(--color-warning)', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>SMS Delivery Unavailable:</strong> No approved production SMS delivery provider is configured. Live SMS dispatch is disabled in this environment.
            <div style={{ marginTop: '0.35rem' }}>
              Mobile verification cannot be completed until an approved OTP delivery method is available. You may retry later or contact municipal administration for assistance.
            </div>
          </div>
        </div>
      )}

      {/* Info / Notice Alert */}
      {infoNotice && otpDelivered && !isDevMode && (
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-info-bg)',
            border: '1px solid var(--color-info-border)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem',
            display: 'flex',
            gap: '0.6rem',
            alignItems: 'center',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-info)'
          }}
        >
          <Info size={16} style={{ flexShrink: 0 }} />
          <span>{infoNotice}</span>
        </div>
      )}

      <ErrorAlert message={error} details={errorDetails} />

      <form onSubmit={handleVerify} noValidate>
        {/* Editable mobile number if standalone */}
        {allowChangeIdentifier && (
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="verify-mobile" className="form-label">
              Registered Mobile Number <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="verify-mobile"
                type="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+12345678901"
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                required
              />
              <Smartphone
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)'
                }}
              />
            </div>
          </div>
        )}

        {/* 6-Digit OTP Input */}
        <div className="form-group" style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
          <label htmlFor="otp-input" className="form-label" style={{ justifyContent: 'center' }}>
            6-Digit Verification Code <span style={{ color: 'var(--color-danger)' }}>*</span>
          </label>
          <div style={{ position: 'relative', maxWidth: '280px', margin: '0 auto' }}>
            <input
              id="otp-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              maxLength={6}
              value={otpCode}
              onChange={handleOtpChange}
              placeholder="••••••"
              className="form-input"
              style={{
                textAlign: 'center',
                fontSize: '1.75rem',
                letterSpacing: '0.45em',
                fontWeight: 700,
                fontFamily: 'monospace',
                padding: '0.6rem 0.5rem',
                height: '56px'
              }}
              autoFocus
              required
            />
          </div>
          <span className="form-hint" style={{ marginTop: '0.4rem', textAlign: 'center', display: 'block' }}>
            Enter the 6 numeric digits received on your mobile phone
          </span>
        </div>

        {/* Submit Verification Button */}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={loading}
          disabled={otpCode.length !== 6 || loading}
          icon={KeyRound}
          style={{ width: '100%', marginBottom: '1rem', justifyContent: 'center' }}
        >
          Verify Code
        </Button>

        {/* Resend Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '1rem',
            borderTop: '1px solid var(--color-border)',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-secondary)'
          }}
        >
          <span>{otpDelivered ? "Didn't receive the code?" : 'Need a verification code?'}</span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleResendOtp}
            disabled={resendCooldown > 0 || resending}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={12} className={resending ? 'animate-spin' : ''} />
            {resendCooldown > 0 ? (
              <span>Resend in {resendCooldown}s</span>
            ) : (
              <span>{otpDelivered ? 'Resend Code' : 'Send Verification Code'}</span>
            )}
          </button>
        </div>
      </form>

      <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
        Already verified or need help?{' '}
        <Link to={ROUTES.LOGIN} style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
          Sign In
        </Link>
      </div>
    </div>
  );
}
