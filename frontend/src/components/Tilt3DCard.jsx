import React, { useRef, useState } from 'react';

/**
 * Interactive 3D perspective card (figma-3d-transforms pattern: perspective on scene,
 * rotateX/rotateY + specular depth on hover, disabled under prefers-reduced-motion).
 */
export default function Tilt3DCard({
  children,
  maxTilt = 6,
  className = '',
  style = {},
  onClick,
}) {
  const cardRef = useRef(null);
  const [pose, setPose] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  function handleMove(e) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 2 * maxTilt;
    const rx = -(py - 0.5) * 2 * maxTilt;
    setPose({ rx, ry, gx: px * 100, gy: py * 100, active: true });
  }

  function handleLeave() {
    setPose({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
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
          transform: pose.active
            ? `rotateX(${pose.rx.toFixed(2)}deg) rotateY(${pose.ry.toFixed(2)}deg) translateZ(6px)`
            : 'rotateX(0deg) rotateY(0deg) translateZ(0px)',
          boxShadow: pose.active
            ? '0 22px 44px -16px rgba(15, 23, 42, 0.22)'
            : '0 4px 16px -4px rgba(15, 23, 42, 0.08)',
          ...style,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            borderRadius: 'inherit',
            opacity: pose.active ? 1 : 0,
            transition: 'opacity 0.22s ease',
            background: `radial-gradient(circle at ${pose.gx}% ${pose.gy}%, rgba(56, 189, 248, 0.14), transparent 55%)`,
          }}
        />
        {children}
      </div>
    </div>
  );
}
