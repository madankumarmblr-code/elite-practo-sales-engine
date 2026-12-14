import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';

function formatInr(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
}

export default function SlotHistoryCheckPage({ onOpenAssistant }) {
  const [city, setCity] = useState('Delhi');
  const [zone, setZone] = useState('Nehru place');
  const [keyword, setKeyword] = useState('General Dermatology');
  const [position, setPosition] = useState('1');
  const [data, setData] = useState(null);
  const [historyScope, setHistoryScope] = useState('last15'); // 'last15' | 'all'
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const loadSlotHistory = useCallback(async (overrides = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.toolkitSlotHistory({
        city: overrides.city !== undefined ? overrides.city : city,
        zone: overrides.zone !== undefined ? overrides.zone : zone,
        keyword: overrides.keyword !== undefined ? overrides.keyword : keyword,
        position: overrides.position !== undefined ? overrides.position : position,
      });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load Slot_History_Check');
    } finally {
      setLoading(false);
    }
  }, [city, zone, keyword, position]);

  useEffect(() => {
    loadSlotHistory();
  }, []);

  async function handleSync() {
    setSyncing(true);
    setError('');
    try {
      await api.toolkitSync('slot');
      await loadSlotHistory();
    } catch (err) {
      setError(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  const filters = data?.filters || {};
  const localities = data?.localitiesCovered || [];
  const slotDetails = data?.slotDetails || [];
  const recentHistory = data?.recentHistory || [];
  const allHistory = data?.scorecardHistory || [];
  const history = historyScope === 'last15' && recentHistory.length > 0 ? recentHistory : allHistory;
  const quote = data?.packageQuote;
  const lastSold = data?.lastSoldSummary;

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Slot History Check</h1>
          <p className="text-sm text-secondary mt-1">
            Slot pricing, covered localities, 365-day utilization &amp; historical Scorecard bookings
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleSync} disabled={syncing}>
          <EnterpriseIcon name="refresh" size={15} />
          <span>{syncing ? 'Syncing Sheet...' : 'Sync Live Sheet'}</span>
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <AiPageBanner
        activePage="slot-history"
        pageLabel="Slot History Check"
        contextData={{ selected: { city, zone, keyword, position }, quote, totalMatchingSlots: data?.totalMatchingSlots, totalMatchingHistory: data?.totalMatchingHistory }}
        onOpenAssistant={onOpenAssistant}
      />

      {/* Cascading Slot Filter Bar */}
      <div className="card mb-6" style={{ padding: '18px 20px' }}>
        <div className="grid-4" style={{ gap: 14 }}>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              City
            </label>
            <select
              className="input"
              value={city}
              onChange={(e) => {
                const c = e.target.value;
                setCity(c);
                setZone('');
                setKeyword('');
                setPosition('');
                loadSlotHistory({ city: c, zone: '', keyword: '', position: '' });
              }}
            >
              {(filters.cities || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Zone
            </label>
            <select
              className="input"
              value={zone}
              onChange={(e) => {
                const z = e.target.value;
                setZone(z);
                setKeyword('');
                loadSlotHistory({ zone: z, keyword: '' });
              }}
            >
              <option value="">All Zones in {city}</option>
              {(filters.zones || []).map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Keyword / Speciality
            </label>
            <select
              className="input"
              value={keyword}
              onChange={(e) => {
                const kw = e.target.value;
                setKeyword(kw);
                loadSlotHistory({ keyword: kw });
              }}
            >
              <option value="">All Keywords</option>
              {(filters.keywords || []).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Slot Position
            </label>
            <select
              className="input"
              value={position}
              onChange={(e) => {
                const pos = e.target.value;
                setPosition(pos);
                loadSlotHistory({ position: pos });
              }}
            >
              <option value="">All Positions</option>
              {(filters.positions || []).map((p) => <option key={p} value={p}>Position #{p}</option>)}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 48, textAlign: 'center' }}>
          <div className="spinner" />
          <p className="text-muted text-sm mt-3">Loading Slot Utilization, Localities &amp; Score_Base...</p>
        </div>
      ) : (
        <>
          {/* Top Grid: Localities Covered + Quote Summary */}
          <div className="grid-2 mb-6" style={{ gap: 20 }}>
            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <h2 className="section-title">Localities Covered</h2>
                <span className="badge badge-blue">{localities.length} localities</span>
              </div>
              {localities.length === 0 ? (
                <p className="text-muted text-sm">Select a specific zone to inspect covered localities.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {localities.map((loc, idx) => (
                    <span
                      key={`${loc}-${idx}`}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 9999,
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        fontSize: 12,
                        fontWeight: 500,
                        color: '#334155',
                      }}
                    >
                      {loc}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                background: '#0B1020',
                borderRadius: 16,
                padding: 24,
                color: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase" style={{ color: '#14B8A6', letterSpacing: '0.06em' }}>
                    Slot Price Quote
                  </div>
                  <h2 style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
                    {city}{zone ? ` · ${zone}` : ''}{keyword ? ` · ${keyword}` : ''}
                  </h2>
                </div>
                {position && <span className="badge badge-teal">Pos #{position}</span>}
              </div>

              {quote ? (
                <div className="grid-2" style={{ gap: 12 }}>
                  <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.06)' }}>
                    <div className="text-xs" style={{ color: '#94A3B8' }}>Sheet 3-Month Rate</div>
                    <div className="mono-metric" style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', marginTop: 4 }}>
                      {formatInr(quote.price3MPerMonth || Math.round(quote.price3M / 3))}<span style={{ fontSize: 12, fontWeight: 600, color: '#94A3B8' }}>/mo</span>
                    </div>
                    <div className="mono-metric text-xs" style={{ color: '#10B981', marginTop: 2 }}>
                      Total: {formatInr(quote.price3M)} · +8%: {formatInr(quote.price3MPerMonthWithTax || Math.round((quote.price3M * 1.08) / 3))}/mo
                    </div>
                  </div>
                  <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.06)' }}>
                    <div className="text-xs" style={{ color: '#94A3B8' }}>Sheet 6-Month Rate</div>
                    <div className="mono-metric" style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', marginTop: 4 }}>
                      {formatInr(quote.price6MPerMonth || Math.round(quote.price6M / 6))}<span style={{ fontSize: 12, fontWeight: 600, color: '#94A3B8' }}>/mo</span>
                    </div>
                    <div className="mono-metric text-xs" style={{ color: '#14B8A6', marginTop: 2 }}>
                      Total: {formatInr(quote.price6M)} · +8%: {formatInr(quote.price6MPerMonthWithTax || Math.round((quote.price6M * 1.08) / 6))}/mo
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm" style={{ color: '#94A3B8' }}>No slot pricing found for this filter combination.</p>
              )}

              {/* Side-by-Side: Last Sold Monthly Price & Duration vs Sheet Monthly Price */}
              {lastSold && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 14 }}>
                  <div className="text-xs font-bold uppercase mb-2" style={{ color: '#FBBF24', letterSpacing: '0.05em' }}>
                    Last Sold vs Sheet Monthly Benchmark (Last {lastSold.recentCount || 0} Bookings)
                  </div>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <div style={{ padding: 12, borderRadius: 10, background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                      <div className="text-xs" style={{ color: '#FDE68A' }}>Last Sold Monthly Price</div>
                      <div className="mono-metric" style={{ fontSize: 19, fontWeight: 800, color: '#FFFFFF', marginTop: 3 }}>
                        {lastSold.lastSoldMonthlyPrice > 0 ? `${formatInr(lastSold.lastSoldMonthlyPrice)}/mo` : 'No recent sale'}
                      </div>
                      <div className="mono-metric text-xs" style={{ color: '#CBD5E1', marginTop: 3 }}>
                        Duration: <strong>{lastSold.lastSoldDurationMonths ? `${lastSold.lastSoldDurationMonths}m` : '—'}</strong> · Avg (Last {lastSold.recentCount}): <strong>{lastSold.avgSoldMonthlyPrice ? `${formatInr(lastSold.avgSoldMonthlyPrice)}/mo` : '—'}</strong>
                      </div>
                      {lastSold.lastSoldPracticeName && (
                        <div className="text-xs truncate" style={{ color: '#94A3B8', marginTop: 2 }}>
                          {lastSold.lastSoldPracticeName} ({lastSold.lastSoldInvoiceDate || '—'})
                        </div>
                      )}
                    </div>
                    <div style={{ padding: 12, borderRadius: 10, background: 'rgba(20, 184, 166, 0.1)', border: '1px solid rgba(20, 184, 166, 0.28)' }}>
                      <div className="text-xs" style={{ color: '#99F6E4' }}>Sheet Price / Month (Same Filter)</div>
                      <div className="mono-metric" style={{ fontSize: 19, fontWeight: 800, color: '#FFFFFF', marginTop: 3 }}>
                        {lastSold.sheet3MPerMonth > 0 ? `${formatInr(lastSold.sheet3MPerMonth)}/mo` : '—'}
                      </div>
                      <div className="mono-metric text-xs" style={{ color: '#CBD5E1', marginTop: 3 }}>
                        3M: <strong>{formatInr(lastSold.sheet3MPerMonth)}/mo</strong> · 6M: <strong>{formatInr(lastSold.sheet6MPerMonth)}/mo</strong>
                      </div>
                      <div className="mono-metric text-xs" style={{ color: '#5EEAD4', marginTop: 2 }}>
                        Sold Range: {lastSold.minSoldMonthlyPrice ? `${formatInr(lastSold.minSoldMonthlyPrice)} – ${formatInr(lastSold.maxSoldMonthlyPrice)}/mo` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Slot Utilization Table */}
          <div className="card mb-6" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center justify-between" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <h2 className="section-title">Slot_Price_Details &amp; Utilization</h2>
              <span className="mono-metric text-xs text-muted">{data?.totalMatchingSlots || 0} matching slots</span>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>City &amp; Zone</th>
                    <th>Type</th>
                    <th>Keyword</th>
                    <th>Pos</th>
                    <th>Total</th>
                    <th>Sold</th>
                    <th>Avail</th>
                    <th>3M Price</th>
                    <th>6M Price</th>
                    <th>Avg Mo. Impr</th>
                    <th>365d Utilization</th>
                  </tr>
                </thead>
                <tbody>
                  {slotDetails.length === 0 ? (
                    <tr><td colSpan={11} className="text-muted text-sm" style={{ textAlign: 'center', padding: 28 }}>No matching slots</td></tr>
                  ) : (
                    slotDetails.map((s, idx) => (
                      <tr key={`${s.slotIdentifier}-${idx}`}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{s.zone}</div>
                          <div className="text-xs text-muted">{s.city}</div>
                        </td>
                        <td><span className="badge badge-gray">{s.zoneType}</span></td>
                        <td style={{ fontWeight: 500 }}>{s.keyword}</td>
                        <td><span className="badge badge-blue">#{s.position}</span></td>
                        <td className="mono-metric">{s.totalSlots}</td>
                        <td className="mono-metric">{s.soldSlots}</td>
                        <td className="mono-metric font-bold" style={{ color: s.availableSlots > 0 ? '#10B981' : '#EF4444' }}>
                          {s.availableSlots}
                        </td>
                        <td className="mono-metric font-bold">{formatInr(s.price3M)}</td>
                        <td className="mono-metric">{formatInr(s.price6M)}</td>
                        <td className="mono-metric">{(s.avgMonthlyImpressions || 0).toLocaleString('en-IN')}</td>
                        <td>
                          <span className={`badge ${s.utilizationPct >= 80 ? 'badge-red' : s.utilizationPct >= 40 ? 'badge-yellow' : 'badge-green'}`}>
                            {s.utilization365}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Scorecard_Check History Table (Last 10-15 + Full View) */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center justify-between flex-wrap gap-3" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <div>
                <h2 className="section-title">Scorecard_Check · Last 10–15 Slot History &amp; Price Benchmark</h2>
                <p className="text-xs text-muted mt-0.5">
                  Sorted newest first · compares actual sold monthly rate &amp; duration against current Sheet price/month
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="tab-group">
                  <button
                    type="button"
                    className={`tab-btn ${historyScope === 'last15' ? 'active' : ''}`}
                    style={{ fontSize: 12, padding: '5px 10px' }}
                    onClick={() => setHistoryScope('last15')}
                  >
                    Last 15 ({Math.min(15, allHistory.length)})
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${historyScope === 'all' ? 'active' : ''}`}
                    style={{ fontSize: 12, padding: '5px 10px' }}
                    onClick={() => setHistoryScope('all')}
                  >
                    All ({data?.totalMatchingHistory || 0})
                  </button>
                </div>
              </div>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Practice</th>
                    <th>Invoice Date</th>
                    <th>Campaign Dates</th>
                    <th>Status</th>
                    <th>Duration</th>
                    <th>Sold ₹/Mo</th>
                    <th>Sheet ₹/Mo (3M / 6M)</th>
                    <th>Days Left</th>
                    <th>Segment / Tier</th>
                    <th>365d Util</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr><td colSpan={10} className="text-muted text-sm" style={{ textAlign: 'center', padding: 28 }}>No booking history for this slot filter</td></tr>
                  ) : (
                    history.map((h, idx) => (
                      <tr key={`${h.campaignId}-${h.practiceId}-${idx}`}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{h.practiceName}</div>
                          <div className="mono-metric text-xs text-muted">ID: {h.practiceId} · {h.locality || h.zone}</div>
                        </td>
                        <td className="mono-metric text-xs">{h.invoiceDate}</td>
                        <td className="mono-metric text-xs">
                          {h.startDate} → {h.endDate}
                        </td>
                        <td>
                          <span className={`badge ${h.status === 'LIVE' ? 'badge-green' : 'badge-blue'}`}>{h.status}</span>
                        </td>
                        <td className="mono-metric text-xs font-bold">{h.durationMonths}m</td>
                        <td className="mono-metric font-bold" style={{ color: '#0F172A' }}>{formatInr(h.costPerMonth)}/mo</td>
                        <td className="mono-metric text-xs" style={{ color: '#0D9488' }}>
                          {h.sheetPrice3MPerMonth > 0 ? (
                            <>
                              <strong>{formatInr(h.sheetPrice3MPerMonth)}</strong> / {formatInr(h.sheetPrice6MPerMonth)}
                            </>
                          ) : '—'}
                        </td>
                        <td className="mono-metric">{h.daysLeft}d</td>
                        <td className="text-xs">{h.marketSegment} · {h.tier}</td>
                        <td className="mono-metric text-xs">{h.utilization365}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
