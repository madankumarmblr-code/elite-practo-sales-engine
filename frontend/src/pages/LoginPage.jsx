import React, { useState } from 'react';
import { api, setToken } from '../api/client.js';
import ShaderHeroCanvas from '../components/ShaderHeroCanvas.jsx';
import GoogleAntigravityBackground from '../components/GoogleAntigravityBackground.jsx';
import Tilt3DCard from '../components/Tilt3DCard.jsx';
import PractoLogo from '../components/PractoLogo.jsx';

export default function LoginPage({ onLogin }) {
  const [form, setForm] = useState({ login: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.login(form);
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="login-page-antigravity studio-dm"
      style={{
        position: 'relative',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        overflow: 'hidden',
        background: '#09090b',
      }}
    >
      {/* Procedural ambient mesh shader + gentle orbital particles */}
      <ShaderHeroCanvas primaryColor="#142B6F" accentColor="#0EA5E9" style={{ opacity: 0.72 }} />
      <GoogleAntigravityBackground />

      {/* Centered compact motion-first 3D glass card — minimal chrome, zero text clutter */}
      <div className="motion-enter" style={{ position: 'relative', zIndex: 10, width: '100%', maxWidth: 400 }}>
        <Tilt3DCard maxTilt={4}>
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.94)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              border: '1px solid rgba(255, 255, 255, 0.5)',
              borderRadius: 22,
              padding: '34px 30px 30px',
              boxShadow: '0 28px 60px -15px rgba(2, 6, 23, 0.45)',
            }}
          >
            {/* Brand Header */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: 24 }}>
              <PractoLogo size="lg" />
              <h2
                style={{
                  margin: '14px 0 4px',
                  fontSize: 21,
                  fontWeight: 800,
                  color: '#0F172A',
                  letterSpacing: '-0.02em',
                }}
              >
                Sign in
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>
                Practo Sales AI Workspace
              </p>
            </div>

            {error && (
              <div
                className="alert alert-error motion-enter"
                style={{
                  marginBottom: 16,
                  borderRadius: 12,
                  padding: '9px 12px',
                  fontSize: 12.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div style={{ marginBottom: 14 }}>
                <label
                  htmlFor="login-user"
                  style={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: 6,
                    letterSpacing: '0.03em',
                  }}
                >
                  User ID or Email
                </label>
                <input
                  id="login-user"
                  className="input"
                  type="text"
                  placeholder="Enter username or email"
                  value={form.login}
                  onChange={(e) => setForm((f) => ({ ...f, login: e.target.value }))}
                  required
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: 12,
                    fontSize: 14,
                    border: '1.5px solid #E2E8F0',
                    background: '#F8FAFC',
                    boxSizing: 'border-box',
                    outline: 'none',
                    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                  }}
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label
                  htmlFor="login-pass"
                  style={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: 6,
                    letterSpacing: '0.03em',
                  }}
                >
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="login-pass"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    required
                    style={{
                      width: '100%',
                      padding: '11px 40px 11px 14px',
                      borderRadius: 12,
                      fontSize: 14,
                      border: '1.5px solid #E2E8F0',
                      background: '#F8FAFC',
                      boxSizing: 'border-box',
                      outline: 'none',
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      padding: 4,
                      cursor: 'pointer',
                      color: '#64748B',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              <button
                id="login-submit"
                className="antigravity-login-btn"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <span
                    className="spinner"
                    style={{ width: 18, height: 18, borderWidth: 2, borderColor: '#ffffff transparent #ffffff transparent' }}
                  />
                ) : (
                  <>
                    <span>Sign In</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </>
                )}
              </button>
            </form>
          </div>
        </Tilt3DCard>
      </div>
    </div>
  );
}
