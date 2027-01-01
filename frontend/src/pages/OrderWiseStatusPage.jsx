import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';

function formatInr(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
}

export default function OrderWiseStatusPage({ onOpenAssistant }) {
  const [practiceId, setPracticeId] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const loadOrders = useCallback(async (overrides = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.toolkitOrderStatus({
        practiceId: overrides.practiceId !== undefined ? overrides.practiceId : practiceId,
        query: overrides.query !== undefined ? overrides.query : query,
        status: overrides.status !== undefined ? overrides.status : statusFilter,
        city: overrides.city !== undefined ? overrides.city : cityFilter,
        limit: 120,
      });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load Order Wise Status');
    } finally {
      setLoading(false);
    }
  }, [practiceId, query, statusFilter, cityFilter]);

  useEffect(() => {
    loadOrders();
  }, []);

  async function handleSync() {
    setSyncing(true);
    setError('');
    try {
      await api.toolkitSync('orders');
      await loadOrders();
    } catch (err) {
      setError(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    loadOrders();
  }

  function selectPractice(pid) {
    setPracticeId(pid);
    setQuery('');
    loadOrders({ practiceId: pid, query: '' });
  }

  const summary = data?.summary || {};
  const orders = data?.orders || [];
  const suggested = data?.suggestedPractices || [];
  const cities = data?.filters?.cities || [];
  const statuses = data?.filters?.statuses || [];

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard - Order Wise Status</h1>
          <p className="text-sm text-secondary mt-1">
            Live Reach Toolkit campaign orders from <span className="mono-metric">ALL LIVE REF</span> ({(summary.datasetTotalRows || 0).toLocaleString('en-IN')} records)
          </p>
        </div>
        <button type="button" data-testid="orders-sync-btn" className="btn btn-secondary" onClick={handleSync} disabled={syncing}>
          <EnterpriseIcon name="refresh" size={15} />
          <span>{syncing ? 'Syncing Sheet...' : 'Sync Live Sheet'}</span>
        </button>
      </div>

      {error && <div className="alert alert-error" data-testid="orders-error">{error}</div>}
      {!loading && !error && (summary.datasetTotalRows || 0) === 0 && (
        <div className="alert alert-warning" data-testid="orders-empty-diagnostic" style={{ marginBottom: 16 }}>
          No rows loaded from ALL LIVE REF yet. Click <strong>Sync Live Sheet</strong> or check Google Sheet / Redash configuration in <strong>Bantu Settings &amp; Vault</strong>.
        </div>
      )}

      <AiPageBanner
        activePage="order-status"
        pageLabel="Order Wise Status"
        contextData={{ practice: data?.practice, summary }}
        onOpenAssistant={onOpenAssistant}
      />

      {/* Search & Filter Bar */}
      <form onSubmit={handleSearchSubmit} className="card mb-6" style={{ padding: '18px 20px' }}>
        <div className="flex items-center gap-3 flex-wrap">
          <div style={{ width: 170 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Practice ID
            </label>
            <input
              className="input mono-metric"
              placeholder="e.g. 1149356"
              value={practiceId}
              onChange={(e) => setPracticeId(e.target.value)}
            />
          </div>

          <div style={{ flex: 1, minWidth: 220 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Search Practice / Invoice / Zone / Keyword
            </label>
            <input
              className="input"
              placeholder="Search practice name, REACH-IN-..., zone, specialty..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ width: 165 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              City
            </label>
            <select
              className="input"
              value={cityFilter}
              onChange={(e) => {
                const v = e.target.value;
                setCityFilter(v);
                loadOrders({ city: v });
              }}
            >
              <option value="">All Cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div style={{ width: 145 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Status
            </label>
            <select
              className="input"
              value={statusFilter}
              onChange={(e) => {
                const v = e.target.value;
                setStatusFilter(v);
                loadOrders({ status: v });
              }}
            >
              <option value="">All Statuses</option>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <EnterpriseIcon name="search" size={15} />
              <span>Filter Orders</span>
            </button>
            {(practiceId || query || cityFilter || statusFilter) && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setPracticeId('');
                  setQuery('');
                  setCityFilter('');
                  setStatusFilter('');
                  loadOrders({ practiceId: '', query: '', city: '', status: '' });
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Quick Practice Pills */}
        {suggested.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap mt-3" style={{ paddingTop: 12, borderTop: '1px solid #F1F5F9' }}>
            <span className="text-xs font-bold text-muted" style={{ textTransform: 'uppercase' }}>Quick Select:</span>
            {suggested.slice(0, 6).map((p) => (
              <button
                key={p.practiceId}
                type="button"
                className={`btn btn-sm ${practiceId === p.practiceId ? 'btn-primary' : 'btn-secondary'}`}
                style={{ borderRadius: 9999, padding: '4px 10px', fontSize: 11.5 }}
                onClick={() => selectPractice(p.practiceId)}
              >
                <span className="mono-metric">{p.practiceId}</span> · {p.practiceName?.slice(0, 22)} ({p.orderCount})
              </button>
            ))}
          </div>
        )}
      </form>

      {/* Selected Practice Banner */}
      {data?.practice && (
        <div
          className="mb-4"
          style={{
            background: '#0B1020',
            color: '#FFFFFF',
            borderRadius: 14,
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div className="text-xs" style={{ color: '#14B8A6', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Selected Practice · ID {data.practice.practiceId}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{data.practice.practiceName}</div>
          </div>
          <span className="badge badge-teal">{data.practice.city}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid-4 mb-6">
        {[
          { label: 'Matching Orders', value: (summary.totalOrders || 0).toLocaleString('en-IN'), sub: 'Campaign records', color: '#1456FD', soft: '#EEF4FF', icon: 'file-text' },
          { label: 'Live Campaigns', value: (summary.liveCount || 0).toLocaleString('en-IN'), sub: 'Active status = LIVE', color: '#10B981', soft: '#ECFDF5', icon: 'check-circle' },
          { label: 'Total Contract Value', value: formatInr(summary.totalSpend), sub: 'Cost of transaction sum', color: '#7C3AED', soft: '#F5F3FF', icon: 'award' },
          { label: 'Monthly Run Rate', value: formatInr(summary.monthlyRunRate), sub: `Avg ${summary.avgDaysLeft || 0} days left`, color: '#0D9488', soft: '#F0FDFA', icon: 'activity' },
        ].map((k) => (
          <div key={k.label} className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="flex items-center justify-between">
              <div style={{ width: 36, height: 36, borderRadius: 10, background: k.soft, color: k.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <EnterpriseIcon name={k.icon} size={17} />
              </div>
              <span className="text-xs text-muted">{k.sub}</span>
            </div>
            <div className="mono-metric" style={{ fontSize: 26, fontWeight: 800, color: k.color, lineHeight: 1.1 }}>{k.value}</div>
            <div className="text-sm font-bold" style={{ color: '#0F172A' }}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* Orders Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="flex items-center justify-between" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
          <h2 className="section-title">Order Wise Campaign Breakdown</h2>
          <span className="mono-metric text-xs text-muted">
            Showing {orders.length} of {(summary.totalOrders || 0).toLocaleString('en-IN')} matching rows
          </span>
        </div>

        {loading ? (
          <div style={{ padding: 48, textAlign: 'center' }}>
            <div className="spinner" />
            <p className="text-muted text-sm mt-3">Loading live orders from Reach Toolkit...</p>
          </div>
        ) : orders.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center' }} className="text-muted text-sm">
            No matching orders found for the current filter.
          </div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Campaign / Invoice</th>
                  <th>Practice</th>
                  <th>Slot &amp; Keyword</th>
                  <th>Dates</th>
                  <th>Pos</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Days Left</th>
                  <th>Total Cost</th>
                  <th>Per Month</th>
                  <th>Per Day</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o, idx) => (
                  <tr key={`${o.campaignId}-${o.invoiceId}-${idx}`}>
                    <td>
                      <div className="mono-metric font-bold" style={{ fontSize: 12, color: '#0F172A' }}>{o.campaignId}</div>
                      <div className="mono-metric text-xs text-muted">{o.invoiceId}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{o.practiceName}</div>
                      <button
                        type="button"
                        className="mono-metric text-xs"
                        style={{ background: 'none', border: 'none', padding: 0, color: '#1456FD', cursor: 'pointer', fontWeight: 600 }}
                        onClick={() => selectPractice(o.practiceId)}
                        title="Filter by this Practice ID"
                      >
                        ID: {o.practiceId} · {o.city}
                      </button>
                    </td>
                    <td>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{o.keyword}</div>
                      <div className="text-xs text-secondary">{o.zone} · {o.tier || o.segment}</div>
                    </td>
                    <td className="mono-metric text-xs">
                      <div>{o.startDate}</div>
                      <div className="text-muted">→ {o.endDate}</div>
                    </td>
                    <td>
                      <span className="badge badge-blue">#{o.position}</span>
                    </td>
                    <td>
                      <span className={`badge ${o.status === 'LIVE' ? 'badge-green' : 'badge-yellow'}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="mono-metric text-xs">
                      {o.durationMonths}m ({o.durationDays}d)
                    </td>
                    <td className="mono-metric font-bold" style={{ color: o.daysLeft < 30 ? '#F59E0B' : '#10B981' }}>
                      {o.daysLeft}d
                    </td>
                    <td className="mono-metric font-bold">{formatInr(o.costOfTransaction)}</td>
                    <td className="mono-metric text-secondary">{formatInr(o.costPerMonth)}</td>
                    <td className="mono-metric text-muted">{formatInr(o.costPerDay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
