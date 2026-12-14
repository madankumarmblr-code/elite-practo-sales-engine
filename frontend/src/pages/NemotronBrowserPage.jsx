import React, { useState, startTransition } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import { StaggerGroup, StaggerItem, SPRINGS } from '../components/MotionPrimitives.jsx';

export default function NemotronBrowserPage() {
  const [mode, setMode] = useState('search'); // 'search' | 'browser'
  const [searchQuery, setSearchQuery] = useState('Top dermatology clinics in Indiranagar Bangalore');
  const [searchData, setSearchData] = useState(null);
  const [searching, setSearching] = useState(false);

  const [url, setUrl] = useState('https://www.practo.com');
  const [browsePrompt, setBrowsePrompt] = useState('Summarize this clinic or directory page, extract contact details, specialties, and write a tailored Practo Reach pitch.');
  const [browseData, setBrowseData] = useState(null);
  const [browsing, setBrowsing] = useState(false);

  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  async function runWebSearch(e, overrideQ) {
    if (e) e.preventDefault();
    const q = String(overrideQ ?? searchQuery).trim();
    if (!q) return;
    setSearching(true);
    setError('');
    try {
      const res = await api.aiWebSearch({ query: q });
      setSearchData(res);
    } catch (err) {
      setError(err.message || 'Web search failed');
    } finally {
      setSearching(false);
    }
  }

  async function runBrowse(e, overrideUrl) {
    if (e) e.preventDefault();
    const target = String(overrideUrl ?? url).trim();
    if (!target) return;
    setMode('browser');
    setUrl(target);
    setBrowsing(true);
    setError('');
    try {
      const res = await api.aiBrowse({ url: target, prompt: browsePrompt });
      setBrowseData(res);
    } catch (err) {
      setError(err.message || 'Browser fetch failed');
    } finally {
      setBrowsing(false);
    }
  }

  async function saveBrowsedLead() {
    if (!browseData) return;
    try {
      await api.createLead({
        name: browseData.title?.slice(0, 80) || 'Web Discovered Clinic',
        company: browseData.title?.slice(0, 80) || 'Web Discovered Clinic',
        phone: browseData.phones?.[0] || '',
        email: browseData.emails?.[0] || '',
        source: 'nemotron_browser',
        notes: `Discovered via Nemotron AI Browser (${browseData.url})\n\n${(browseData.aiAnalysis || '').slice(0, 500)}`,
        workflow_stage: 'manual',
      });
      setSavedMsg(`Saved "${browseData.title}" to CRM Leads!`);
      setTimeout(() => setSavedMsg(''), 4000);
    } catch (err) {
      setError(err.message || 'Failed to save lead');
    }
  }

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Nemotron Search &amp; AI Web Browser</h1>
          <p className="text-sm text-secondary mt-1">
            Live web search, URL extraction &amp; sales intelligence powered by <span className="mono-metric">nvidia/nemotron-3-ultra-550b-a55b</span>
          </p>
        </div>

        <div className="tab-group">
          {[
            { id: 'search', label: '🔍 AI Web Search' },
            { id: 'browser', label: '🌐 Live Web Browser' },
          ].map((tab) => {
            const isActive = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => startTransition(() => setMode(tab.id))}
              >
                {isActive && (
                  <m.span
                    layoutId="nemotron-tab-pill"
                    className="tab-active-pill"
                    transition={SPRINGS.snappy}
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <m.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: SPRINGS.easeOut }}
            className="alert alert-error"
          >
            {error}
          </m.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {savedMsg && (
          <m.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: SPRINGS.easeOut }}
            className="alert alert-success"
          >
            {savedMsg}
          </m.div>
        )}
      </AnimatePresence>

      {mode === 'search' ? (
        <>
          {/* Search Bar */}
          <form onSubmit={(e) => runWebSearch(e)} className="card mb-6" style={{ padding: '18px 20px' }}>
            <div className="flex items-center gap-3 flex-wrap">
              <div style={{ flex: 1, minWidth: 260 }}>
                <input
                  className="input"
                  placeholder="Search clinics, doctors, healthcare competitors, Practo Reach benchmarks..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={searching}>
                <EnterpriseIcon name="search" size={15} />
                <span>{searching ? 'Searching & Synthesizing...' : 'Search with Nemotron'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap mt-3">
              <span className="text-xs font-bold text-muted uppercase">Try:</span>
              {[
                'Best orthopedic clinics in Koramangala Bangalore',
                'Dental implant clinics Bandra West Mumbai contact',
                'Practo Reach digital healthcare marketing India',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ borderRadius: 9999, fontSize: 11.5 }}
                  onClick={() => {
                    startTransition(() => {
                      setSearchQuery(q);
                    });
                    runWebSearch(null, q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </form>

          {searching && (
            <m.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="grid-2"
              style={{ gap: 20, alignItems: 'start' }}
            >
              <div className="card">
                <div className="flex items-center justify-between mb-4">
                  <div className="skeleton" style={{ width: 220, height: 20, borderRadius: 6 }} />
                  <div className="skeleton" style={{ width: 62, height: 20, borderRadius: 9999 }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="skeleton" style={{ width: '96%', height: 14, borderRadius: 6 }} />
                  <div className="skeleton" style={{ width: '88%', height: 14, borderRadius: 6 }} />
                  <div className="skeleton" style={{ width: '92%', height: 14, borderRadius: 6 }} />
                  <div className="skeleton" style={{ width: '74%', height: 14, borderRadius: 6 }} />
                </div>
                <div className="flex items-center gap-2 mt-4 text-xs text-muted">
                  <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                  <span>Searching live web &amp; synthesizing with NVIDIA Nemotron 3 Ultra...</span>
                </div>
              </div>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="skeleton mb-2" style={{ width: 170, height: 20, borderRadius: 6 }} />
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="skeleton" style={{ width: '100%', height: 74, borderRadius: 12 }} />
                ))}
              </div>
            </m.div>
          )}

          {searchData && !searching && (
            <m.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: SPRINGS.easeOut }}
              className="grid-2"
              style={{ gap: 20, alignItems: 'start' }}
            >
              {/* Synthesis Panel */}
              <div className="card">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="section-title">NVIDIA Nemotron 3 Ultra Synthesis</h2>
                  <span className="mono-metric badge badge-blue">{searchData.latencyMs}ms</span>
                </div>
                <div style={{ fontSize: 13.5, lineHeight: 1.65, color: '#1E293B', whiteSpace: 'pre-wrap' }}>
                  {searchData.synthesis}
                </div>
              </div>

              {/* Live Results + CRM Matches */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="card">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="section-title">Live Web Results ({searchData.results?.length || 0})</h2>
                    <span className="text-xs text-muted">Click Browse to open in AI Browser</span>
                  </div>
                  <StaggerGroup style={{ display: 'flex', flexDirection: 'column', gap: 10 }} stagger={0.04}>
                    {(searchData.results || []).length === 0 ? (
                      <p className="text-muted text-sm">No external web snippets returned for this query.</p>
                    ) : (
                      searchData.results.map((r, i) => (
                        <StaggerItem key={r.url || i}>
                          <m.div
                            whileHover={{ y: -1, borderColor: '#CBD5E1' }}
                            transition={{ duration: 0.14 }}
                            style={{ padding: '12px 14px', borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0F172A' }}>
                                  [{i + 1}] {r.title}
                                </div>
                                <div className="mono-metric text-xs" style={{ color: '#0D9488', marginTop: 2 }}>
                                  {r.domain}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => runBrowse(null, r.url)}
                              >
                                🌐 Browse
                              </button>
                            </div>
                            {r.snippet && <p className="text-xs text-secondary mt-2" style={{ lineHeight: 1.5 }}>{r.snippet}</p>}
                          </m.div>
                        </StaggerItem>
                      ))
                    )}
                  </StaggerGroup>
                </div>

                {(searchData.crmMatches || []).length > 0 && (
                  <div className="card">
                    <h2 className="section-title mb-3">Matching CRM Leads ({searchData.crmMatches.length})</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {searchData.crmMatches.map((l) => (
                        <div key={l.id} className="flex items-center justify-between" style={{ padding: '8px 12px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{l.name} · {l.company}</div>
                            <div className="text-xs text-muted">{l.locality || l.city} · {l.speciality}</div>
                          </div>
                          <span className="badge badge-teal">{l.stage}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </m.div>
          )}
        </>
      ) : (
        <>
          {/* Live AI Web Browser */}
          <form onSubmit={(e) => runBrowse(e)} className="card mb-6" style={{ padding: '18px 20px' }}>
            <div className="flex items-center gap-3 flex-wrap mb-3">
              <div style={{ flex: 1, minWidth: 280 }}>
                <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
                  Website / Clinic URL
                </label>
                <input
                  className="input mono-metric"
                  placeholder="https://example-clinic.com"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
              <div style={{ alignSelf: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={browsing}>
                  <EnterpriseIcon name="globe" size={15} />
                  <span>{browsing ? 'Browsing & Extracting...' : 'Open & Analyze with Nemotron'}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
                Nemotron 3 Ultra Instruction
              </label>
              <input
                className="input"
                value={browsePrompt}
                onChange={(e) => setBrowsePrompt(e.target.value)}
              />
            </div>
          </form>

          {browsing && (
            <m.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="grid-2"
              style={{ gap: 20, alignItems: 'start' }}
            >
              <div className="card">
                <div className="skeleton mb-3" style={{ width: '65%', height: 20, borderRadius: 6 }} />
                <div className="skeleton mb-4" style={{ width: '45%', height: 14, borderRadius: 6 }} />
                <div className="skeleton" style={{ width: '100%', height: 180, borderRadius: 12 }} />
                <div className="flex items-center gap-2 mt-4 text-xs text-muted">
                  <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                  <span>Fetching webpage &amp; analyzing with NVIDIA Nemotron 3 Ultra...</span>
                </div>
              </div>
              <div className="skeleton" style={{ height: 280, borderRadius: 16 }} />
            </m.div>
          )}

          {browseData && !browsing && (
            <m.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: SPRINGS.easeOut }}
              className="grid-2"
              style={{ gap: 20, alignItems: 'start' }}
            >
              {/* Extracted Page & Contacts */}
              <div className="card">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h2 className="section-title">{browseData.title}</h2>
                    <a href={browseData.url} target="_blank" rel="noreferrer" className="mono-metric text-xs" style={{ color: '#1456FD' }}>
                      {browseData.url}
                    </a>
                  </div>
                  <button type="button" className="btn btn-teal btn-sm" onClick={saveBrowsedLead}>
                    + Save to CRM
                  </button>
                </div>

                <div className="grid-2 mb-4" style={{ gap: 10 }}>
                  <div style={{ padding: 10, borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="text-xs font-bold text-muted uppercase">Detected Phones</div>
                    <div className="mono-metric text-xs mt-1" style={{ color: '#0F172A' }}>
                      {browseData.phones?.length ? browseData.phones.join(', ') : 'None detected'}
                    </div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="text-xs font-bold text-muted uppercase">Detected Emails</div>
                    <div className="mono-metric text-xs mt-1" style={{ color: '#0F172A' }}>
                      {browseData.emails?.length ? browseData.emails.join(', ') : 'None detected'}
                    </div>
                  </div>
                </div>

                <div className="text-xs font-bold text-muted uppercase mb-2">Readable Page Extract</div>
                <div
                  style={{
                    maxHeight: 320,
                    overflowY: 'auto',
                    padding: 12,
                    borderRadius: 10,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                    lineHeight: 1.55,
                    color: '#475569',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {browseData.excerpt}
                </div>
              </div>

              {/* Nemotron AI Analysis */}
              <div
                style={{
                  background: '#0B1020',
                  color: '#FFFFFF',
                  borderRadius: 16,
                  padding: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase" style={{ color: '#14B8A6' }}>
                      NVIDIA Nemotron 3 Ultra Analysis
                    </div>
                    <div className="mono-metric text-xs" style={{ color: '#94A3B8' }}>
                      {browseData.model} · {browseData.latencyMs}ms
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 13.5, lineHeight: 1.65, color: '#E2E8F0', whiteSpace: 'pre-wrap' }}>
                  {browseData.aiAnalysis}
                </div>

                {(browseData.links || []).length > 0 && (
                  <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                    <div className="text-xs font-bold uppercase mb-2" style={{ color: '#94A3B8' }}>
                      Page Links (Click to Navigate)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {browseData.links.slice(0, 8).map((lk, i) => (
                        <button
                          key={i}
                          type="button"
                          className="btn btn-sm"
                          style={{ background: 'rgba(255,255,255,0.08)', color: '#FFFFFF', fontSize: 11 }}
                          onClick={() => runBrowse(null, lk.url)}
                        >
                          {lk.label.slice(0, 28)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </m.div>
          )}
        </>
      )}
    </div>
  );
}
