import React, { useState, useEffect } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROUTES } from '../../constants/routes';
import { isMockMode } from '../../services/apiClient';
import { ShieldCheck, PlusCircle, FileText, LogOut, User, Database, Menu, X, ShieldAlert, Layers } from 'lucide-react';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const mockActive = isMockMode();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAuthority = user?.role === 'authority' || user?.role === 'admin';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate(ROUTES.LOGIN);
  };

  return (
    <header
      style={{
        backgroundColor: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border)',
        position: 'sticky',
        top: 0,
        zIndex: 40,
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 'var(--navbar-height)' }}>
        {/* Brand */}
        <Link to={isAuthenticated ? ROUTES.REPORTS : ROUTES.LOGIN} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', textDecoration: 'none' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-text-inverse)'
            }}
          >
            <ShieldCheck size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.02em' }}>
                CivicSense
              </span>
              <span className="badge badge-primary text-xs" style={{ padding: '0.1rem 0.45rem' }}>
                Phase 1
              </span>
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', lineHeight: 1 }}>
              Civic Issue Intelligence Platform
            </div>
          </div>
        </Link>

        {/* Mobile Navigation Toggle */}
        <button
          type="button"
          className="nav-mobile-toggle"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label={mobileMenuOpen ? 'Close Navigation Menu' : 'Open Navigation Menu'}
        >
          {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        {/* Desktop Navigation */}
        <nav className="nav-desktop">
          {mockActive && (
            <div
              className="badge"
              style={{
                backgroundColor: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fde68a',
                padding: '0.3rem 0.6rem',
                fontSize: 'var(--font-size-xs)'
              }}
              title="VITE_USE_MOCK_API=true is configured. Local mock storage is being used."
            >
              <Database size={12} />
              <span>Mock Mode Active</span>
            </div>
          )}

          {isAuthenticated ? (
            <>
              {isAuthority && (
                <NavLink
                  to={ROUTES.AUTHORITY_INCIDENTS}
                  className={({ isActive }) => `btn ${isActive ? 'btn-secondary' : 'btn-outline'}`}
                  style={{ textDecoration: 'none' }}
                >
                  <ShieldAlert size={16} />
                  <span>Incidents</span>
                </NavLink>
              )}

              <NavLink
                to={ROUTES.REPORTS}
                end
                className={({ isActive }) => `btn ${isActive ? 'btn-secondary' : 'btn-outline'}`}
                style={{ textDecoration: 'none' }}
              >
                <FileText size={16} />
                <span>{isAuthority ? 'All Reports' : 'My Reports'}</span>
              </NavLink>

              <Link
                to={ROUTES.CREATE_REPORT}
                className="btn btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <PlusCircle size={16} />
                <span>New Report</span>
              </Link>

              {/* User Pill */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.35rem 0.75rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--color-border)',
                  marginLeft: '0.5rem'
                }}
              >
                <div
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <User size={14} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
                  <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                    {user?.name || 'Citizen'}
                  </span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'capitalize' }}>
                    {user?.role || 'Citizen'}
                  </span>
                </div>
              </div>

              {/* Logout */}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleLogout}
                title="Sign out of CivicSense"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <LogOut size={14} />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Link to={ROUTES.LOGIN} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
                Log In
              </Link>
              <Link to={ROUTES.REGISTER} className="btn btn-primary" style={{ textDecoration: 'none' }}>
                Register
              </Link>
            </div>
          )}
        </nav>

        {/* Mobile Navigation Drawer */}
        <div className={`nav-mobile-menu ${mobileMenuOpen ? 'open' : ''}`}>
          {mockActive && (
            <div
              className="badge"
              style={{
                backgroundColor: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fde68a',
                padding: '0.4rem 0.75rem',
                fontSize: 'var(--font-size-xs)',
                alignSelf: 'flex-start'
              }}
            >
              <Database size={14} />
              <span>Mock Mode Active</span>
            </div>
          )}

          {isAuthenticated ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.625rem 0.875rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  marginBottom: '0.25rem'
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <User size={18} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                    {user?.name || 'Citizen'}
                  </span>
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', textTransform: 'capitalize' }}>
                    {user?.role || 'Citizen'}
                  </span>
                </div>
              </div>

              {isAuthority && (
                <NavLink
                  to={ROUTES.AUTHORITY_INCIDENTS}
                  className={({ isActive }) => `btn ${isActive ? 'btn-secondary' : 'btn-outline'}`}
                  style={{ textDecoration: 'none', width: '100%', justifyContent: 'flex-start' }}
                >
                  <ShieldAlert size={18} />
                  <span>Authority Incidents</span>
                </NavLink>
              )}

              <NavLink
                to={ROUTES.REPORTS}
                end
                className={({ isActive }) => `btn ${isActive ? 'btn-secondary' : 'btn-outline'}`}
                style={{ textDecoration: 'none', width: '100%', justifyContent: 'flex-start' }}
              >
                <FileText size={18} />
                <span>{isAuthority ? 'All Citizen Reports' : 'My Reports'}</span>
              </NavLink>

              <Link
                to={ROUTES.CREATE_REPORT}
                className="btn btn-primary"
                style={{ textDecoration: 'none', width: '100%', justifyContent: 'flex-start' }}
              >
                <PlusCircle size={18} />
                <span>New Civic Report</span>
              </Link>

              <button
                type="button"
                className="btn btn-danger"
                onClick={handleLogout}
                style={{ width: '100%', justifyContent: 'flex-start', marginTop: '0.5rem' }}
              >
                <LogOut size={18} />
                <span>Logout Account</span>
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%' }}>
              <Link to={ROUTES.LOGIN} className="btn btn-secondary" style={{ textDecoration: 'none', width: '100%' }}>
                Log In
              </Link>
              <Link to={ROUTES.REGISTER} className="btn btn-primary" style={{ textDecoration: 'none', width: '100%' }}>
                Register Account
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

