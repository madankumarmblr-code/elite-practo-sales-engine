import React from 'react';
import { fmtInr } from '../constants/customProposalPresets.js';

/**
 * Grouped Impressions & Clicks SVG Bar Chart (Data-App / PDF quality)
 */
export function ImpressionsClicksChart({ reports = [], primary = '#1E3A8A', accent = '#3B82F6' }) {
  if (!reports.length) return null;
  const W = 560;
  const H = 200;
  const padL = 46;
  const padR = 40;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxImp = Math.max(1000, ...reports.map((r) => r.impressions)) * 1.12;
  const maxClk = Math.max(50, ...reports.map((r) => r.clicks)) * 1.15;
  const colW = plotW / reports.length;
  const barW = Math.min(26, colW * 0.28);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const y = padT + plotH * (1 - f);
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E4E4E7" strokeDasharray={f === 0 ? undefined : '3 3'} />
            <text x={padL - 6} y={y + 3} fontSize="9" fill="#64748B" textAnchor="end" fontFamily="JetBrains Mono, monospace">
              {Math.round(maxImp * f).toLocaleString('en-IN')}
            </text>
            <text x={W - padR + 6} y={y + 3} fontSize="9" fill="#0284C7" textAnchor="start" fontFamily="JetBrains Mono, monospace">
              {Math.round(maxClk * f)}
            </text>
          </g>
        );
      })}

      {reports.map((r, i) => {
        const cx = padL + colW * (i + 0.5);
        const hImp = (r.impressions / maxImp) * plotH;
        const hClk = (r.clicks / maxClk) * plotH;
        return (
          <g key={r.label || i}>
            <rect x={cx - barW - 2} y={padT + plotH - hImp} width={barW} height={Math.max(2, hImp)} rx="3" fill={primary} />
            <text x={cx - barW / 2 - 2} y={padT + plotH - hImp - 4} fontSize="8.5" fontWeight="700" fill={primary} textAnchor="middle" fontFamily="JetBrains Mono, monospace">
              {r.impressions.toLocaleString('en-IN')}
            </text>

            <rect x={cx + 2} y={padT + plotH - hClk} width={barW} height={Math.max(2, hClk)} rx="3" fill={accent} />
            <text x={cx + barW / 2 + 2} y={padT + plotH - hClk - 4} fontSize="8.5" fontWeight="700" fill="#0284C7" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
              {r.clicks}
            </text>

            <text x={cx} y={H - 8} fontSize="10" fontWeight="600" fill="#334155" textAnchor="middle">
              {r.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Click-Through Rate Bar Chart with Dashed Blended Average Line
 */
export function CtrBenchmarkChart({ reports = [], blendedCtr = 0, accent = '#3B82F6' }) {
  if (!reports.length) return null;
  const W = 560;
  const H = 160;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxCtr = Math.max(2, ...reports.map((r) => r.ctr), blendedCtr) * 1.25;
  const bestVal = Math.max(...reports.map((r) => r.ctr));
  const colW = plotW / reports.length;
  const barW = Math.min(44, colW * 0.52);
  const blendY = padT + plotH * (1 - blendedCtr / maxCtr);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.5, 1].map((f) => {
        const y = padT + plotH * (1 - f);
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E4E4E7" />
            <text x={padL - 6} y={y + 3} fontSize="9" fill="#64748B" textAnchor="end" fontFamily="JetBrains Mono, monospace">
              {(maxCtr * f).toFixed(1)}%
            </text>
          </g>
        );
      })}

      {reports.map((r, i) => {
        const cx = padL + colW * (i + 0.5);
        const h = (r.ctr / maxCtr) * plotH;
        const isBest = Math.abs(r.ctr - bestVal) < 0.001;
        const fill = isBest ? '#D97706' : accent;
        return (
          <g key={r.label || i}>
            <rect x={cx - barW / 2} y={padT + plotH - h} width={barW} height={Math.max(2, h)} rx="4" fill={fill} opacity={isBest ? 0.95 : 0.85} />
            <text x={cx} y={padT + plotH - h - 4} fontSize="9" fontWeight="700" fill={isBest ? '#B45309' : '#1E3A8A'} textAnchor="middle" fontFamily="JetBrains Mono, monospace">
              {r.ctr.toFixed(2)}%
            </text>
            <text x={cx} y={H - 8} fontSize="10" fontWeight="600" fill="#334155" textAnchor="middle">
              {r.label}
            </text>
          </g>
        );
      })}

      <line x1={padL} y1={blendY} x2={W - padR} y2={blendY} stroke="#1E293B" strokeWidth="1.4" strokeDasharray="4 3" />
      <text x={W - padR - 4} y={blendY - 5} fontSize="9" fontWeight="700" fill="#1E293B" textAnchor="end">
        Blended {blendedCtr.toFixed(2)}%
      </text>
    </svg>
  );
}

/**
 * Side-by-Side Regular vs Offer Rate Bar Chart
 */
export function PricingComparisonChart({ stdIncl = 0, offIncl = 0, duration = 3, primary = '#1E3A8A' }) {
  const maxVal = Math.max(1000, stdIncl, offIncl) * 1.18;
  const W = 440;
  const H = 148;
  const padL = 44;
  const padB = 30;
  const padT = 18;
  const plotH = H - padT - padB;
  const hStd = (stdIncl / maxVal) * plotH;
  const hOff = (offIncl / maxVal) * plotH;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line x1={padL} y1={padT + plotH} x2={W - 20} y2={padT + plotH} stroke="#CBD5E1" />
      <line x1={padL} y1={padT + plotH * 0.5} x2={W - 20} y2={padT + plotH * 0.5} stroke="#E4E4E7" strokeDasharray="3 3" />

      <rect x={100} y={padT + plotH - hStd} width={92} height={Math.max(4, hStd)} rx="5" fill="#64748B" />
      <text x={146} y={padT + plotH - hStd - 5} fontSize="10" fontWeight="700" fill="#334155" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
        {fmtInr(stdIncl)}
      </text>
      <text x={146} y={H - 10} fontSize="10" fontWeight="600" fill="#475569" textAnchor="middle">
        Regular ({duration}M incl. GST)
      </text>

      <rect x={265} y={padT + plotH - hOff} width={92} height={Math.max(4, hOff)} rx="5" fill={primary} />
      <text x={311} y={padT + plotH - hOff - 5} fontSize="10" fontWeight="800" fill={primary} textAnchor="middle" fontFamily="JetBrains Mono, monospace">
        {fmtInr(offIncl)}
      </text>
      <text x={311} y={H - 10} fontSize="10" fontWeight="700" fill={primary} textAnchor="middle">
        Practo Offer ({duration}M incl. GST)
      </text>
    </svg>
  );
}

/**
 * Interactive Radial Hub-and-Spoke Catchment Map (matching PDF 2/3 Section 5)
 */
export function CatchmentRadialDiagram({ clinicName = 'Clinic', zone = 'Zone', localities = [], primary = '#1E3A8A' }) {
  const nodes = (localities || []).slice(0, 12);
  if (!nodes.length) return null;

  const W = 500;
  const H = 230;
  const cx = W / 2;
  const cy = H / 2;
  const rx = 185;
  const ry = 86;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {nodes.map((loc, idx) => {
        const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2;
        const nx = cx + Math.cos(angle) * rx;
        const ny = cy + Math.sin(angle) * ry;
        const isPrimaryZone = loc.toLowerCase() === String(zone || '').toLowerCase();
        const boxW = Math.min(104, Math.max(58, loc.length * 5.8 + 14));

        return (
          <g key={loc + idx}>
            <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#CBD5E1" strokeWidth="1.2" />
            <rect
              x={nx - boxW / 2}
              y={ny - 10}
              width={boxW}
              height={20}
              rx="5"
              fill={isPrimaryZone ? '#D97706' : '#3B82F6'}
            />
            <text x={nx} y={ny + 3.5} fontSize="8.5" fontWeight="700" fill="#FFFFFF" textAnchor="middle">
              {loc.length > 16 ? `${loc.slice(0, 15)}…` : loc}
            </text>
          </g>
        );
      })}

      <circle cx={cx} cy={cy} r="28" fill={primary} stroke="#FFFFFF" strokeWidth="3" />
      <text x={cx} y={cy - 1} fontSize="8.5" fontWeight="800" fill="#FFFFFF" textAnchor="middle">
        {clinicName.split(' ').slice(0, 2).join(' ').slice(0, 14)}
      </text>
      <text x={cx} y={cy + 9} fontSize="7" fill="#BFDBFE" textAnchor="middle">
        Spotlight Hub
      </text>
    </svg>
  );
}
