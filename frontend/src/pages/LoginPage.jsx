import React, { useState, useRef, useEffect } from 'react';
import { m } from 'motion/react';
import { api, setToken } from '../api/client.js';
import ShaderHeroCanvas from '../components/ShaderHeroCanvas.jsx';
import GoogleAntigravityBackground from '../components/GoogleAntigravityBackground.jsx';
import PractoLogo from '../components/PractoLogo.jsx';

const FLOAT_MODULES = [
  { label: 'Muse AI Core', color: '#38BDF8', x: -158, y: -96, z: 68, delay: 0 },
  { label: 'Sarvam Voice AI', color: '#A78BFA', x: 148, y: -64, z: 86, delay: 0.7 },
  { label: 'Reach Slots · 8 Rules', color: '#2DD4BF', x: -140, y: 108, z: 54, delay: 1.4 },
  { label: 'UFR & ROI Engine', color: '#34D399', x: 138, y: 112, z: 74, delay: 2.1 },
];

export default function LoginPage({ onLogin }) {
  const [form, setForm] = useState({ login: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const stageRef = useRef(null);
  const orbitRef = useRef(null);
  const cardRef = useRef(null);
  const glareRef = useRef(null);

  // Smooth rAF-driven 3D parallax (compositor-only transforms, respects reduced motion)
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced) return undefined;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;
    let active = true;

    const onMove = (e) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = (e.clientX / w - 0.5) * 2; // -1..1
      targetY = (e.clientY / h - 0.5) * 2; // -1..1
      if (glareRef.current && cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        const gx = ((e.clientX - rect.left) / (rect.width || 1)) * 100;
        const gy = ((e.clientY - rect.top) / (rect.height || 1)) * 100;
        glareRef.current.style.background = `radial-gradient(420px circle at ${gx}% ${gy}%, rgba(56,189,248,0.22), transparent 55%)`;
      }
    };

    const onLeave = () => { targetX = 0; targetY = 0; };

    const tick = () => {
      if (!active) return;
      curX += (targetX - curX) * 0.08;
      curY += (targetY - curY) * 0.08;

      if (cardRef.current) {
        const rx = -curY * 7.5;
        const ry = curX * 8.5;
        cardRef.current.style.transform = `perspective(1200px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }
      if (orbitRef.current) {
        const rx = -curY * 14;
        const ry = curX * 18;
        orbitRef.current.style.transform = `perspective(1100px) rotateX(${(12 + rx).toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, []);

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
    <div ref={stageRef} className="login-3d-shell" data-testid="login-page">
      {/* Live Shader + Antigravity Particle Backdrop */}
      <ShaderHeroCanvas primaryColor="#102566" accentColor="#06B6D4" style={{ opacity: 0.78 }} />
      <GoogleAntigravityBackground />
      <div className="login-3d-grid-floor" aria-hidden="true" />
      <div className="login-3d-aurora login-3d-aurora-a" aria-hidden="true" />
      <div className="login-3d-aurora login-3d-aurora-b" aria-hidden="true" />

      <div className="login-3d-layout">
        {/* Left: Interactive 3D Spatial Command Core */}
        <m.div
          className="login-3d-hero"
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="login-3d-pill">
            <span className="login-3d-dot" />
            <span>Bantu SalesMaster · Live AI Workspace</span>
          </div>

          <h1 className="login-3d-title">
            Next-Gen Revenue
            <span className="login-3d-gradient-text"> Command Engine</span>
          </h1>

          <p className="login-3d-subtitle">
            Muse AI Core, Sarvam Voice Agents, Reach Slot Blocking, UFR Renewal Intelligence &amp; Sheet Automation in one real-time workspace.
          </p>

          {/* 3D Orbital Sculpture */}
          <div className="login-3d-scene" aria-hidden="true">
            <div ref={orbitRef} className="login-3d-orbit-wrap">
              <div className="login-3d-ring login-3d-ring-1" />
              <div className="login-3d-ring login-3d-ring-2" />
              <div className="login-3d-ring login-3d-ring-3" />

              {/* Glowing 3D Core Cube */}
              <div className="login-3d-cube">
                <div className="login-3d-face f-front">AI</div>
                <div className="login-3d-face f-back">UFR</div>
                <div className="login-3d-face f-left">ROI</div>
                <div className="login-3d-face f-right">CRM</div>
                <div className="login-3d-face f-top">SLOT</div>
                <div className="login-3d-face f-bottom">SYNC</div>
              </div>

              {FLOAT_MODULES.map((mod) => (
                <div
                  key={mod.label}
                  className="login-3d-float-chip"
                  style={{
                    '--chip-x': `${mod.x}px`,
                    '--chip-y': `${mod.y}px`,
                    '--chip-z': `${mod.z}px`,
                    '--chip-accent': mod.color,
                    animationDelay: `${mod.delay}s`,
                  }}
                >
                  <span className="login-3d-chip-dot" />
                  <span>{mod.label}</span>
                </div>
              ))}
            </div>
          </div>
        </m.div>

        {/* Right: 3D Mouse-Tilt Glass Sign-In Card */}
        <m.div
          className="login-3d-card-slot"
          initial={{ opacity: 0, y: 22, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
          <div ref={cardRef} className="login-3d-card">
            <div ref={glareRef} className="login-3d-glare" aria-hidden="true" />
            <div className="login-3d-card-border" aria-hidden="true" />

            <div className="login-3d-card-inner">
              <div className="login-3d-brand-row">
                <div className="login-3d-logo-badge">
                  <PractoLogo size="md" />
                </div>
              </div>

              <h2 className="login-3d-heading">Welcome back</h2>
              <p className="login-3d-sub">Sign in to Bantu SalesMaster</p>

              {error && (
                <m.div
                  data-testid="login-error-alert"
                  className="login-3d-error"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                >
                  {error}
                </m.div>
              )}

              <form onSubmit={handleSubmit} className="login-3d-form">
                <div className="login-3d-field">
                  <label htmlFor="login-user">User ID or Email</label>
                  <input
                    id="login-user"
                    data-testid="login-user-input"
                    type="text"
                    placeholder="Enter username or email"
                    value={form.login}
                    onChange={(e) => setForm((f) => ({ ...f, login: e.target.value }))}
                    required
                    autoFocus
                    autoComplete="username"
                  />
                </div>

                <div className="login-3d-field">
                  <label htmlFor="login-pass">Password</label>
                  <div className="login-3d-pass-wrap">
                    <input
                      id="login-pass"
                      data-testid="login-password-input"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={form.password}
                      onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      data-testid="login-toggle-password"
                      className="login-3d-eye"
                      onClick={() => setShowPassword((s) => !s)}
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

                <m.button
                  id="login-submit"
                  data-testid="login-submit-btn"
                  type="submit"
                  className="login-3d-submit"
                  disabled={loading}
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.975 }}
                  transition={{ duration: 0.14 }}
                >
                  {loading ? (
                    <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2, borderColor: '#ffffff transparent #ffffff transparent' }} />
                  ) : (
                    <>
                      <span>Enter Workspace</span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </>
                  )}
                </m.button>
              </form>

              <div className="login-3d-footer-meta">
                <span>Encrypted Session</span>
                <span aria-hidden="true">·</span>
                <span>Role-Based Access</span>
                <span aria-hidden="true">·</span>
                <span>salesmaster.live</span>
              </div>
            </div>
          </div>
        </m.div>
      </div>
    </div>
  );
}
