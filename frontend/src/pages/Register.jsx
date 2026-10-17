import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROUTES } from '../constants/routes';
import Input from '../components/common/Input';
import Button from '../components/common/Button';
import ErrorAlert from '../components/common/ErrorAlert';
import { User, Mail, Lock, UserPlus } from 'lucide-react';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errorDetails, setErrorDetails] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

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
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role: 'citizen'
      });
      navigate(ROUTES.REPORTS);
    } catch (err) {
      console.error('Registration error', err);
      setError(err.message || 'Failed to register. Please check your information.');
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
          Citizen Registration
        </div>
        <Link
          to={ROUTES.REGISTER_WORKER}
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
          Field Worker Application
        </Link>
      </div>

      <div className="card auth-card" style={{ maxWidth: '540px' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800 }}>Create Citizen Account</h2>
          <p style={{ marginTop: '0.4rem' }}>
            Register to submit civic issue reports and track community resolutions
          </p>
        </div>

        <ErrorAlert message={error} details={errorDetails} />

        <form onSubmit={handleSubmit} noValidate>
          <Input
            label="Full Name"
            id="register-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) setFieldErrors({ ...fieldErrors, name: null });
            }}
            placeholder="e.g. Caleb Mitchell"
            icon={User}
            error={fieldErrors.name}
            required
            autoComplete="name"
          />

          <Input
            label="Email Address"
            id="register-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: null });
            }}
            placeholder="citizen@example.com"
            icon={Mail}
            error={fieldErrors.email}
            required
            autoComplete="email"
          />

          <Input
            label="Password"
            id="register-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: null });
            }}
            placeholder="At least 6 characters"
            icon={Lock}
            error={fieldErrors.password}
            hint="Minimum 6 characters required"
            required
            autoComplete="new-password"
          />

          <Input
            label="Confirm Password"
            id="register-confirm-password"
            type="password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (fieldErrors.confirmPassword) setFieldErrors({ ...fieldErrors, confirmPassword: null });
            }}
            placeholder="Re-enter your password"
            icon={Lock}
            error={fieldErrors.confirmPassword}
            required
            autoComplete="new-password"
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
            icon={UserPlus}
            style={{ width: '100%', marginTop: '0.75rem' }}
          >
            Register Account
          </Button>
        </form>

        <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
          Already have an account?{' '}
          <Link to={ROUTES.LOGIN} style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
