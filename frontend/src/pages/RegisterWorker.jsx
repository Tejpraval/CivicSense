import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../services/authService';
import { ROUTES } from '../constants/routes';
import Input from '../components/common/Input';
import Select from '../components/common/Select';
import Button from '../components/common/Button';
import ErrorAlert from '../components/common/ErrorAlert';
import MobileOtpVerification from '../components/auth/MobileOtpVerification';
import {
  User,
  Mail,
  Lock,
  Phone,
  BadgeCheck,
  Briefcase,
  ShieldCheck
} from 'lucide-react';

const MUNICIPAL_DEPARTMENTS = [
  { value: 'Roads & Infrastructure', label: 'Roads & Infrastructure' },
  { value: 'Water Supply & Drainage', label: 'Water Supply & Drainage' },
  { value: 'Solid Waste Management', label: 'Solid Waste Management' },
  { value: 'Public Health & Sanitation', label: 'Public Health & Sanitation' },
  { value: 'Electrical & Street Lighting', label: 'Electrical & Street Lighting' },
  { value: 'Parks & Recreation', label: 'Parks & Recreation' },
  { value: 'General Civic Works', label: 'General Civic Works' }
];

export default function RegisterWorker() {
  // Multi-step state: 1 = Registration form, 2 = Mobile OTP verification
  const [step, setStep] = useState(1);

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [staffIdentifier, setStaffIdentifier] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errorDetails, setErrorDetails] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  // Registration outcome state
  const [registrationResult, setRegistrationResult] = useState(null);

  const validateForm = () => {
    const errors = {};

    if (!name.trim()) {
      errors.name = 'Full name is required';
    } else if (name.length > 100) {
      errors.name = 'Name cannot exceed 100 characters';
    }

    if (!email.trim()) {
      errors.email = 'Email address is required';
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errors.email = 'Please provide a valid email address';
    }

    if (!password) {
      errors.password = 'Password is required';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters long';
    }

    if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }

    const trimmedMobile = mobileNumber.trim();
    if (!trimmedMobile) {
      errors.mobileNumber = 'Mobile number is required';
    } else if (!/^\+?[1-9]\d{9,14}$/.test(trimmedMobile)) {
      errors.mobileNumber = 'Please provide a valid mobile number with country/area code (10-15 digits, e.g. +12345678901)';
    }

    if (!department) {
      errors.department = 'Municipal department is required';
    }

    if (staffIdentifier && staffIdentifier.length > 50) {
      errors.staffIdentifier = 'Staff identifier cannot exceed 50 characters';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError(null);
    setErrorDetails(null);

    try {
      const res = await authService.registerWorker({
        name: name.trim(),
        email: email.trim(),
        password,
        mobileNumber: mobileNumber.trim(),
        department: department.trim(),
        staffIdentifier: staffIdentifier.trim() || null
      });

      setRegistrationResult(res);
      // Move to Step 2: Mobile OTP verification
      setStep(2);
    } catch (err) {
      setError(err.message || 'Failed to submit worker application. Please check your information.');
      if (err.details) setErrorDetails(err.details);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container" style={{ padding: '2rem 1rem' }}>
      {/* Account Type Selector / Tabs */}
      <div
        style={{
          display: 'flex',
          maxWidth: '540px',
          margin: '0 auto 1.5rem',
          backgroundColor: 'var(--color-surface-muted)',
          padding: '0.35rem',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--color-border)'
        }}
      >
        <Link
          to={ROUTES.REGISTER}
          style={{
            flex: 1,
            textAlign: 'center',
            padding: '0.6rem 1rem',
            borderRadius: 'var(--radius-md)',
            textDecoration: 'none',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 600,
            color: 'var(--color-text-secondary)',
            transition: 'all 0.15s ease'
          }}
        >
          Citizen Registration
        </Link>
        <div
          style={{
            flex: 1,
            textAlign: 'center',
            padding: '0.6rem 1rem',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 700,
            backgroundColor: 'var(--color-surface)',
            color: 'var(--color-primary)',
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          Field Worker Application
        </div>
      </div>

      {step === 1 ? (
        <div className="card auth-card" style={{ maxWidth: '540px' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 0.75rem'
              }}
            >
              <Briefcase size={24} />
            </div>
            <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
              Field Worker Registration
            </h2>
            <p style={{ marginTop: '0.35rem', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
              Apply for municipal field operative access to receive dispatches and submit repair resolutions
            </p>
          </div>

          {/* Administrative Review Requirement Notice */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: 'var(--color-info-bg)',
              border: '1px solid var(--color-info-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: 'var(--font-size-xs)',
              lineHeight: 1.5,
              marginBottom: '1.5rem',
              display: 'flex',
              gap: '0.65rem',
              alignItems: 'flex-start',
              color: 'var(--color-text-primary)'
            }}
          >
            <ShieldCheck size={18} style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Administrative Approval Required:</strong> Field worker registration submits an application for municipal review. Mobile phone verification is required, followed by approval from a municipal supervisor or administrator before access is activated.
            </div>
          </div>

          <ErrorAlert message={error} details={errorDetails} />

          {error && error.toLowerCase().includes('already exists') && (
            <div
              data-testid="existing-worker-verify-banner"
              style={{
                marginTop: '0.75rem',
                marginBottom: '1.25rem',
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--color-info-bg)',
                border: '1px solid var(--color-info-border)',
                borderRadius: 'var(--radius-md)'
              }}
            >
              <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: '#1e3a8a', lineHeight: 1.5 }}>
                An application already exists for this mobile number or email. If you need to complete mobile verification:
              </p>
              <Link
                to={ROUTES.VERIFY_OTP}
                state={{ mobileNumber: mobileNumber.trim() || email.trim(), otpDelivered: false }}
                className="btn btn-outline btn-sm"
                style={{ marginTop: '0.5rem', display: 'inline-flex', fontSize: '0.75rem', padding: '0.3rem 0.75rem' }}
              >
                Verify Existing Application
              </Link>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <Input
              label="Full Legal Name"
              id="worker-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors({ ...fieldErrors, name: null });
              }}
              placeholder="e.g. David Ramanathan"
              icon={User}
              error={fieldErrors.name}
              required
              autoComplete="name"
            />

            <Input
              label="Email Address"
              id="worker-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: null });
              }}
              placeholder="operative@municipal.gov or worker@example.com"
              icon={Mail}
              error={fieldErrors.email}
              required
              autoComplete="email"
            />

            <Input
              label="Mobile Phone Number"
              id="worker-mobile"
              type="tel"
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                if (fieldErrors.mobileNumber) setFieldErrors({ ...fieldErrors, mobileNumber: null });
              }}
              placeholder="+12345678901"
              icon={Phone}
              error={fieldErrors.mobileNumber}
              hint="Requires 10-15 digits including country/area code. Used for secure OTP mobile verification."
              required
              autoComplete="tel"
            />

            <Select
              label="Municipal Department"
              id="worker-department"
              name="department"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                if (fieldErrors.department) setFieldErrors({ ...fieldErrors, department: null });
              }}
              options={MUNICIPAL_DEPARTMENTS}
              placeholder="-- Select Municipal Department --"
              error={fieldErrors.department}
              required
            />

            <Input
              label="Staff / Employee Identifier"
              id="worker-staff-id"
              type="text"
              value={staffIdentifier}
              onChange={(e) => {
                setStaffIdentifier(e.target.value);
                if (fieldErrors.staffIdentifier) setFieldErrors({ ...fieldErrors, staffIdentifier: null });
              }}
              placeholder="e.g. EMP-9042 or STAFF-104 (Optional)"
              icon={BadgeCheck}
              error={fieldErrors.staffIdentifier}
              optional
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <Input
                label="Password"
                id="worker-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: null });
                }}
                placeholder="Min 6 characters"
                icon={Lock}
                error={fieldErrors.password}
                required
                autoComplete="new-password"
              />

              <Input
                label="Confirm Password"
                id="worker-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (fieldErrors.confirmPassword) setFieldErrors({ ...fieldErrors, confirmPassword: null });
                }}
                placeholder="Re-enter password"
                icon={Lock}
                error={fieldErrors.confirmPassword}
                required
                autoComplete="new-password"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              icon={Briefcase}
              style={{ width: '100%', marginTop: '0.75rem', justifyContent: 'center' }}
            >
              Submit Worker Application
            </Button>
          </form>

          <div
            style={{
              marginTop: '1.5rem',
              textAlign: 'center',
              fontSize: 'var(--font-size-sm)',
              color: 'var(--color-text-secondary)'
            }}
          >
            Already applied or registered?{' '}
            <Link to={ROUTES.LOGIN} style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
              Sign In
            </Link>
          </div>
        </div>
      ) : (
        /* Step 2: Mobile OTP Verification */
        <div>
          <MobileOtpVerification
            identifier={mobileNumber.trim()}
            purpose="worker_verification"
            initialOtpDelivered={Boolean(registrationResult?.data?.otpDelivered)}
            initialNotice={registrationResult?.message}
            initialDevOtpCode={registrationResult?.data?.devOtpCode || null}
            initialIsDevMode={Boolean(registrationResult?.data?.isDevMode)}
            onSuccess={() => {
              // Success callback
            }}
          />
        </div>
      )}
    </div>
  );
}
