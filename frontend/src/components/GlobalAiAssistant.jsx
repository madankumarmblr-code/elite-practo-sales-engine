import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from './EnterpriseIcon.jsx';
import { SPRINGS } from './MotionPrimitives.jsx';

const PAGE_QUICK_PROMPTS = {
  dashboard: [
    'Summarize pipeline bottlenecks & today’s top priorities',
    'Which Reach locality should our reps target today?',
  ],
  scraper: [
    'Suggest top outreach pitch for clinics not yet on Practo',
    'How to qualify high-intent Dermatology clinics?',
  ],
  leads: [
    'Give me a follow-up script for RNR & Follow-Up doctors',
    'Prioritize which leads to push into Autopilot AI',
  ],
  autopilot: [
    'How can we improve AI voice call → proposal conversion?',
    'Draft a callback script for Human Requested leads',
  ],
  'order-status': [
    'Which expiring orders (<30 days) need immediate renewal outreach?',
    'Draft a renewal & multi-slot upsell pitch for LIVE practices',
  ],
  'roi-overall': [
    'Turn these ROI metrics into a 3-sentence doctor renewal pitch',
    'Explain why listing impressions & transactions justify Reach',
  ],
  'slot-history': [
    'How should I price and pitch this slot based on utilization?',
    'Write an urgency pitch for a 1-slot-left locality',
  ],
};

export default function GlobalAiAssistant({ isOpen, onClose, activePage, pageLabel, onOpenBrowser }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [targetUrl, setTargetUrl] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  async function sendPrompt(text) {
    const clean = String(text || input).trim();
    if (!clean || loading) return;

    const nextHistory = [...messages, { role: 'user', content: clean }];
    setMessages(nextHistory);
    setInput('');
    setError('');
    setLoading(true);

    try {
      const res = await api.aiAssistant({
        message: clean,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        activePage,
        pageLabel,
        useWebSearch,
        targetUrl: showUrlBar ? targetUrl.trim() : '',
      });
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: res.reply,
          model: res.model,
          latencyMs: res.latencyMs,
          sources: res.sources || [],
          browsedPage: res.browsedPage || null,
        },
      ]);
    } catch (err) {
      setError(err.message || 'NVIDIA Nemotron 3 Ultra failed to respond');
    } finally {
      setLoading(false);
    }
  }

  async function runPageInsight() {
    if (loading) return;
    const promptLabel = `✨ Generate AI insight for ${pageLabel}`;
    const nextHistory = [...messages, { role: 'user', content: promptLabel }];
    setMessages(nextHistory);
    setError('');
    setLoading(true);
    try {
      const res = await api.aiPageInsight({ activePage, pageLabel });
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: res.insight,
          model: res.model,
          latencyMs: res.latencyMs,
          sources: [],
        },
      ]);
    } catch (err) {
      setError(err.message || 'Failed to generate insight');
    } finally {
      setLoading(false);
    }
  }

  const quickPrompts = PAGE_QUICK_PROMPTS[activePage] || [
    `Give actionable sales recommendations for ${pageLabel}`,
    'Draft a concise Practo Reach + Prime value pitch',
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <m.div
            key="copilot-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.35)',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              zIndex: 1090,
            }}
          />
          <m.aside
            key="copilot-drawer"
            role="dialog"
            aria-label="Nemotron 3 Ultra Copilot"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRINGS.snappy}
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: 'min(440px, 100vw)',
              background: '#FFFFFF',
              borderLeft: '1px solid #E2E8F0',
              boxShadow: '-12px 0 40px rgba(15, 23, 42, 0.16)',
              zIndex: 1100,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
      {/* Obsidian Header */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0B1020 0%, #1E2238 100%)',
          color: '#FFFFFF',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div className="flex items-center gap-3">
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #1456FD, #0D9488)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
            }}
          >
            <EnterpriseIcon name="zap" size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14.5 }}>Nemotron 3 Ultra Copilot</div>
            <div className="mono-metric" style={{ fontSize: 10.5, color: '#14B8A6' }}>
              Context: {pageLabel}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenBrowser && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontSize: 11, padding: '5px 10px' }}
              onClick={() => {
                onClose();
                onOpenBrowser();
              }}
              title="Open full Nemotron Search & Web Browser"
            >
              🌐 Browser
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.1)',
              color: '#FFFFFF',
              border: 'none',
              width: 30,
              height: 30,
              borderRadius: 8,
              cursor: 'pointer',
              fontSize: 16,
            }}
            aria-label="Close AI Assistant"
          >
            ×
          </button>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div style={{ padding: '12px 16px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={runPageInsight} disabled={loading}>
            <EnterpriseIcon name="zap" size={13} />
            <span>AI Insight for {pageLabel}</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`btn btn-sm ${useWebSearch ? 'btn-teal' : 'btn-secondary'}`}
              style={{ fontSize: 11, padding: '5px 9px' }}
              onClick={() => setUseWebSearch((v) => !v)}
              title="Ground answers with live web search"
            >
              🔍 Web {useWebSearch ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${showUrlBar ? 'btn-teal' : 'btn-secondary'}`}
              style={{ fontSize: 11, padding: '5px 9px' }}
              onClick={() => setShowUrlBar((v) => !v)}
              title="Attach a webpage URL for Nemotron to browse"
            >
              🌐 URL
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {showUrlBar && (
            <m.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: SPRINGS.easeOut }}
              style={{ overflow: 'hidden' }}
            >
              <input
                className="input mono-metric"
                style={{ fontSize: 12, padding: '7px 10px' }}
                placeholder="https://example-clinic.in (optional URL to browse)"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
              />
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 13, color: '#475569' }}>
              Ask anything about <strong>{pageLabel}</strong>, your CRM leads, Reach slots, ROI metrics, or toggle <strong>🔍 Web</strong> / <strong>🌐 URL</strong> to research live websites with <strong>NVIDIA Nemotron 3 Ultra (550B)</strong>.
            </div>
            <div className="text-xs font-bold text-muted" style={{ textTransform: 'uppercase' }}>Suggested Prompts</div>
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '9px 12px', fontSize: 12.5 }}
                onClick={() => sendPrompt(qp)}
              >
                {qp}
              </button>
            ))}
          </div>
        )}

        {messages.map((mItem, idx) => (
          <m.div
            key={idx}
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: SPRINGS.easeOut }}
            style={{
              alignSelf: mItem.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '92%',
              padding: '10px 14px',
              borderRadius: 12,
              background: mItem.role === 'user' ? '#1456FD' : '#F8FAFC',
              color: mItem.role === 'user' ? '#FFFFFF' : '#0F172A',
              border: mItem.role === 'user' ? 'none' : '1px solid #E2E8F0',
              fontSize: 13,
              lineHeight: 1.55,
              whiteSpace: 'pre-wrap',
            }}
          >
            <div>{mItem.content}</div>
            {mItem.browsedPage && (
              <div className="mt-2 pt-2" style={{ borderTop: '1px solid #E2E8F0', fontSize: 11, color: '#0D9488' }}>
                🌐 Browsed: {mItem.browsedPage.title} ({mItem.browsedPage.url})
              </div>
            )}
            {mItem.sources && mItem.sources.length > 0 && (
              <div className="mt-2 pt-2" style={{ borderTop: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="text-xs font-bold text-muted">Sources:</span>
                {mItem.sources.slice(0, 4).map((s, si) => (
                  <a key={si} href={s.url} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: '#1456FD', textDecoration: 'none' }} className="truncate">
                    [{si + 1}] {s.title}
                  </a>
                ))}
              </div>
            )}
            {mItem.role === 'assistant' && mItem.latencyMs && (
              <div className="mono-metric mt-1" style={{ fontSize: 10, color: '#94A3B8' }}>
                {mItem.model || 'nvidia/nemotron-3-ultra-550b-a55b'} · {mItem.latencyMs}ms
              </div>
            )}
          </m.div>
        ))}

        {loading && (
          <m.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-2 text-xs text-secondary"
            style={{ padding: '8px 12px', background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0', alignSelf: 'flex-start' }}
          >
            <span className="flex items-center gap-1" aria-hidden="true">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </span>
            <span>NVIDIA Nemotron 3 Ultra thinking...</span>
          </m.div>
        )}

        {error && <div className="alert alert-error" style={{ fontSize: 12.5 }}>{error}</div>}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt();
        }}
        style={{ padding: 14, borderTop: '1px solid #E2E8F0', background: '#FFFFFF', display: 'flex', gap: 8 }}
      >
        <input
          className="input"
          placeholder={`Ask Nemotron AI about ${pageLabel}...`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()}>
          Send
        </button>
      </form>
    </m.aside>
        </>
      )}
    </AnimatePresence>
  );
}
