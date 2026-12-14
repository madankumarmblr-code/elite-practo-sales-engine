import React, { useState, useEffect } from 'react';
import { api } from '../api/client.js';
import PractoLogo from '../components/PractoLogo.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';

export default function ReachAlertsPage({ onOpenAssistant, onNavigate, onOpenCustomProposal }) {
  const [activeTab, setActiveTab] = useState('upcoming'); // 'upcoming' | 'opened' | 'inventory'
  const [city, setCity] = useState('');
  const [zone, setZone] = useState('');
  const [keyword, setKeyword] = useState('');
  const [position, setPosition] = useState('');
  const [upcomingDays, setUpcomingDays] = useState(45);
  const [invStatusFilter, setInvStatusFilter] = useState('all'); // 'all' | 'open' | 'soldout'

  const [zonesList, setZonesList] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState(null);

  async function loadAlerts(override = {}) {
    setLoading(true);
    try {
      const res = await api.toolkitReachAlerts({
        city: override.city !== undefined ? override.city : city,
        zone: override.zone !== undefined ? override.zone : zone,
        keyword: override.keyword !== undefined ? override.keyword : keyword,
        position: override.position !== undefined ? override.position : position,
        upcomingDays: override.upcomingDays !== undefined ? override.upcomingDays : upcomingDays,
        limit: 120,
      });
      setData(res);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to load Reach alerts' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAlerts();
  }, []); // eslint-disable-line

  useEffect(() => {
    if (!city) {
      setZonesList([]);
      return;
    }
    api.getInventoryZones(city).then((z) => setZonesList(z || [])).catch(() => {});
  }, [city]);

  async function handleSyncLive() {
    setSyncing(true);
    setNotice(null);
    try {
      await api.toolkitSync('all');
      await loadAlerts();
      setNotice({ type: 'success', text: 'Synced latest Reach Toolkit Google Sheet orders and live slot utilization.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Live sheet sync failed' });
    } finally {
      setSyncing(false);
    }
  }

  async function handleBroadcastAlert() {
    const top = currentRows.slice(0, 5);
    if (!top.length) return;
    const summaryLines = top
      .map((r, i) => `${i + 1}. ${r.practiceName || r.zone || r.city} (${r.city}${r.zone ? ` · ${r.zone}` : ''}) — ${r.keyword || r.speciality || ''} ${r.daysLeft != null ? `[${r.daysLeft}d left]` : ''}`)
      .join('\n');
    try {
      const res = await api.sendAlert({
        channels: ['in_app', 'slack'],
        title: `🚨 Reach Slot Alert (${activeTab.toUpperCase()}): ${currentRows.length} slots`,
        message: summaryLines,
        link: 'reach-alerts',
      });
      const status = Object.entries(res.results || {}).map(([k, v]) => `${k}: ${v.ok ? 'sent' : v.error}`).join(' · ');
      setNotice({ type: 'success', text: `Reach alert dispatched (${status}). Open Sheets & Reminders Hub for WhatsApp/Gmail alerts.` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  function exportCsv(rows, filename) {
    if (!rows || !rows.length) return;
    const keys = Object.keys(rows[0]);
    const csv = [
      keys.join(','),
      ...rows.map((r) => keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const summary = data?.summary || {};
  const upcoming = data?.upcoming || [];
  const recentlyOpened = data?.recentlyOpened || [];
  const recentInventoryRaw = data?.recentInventory || [];

  const recentInventory = recentInventoryRaw.filter((item) => {
    if (invStatusFilter === 'open') return item.availableSlots > 0;
    if (invStatusFilter === 'soldout') return item.availableSlots === 0;
    return true;
  });

  const currentRows =
    activeTab === 'upcoming' ? upcoming : activeTab === 'opened' ? recentlyOpened : recentInventory;

  return (
    <div className="fade-in studio-dm">
      {/* Header */}
      <div className="page-header">
        <div>
          <div className="flex items-center gap-3">
            <PractoLogo size="md" />
            <div>
              <h1 className="page-title" style={{ margin: 0 }}>
                Reach Slot Alerts — Upcoming, Opened & Inventory Monitor
              </h1>
              <p className="text-sm text-secondary mt-1">
                Real-time radar for expiring Reach orders about to unlock, newly freed Spotlight inventory, and live City/Zone slot status.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={currentRows.length === 0}
            onClick={handleBroadcastAlert}
          >
            📣 Send Slack / In-App Alert
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={currentRows.length === 0}
            onClick={() => exportCsv(currentRows, `reach_alerts_${activeTab}`)}
          >
            📥 Export CSV ({currentRows.length})
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSyncLive}
            disabled={syncing}
          >
            {syncing ? 'Syncing Sheet...' : '⟳ Sync Live Sheet Alerts'}
          </button>
        </div>
      </div>

      <AiPageBanner
        activePage="reach-alerts"
        pageLabel="Reach Slot Alerts"
        contextData={{
          upcomingCount: summary.upcomingCount,
          critical7dCount: summary.critical7dCount,
          recentlyOpenedCount: summary.recentlyOpenedCount,
          availableInSnapshot: summary.availableInSnapshot,
          topUpcoming: upcoming.slice(0, 5),
        }}
        onOpenAssistant={onOpenAssistant}
      />

      {notice && (
        <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {notice.text}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid-4 mb-5">
        <div className="stat-card" style={{ '--stat-color': '#EA580C' }}>
          <div className="text-xs text-muted uppercase font-bold">Upcoming Slots ({upcomingDays}d)</div>
          <div className="font-mono-data" style={{ fontSize: 26, fontWeight: 900, color: '#EA580C' }}>
            {summary.upcomingCount ?? 0}
          </div>
          <div className="text-xs text-secondary mt-1">Orders nearing expiry / unlock window</div>
        </div>

        <div className="stat-card" style={{ '--stat-color': '#DC2626' }}>
          <div className="text-xs text-muted uppercase font-bold">Critical (&le; 7 Days Left)</div>
          <div className="font-mono-data" style={{ fontSize: 26, fontWeight: 900, color: '#DC2626' }}>
            {summary.critical7dCount ?? 0}
          </div>
          <div className="text-xs text-secondary mt-1">Immediate renewal & waitlist pitch priority</div>
        </div>

        <div className="stat-card" style={{ '--stat-color': '#10B981' }}>
          <div className="text-xs text-muted uppercase font-bold">Recently Opened Slots</div>
          <div className="font-mono-data" style={{ fontSize: 26, fontWeight: 900, color: '#059669' }}>
            {summary.recentlyOpenedCount ?? 0}
          </div>
          <div className="text-xs text-secondary mt-1">Just expired + open high-demand inventory</div>
        </div>

        <div className="stat-card" style={{ '--stat-color': '#2563EB' }}>
          <div className="text-xs text-muted uppercase font-bold">Snapshot Capacity</div>
          <div className="font-mono-data" style={{ fontSize: 24, fontWeight: 900, color: '#1D4ED8' }}>
            {summary.availableInSnapshot ?? 0} Open / {summary.soldOutInSnapshot ?? 0} Full
          </div>
          <div className="text-xs text-secondary mt-1">Live Toolkit & 180-City Catalog</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAlerts();
          }}
        >
          <div className="grid-4" style={{ gap: 12 }}>
            <div>
              <label className="text-xs font-bold text-secondary mb-1 block">CITY</label>
              <select
                className="input relative z-30"
                value={city}
                onChange={(e) => {
                  const val = e.target.value;
                  setCity(val);
                  setZone('');
                  loadAlerts({ city: val, zone: '' });
                }}
              >
                <option value="">All Cities</option>
                {(data?.filters?.cities || []).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-secondary mb-1 block">ZONE / CITY INVENTORY</label>
              {zonesList.length > 0 ? (
                <select
                  className="input relative z-30"
                  value={zone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setZone(val);
                    loadAlerts({ zone: val });
                  }}
                >
                  <option value="">All Zones ({zonesList.length})</option>
                  {zonesList.map((z) => (
                    <option key={z} value={z}>
                      {z.toLowerCase().endsWith('-cityinventory') ? `🌐 ${z} (Full City Inventory)` : z}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  placeholder="Zone or locality..."
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                />
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-secondary mb-1 block">SPECIALITY / KEYWORD</label>
              <input
                className="input"
                placeholder="e.g. Dentist, Dermatology..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-secondary mb-1 block">POSITION & WINDOW</label>
              <div className="flex gap-2">
                <select
                  className="input"
                  value={position}
                  onChange={(e) => {
                    setPosition(e.target.value);
                    loadAlerts({ position: e.target.value });
                  }}
                >
                  <option value="">Pos 1 & 6</option>
                  <option value="1">Pos 1</option>
                  <option value="6">Pos 6</option>
                </select>
                <select
                  className="input"
                  value={upcomingDays}
                  onChange={(e) => {
                    const d = Number(e.target.value);
                    setUpcomingDays(d);
                    loadAlerts({ upcomingDays: d });
                  }}
                >
                  <option value={7}>Next 7d</option>
                  <option value={15}>Next 15d</option>
                  <option value={30}>Next 30d</option>
                  <option value={45}>Next 45d</option>
                  <option value={90}>Next 90d</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-3">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setCity('');
                setZone('');
                setKeyword('');
                setPosition('');
                setUpcomingDays(45);
                loadAlerts({ city: '', zone: '', keyword: '', position: '', upcomingDays: 45 });
              }}
            >
              Reset
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? 'Loading...' : 'Apply Filters'}
            </button>
          </div>
        </form>
      </div>

      {/* 3 Alert Category Tabs */}
      <div className="flex justify-between items-center flex-wrap gap-3 mb-4">
        <div className="tab-group">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'upcoming' ? 'active' : ''}`}
            onClick={() => setActiveTab('upcoming')}
          >
            ⏳ Upcoming Unlocking ({upcoming.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'opened' ? 'active' : ''}`}
            onClick={() => setActiveTab('opened')}
          >
            🔥 Recently Opened ({recentlyOpened.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'inventory' ? 'active' : ''}`}
            onClick={() => setActiveTab('inventory')}
          >
            📊 Recent Slot Inventories ({recentInventory.length})
          </button>
        </div>

        {activeTab === 'inventory' && (
          <div className="flex gap-1.5">
            {[
              { id: 'all', label: 'All Statuses' },
              { id: 'open', label: 'Available Only' },
              { id: 'soldout', label: 'Sold Out (Waitlist)' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn btn-sm ${invStatusFilter === f.id ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setInvStatusFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Alert Tables */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 60, textAlign: 'center' }}>
            <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 12px' }} />
            <p className="text-sm text-secondary">Scanning Reach orders & live slot utilization...</p>
          </div>
        ) : activeTab === 'upcoming' ? (
          upcoming.length === 0 ? (
            <div style={{ padding: 56, textAlign: 'center' }}>
              <h3>No Expiring Orders in the Next {upcomingDays} Days</h3>
              <p className="text-sm text-secondary mt-1">Try expanding the window to 60–90 days or clearing filters.</p>
            </div>
          ) : (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Urgency / Days Left</th>
                    <th>City & Zone</th>
                    <th>Speciality & Pos</th>
                    <th>Current Practice & End Date</th>
                    <th>Monthly Impr.</th>
                    <th>3M Rate</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <span
                          className="badge font-mono-data"
                          style={{
                            background: u.daysLeft <= 7 ? '#FEE2E2' : u.daysLeft <= 15 ? '#FFEDD5' : '#FEF3C7',
                            color: u.daysLeft <= 7 ? '#B91C1C' : u.daysLeft <= 15 ? '#C2410C' : '#92400E',
                            fontWeight: 800,
                          }}
                        >
                          ⏳ {u.daysLeft === 0 ? 'Ends Today' : `${u.daysLeft}d left`}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{u.city}</div>
                        <div className="text-xs text-secondary">{u.zone}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{u.keyword}</div>
                        <span className="badge badge-blue">Pos {u.position}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{u.practiceName}</div>
                        <div className="text-xs text-muted">Ends: {u.endDate || 'Scheduled'} ({u.status})</div>
                      </td>
                      <td className="font-mono-data font-bold">
                        {u.avgMonthlyImpressions ? u.avgMonthlyImpressions.toLocaleString('en-IN') : '—'}
                      </td>
                      <td className="font-mono-data font-bold">
                        {u.price3M ? `₹${u.price3M.toLocaleString('en-IN')}/mo` : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={() => {
                            if (onOpenCustomProposal) onOpenCustomProposal(u);
                            else onNavigate?.('custom-proposals');
                          }}
                        >
                          🎨 Pitch Slot
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'opened' ? (
          recentlyOpened.length === 0 ? (
            <div style={{ padding: 56, textAlign: 'center' }}>
              <h3>No Recently Opened Slots Match Filter</h3>
            </div>
          ) : (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Alert Source</th>
                    <th>City & Zone</th>
                    <th>Speciality & Pos</th>
                    <th>Open Capacity</th>
                    <th>Previous Order / Context</th>
                    <th>Monthly Impr.</th>
                    <th>3M / 6M Rate</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentlyOpened.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background: o.source === 'recently_expired_order' ? '#FEF2F2' : '#ECFDF5',
                            color: o.source === 'recently_expired_order' ? '#B91C1C' : '#065F46',
                            fontWeight: 800,
                          }}
                        >
                          {o.source === 'recently_expired_order'
                            ? (o.daysSinceEnded === 0 ? '🔓 Freed Today' : `🔓 Freed ${o.daysSinceEnded}d ago`)
                            : o.source === 'live_open_slot'
                            ? '🟢 Live Open Pool'
                            : '✨ Catalog Unlock'}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{o.city}</div>
                        <div className="text-xs text-secondary">{o.zone}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{o.keyword}</div>
                        <span className="badge badge-blue">Pos {o.position}</span>
                      </td>
                      <td className="font-mono-data font-bold" style={{ color: '#059669' }}>
                        {o.availableSlots}/{o.totalSlots} Open
                      </td>
                      <td className="text-xs text-secondary">
                        {o.previousPractice}{o.endedDate ? ` (Ended ${o.endedDate})` : ''}
                      </td>
                      <td className="font-mono-data font-bold">
                        {o.avgMonthlyImpressions ? o.avgMonthlyImpressions.toLocaleString('en-IN') : '—'}
                      </td>
                      <td className="font-mono-data">
                        ₹{(o.price3M || 0).toLocaleString('en-IN')} / ₹{(o.price6M || 0).toLocaleString('en-IN')}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={() => {
                            if (onOpenCustomProposal) onOpenCustomProposal(o);
                            else onNavigate?.('custom-proposals');
                          }}
                        >
                          📑 Proposal
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          recentInventory.length === 0 ? (
            <div style={{ padding: 56, textAlign: 'center' }}>
              <h3>No Inventory Rows Found</h3>
            </div>
          ) : (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>City & Zone</th>
                    <th>Speciality & Pos</th>
                    <th>Status</th>
                    <th>Sold / Open</th>
                    <th>Utilization</th>
                    <th>Monthly Impr.</th>
                    <th>3M / 6M Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInventory.map((inv) => {
                    const isOpen = inv.availableSlots > 0;
                    return (
                      <tr key={inv.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{inv.city}</div>
                          <div className="text-xs text-secondary">
                            {(inv.zoneType === 'CityInventory' || String(inv.zone || '').toLowerCase().includes('cityinventory'))
                              ? `🌐 ${inv.zone}`
                              : inv.zone}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{inv.keyword}</div>
                          <span className="badge badge-blue">Pos {inv.position}</span>
                        </td>
                        <td>
                          <span className={`badge ${isOpen ? 'badge-green' : 'badge-red'}`}>
                            {isOpen ? (inv.availableSlots === 1 ? '1 Slot Left' : 'Available') : 'Sold Out'}
                          </span>
                        </td>
                        <td className="font-mono-data">
                          {inv.soldSlots} sold / <strong>{inv.availableSlots} open</strong> (of {inv.totalSlots})
                        </td>
                        <td className="font-mono-data">{inv.utilizationPct}%</td>
                        <td className="font-mono-data">
                          {inv.avgMonthlyImpressions ? inv.avgMonthlyImpressions.toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="font-mono-data">
                          ₹{(inv.price3M || 0).toLocaleString('en-IN')} / ₹{(inv.price6M || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}
