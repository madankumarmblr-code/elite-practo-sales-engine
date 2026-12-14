import React, { useEffect, useRef } from 'react';

/**
 * Interactive 3D perspective card driven via rAF + CSS custom properties so hover
 * tilt and specular sheen run at 60/120fps without triggering React re-renders.
 */
export default function Tilt3DCard({
  children,
  maxTilt = 6,
  className = '',
  style = {},
  onClick,
}) {
  const cardRef = useRef(null);
  const sheenRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  function handleMove(e) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const ry = (px - 0.5) * 2 * maxTilt;
    const rx = -(py - 0.5) * 2 * maxTilt;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`;
      el.style.boxShadow = '0 22px 44px -16px rgba(15, 23, 42, 0.22)';
      if (sheenRef.current) {
        sheenRef.current.style.opacity = '1';
        sheenRef.current.style.background = `radial-gradient(circle at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(56, 189, 248, 0.14), transparent 55%)`;
      }
    });
  }

  function handleLeave() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = 'rotateX(0deg) rotateY(0deg) translateZ(0px)';
    el.style.boxShadow = '0 4px 16px -4px rgba(15, 23, 42, 0.08)';
    if (sheenRef.current) {
      sheenRef.current.style.opacity = '0';
    }
  }

  return (
    <div className="perspective-scene" style={{ height: '100%' }}>
      <div
        ref={cardRef}
        onClick={onClick}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        className={`card-3d ${className}`}
        style={{
          position: 'relative',
          transform: 'rotateX(0deg) rotateY(0deg) translateZ(0px)',
          boxShadow: '0 4px 16px -4px rgba(15, 23, 42, 0.08)',
          ...style,
        }}
      >
        <div
          ref={sheenRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            borderRadius: 'inherit',
            opacity: 0,
            transition: 'opacity 0.22s ease',
          }}
        />
        {children}
      </div>
    </div>
  );
}
