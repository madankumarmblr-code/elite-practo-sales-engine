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
  const history = data?.scorecardHistory || [];
  const quote = data?.packageQuote;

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
                    <div className="text-xs" style={{ color: '#94A3B8' }}>Regular 3-Month Rate</div>
                    <div className="mono-metric" style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', marginTop: 4 }}>
                      {formatInr(quote.price3M)}
                    </div>
                    <div className="mono-metric text-xs" style={{ color: '#10B981', marginTop: 2 }}>
                      +8% Markup: {formatInr(quote.price3MWithTax)}
                    </div>
                  </div>
                  <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.06)' }}>
                    <div className="text-xs" style={{ color: '#94A3B8' }}>Regular 6-Month Rate</div>
                    <div className="mono-metric" style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', marginTop: 4 }}>
                      {formatInr(quote.price6M)}
                    </div>
                    <div className="mono-metric text-xs" style={{ color: '#14B8A6', marginTop: 2 }}>
                      +8% Markup: {formatInr(quote.price6MWithTax)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm" style={{ color: '#94A3B8' }}>No slot pricing found for this filter combination.</p>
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

          {/* Scorecard_Check History Table */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center justify-between" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <h2 className="section-title">Scorecard_Check · Active &amp; Historical Bookings</h2>
              <span className="mono-metric text-xs text-muted">{data?.totalMatchingHistory || 0} matching bookings</span>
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
                    <th>Monthly Cost</th>
                    <th>Days Left</th>
                    <th>Segment / Tier</th>
                    <th>365d Util</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr><td colSpan={9} className="text-muted text-sm" style={{ textAlign: 'center', padding: 28 }}>No booking history for this slot filter</td></tr>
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
                        <td className="mono-metric text-xs">{h.durationMonths}m</td>
                        <td className="mono-metric font-bold">{formatInr(h.costPerMonth)}</td>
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
