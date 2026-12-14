import React, { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from './EnterpriseIcon.jsx';
import { SPRINGS } from './MotionPrimitives.jsx';

export default function AiPageBanner({ activePage, pageLabel, contextData, onOpenAssistant }) {
  const [insight, setInsight] = useState('');
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setLoading(true);
    setError('');
    try {
      const res = await api.aiPageInsight({ activePage, pageLabel, contextData });
      setInsight(res.insight || '');
      setMeta({ model: res.model, latencyMs: res.latencyMs });
    } catch (err) {
      setError(err.message || 'NVIDIA Nemotron 3 Ultra unavailable');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="mb-6"
      style={{
        background: 'linear-gradient(135deg, rgba(20,86,253,0.05) 0%, rgba(13,148,136,0.06) 100%)',
        border: '1px solid rgba(20, 86, 253, 0.2)',
        borderRadius: 16,
        padding: '14px 18px',
      }}
    >
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #1456FD, #0D9488)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <EnterpriseIcon name="zap" size={16} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0F172A' }}>
              NVIDIA Nemotron 3 Ultra Intelligence · {pageLabel}
            </div>
            <div className="text-xs text-secondary">
              Generate real-time executive insights, pitch angles, and next actions from this screen&apos;s data.
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={generate} disabled={loading}>
            <EnterpriseIcon name="zap" size={13} />
            <span>{loading ? 'Analyzing...' : insight ? 'Refresh AI Brief' : 'Generate AI Brief'}</span>
          </button>
          {onOpenAssistant && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenAssistant}>
              Ask Copilot
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <m.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: SPRINGS.easeOut }}
            className="alert alert-error mt-3 mb-0"
          >
            {error}
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {insight && (
          <m.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.24, ease: SPRINGS.easeOut }}
            className="mt-3"
            style={{
              background: '#FFFFFF',
              borderRadius: 12,
              padding: '14px 16px',
              border: '1px solid #E2E8F0',
              fontSize: 13,
              lineHeight: 1.6,
              color: '#1E293B',
              whiteSpace: 'pre-wrap',
            }}
          >
            {insight}
            {meta && (
              <div className="mono-metric mt-2" style={{ fontSize: 10.5, color: '#94A3B8' }}>
                {meta.model} · {meta.latencyMs}ms
              </div>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
