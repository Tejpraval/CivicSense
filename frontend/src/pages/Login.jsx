import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROUTES } from '../constants/routes';
import Input from '../components/common/Input';
import Button from '../components/common/Button';
import ErrorAlert from '../components/common/ErrorAlert';
import { Mail, Lock, LogIn, Sparkles } from 'lucide-react';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const from = location.state?.from?.pathname || ROUTES.REPORTS;

  const validateForm = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errors.email = 'Please provide a valid email address';
    }
    if (!password) {
      errors.password = 'Password is required';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError(null);

    try {
      const authData = await login({ email, password });
      const userRole = authData?.user?.role || 'citizen';
      let targetPath = from;
      if (!location.state?.from || from === ROUTES.REPORTS) {
        if (userRole === 'field_worker') {
          targetPath = ROUTES.FIELD_TASKS;
        } else if (userRole === 'supervisor') {
          targetPath = ROUTES.SUPERVISOR_VERIFICATIONS;
        } else if (userRole === 'authority' || userRole === 'admin') {
          targetPath = ROUTES.AUTHORITY_INCIDENTS;
        }
      }
      navigate(targetPath, { replace: true });
    } catch (err) {

      console.error('Login error', err);
      setError(err.message || 'Failed to authenticate. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemoCitizen = () => {
    setEmail('citizen@example.com');
    setPassword('Password123');
    setFieldErrors({});
  };

  return (
    <div className="auth-container">
      <div className="card auth-card">
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800 }}>Welcome Back</h2>
          <p style={{ marginTop: '0.4rem' }}>
            Sign in to your CivicSense citizen portal to report and track civic issues
          </p>
        </div>

        <ErrorAlert message={error} />

        <form onSubmit={handleSubmit} noValidate>
          <Input
            label="Email Address"
            id="login-email"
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
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: null });
            }}
            placeholder="••••••••"
            icon={Lock}
            error={fieldErrors.password}
            required
            autoComplete="current-password"
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
            icon={LogIn}
            style={{ width: '100%', marginTop: '0.5rem' }}
          >
            Sign In
          </Button>
        </form>

        {/* Demo Quick Fill */}
        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1.25rem',
            borderTop: '1px dashed var(--color-border)',
            textAlign: 'center'
          }}
        >
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleFillDemoCitizen}
            style={{ width: '100%' }}
          >
            <Sparkles size={14} />
            <span>Use Demo Citizen Credentials</span>
          </button>
        </div>

        <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div>
            Don't have an account?{' '}
            <Link to={ROUTES.REGISTER} style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
              Register as a Citizen
            </Link>
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
            Municipal operative or technician?{' '}
            <Link to={ROUTES.REGISTER_WORKER} style={{ color: 'var(--color-secondary)', fontWeight: 600, textDecoration: 'none' }}>
              Register as Field Worker
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
