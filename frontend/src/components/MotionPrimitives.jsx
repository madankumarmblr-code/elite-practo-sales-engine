import React, { useEffect, useState } from 'react';
import { m } from 'motion/react';

export const SPRINGS = {
  snappy: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
  gentle: { type: 'spring', stiffness: 320, damping: 28, mass: 0.9 },
  easeOut: [0.22, 1, 0.36, 1],
};

/**
 * Lightweight GPU-composited page transition wrapper.
 */
export function PageTransition({ pageKey, children }) {
  return (
    <m.div
      key={pageKey}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: SPRINGS.easeOut }}
    >
      {children}
    </m.div>
  );
}

const staggerParentVariants = {
  hidden: { opacity: 0 },
  visible: (stagger = 0.045) => ({
    opacity: 1,
    transition: { staggerChildren: stagger, delayChildren: 0.02 },
  }),
};

const staggerChildVariants = {
  hidden: { opacity: 0, y: 12, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: SPRINGS.easeOut },
  },
};

export function StaggerGroup({ children, className = '', style, stagger = 0.045 }) {
  return (
    <m.div
      className={className}
      style={style}
      variants={staggerParentVariants}
      custom={stagger}
      initial="hidden"
      animate="visible"
    >
      {children}
    </m.div>
  );
}

export function StaggerItem({ children, className = '', style }) {
  return (
    <m.div className={className} style={style} variants={staggerChildVariants}>
      {children}
    </m.div>
  );
}

/**
 * Smooth rAF count-up for integer KPI metrics (falls back immediately under reduced motion).
 */
export function AnimatedNumber({ value, duration = 550 }) {
  const numeric = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, ''));
  const isNumeric = Number.isFinite(numeric) && String(value ?? '').trim() !== '';
  const [display, setDisplay] = useState(isNumeric ? 0 : value);

  useEffect(() => {
    if (!isNumeric) {
      setDisplay(value);
      return undefined;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced || numeric === 0) {
      setDisplay(numeric);
      return undefined;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(numeric * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, numeric, isNumeric, duration]);

  if (!isNumeric) return <>{value ?? '0'}</>;
  return <>{Number(display).toLocaleString('en-IN')}</>;
}

/**
 * Polished shimmer skeleton displayed during lazy-loaded route transitions.
 */
export function ModuleSkeleton() {
  return (
    <div className="fade-in" aria-busy="true" aria-label="Loading module">
      <div className="page-header" style={{ marginBottom: 22 }}>
        <div>
          <div className="skeleton" style={{ width: 260, height: 28, borderRadius: 8 }} />
          <div className="skeleton mt-2" style={{ width: 340, height: 14, borderRadius: 6 }} />
        </div>
        <div className="skeleton" style={{ width: 150, height: 34, borderRadius: 9999 }} />
      </div>

      <div className="skeleton mb-6" style={{ width: '100%', height: 68, borderRadius: 16 }} />

      <div className="grid-4 mb-6">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="card" style={{ padding: '18px 20px' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="skeleton" style={{ width: 38, height: 38, borderRadius: 12 }} />
              <div className="skeleton" style={{ width: 64, height: 22, borderRadius: 9999 }} />
            </div>
            <div className="skeleton mb-2" style={{ width: 72, height: 30, borderRadius: 8 }} />
            <div className="skeleton" style={{ width: '75%', height: 14, borderRadius: 6 }} />
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ gap: 20 }}>
        <div className="skeleton" style={{ height: 240, borderRadius: 16 }} />
        <div className="skeleton" style={{ height: 240, borderRadius: 16 }} />
      </div>
    </div>
  );
}
