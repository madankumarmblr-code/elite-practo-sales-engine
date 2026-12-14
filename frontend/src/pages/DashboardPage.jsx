import React, { useState, useEffect } from 'react';
import { m } from 'motion/react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';
import Tilt3DCard from '../components/Tilt3DCard.jsx';
import { AnimatedNumber, ModuleSkeleton, StaggerGroup, StaggerItem, SPRINGS } from '../components/MotionPrimitives.jsx';

export default function DashboardPage({ onOpenAssistant }) {
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState(null);
  const [reachSlots, setReachSlots] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.getDashboardStats().catch(() => null),
      api.getSystemHealth().catch(() => null),
      api.getAvailableReachSlots({ limit: 3 }).catch(() => null),
    ]).then(([s, h, r]) => {
      setStats(s);
      setHealth(h);
      const slots = r?.slots || (Array.isArray(r) ? r : []);
      setReachSlots(slots.slice(0, 3));
      setLoading(false);
    });
  }, []);

  if (loading) {
    return <ModuleSkeleton />;
  }

  const leads = stats?.leads || {};
  const outreach = stats?.outreach || {};
  const pipeline = stats?.pipeline || [];
  const totalPipeline = Math.max(pipeline.reduce((acc, p) => acc + (p.count || 0), 0), 1);

  const statCards = [
    {
      iconName: 'users',
      label: 'Total Qualified Leads',
      value: leads.total ?? '0',
      trend: `+${leads.thisMonth ?? 0} mo`,
      delta: 'Active healthcare practices',
      color: '#1456FD',
      soft: '#EEF4FF',
      trendBg: '#ECFDF5',
      trendFg: '#10B981',
    },
    {
      iconName: 'award',
      label: 'Won Deals',
      value: leads.won ?? '0',
      trend: `${leads.conversionRate ?? 0}% conv`,
      delta: 'Closed hospital & clinic accounts',
      color: '#10B981',
      soft: '#ECFDF5',
      trendBg: '#ECFDF5',
      trendFg: '#10B981',
    },
    {
      iconName: 'phone',
      label: 'Voice AI Calls',
      value: outreach.calls ?? '0',
      trend: 'Sarvam AI',
      delta: 'Indus Samvaad autonomous dialing',
      color: '#7C3AED',
      soft: '#F5F3FF',
      trendBg: '#F5F3FF',
      trendFg: '#7C3AED',
    },
    {
      iconName: 'message',
      label: 'WhatsApp Proposals',
      value: outreach.whatsapp ?? '0',
      trend: 'Meta API',
      delta: 'Verified template & link delivery',
      color: '#0D9488',
      soft: '#F0FDFA',
      trendBg: '#ECFDF5',
      trendFg: '#0D9488',
    },
  ];

  const STAGE_COLORS = {
    new: '#1456FD',
    contacted: '#7C3AED',
    qualified: '#F59E0B',
    proposal: '#0D9488',
    won: '#10B981',
    lost: '#94A3B8',
  };

  const fallbackSlots = [
    { zone: 'Indiranagar', city: 'Bangalore', speciality: 'Dermatology', position: '1', monthlySearchVolume: 3420, price3M: 18000 },
    { zone: 'Koramangala', city: 'Bangalore', speciality: 'Orthopedics', position: '1', monthlySearchVolume: 4180, price3M: 22000 },
    { zone: 'Bandra West', city: 'Mumbai', speciality: 'Dental Implant', position: '2', monthlySearchVolume: 5110, price3M: 24500 },
  ];
  const spotlightSlots = reachSlots.length > 0 ? reachSlots : fallbackSlots;

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Executive Revenue &amp; Pipeline</h1>
          <p className="text-sm text-secondary mt-1">
            Real-time AI outreach velocity across 85 cities &amp; 18,602 localities
          </p>
        </div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px',
            borderRadius: 9999,
            background: health?.ok ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${health?.ok ? '#A7F3D0' : '#FECACA'}`,
          }}
        >
          <div
            className="status-dot"
            style={{
              background: health?.ok ? '#10B981' : '#EF4444',
              boxShadow: health?.ok ? '0 0 6px #10B981' : 'none',
            }}
          />
          <span style={{ fontSize: 12, fontWeight: 700, color: health?.ok ? '#047857' : '#B91C1C' }}>
            {health?.ok ? 'Systems Operational' : 'System Attention Needed'}
          </span>
        </div>
      </div>

      <AiPageBanner
        activePage="dashboard"
        pageLabel="Executive Dashboard"
        contextData={{ leads, outreach, pipeline }}
        onOpenAssistant={onOpenAssistant}
      />

      {/* Hero KPI Strip */}
      <StaggerGroup className="grid-4 mb-6">
        {statCards.map((card) => (
          <StaggerItem key={card.label}>
            <Tilt3DCard maxTilt={3} className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
              <div className="flex items-center justify-between">
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    background: card.soft,
                    color: card.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <EnterpriseIcon name={card.iconName} size={18} />
                </div>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 9999,
                    background: card.trendBg,
                    color: card.trendFg,
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {card.trend}
                </span>
              </div>

              <div>
                <div className="mono-metric" style={{ fontSize: 30, fontWeight: 800, color: card.color, lineHeight: 1.1, letterSpacing: '-0.02em' }}>
                  <AnimatedNumber value={card.value} />
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0F172A', marginTop: 4 }}>
                  {card.label}
                </div>
              </div>

              <div className="text-xs text-muted">{card.delta}</div>
            </Tilt3DCard>
          </StaggerItem>
        ))}
      </StaggerGroup>

      {/* Bento Grid */}
      <div className="grid-2" style={{ alignItems: 'stretch', gap: 20 }}>
        {/* Left: Autonomous Pipeline Velocity */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="flex items-center justify-between">
            <h2 className="section-title">Autonomous Pipeline Velocity</h2>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 9999,
                background: '#F1F5F9',
                color: '#475569',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Live Funnel
            </span>
          </div>

          {pipeline.length === 0 ? (
            <p className="text-muted text-sm">No pipeline data yet — import or scrape leads to populate stages.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {pipeline.map((p) => {
                const max = Math.max(...pipeline.map((x) => x.count), 1);
                const pct = Math.round((p.count / max) * 100);
                const share = Math.round((p.count / totalPipeline) * 100);
                const color = STAGE_COLORS[p.stage] || '#64748B';
                return (
                  <div key={p.stage}>
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
                        <span className="text-sm font-medium" style={{ textTransform: 'capitalize', color: '#0F172A' }}>
                          {p.stage}
                        </span>
                      </div>
                      <span className="mono-metric text-xs text-secondary font-bold">
                        {p.count} · {share}%
                      </span>
                    </div>
                    <div style={{ height: 8, background: '#F1F5F9', borderRadius: 9999, overflow: 'hidden' }}>
                      <m.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.55, ease: SPRINGS.easeOut }}
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: color,
                          borderRadius: 9999,
                          transformOrigin: 'left',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: AI Stack + Dark Reach Spotlight Card */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">AI Stack &amp; Integrations</h2>
            {health?.api?.ok === false ? (
              <div className="alert alert-error">API health check failed</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { name: 'NVIDIA Nemotron 3 Ultra', iconName: 'zap', desc: '550B NIM Pitch & Intent Intelligence', badge: 'Live' },
                  { name: 'Sarvam Indus Samvaad', iconName: 'phone', desc: 'Autonomous Voice AI Calling', badge: 'Active' },
                  { name: 'Meta WhatsApp Cloud API', iconName: 'message', desc: 'Verified Template & Proposal Delivery', badge: 'Connected' },
                  { name: 'SQLite + Blob Persistence', iconName: 'database', desc: `${health?.counts?.leads ?? 0} leads tracked`, badge: health?.db?.connected ? 'Connected' : 'Ready' },
                ].map((item) => (
                  <m.div
                    key={item.name}
                    whileHover={{ y: -1, borderColor: '#CBD5E1' }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-3"
                    style={{
                      padding: '10px 14px',
                      background: '#F8FAFC',
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 8,
                        background: '#EEF4FF',
                        color: '#1456FD',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <EnterpriseIcon name={item.iconName} size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5, color: '#0F172A' }}>{item.name}</div>
                      <div className="text-xs text-secondary truncate">{item.desc}</div>
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 9999,
                        background: '#ECFDF5',
                        color: '#10B981',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      <span className="status-dot-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                      {item.badge}
                    </span>
                  </m.div>
                ))}
              </div>
            )}
          </div>

          {/* Top Reach Spotlight Slots (Obsidian Contrast Card) */}
          <div
            style={{
              background: '#0B1020',
              borderRadius: 16,
              padding: '20px 22px',
              color: '#FFFFFF',
              boxShadow: 'var(--shadow-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div className="flex items-center justify-between">
              <h2 style={{ fontSize: 16, fontWeight: 700, color: '#FFFFFF' }}>Top Reach Spotlight Slots</h2>
              <span className="mono-metric" style={{ fontSize: 12, fontWeight: 600, color: '#14B8A6' }}>
                85 Cities
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {spotlightSlots.map((sl, idx) => (
                <div
                  key={`${sl.zone}-${idx}`}
                  className="flex items-center justify-between"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'rgba(255, 255, 255, 0.06)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FFFFFF' }}>
                      {sl.zone} · {sl.city}
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>
                      {sl.speciality} · Pos #{sl.position || '1'} · {(sl.monthlySearchVolume || 3200).toLocaleString('en-IN')} searches/mo
                    </div>
                  </div>
                  <span className="mono-metric" style={{ fontSize: 12.5, fontWeight: 600, color: '#10B981' }}>
                    ₹{(sl.price3M || 18000).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
