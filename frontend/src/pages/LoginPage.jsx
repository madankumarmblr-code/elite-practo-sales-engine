import React, { useState, useRef, useEffect } from 'react';
import { m } from 'motion/react';
import { api, setToken } from '../api/client.js';
import ShaderHeroCanvas from '../components/ShaderHeroCanvas.jsx';
import GoogleAntigravityBackground from '../components/GoogleAntigravityBackground.jsx';
import PractoLogo from '../components/PractoLogo.jsx';

const DEPTH_LAYERS = [-16, -12, -8, -4, 0];

export default function LoginPage({ onLogin }) {
  const [form, setForm] = useState({ login: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const stageRef = useRef(null);
  const emblemRef = useRef(null);
  const cardRef = useRef(null);
  const glareRef = useRef(null);

  // Smooth rAF-driven 3D parallax (compositor-only, respects prefers-reduced-motion)
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced) return undefined;

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let rafId = 0;
    let active = true;

    const onMove = (e) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      tx = (e.clientX / w - 0.5) * 2;
      ty = (e.clientY / h - 0.5) * 2;
      if (glareRef.current && cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        const gx = ((e.clientX - rect.left) / (rect.width || 1)) * 100;
        const gy = ((e.clientY - rect.top) / (rect.height || 1)) * 100;
        glareRef.current.style.background = `radial-gradient(380px circle at ${gx}% ${gy}%, rgba(20,190,240,0.16), transparent 60%)`;
      }
    };
    const onLeave = () => { tx = 0; ty = 0; };

    const tick = () => {
      if (!active) return;
      cx += (tx - cx) * 0.07;
      cy += (ty - cy) * 0.07;

      if (emblemRef.current) {
        const rx = (-cy * 16 + 6).toFixed(2);
        const ry = (cx * 22 - 8).toFixed(2);
        emblemRef.current.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
      if (cardRef.current) {
        const rx = (-cy * 5.5).toFixed(2);
        const ry = (cx * 6.5).toFixed(2);
        cardRef.current.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg)`;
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
    <div ref={stageRef} className="muse-login-shell" data-testid="login-page">
      {/* Subtle Muse-style ambient shader & particle canvas */}
      <ShaderHeroCanvas primaryColor="#0F1D4A" accentColor="#14BEF0" style={{ opacity: 0.65 }} />
      <GoogleAntigravityBackground />
      <div className="muse-login-vignette" aria-hidden="true" />
      <div className="muse-login-grid" aria-hidden="true" />

      <div className="muse-login-container">
        {/* Left: Sculptural 3D Practo Logo & Sales CRM Emblem */}
        <m.div
          className="muse-login-brand-stage"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="muse-3d-scene" aria-hidden="true">
            <div ref={emblemRef} className="muse-3d-emblem">
              {/* Thin precision halo rings */}
              <div className="muse-halo muse-halo-1" />
              <div className="muse-halo muse-halo-2" />

              {/* Signature Practo 3D cyan orbs */}
              <div className="muse-orb muse-orb-left" />
              <div className="muse-orb muse-orb-right" />

              {/* Extruded 3D Glass Plaque with Official Practo Logo */}
              {DEPTH_LAYERS.map((z, idx) => (
                <div
                  key={z}
                  className="muse-plaque-edge"
                  style={{
                    transform: `translateZ(${z}px)`,
                    opacity: 0.35 + idx * 0.14,
                  }}
                />
              ))}

              <div className="muse-plaque-face">
                <div className="muse-plaque-sheen" />
                <img
                  src="/practo-logo.png"
                  alt="Practo"
                  className="muse-plaque-logo"
                />
                <div className="muse-plaque-divider" />
                <div className="muse-plaque-crm-label">
                  <span className="muse-plaque-crm-dot" />
                  <span>Sales CRM</span>
                </div>
              </div>

              {/* Floating subtle depth badges */}
              <div className="muse-depth-pill muse-depth-pill-top">
                <span className="muse-pill-dot" style={{ background: '#14BEF0' }} />
                Bantu SalesMaster
              </div>
              <div className="muse-depth-pill muse-depth-pill-bottom">
                <span className="muse-pill-dot" style={{ background: '#34D399' }} />
                Muse AI · Nemotron · Sarvam
              </div>
            </div>
          </div>

          <p className="muse-login-caption">
            Unified AI sales workspace for Practo Reach, Prime, Voice AI &amp; automated workflows.
          </p>
        </m.div>

        {/* Right: Clean, Minimal Muse-style Glass Sign-In Card */}
        <m.div
          className="muse-login-card-wrap"
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
          <div ref={cardRef} className="muse-login-card">
            <div ref={glareRef} className="muse-card-glare" aria-hidden="true" />
            <div className="muse-card-ring" aria-hidden="true" />

            <div className="muse-card-content">
              <div className="muse-mobile-logo">
                <PractoLogo size="md" align="center" />
              </div>

              <div className="muse-card-eyebrow">Practo Sales CRM</div>
              <h1 className="muse-card-title">Sign in</h1>
              <p className="muse-card-sub">Continue to your Bantu SalesMaster workspace</p>

              {error && (
                <m.div
                  data-testid="login-error-alert"
                  className="muse-login-error"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                >
                  {error}
                </m.div>
              )}

              <form onSubmit={handleSubmit} className="muse-login-form">
                <div className="muse-field">
                  <label htmlFor="login-user">User ID or Email</label>
                  <input
                    id="login-user"
                    data-testid="login-user-input"
                    type="text"
                    placeholder="name@practo.com or username"
                    value={form.login}
                    onChange={(e) => setForm((f) => ({ ...f, login: e.target.value }))}
                    required
                    autoFocus
                    autoComplete="username"
                  />
                </div>

                <div className="muse-field">
                  <label htmlFor="login-pass">Password</label>
                  <div className="muse-pass-box">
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
                      className="muse-eye-btn"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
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
                  className="muse-submit-btn"
                  disabled={loading}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                >
                  {loading ? (
                    <span className="spinner" style={{ width: 17, height: 17, borderWidth: 2, borderColor: '#0B1020 transparent #0B1020 transparent' }} />
                  ) : (
                    <>
                      <span>Continue</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </>
                  )}
                </m.button>
              </form>

              <div className="muse-card-foot">
                <span>Role-based access</span>
                <span>·</span>
                <span>Encrypted vault</span>
                <span>·</span>
                <span>salesmaster.live</span>
              </div>
            </div>
          </div>
        </m.div>
      </div>
    </div>
  );
}
