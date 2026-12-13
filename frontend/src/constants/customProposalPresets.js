/**
 * Custom Proposal Studio — Presets, Themes, Data Tables & Pricing Math
 * Modeled from official Practo Reach Spotlight PDF templates.
 */

export const PROPOSAL_THEMES = {
  indigo: {
    id: 'indigo',
    name: 'Practo Navy & Cobalt',
    primary: '#1E3A8A',
    accent: '#2563EB',
    softBg: '#EEF2FF',
    border: '#C7D2FE',
    badgeText: '#1E40AF',
  },
  emerald: {
    id: 'emerald',
    name: 'Clinical Emerald & Teal',
    primary: '#064E3B',
    accent: '#059669',
    softBg: '#ECFDF5',
    border: '#A7F3D0',
    badgeText: '#065F46',
  },
  violet: {
    id: 'violet',
    name: 'Executive Sapphire & Iris',
    primary: '#312E81',
    accent: '#4F46E5',
    softBg: '#EEF2FF',
    border: '#C7D2FE',
    badgeText: '#3730A3',
  },
  zinc: {
    id: 'zinc',
    name: 'Architectural Zinc',
    primary: '#18181B',
    accent: '#2563EB',
    softBg: '#F4F4F5',
    border: '#D4D4D8',
    badgeText: '#27272A',
  },
};

export const TEMPLATE_CARDS = [
  {
    key: 'spotlight_reservation',
    badge: 'PDF 1 Ref',
    title: 'Spotlight Slot + Prime AI Migration',
    desc: 'Reserved position summary, offer savings, advance/balance payment status, 15-locality grid, and Prime -> Prime AI roadmap.',
  },
  {
    key: 'data_partnership',
    badge: 'PDF 2/3 Ref',
    title: 'Data-Driven Partnership Deck',
    desc: '4-KPI strip, Impressions & Clicks + CTR charts, QA slot rationale, Radial Catchment map, Pricing bar chart & Google AI Max.',
  },
  {
    key: 'multi_slot_roi',
    badge: 'PDF 4 Ref',
    title: 'Multi-Zone Expansion & Break-Even ROI',
    desc: 'Current vs Proposed slot comparison, Geography Fit matrix, Estimated CPC & Break-Even patient matrix, and Competitor pool.',
  },
  {
    key: 'combo_multi_branch',
    badge: 'PDF 5 Ref',
    title: 'Multi-Branch Combo Proposal',
    desc: 'Patient search intent table, Dual-zone urgency cards (e.g. 1 of 5 left), Prime AI at scale, and closing combo discount.',
  },
];

export const DEFAULT_TRAFFIC_REPORTS = [
  { label: 'Report 1', impressions: 4031, clicks: 184 },
  { label: 'Report 2', impressions: 5477, clicks: 217 },
  { label: 'Report 3', impressions: 3112, clicks: 231 },
  { label: 'Report 4', impressions: 3466, clicks: 177 },
  { label: 'Report 5', impressions: 9476, clicks: 380 },
];

export const DEFAULT_LOCALITIES = [
  'HSR Layout', 'Sarjapur Road', 'Sarjapura', 'Singasandra', 'Kasavanahalli',
  'Agara', 'Harlur', 'Haralur', 'Bellandur', 'Jakkasandra', 'Kudlu', 'Kudlu Main Road',
];

export const DEFAULT_GEO_FIT = [
  {
    tier: 'Strongest',
    localities: 'Bellandur, Haralur / Harlur, Kasavanahalli, Sarjapur Road',
    rationale: 'High-density residential & tech-park corridors feeding directly toward the clinic belt.',
  },
  {
    tier: 'Medium',
    localities: 'Sarjapura, Singasandra, Neelasandra',
    rationale: 'Linked via arterial corridors with recurring family and working-professional demand.',
  },
  {
    tier: 'Weaker',
    localities: 'Agara, Kudlu Main Road, Jakkasandra',
    rationale: 'Competitive nearby cluster; conversion skews stronger near the closer edge of the zone.',
  },
];

export const DEFAULT_TICKET_TIERS = [
  { label: '₹1,500 (Check-up, scaling)', avgTicket: 1500 },
  { label: '₹3,000 (Fillings, mixed)', avgTicket: 3000 },
  { label: '₹5,000 (Root canal, crown)', avgTicket: 5000 },
  { label: '₹10,000+ (Ortho, implants, full plans)', avgTicket: 10000 },
];

export const DEFAULT_COMPETITORS = [
  { name: 'Clove Dental', location: 'Main Arterial Road (450+ clinic chain)', note: 'Chain scale; your edge is Position #1 visibility' },
  { name: 'Apollo Dental', location: 'Ring Road Junction', note: 'Corporate clinic; wins through first-impression CTA' },
  { name: 'Local Specialty Chain', location: 'Neighborhood High Street', note: 'Active online listing; Spotlight outranks organic card' },
];

export const DEFAULT_INTENT_ROWS = [
  {
    pattern: 'Near-me & locality',
    examples: '"dentist near me", "clinic in HSR Layout"',
    intent: 'Needs a clinic soon, often within days',
    fit: 'General consultation, check-ups, fillings',
  },
  {
    pattern: 'Pain & urgent care',
    examples: '"tooth pain dentist", "emergency clinic near me"',
    intent: 'Wants an appointment today or tomorrow',
    fit: 'Root canal, acute relief, walk-in care',
  },
  {
    pattern: 'Planned, higher-value',
    examples: '"dental implants Bangalore", "braces near me"',
    intent: 'Researching credentials, reviews & comparisons',
    fit: 'Implants, aligners, crowns & specialist procedures',
  },
  {
    pattern: 'Cosmetic & aesthetic',
    examples: '"teeth whitening", "smile makeover"',
    intent: 'Comparing clinics on trust & patient stories',
    fit: 'Cosmetic dentistry, veneers, digital smile design',
  },
  {
    pattern: 'Family & kids',
    examples: '"kids specialist near me", "family clinic"',
    intent: 'Long-term household clinic selection',
    fit: 'Preventive care, pediatric & family packages',
  },
];

export const DEFAULT_PRIME_STEPS = [
  { step: '1. Review', detail: 'Audit current Practo Prime listing, doctor profiles, call routing and booking calendar.' },
  { step: '2. Migrate', detail: 'Upgrade listing to Prime AI so every patient call is answered instantly with zero missed leads.' },
  { step: '3. Go live', detail: 'Activate 24x7 AI/human call booking while keeping real-time calendar slots synchronized.' },
];

export const DEFAULT_BENEFITS = [
  { benefit: 'Premium Spotlight format', detail: 'Adds video carousel, highlighted facilities and key services above organic listings.' },
  { benefit: 'Fixed reserved position', detail: 'Locked exclusivity for the entire contract term with zero monthly rebidding uncertainty.' },
  { benefit: 'Wide catchment reach', detail: 'Covers 12–18 high-intent surrounding localities under one unified placement.' },
  { benefit: 'Direct Call & Book CTAs', detail: 'High-intent Practo patients call or book straight from the Spotlight banner.' },
  { benefit: 'Transparent performance tracking', detail: 'Instant SMS/dashboard call alerts, impressions, clicks & weekly activity digests.' },
];

export function buildPresetProposal(templateKey = 'data_partnership') {
  const base = {
    templateKey,
    themeId: templateKey === 'combo_multi_branch' ? 'violet' : 'indigo',
    tagLabel: 'PARTNERSHIP PROPOSAL',
    proposalTitle: 'HSR Layout First-Position Slot for Kosmix Dental',
    subtitle: 'Traffic data, slot availability, coverage area, pricing and Practo + Google AI Max story.',
    dateLabel: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
    clinicName: 'Kosmix Dental',
    clinicAddress: 'HSR Layout, Bengaluru',
    doctorName: 'Dr. Clinic Director',
    speciality: 'General Dentistry',
    city: 'Bangalore',
    zone: 'HSR Layout',
    position: '1st Position',
    durationMonths: 3,
    slotsOpenLabel: '1 of 5 Spotlight slots open',
    standardRateInclGst: 238100,
    offerRateInclGst: 90720,
    gstRate: 18,
    advanceReceived: 0,
    clickSharePct: 33,
    zone2Enabled: false,
    zone2Name: 'Indiranagar',
    zone2Branch: 'Murugeshpalya Branch',
    zone2LocalitiesCount: 18,
    zone2Position: '6th Position',
    zone2SlotsOpen: '1 of 5 slots open',
    zone2Localities: 'Indiranagar, Old Airport Road, HAL 2nd Stage, HAL 3rd Stage, CV Raman Nagar, Domlur, Murugeshpalya, New Thippasandra',
    currentSlotSummary: {
      zone: 'Marathahalli (Current)',
      role: 'Core visibility for Varthur, Gunjur & east belt',
      competition: '1 ad running, 2 open, 1 reserved',
      purpose: 'Defend home catchment',
    },
    proposedSlotSummary: {
      zone: 'HSR Layout (Proposed)',
      role: 'Extra reach across HSR, Sarjapur Road & Bellandur',
      competition: '2 ads running, 1 open, 2 reserved',
      purpose: 'Add new high-value patients & brand dominance',
    },
    repName: 'Madan Kumar M',
    repOrg: 'Practo | Bangalore',
    repPhone: '+91 90367 35419',
    repEmail: 'madan.m@practo.com',
    whyMatters:
      'Local healthcare search is driven by proximity and intent. Securing the exclusive first-position Spotlight places your clinic directly in front of high-intent patients across 12+ catchment localities on Practo app and web.',
    qaEligibilityNote:
      'Spotlight slots are held by management strictly for clinics passing QA across location potential, ambiance, hospitality, and waiting-area capacity.',
    urgencyBanner: 'Limited inventory: remaining Spotlight slots are allocated on a first-confirmed basis.',
    closingNote:
      'Confirm your selected zone and contract duration to lock the preferential closing offer rate and initiate onboarding immediately.',
    terms: [
      'Pricing shown includes 18% GST and reflects special commercial partner savings.',
      'Spotlight slot is reserved exclusively for the clinic for the full contracted duration.',
      'Onboarding includes listing review, calendar sync, and live campaign call tracking.',
    ],
    nextSteps: [
      'Confirm target zone(s) and contract term to lock the closing offer.',
      'Reserve open Spotlight inventory immediately before competitor lock-in.',
      'Complete Prime / Prime AI onboarding, virtual number routing & profile review.',
      'Launch campaign and review impressions, clicks, and walk-in conversion at week 4.',
    ],
    reports: DEFAULT_TRAFFIC_REPORTS.map((r) => ({ ...r })),
    localities: [...DEFAULT_LOCALITIES],
    geoFit: DEFAULT_GEO_FIT.map((g) => ({ ...g })),
    ticketTiers: DEFAULT_TICKET_TIERS.map((t) => ({ ...t })),
    competitors: DEFAULT_COMPETITORS.map((c) => ({ ...c })),
    intentRows: DEFAULT_INTENT_ROWS.map((row) => ({ ...row })),
    primeSteps: DEFAULT_PRIME_STEPS.map((s) => ({ ...s })),
    benefits: DEFAULT_BENEFITS.map((b) => ({ ...b })),
    sections: {
      headerKpis: true,
      trafficCharts: true,
      slotStructureQa: true,
      catchmentDiagram: true,
      searchIntentMatrix: false,
      pricingChart: true,
      paymentStatus: false,
      breakEvenRoi: false,
      competitorPool: false,
      primeMigration: false,
      googleAiMax: true,
      benefitsAndNextSteps: true,
    },
  };

  if (templateKey === 'spotlight_reservation') {
    return {
      ...base,
      tagLabel: 'PRACTO REACH SPOTLIGHT MARKETING PROPOSAL',
      proposalTitle: 'Marathahalli 6th-Position Spotlight Reservation',
      subtitle: 'Reserved slot allocation, investment summary, payment status, 15 localities covered & Prime to Prime AI migration.',
      clinicName: 'Premier Dental & Implant Clinic',
      clinicAddress: 'Marathahalli, Bengaluru',
      zone: 'Marathahalli',
      position: '6th Position',
      durationMonths: 6,
      standardRateInclGst: 166800,
      offerRateInclGst: 71280,
      advanceReceived: 5000,
      localities: [
        'A Narayanpura', 'B Narayanapura', 'Balagere', 'Basavanagara', 'Bhoganahalli',
        'Carmelaram', 'Devarabesanhalli', 'Gunjur', 'Marathahalli', 'Munnekollal',
        'Outer Ring Road', 'Panathur', 'Varthur', 'Vignan Nagar', 'Yemalur',
      ],
      sections: {
        ...base.sections,
        headerKpis: false,
        trafficCharts: false,
        slotStructureQa: false,
        catchmentDiagram: true,
        pricingChart: false,
        paymentStatus: true,
        primeMigration: true,
        googleAiMax: false,
        benefitsAndNextSteps: true,
      },
    };
  }

  if (templateKey === 'multi_slot_roi') {
    return {
      ...base,
      tagLabel: 'EXPANSION & ROI PARTNERSHIP PROPOSAL',
      proposalTitle: 'HSR Layout Slot: Additional Visibility & Break-Even Plan',
      subtitle: 'Incremental patient catchment, side-by-side slot comparison, CPC economics, break-even matrix & competitor pool.',
      clinicName: 'BlueNile Dental',
      clinicAddress: 'Varthur Road, Gunjur, Bengaluru',
      zone: 'HSR Layout',
      position: '1st Position',
      durationMonths: 3,
      standardRateInclGst: 238100,
      offerRateInclGst: 90720,
      sections: {
        ...base.sections,
        headerKpis: true,
        trafficCharts: true,
        slotStructureQa: false,
        catchmentDiagram: true,
        pricingChart: true,
        paymentStatus: false,
        breakEvenRoi: true,
        competitorPool: true,
        googleAiMax: true,
        benefitsAndNextSteps: true,
      },
    };
  }

  if (templateKey === 'combo_multi_branch') {
    return {
      ...base,
      tagLabel: 'MULTI-BRANCH SPOTLIGHT PARTNERSHIP',
      proposalTitle: 'Spotlight Visibility for Emerald Dental (2-Zone Combo)',
      subtitle: 'Dual-branch catchment coverage across Indiranagar and HSR Layout with Practo Prime AI & closing combo discount.',
      clinicName: 'Emerald Dental',
      clinicAddress: 'Murugeshpalya & HSR Layout, Bengaluru',
      zone: 'HSR Layout',
      position: '6th Position',
      durationMonths: 3,
      standardRateInclGst: 235000,
      offerRateInclGst: 92340,
      zone2Enabled: true,
      sections: {
        ...base.sections,
        headerKpis: true,
        trafficCharts: false,
        slotStructureQa: true,
        catchmentDiagram: true,
        searchIntentMatrix: true,
        pricingChart: true,
        paymentStatus: false,
        primeMigration: true,
        googleAiMax: true,
        benefitsAndNextSteps: true,
      },
    };
  }

  return base;
}

export function computeProposalEconomics(doc) {
  const gstPct = Number(doc.gstRate) || 18;
  const gstDiv = 1 + gstPct / 100;
  const duration = Math.max(1, Number(doc.durationMonths) || 3);

  const stdIncl = Math.max(0, Number(doc.standardRateInclGst) || 0);
  const offIncl = Math.max(0, Number(doc.offerRateInclGst) || 0);
  const advance = Math.max(0, Number(doc.advanceReceived) || 0);

  const stdExcl = Math.round(stdIncl / gstDiv);
  const stdGst = Math.round(stdIncl - stdExcl);
  const offExcl = Math.round(offIncl / gstDiv);
  const offGst = Math.round(offIncl - offExcl);

  const savingIncl = Math.max(0, stdIncl - offIncl);
  const savingExcl = Math.max(0, stdExcl - offExcl);
  const savingGst = Math.max(0, stdGst - offGst);
  const savingPct = stdIncl > 0 ? Math.round((savingIncl / stdIncl) * 100) : 0;

  const monthlyStd = Math.round(stdIncl / duration);
  const monthlyOffer = Math.round(offIncl / duration);
  const balancePending = Math.max(0, offIncl - advance);

  const reports = (doc.reports || []).map((r) => {
    const imp = Math.max(0, Number(r.impressions) || 0);
    const clk = Math.max(0, Number(r.clicks) || 0);
    const ctr = imp > 0 ? (clk / imp) * 100 : 0;
    return { ...r, impressions: imp, clicks: clk, ctr };
  });

  const totalImpressions = reports.reduce((s, r) => s + r.impressions, 0);
  const totalClicks = reports.reduce((s, r) => s + r.clicks, 0);
  const blendedCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
  const bestCtr = reports.reduce((m, r) => Math.max(m, r.ctr), 0);

  const sharePct = Math.max(5, Math.min(100, Number(doc.clickSharePct) || 33));
  const estClicks = Math.max(1, Math.round(totalClicks * (sharePct / 100)));
  const estCpc = offIncl > 0 ? Math.round(offIncl / estClicks) : 0;
  const fullShareCpc = totalClicks > 0 && offIncl > 0 ? Math.round(offIncl / totalClicks) : 0;

  const breakEvenRows = (doc.ticketTiers || []).map((t) => {
    const ticket = Math.max(100, Number(t.avgTicket) || 1500);
    const needed = Math.ceil(offIncl / ticket);
    const convPct = estClicks > 0 ? ((needed / estClicks) * 100).toFixed(1) : '0.0';
    return { ...t, needed, convPct };
  });

  return {
    duration,
    gstPct,
    stdIncl,
    stdExcl,
    stdGst,
    offIncl,
    offExcl,
    offGst,
    savingIncl,
    savingExcl,
    savingGst,
    savingPct,
    monthlyStd,
    monthlyOffer,
    advance,
    balancePending,
    reports,
    totalImpressions,
    totalClicks,
    blendedCtr,
    bestCtr,
    sharePct,
    estClicks,
    estCpc,
    fullShareCpc,
    breakEvenRows,
  };
}

export function fmtInr(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}
