import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from '../api/client.js';
import PractoLogo from '../components/PractoLogo.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';
import ShaderHeroCanvas from '../components/ShaderHeroCanvas.jsx';
import Tilt3DCard from '../components/Tilt3DCard.jsx';
import {
  ImpressionsClicksChart,
  CtrBenchmarkChart,
  PricingComparisonChart,
  CatchmentRadialDiagram,
} from '../components/ProposalCharts.jsx';
import {
  PROPOSAL_THEMES,
  TEMPLATE_CARDS,
  buildPresetProposal,
  computeProposalEconomics,
  fmtInr,
} from '../constants/customProposalPresets.js';

const SECTION_TOGGLES = [
  { key: 'headerKpis', label: '4-Metric Executive KPI Strip' },
  { key: 'trafficCharts', label: 'Impressions / Clicks & CTR Charts' },
  { key: 'slotStructureQa', label: 'Slot Structure & Management QA Rationale' },
  { key: 'catchmentDiagram', label: 'Catchment Grid + Radial Hub Diagram' },
  { key: 'searchIntentMatrix', label: 'Patient Search Intent Matrix' },
  { key: 'pricingChart', label: 'Pricing Comparison Bar Chart + GST Table' },
  { key: 'paymentStatus', label: 'Advance Payment & Pending Balance Table' },
  { key: 'breakEvenRoi', label: 'Estimated CPC & Break-Even ROI Calculator' },
  { key: 'competitorPool', label: 'Competitor Slot Pool & Nearby Chains' },
  { key: 'primeMigration', label: 'Prime to Prime AI Migration & Features' },
  { key: 'googleAiMax', label: 'Practo + Google AI Max Proof Module' },
  { key: 'benefitsAndNextSteps', label: 'Clinic Benefits, Terms, Next Steps & Contact' },
];

export default function CustomProposalStudioPage({ onOpenAssistant, incomingSlot, onConsumeSlot }) {
  const [doc, setDoc] = useState(() => buildPresetProposal('data_partnership'));
  const [editingId, setEditingId] = useState(null);
  const [editorTab, setEditorTab] = useState('client'); // 'client' | 'pricing' | 'sections' | 'data' | 'saved'
  const [darkStudio, setDarkStudio] = useState(false);
  const [view3D, setView3D] = useState(true);
  const [previewScale, setPreviewScale] = useState(0.92);

  // Saved & lookup states
  const [savedList, setSavedList] = useState([]);
  const [leads, setLeads] = useState([]);
  const [invCities, setInvCities] = useState([]);
  const [invZones, setInvZones] = useState([]);
  const [invSpecs, setInvSpecs] = useState([]);
  const [invCityPick, setInvCityPick] = useState('Bangalore');
  const [invZonePick, setInvZonePick] = useState('');
  const [invSpecPick, setInvSpecPick] = useState('');

  // Async action states
  const [saving, setSaving] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [figmaModalOpen, setFigmaModalOpen] = useState(false);
  const [notice, setNotice] = useState(null);

  const previewRef = useRef(null);
  const theme = PROPOSAL_THEMES[doc.themeId] || PROPOSAL_THEMES.indigo;
  const econ = useMemo(() => computeProposalEconomics(doc), [doc]);

  useEffect(() => {
    api.listCustomProposals().then((rows) => setSavedList(rows || [])).catch(() => {});
    api.getLeads({ limit: 50 }).then((r) => setLeads(r?.leads || [])).catch(() => {});
    api.getInventoryCities().then((c) => setInvCities(c || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!incomingSlot) return;
    const dur = Number(doc.durationMonths) || 3;
    const spec = incomingSlot.speciality || incomingSlot.keyword || 'General Dentistry';
    const zoneName = incomingSlot.zone || doc.zone;
    const cityName = incomingSlot.city || doc.city;
    const posNum = String(incomingSlot.position || '1').replace(/\D/g, '') || '1';
    const posLabel = posNum === '1' ? '1st Position' : `${posNum}th Position`;
    const monthly = dur >= 12 ? (incomingSlot.price12M || incomingSlot.price6M || incomingSlot.price3M) : dur >= 6 ? (incomingSlot.price6M || incomingSlot.price3M) : incomingSlot.price3M;
    const offerIncl = monthly ? Math.round(Number(monthly) * dur * 1.18) : doc.offerRateInclGst;
    const stdIncl = monthly ? Math.round(offerIncl * 1.85) : doc.standardRateInclGst;

    setDoc((prev) => ({
      ...prev,
      city: cityName,
      zone: zoneName,
      speciality: spec,
      position: posLabel,
      clinicName: incomingSlot.practiceName || prev.clinicName,
      proposalTitle: `${zoneName} ${posLabel} Spotlight for ${incomingSlot.practiceName || spec}`,
      slotsOpenLabel: incomingSlot.availableSlots != null
        ? `${incomingSlot.availableSlots} of ${incomingSlot.totalSlots || 1} Spotlight slots open`
        : prev.slotsOpenLabel,
      offerRateInclGst: offerIncl,
      standardRateInclGst: stdIncl,
    }));
    showNotice('success', `Pre-filled Custom Proposal from Reach slot: ${zoneName} (${spec}) Pos #${posNum}.`);
    onConsumeSlot?.();
  }, [incomingSlot]); // eslint-disable-line

  useEffect(() => {
    if (!invCityPick) { setInvZones([]); return; }
    api.getInventoryZones(invCityPick).then((z) => {
      setInvZones(z || []);
      setInvZonePick('');
      setInvSpecs([]);
      setInvSpecPick('');
    }).catch(() => {});
  }, [invCityPick]);

  useEffect(() => {
    if (!invCityPick || !invZonePick) { setInvSpecs([]); return; }
    api.getInventorySpecialities(invCityPick, invZonePick).then((s) => {
      setInvSpecs(s || []);
      setInvSpecPick('');
    }).catch(() => {});
  }, [invCityPick, invZonePick]);

  function showNotice(type, text) {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  }

  function applyTemplate(key) {
    const preset = buildPresetProposal(key);
    setDoc((prev) => ({
      ...preset,
      repName: prev.repName || preset.repName,
      repOrg: prev.repOrg || preset.repOrg,
      repPhone: prev.repPhone || preset.repPhone,
      repEmail: prev.repEmail || preset.repEmail,
    }));
    showNotice('success', `Loaded "${TEMPLATE_CARDS.find((t) => t.key === key)?.title}" template.`);
  }

  function importFromLead(leadId) {
    const lead = leads.find((l) => String(l.id) === String(leadId));
    if (!lead) return;
    setDoc((prev) => ({
      ...prev,
      clinicName: lead.clinic_name || lead.company || lead.name || prev.clinicName,
      doctorName: lead.name || prev.doctorName,
      clinicAddress: [lead.locality, lead.city].filter(Boolean).join(', ') || prev.clinicAddress,
      city: lead.city || prev.city,
      zone: lead.locality || prev.zone,
      speciality: lead.speciality || prev.speciality,
      proposalTitle: `${lead.locality || lead.city || 'Spotlight'} ${prev.position} for ${lead.clinic_name || lead.company || lead.name}`,
    }));
    showNotice('success', `Imported CRM profile for ${lead.clinic_name || lead.name}.`);
  }

  async function pullReachInventoryPricing() {
    if (!invCityPick || !invZonePick) {
      showNotice('error', 'Select City and Zone first to pull live Reach pricing.');
      return;
    }
    try {
      const slots = await api.searchInventory({
        city: invCityPick,
        zone: invZonePick,
        speciality: invSpecPick || undefined,
        limit: 10,
      });
      if (!slots || !slots.length) {
        showNotice('error', 'No Reach slots matched that filter.');
        return;
      }
      const picked = slots[0];
      const dur = Number(doc.durationMonths) || 3;
      const monthly = dur >= 12 ? picked.price12M : dur >= 6 ? picked.price6M : picked.price3M;
      const offerIncl = Math.round(monthly * dur * 1.18);
      const stdIncl = Math.round(offerIncl * 1.85);
      setDoc((prev) => ({
        ...prev,
        city: picked.city,
        zone: picked.zone,
        speciality: picked.speciality,
        position: picked.position === '1' ? '1st Position' : `${picked.position}th Position`,
        slotsOpenLabel: `${picked.availableSlots} of ${picked.totalSlots} Spotlight slots open`,
        standardRateInclGst: stdIncl,
        offerRateInclGst: offerIncl,
      }));
      showNotice('success', `Loaded live Reach pricing: ${picked.zone} (${picked.speciality}) Pos #${picked.position} -> ${fmtInr(offerIncl)} incl. GST`);
    } catch (err) {
      showNotice('error', err.message || 'Inventory pull failed');
    }
  }

  async function runAiTailor() {
    setAiDrafting(true);
    try {
      const res = await api.aiDraftCustomProposal({
        clinicName: doc.clinicName,
        doctorName: doc.doctorName,
        city: doc.city,
        zone: doc.zone,
        speciality: doc.speciality,
        position: doc.position,
        durationMonths: doc.durationMonths,
        offerRateInclGst: doc.offerRateInclGst,
      });
      const d = res?.draft || {};
      setDoc((prev) => ({
        ...prev,
        proposalTitle: d.headline || prev.proposalTitle,
        subtitle: d.subheadline || prev.subtitle,
        whyMatters: d.whyMatters || prev.whyMatters,
        qaEligibilityNote: d.qaEligibilityNote || prev.qaEligibilityNote,
        urgencyBanner: d.urgencyBanner || prev.urgencyBanner,
        closingNote: d.closingNote || prev.closingNote,
        nextSteps: Array.isArray(d.suggestedNextSteps) && d.suggestedNextSteps.length ? d.suggestedNextSteps : prev.nextSteps,
      }));
      showNotice('success', 'NVIDIA Nemotron 3 Ultra tailored all proposal copy for this clinic & zone.');
    } catch (err) {
      showNotice('error', err.message || 'AI draft failed');
    } finally {
      setAiDrafting(false);
    }
  }

  async function saveProposal(asNew = false) {
    setSaving(true);
    try {
      const body = {
        title: doc.proposalTitle,
        templateKey: doc.templateKey,
        clinicName: doc.clinicName,
        doctorName: doc.doctorName,
        city: doc.city,
        speciality: doc.speciality,
        offerTotal: econ.offIncl,
        payload: doc,
      };
      if (editingId && !asNew) {
        await api.updateCustomProposal(editingId, body);
        showNotice('success', 'Updated saved proposal in Custom Library.');
      } else {
        const created = await api.createCustomProposal(body);
        setEditingId(created.id);
        showNotice('success', 'Saved proposal to Custom Library.');
      }
      const list = await api.listCustomProposals();
      setSavedList(list || []);
    } catch (err) {
      showNotice('error', err.message || 'Failed to save proposal');
    } finally {
      setSaving(false);
    }
  }

  async function deleteSaved(id) {
    try {
      await api.deleteCustomProposal(id);
      setSavedList((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) setEditingId(null);
      showNotice('success', 'Deleted saved proposal.');
    } catch (err) {
      showNotice('error', err.message || 'Delete failed');
    }
  }

  async function exportPdf() {
    if (!previewRef.current) return;
    setExportingPdf(true);
    try {
      const safeName = (doc.clinicName || 'Practo_Proposal').replace(/[^a-zA-Z0-9_-]+/g, '_');
      if (typeof window !== 'undefined' && window.html2pdf) {
        await window.html2pdf()
          .set({
            margin: 8,
            filename: `${safeName}_${doc.zone.replace(/\s+/g, '_')}.pdf`,
            image: { type: 'jpeg', quality: 0.96 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          })
          .from(previewRef.current)
          .save();
        showNotice('success', 'Multi-page PDF exported cleanly.');
      } else {
        window.print();
      }
    } catch (err) {
      showNotice('error', err.message || 'PDF export failed');
    } finally {
      setExportingPdf(false);
    }
  }

  function shareWhatsApp() {
    const text = `*${doc.proposalTitle}*\n\nPrepared for: ${doc.clinicName} (${doc.doctorName})\nZone: ${doc.zone}, ${doc.city} | ${doc.position}\nDuration: ${econ.duration} Months\n\n*Standard Rate:* ${fmtInr(econ.stdIncl)} (incl. GST)\n*Offer Rate:* *${fmtInr(econ.offIncl)}* (Save ${fmtInr(econ.savingIncl)} / ${econ.savingPct}%)\n\n${doc.urgencyBanner}\n\nPrepared by ${doc.repName} (${doc.repPhone})`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  const localityColumns = useMemo(() => {
    const list = doc.localities || [];
    const cols = [[], [], []];
    list.forEach((loc, i) => cols[i % 3].push(loc));
    return cols;
  }, [doc.localities]);

  const shellSurface = darkStudio ? '#09090b' : '#ffffff';
  const shellCard = darkStudio ? '#0c0c0f' : '#ffffff';
  const shellBorder = darkStudio ? '#1e1e24' : '#e4e4e7';
  const shellText = darkStudio ? '#fafafa' : '#09090b';
  const shellMuted = darkStudio ? '#a1a1aa' : '#71717a';

  return (
    <div
      className="fade-in studio-dm"
      style={{
        background: darkStudio ? '#09090b' : undefined,
        color: darkStudio ? '#fafafa' : undefined,
        borderRadius: 16,
        padding: darkStudio ? 16 : 0,
        transition: 'background 0.25s ease',
      }}
    >
      {/* ── Procedural Shader Hero Header (figma-shaders + building-data-apps) ─ */}
      <div
        className="no-print motion-enter"
        style={{
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          marginBottom: 18,
          border: '1px solid rgba(255,255,255,0.14)',
          boxShadow: '0 18px 40px -18px rgba(15, 23, 42, 0.45)',
        }}
      >
        <ShaderHeroCanvas primaryColor={theme.primary} accentColor={theme.accent} />
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            padding: '22px 26px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            color: '#FFFFFF',
            background: 'linear-gradient(90deg, rgba(15,23,42,0.58) 0%, rgba(15,23,42,0.28) 100%)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.28)',
                  backdropFilter: 'blur(8px)',
                  padding: '3px 10px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                }}
              >
                COMMERCIAL & INVENTORY · PDF DECK STUDIO
              </span>
              <span style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 600 }}>
                3D Depth + Procedural Shader + Live Reach Data
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>
              Custom Proposal Studio
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: '#E2E8F0', maxWidth: 680 }}>
              Build PDF-grade Practo Reach & Prime AI decks with traffic benchmark charts, radial catchment maps, break-even ROI math, and instant A4 export.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 relative z-30">
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.28)' }}
              onClick={() => setDarkStudio((d) => !d)}
            >
              {darkStudio ? '☀️ Zinc Light Studio' : '🌙 Zinc Dark Studio'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.28)' }}
              onClick={() => setView3D((v) => !v)}
            >
              {view3D ? '🧊 3D Perspective: ON' : '📄 Flat Deck Mode'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.28)' }}
              onClick={() => setFigmaModalOpen(true)}
            >
              🎨 Figma Spec JSON
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#10B981', color: '#fff', border: 'none', fontWeight: 700 }}
              onClick={runAiTailor}
              disabled={aiDrafting}
            >
              {aiDrafting ? '✨ Tailoring with Nemotron...' : '✨ AI Tailor Deck'}
            </button>
          </div>
        </div>
      </div>

      {/* Inline AI Banner */}
      <div className="no-print">
        <AiPageBanner
          activePage="custom-proposals"
          pageLabel="Custom Proposal Studio"
          contextData={{
            template: doc.templateKey,
            clinic: doc.clinicName,
            zone: doc.zone,
            speciality: doc.speciality,
            offerRateInclGst: econ.offIncl,
            savingPct: econ.savingPct,
            blendedCtr: econ.blendedCtr.toFixed(2),
          }}
          onOpenAssistant={onOpenAssistant}
        />
      </div>

      {notice && (
        <div className={`alert no-print ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {notice.text}
        </div>
      )}

      {/* ── Interactive 3D Template Selector Strip (figma-3d-transforms) ────── */}
      <div className="grid-4 mb-5 no-print" style={{ gap: 14 }}>
        {TEMPLATE_CARDS.map((tpl, idx) => {
          const isSelected = doc.templateKey === tpl.key;
          return (
            <Tilt3DCard key={tpl.key} maxTilt={7} onClick={() => applyTemplate(tpl.key)}>
              <div
                className="motion-enter"
                style={{
                  animationDelay: `${idx * 45}ms`,
                  cursor: 'pointer',
                  padding: 16,
                  borderRadius: 12,
                  height: '100%',
                  background: isSelected ? theme.softBg : shellCard,
                  border: `1.5px solid ${isSelected ? theme.accent : shellBorder}`,
                  color: isSelected ? '#0f172a' : shellText,
                }}
              >
                <div className="flex justify-between items-center mb-2">
                  <span
                    className="badge"
                    style={{
                      background: isSelected ? theme.primary : '#E4E4E7',
                      color: isSelected ? '#FFFFFF' : '#27272A',
                      fontWeight: 700,
                      fontSize: 10.5,
                    }}
                  >
                    {tpl.badge}
                  </span>
                  {isSelected && <span style={{ fontSize: 11, fontWeight: 800, color: theme.accent }}>● ACTIVE</span>}
                </div>
                <div className="card-3d-layer">
                  <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 4 }}>{tpl.title}</div>
                  <div style={{ fontSize: 11.5, color: isSelected ? '#334155' : shellMuted, lineHeight: 1.45 }}>
                    {tpl.desc}
                  </div>
                </div>
              </div>
            </Tilt3DCard>
          );
        })}
      </div>

      {/* ── Main Split Workspace: Left Customizer | Right Multi-Page Preview ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(330px, 410px) 1fr',
          gap: 20,
          alignItems: 'start',
        }}
      >
        {/* LEFT BUILDER PANEL */}
        <div
          className="no-print"
          style={{
            background: shellCard,
            border: `1px solid ${shellBorder}`,
            borderRadius: 14,
            padding: 18,
            position: 'sticky',
            top: 16,
            zIndex: 20,
            maxHeight: 'calc(100vh - 36px)',
            overflowY: 'auto',
          }}
        >
          {/* Sub-Tabs */}
          <div className="flex flex-wrap gap-1.5 mb-4 pb-3" style={{ borderBottom: `1px solid ${shellBorder}` }}>
            {[
              { id: 'client', label: '1. Client & Theme' },
              { id: 'pricing', label: '2. Slots & Pricing' },
              { id: 'sections', label: '3. Sections (12)' },
              { id: 'data', label: '4. Data & Tables' },
              { id: 'saved', label: `5. Saved (${savedList.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEditorTab(t.id)}
                className={`btn btn-sm ${editorTab === t.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: 11.5, padding: '5px 9px' }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {editorTab === 'client' && (
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>
                  QUICK-IMPORT FROM CRM LEAD
                </label>
                <select className="input relative z-30" defaultValue="" onChange={(e) => importFromLead(e.target.value)}>
                  <option value="">-- Choose a CRM Clinic / Doctor --</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.clinic_name || l.company || l.name} ({l.city || 'India'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>COLOR THEME</label>
                <div className="grid-2" style={{ gap: 6 }}>
                  {Object.values(PROPOSAL_THEMES).map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setDoc((p) => ({ ...p, themeId: th.id }))}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 8,
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: doc.themeId === th.id ? th.softBg : shellSurface,
                        border: `1.5px solid ${doc.themeId === th.id ? th.accent : shellBorder}`,
                        color: doc.themeId === th.id ? '#09090b' : shellText,
                      }}
                    >
                      <span style={{ width: 12, height: 12, borderRadius: 4, background: th.primary, display: 'inline-block' }} />
                      {th.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>PROPOSAL HEADLINE</label>
                <input className="input" value={doc.proposalTitle} onChange={(e) => setDoc({ ...doc, proposalTitle: e.target.value })} />
              </div>
              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>SUBTITLE / TAGLINE</label>
                <textarea className="input" rows={2} value={doc.subtitle} onChange={(e) => setDoc({ ...doc, subtitle: e.target.value })} />
              </div>
              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>CLINIC NAME</label>
                  <input className="input" value={doc.clinicName} onChange={(e) => setDoc({ ...doc, clinicName: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>PREPARED FOR</label>
                  <input className="input" value={doc.doctorName} onChange={(e) => setDoc({ ...doc, doctorName: e.target.value })} />
                </div>
              </div>
              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>ADDRESS / BRANCH</label>
                  <input className="input" value={doc.clinicAddress} onChange={(e) => setDoc({ ...doc, clinicAddress: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>SPECIALITY</label>
                  <input className="input" value={doc.speciality} onChange={(e) => setDoc({ ...doc, speciality: e.target.value })} />
                </div>
              </div>
              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>REP NAME</label>
                  <input className="input" value={doc.repName} onChange={(e) => setDoc({ ...doc, repName: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>REP PHONE</label>
                  <input className="input" value={doc.repPhone} onChange={(e) => setDoc({ ...doc, repPhone: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>REP EMAIL</label>
                <input className="input" value={doc.repEmail} onChange={(e) => setDoc({ ...doc, repEmail: e.target.value })} />
              </div>
            </div>
          )}

          {editorTab === 'pricing' && (
            <div className="flex flex-col gap-3">
              {/* Live Reach Inventory Pull */}
              <div style={{ padding: 12, borderRadius: 10, background: theme.softBg, border: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: theme.primary, marginBottom: 8 }}>
                  PULL LIVE REACH SLOT PRICING (INCLUDES CITY INVENTORY)
                </div>
                <div className="grid-2" style={{ gap: 6, marginBottom: 6 }}>
                  <select className="input relative z-30" value={invCityPick} onChange={(e) => setInvCityPick(e.target.value)}>
                    <option value="">City</option>
                    {invCities.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select className="input relative z-30" value={invZonePick} onChange={(e) => setInvZonePick(e.target.value)} disabled={!invZones.length}>
                    <option value="">Select Zone ({invZones.length})</option>
                    {invZones.map((z) => (
                      <option key={z} value={z}>{z.toLowerCase().endsWith('-cityinventory') ? `🌐 ${z}` : z}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <select className="input relative z-30" value={invSpecPick} onChange={(e) => setInvSpecPick(e.target.value)} disabled={!invSpecs.length}>
                    <option value="">All Specialities</option>
                    {invSpecs.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button type="button" className="btn btn-primary btn-sm" onClick={pullReachInventoryPricing}>
                    Apply
                  </button>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>CITY</label>
                  <input className="input" value={doc.city} onChange={(e) => setDoc({ ...doc, city: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>SPOTLIGHT ZONE</label>
                  <input className="input" value={doc.zone} onChange={(e) => setDoc({ ...doc, zone: e.target.value })} />
                </div>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>POSITION</label>
                  <select className="input" value={doc.position} onChange={(e) => setDoc({ ...doc, position: e.target.value })}>
                    <option value="1st Position">1st Position (Top Spotlight)</option>
                    <option value="6th Position">6th Position (Mid Spotlight)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>TERM (MONTHS)</label>
                  <select className="input" value={doc.durationMonths} onChange={(e) => setDoc({ ...doc, durationMonths: Number(e.target.value) })}>
                    <option value={3}>3 Months</option>
                    <option value={6}>6 Months</option>
                    <option value={12}>12 Months</option>
                  </select>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>STANDARD RATE (INCL. GST ₹)</label>
                  <input type="number" className="input font-mono-data" value={doc.standardRateInclGst} onChange={(e) => setDoc({ ...doc, standardRateInclGst: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>OFFER RATE (INCL. GST ₹)</label>
                  <input type="number" className="input font-mono-data" value={doc.offerRateInclGst} onChange={(e) => setDoc({ ...doc, offerRateInclGst: Number(e.target.value) })} />
                </div>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>ADVANCE RECEIVED (₹)</label>
                  <input type="number" className="input font-mono-data" value={doc.advanceReceived} onChange={(e) => setDoc({ ...doc, advanceReceived: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>ASSUMED CLICK SHARE (%)</label>
                  <input type="number" min={5} max={100} className="input font-mono-data" value={doc.clickSharePct} onChange={(e) => setDoc({ ...doc, clickSharePct: Number(e.target.value) })} />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold mt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(doc.zone2Enabled)}
                  onChange={(e) => setDoc({ ...doc, zone2Enabled: e.target.checked })}
                />
                Include Zone 2 Multi-Branch Combo Section
              </label>

              {doc.zone2Enabled && (
                <div className="grid-2" style={{ gap: 8, padding: 10, borderRadius: 8, border: `1px dashed ${shellBorder}` }}>
                  <input className="input" placeholder="Zone 2 Name" value={doc.zone2Name} onChange={(e) => setDoc({ ...doc, zone2Name: e.target.value })} />
                  <input className="input" placeholder="Branch Label" value={doc.zone2Branch} onChange={(e) => setDoc({ ...doc, zone2Branch: e.target.value })} />
                  <input className="input" placeholder="Slot Open Badge" value={doc.zone2SlotsOpen} onChange={(e) => setDoc({ ...doc, zone2SlotsOpen: e.target.value })} />
                  <input className="input" placeholder="Zone 2 Position" value={doc.zone2Position} onChange={(e) => setDoc({ ...doc, zone2Position: e.target.value })} />
                </div>
              )}

              <div style={{ padding: 10, borderRadius: 8, background: '#ECFDF5', color: '#065F46', fontSize: 12, fontWeight: 700 }}>
                Savings: {fmtInr(econ.savingIncl)} ({econ.savingPct}% off) · Monthly: {fmtInr(econ.monthlyOffer)} · Balance: {fmtInr(econ.balancePending)}
              </div>
            </div>
          )}

          {editorTab === 'sections' && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-bold mb-1" style={{ color: shellMuted }}>
                TOGGLE PDF SECTIONS & MODULES
              </div>
              {SECTION_TOGGLES.map((s) => (
                <label
                  key={s.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: doc.sections[s.key] ? theme.softBg : shellSurface,
                    border: `1px solid ${doc.sections[s.key] ? theme.border : shellBorder}`,
                    color: doc.sections[s.key] ? '#09090b' : shellText,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span>{s.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(doc.sections[s.key])}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        sections: { ...prev.sections, [s.key]: e.target.checked },
                      }))
                    }
                  />
                </label>
              ))}
            </div>
          )}

          {editorTab === 'data' && (
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>
                  LOCALITIES COVERED (COMMA-SEPARATED)
                </label>
                <textarea
                  className="input"
                  rows={3}
                  value={(doc.localities || []).join(', ')}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      localities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                />
              </div>

              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>
                  5 TRAFFIC BENCHMARK ROWS (IMPRESSIONS / CLICKS)
                </label>
                {(doc.reports || []).map((r, i) => (
                  <div key={i} className="flex gap-1.5 mb-1.5 items-center">
                    <input
                      className="input"
                      style={{ flex: 1.2, padding: '5px 8px', fontSize: 12 }}
                      value={r.label}
                      onChange={(e) => {
                        const next = [...doc.reports];
                        next[i] = { ...next[i], label: e.target.value };
                        setDoc({ ...doc, reports: next });
                      }}
                    />
                    <input
                      type="number"
                      className="input font-mono-data"
                      style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                      value={r.impressions}
                      onChange={(e) => {
                        const next = [...doc.reports];
                        next[i] = { ...next[i], impressions: Number(e.target.value) };
                        setDoc({ ...doc, reports: next });
                      }}
                    />
                    <input
                      type="number"
                      className="input font-mono-data"
                      style={{ flex: 0.9, padding: '5px 8px', fontSize: 12 }}
                      value={r.clicks}
                      onChange={(e) => {
                        const next = [...doc.reports];
                        next[i] = { ...next[i], clicks: Number(e.target.value) };
                        setDoc({ ...doc, reports: next });
                      }}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>
                  EXECUTIVE RATIONALE ("WHY THIS MATTERS")
                </label>
                <textarea className="input" rows={3} value={doc.whyMatters} onChange={(e) => setDoc({ ...doc, whyMatters: e.target.value })} />
              </div>

              <div>
                <label className="text-xs font-bold mb-1 block" style={{ color: shellMuted }}>
                  URGENCY & CLOSING BANNER
                </label>
                <input className="input" value={doc.urgencyBanner} onChange={(e) => setDoc({ ...doc, urgencyBanner: e.target.value })} />
              </div>
            </div>
          )}

          {editorTab === 'saved' && (
            <div className="flex flex-col gap-2">
              {savedList.length === 0 ? (
                <p className="text-xs" style={{ color: shellMuted }}>
                  No saved custom proposals yet. Click "Save Proposal" below to store one in your workspace library.
                </p>
              ) : (
                savedList.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: `1px solid ${editingId === item.id ? theme.accent : shellBorder}`,
                      background: shellSurface,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{item.clinic_name} — {item.title}</div>
                    <div style={{ fontSize: 11, color: shellMuted, marginTop: 2 }}>
                      {item.city} · {fmtInr(item.offer_total)} · {new Date(item.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                    <div className="flex gap-1.5 mt-2">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={() => {
                          if (item.payload && Object.keys(item.payload).length) setDoc(item.payload);
                          setEditingId(item.id);
                          showNotice('success', `Loaded "${item.title}".`);
                        }}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '3px 8px', fontSize: 11, color: '#DC2626' }}
                        onClick={() => deleteSaved(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Persistent Builder Action Bar */}
          <div className="flex flex-wrap gap-2 mt-5 pt-4" style={{ borderTop: `1px solid ${shellBorder}` }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => saveProposal(false)} disabled={saving}>
              {saving ? 'Saving...' : editingId ? '💾 Update Saved' : '💾 Save Proposal'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportPdf} disabled={exportingPdf}>
              {exportingPdf ? 'Rendering PDF...' : '📥 Download PDF'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              🖨️ Print
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={shareWhatsApp}>
              💬 WhatsApp
            </button>
          </div>
        </div>

        {/* RIGHT MULTI-PAGE LIVE DOCUMENT PREVIEW */}
        <div>
          <div
            className="no-print flex justify-between items-center mb-3"
            style={{
              background: shellCard,
              border: `1px solid ${shellBorder}`,
              borderRadius: 10,
              padding: '8px 14px',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: shellText }}>
              Live Multi-Page Document Preview ({doc.clinicName} · {doc.zone})
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs" style={{ color: shellMuted }}>Zoom</span>
              {[0.78, 0.92, 1].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setPreviewScale(z)}
                  className={`btn btn-sm ${previewScale === z ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ padding: '2px 8px', fontSize: 11 }}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              transform: `scale(${previewScale})`,
              transformOrigin: 'top center',
              transition: 'transform 0.2s ease',
            }}
          >
            <div ref={previewRef}>
              {/* ── PAGE 1: COVER, KPIs, TRAFFIC & RESERVED SLOT ────────────── */}
              <div className={`proposal-page-sheet ${view3D ? 'card-3d' : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: `2px solid ${theme.primary}`, paddingBottom: 14, marginBottom: 18 }}>
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: theme.accent, letterSpacing: '0.08em', marginBottom: 4 }}>
                      {doc.tagLabel}
                    </div>
                    <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, color: theme.primary, lineHeight: 1.18 }}>
                      {doc.proposalTitle}
                    </h2>
                    <p style={{ margin: '6px 0 0', fontSize: 12, color: '#475569', maxWidth: 520 }}>
                      {doc.subtitle}
                    </p>
                    <div style={{ marginTop: 8, fontSize: 11, color: '#334155', lineHeight: 1.55 }}>
                      <strong>Clinic:</strong> {doc.clinicName} ({doc.clinicAddress}) · <strong>Prepared for:</strong> {doc.doctorName} · <strong>Speciality:</strong> {doc.speciality}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <PractoLogo size="md" />
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', marginTop: 4 }}>{doc.dateLabel}</div>
                    <span style={{ display: 'inline-block', marginTop: 6, background: theme.softBg, color: theme.primary, border: `1px solid ${theme.border}`, padding: '2px 8px', borderRadius: 6, fontSize: 10.5, fontWeight: 700 }}>
                      {doc.position} · {econ.duration}M
                    </span>
                  </div>
                </div>

                {/* 4 KPI Strip (PDF 2/3/4/5) */}
                {doc.sections.headerKpis && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: 10,
                      background: theme.primary,
                      color: '#FFFFFF',
                      padding: '14px 16px',
                      borderRadius: 10,
                      marginBottom: 18,
                    }}
                  >
                    <div>
                      <div className="font-mono-data" style={{ fontSize: 19, fontWeight: 800 }}>{econ.totalImpressions.toLocaleString('en-IN')}</div>
                      <div style={{ fontSize: 10.5, color: '#CBD5E1' }}>Zone Impressions ({econ.reports.length} reports)</div>
                    </div>
                    <div>
                      <div className="font-mono-data" style={{ fontSize: 19, fontWeight: 800 }}>{econ.totalClicks.toLocaleString('en-IN')}</div>
                      <div style={{ fontSize: 10.5, color: '#CBD5E1' }}>Total Patient Clicks</div>
                    </div>
                    <div>
                      <div className="font-mono-data" style={{ fontSize: 19, fontWeight: 800 }}>{econ.blendedCtr.toFixed(2)}%</div>
                      <div style={{ fontSize: 10.5, color: '#CBD5E1' }}>Blended Zone CTR</div>
                    </div>
                    <div>
                      <div className="font-mono-data" style={{ fontSize: 19, fontWeight: 800 }}>{fmtInr(econ.offIncl)}</div>
                      <div style={{ fontSize: 10.5, color: '#CBD5E1' }}>{econ.duration}M Offer (incl. GST · {econ.savingPct}% off)</div>
                    </div>
                  </div>
                )}

                {/* Why This Matters */}
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                    1. Executive Overview & Spotlight Reservation
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, color: '#334155', lineHeight: 1.55 }}>{doc.whyMatters}</p>
                  <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: 11.5, fontWeight: 700, color: '#92400E' }}>
                    ⚡ {doc.slotsOpenLabel} · {doc.urgencyBanner}
                  </div>
                </div>

                {/* Multi-Slot Side-by-Side Comparison when Multi-Slot ROI enabled */}
                {doc.sections.breakEvenRoi && (
                  <div style={{ marginBottom: 16 }}>
                    <h4 style={{ fontSize: 12.5, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      Current vs. Proposed Spotlight Comparison
                    </h4>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ background: theme.primary, color: '#fff' }}>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Dimension</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>{doc.currentSlotSummary.zone}</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>{doc.proposedSlotSummary.zone}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ background: '#F8FAFC' }}>
                          <td style={{ padding: '6px 8px', fontWeight: 700 }}>Role</td>
                          <td style={{ padding: '6px 8px' }}>{doc.currentSlotSummary.role}</td>
                          <td style={{ padding: '6px 8px' }}>{doc.proposedSlotSummary.role}</td>
                        </tr>
                        <tr>
                          <td style={{ padding: '6px 8px', fontWeight: 700 }}>Competition</td>
                          <td style={{ padding: '6px 8px' }}>{doc.currentSlotSummary.competition}</td>
                          <td style={{ padding: '6px 8px' }}>{doc.proposedSlotSummary.competition}</td>
                        </tr>
                        <tr style={{ background: '#F8FAFC' }}>
                          <td style={{ padding: '6px 8px', fontWeight: 700 }}>Purpose</td>
                          <td style={{ padding: '6px 8px' }}>{doc.currentSlotSummary.purpose}</td>
                          <td style={{ padding: '6px 8px' }}>{doc.proposedSlotSummary.purpose}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Traffic Charts */}
                {doc.sections.trafficCharts && (
                  <div style={{ marginBottom: 16 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 8px' }}>
                      2. {doc.zone} Zone Traffic & CTR Benchmarks ({doc.speciality})
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
                      <div style={{ border: '1px solid #E4E4E7', borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#334155', marginBottom: 4 }}>Impressions vs. Clicks</div>
                        <ImpressionsClicksChart reports={econ.reports} primary={theme.primary} accent={theme.accent} />
                      </div>
                      <div style={{ border: '1px solid #E4E4E7', borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#334155', marginBottom: 4 }}>CTR % (Blended {econ.blendedCtr.toFixed(2)}% | Best {econ.bestCtr.toFixed(2)}%)</div>
                        <CtrBenchmarkChart reports={econ.reports} blendedCtr={econ.blendedCtr} accent={theme.accent} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Slot Structure & QA */}
                {doc.sections.slotStructureQa && (
                  <div style={{ padding: '10px 12px', borderRadius: 8, background: theme.softBg, border: `1px solid ${theme.border}`, fontSize: 11.5, color: '#1E293B' }}>
                    <strong>Management QA & Slot Eligibility:</strong> {doc.qaEligibilityNote}
                  </div>
                )}
              </div>

              {/* ── PAGE 2: CATCHMENT, RADIAL DIAGRAM, INTENT & PRICING ───────── */}
              <div className={`proposal-page-sheet ${view3D ? 'card-3d' : ''}`}>
                {doc.sections.catchmentDiagram && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 8px' }}>
                      3. Catchment & Localities Covered ({doc.localities.length} Areas)
                    </h3>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 14, alignItems: 'center', marginBottom: 10 }}>
                      <div style={{ border: '1px solid #E4E4E7', borderRadius: 8, padding: 8 }}>
                        <CatchmentRadialDiagram clinicName={doc.clinicName} zone={doc.zone} localities={doc.localities} primary={theme.primary} />
                      </div>
                      <div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, border: '1px solid #E4E4E7' }}>
                          <thead>
                            <tr style={{ background: theme.primary, color: '#fff' }}>
                              <th colSpan={3} style={{ padding: '5px 8px', textAlign: 'left' }}>
                                Complete {doc.zone} Catchment Localities
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: Math.max(...localityColumns.map((c) => c.length), 1) }).map((_, rIdx) => (
                              <tr key={rIdx} style={{ background: rIdx % 2 === 0 ? '#F8FAFC' : '#FFFFFF' }}>
                                {[0, 1, 2].map((cIdx) => (
                                  <td key={cIdx} style={{ padding: '4px 7px', borderBottom: '1px solid #E4E4E7' }}>
                                    {localityColumns[cIdx]?.[rIdx] || ''}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {doc.zone2Enabled && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
                        <div style={{ background: theme.primary, color: '#fff', borderRadius: 8, padding: '10px 12px' }}>
                          <div style={{ fontSize: 10.5, color: '#CBD5E1' }}>ZONE 1</div>
                          <div style={{ fontSize: 14, fontWeight: 800 }}>{doc.zone} · {doc.position}</div>
                          <div style={{ fontSize: 11, marginTop: 2 }}>{doc.localities.length} localities · {doc.slotsOpenLabel}</div>
                        </div>
                        <div style={{ background: '#0F172A', color: '#fff', borderRadius: 8, padding: '10px 12px' }}>
                          <div style={{ fontSize: 10.5, color: '#94A3B8' }}>ZONE 2 ({doc.zone2Branch})</div>
                          <div style={{ fontSize: 14, fontWeight: 800 }}>{doc.zone2Name} · {doc.zone2Position}</div>
                          <div style={{ fontSize: 11, marginTop: 2 }}>{doc.zone2LocalitiesCount} localities · {doc.zone2SlotsOpen}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {doc.sections.searchIntentMatrix && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 8px' }}>
                      Patient Search Behavior & Service Fit
                    </h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                      <thead>
                        <tr style={{ background: theme.primary, color: '#fff' }}>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Search Pattern</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Typical Queries</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Patient Intent</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Clinic Service Fit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {doc.intentRows.map((row, idx) => (
                          <tr key={idx} style={{ background: idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF' }}>
                            <td style={{ padding: '5px 8px', fontWeight: 700 }}>{row.pattern}</td>
                            <td style={{ padding: '5px 8px' }}>{row.examples}</td>
                            <td style={{ padding: '5px 8px' }}>{row.intent}</td>
                            <td style={{ padding: '5px 8px' }}>{row.fit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Investment & Pricing Summary */}
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 8px' }}>
                    4. Investment Summary & Savings ({econ.duration} Months)
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: doc.sections.pricingChart ? '1fr 1.15fr' : '1fr', gap: 14, alignItems: 'center' }}>
                    {doc.sections.pricingChart && (
                      <div style={{ border: '1px solid #E4E4E7', borderRadius: 8, padding: 8 }}>
                        <PricingComparisonChart stdIncl={econ.stdIncl} offIncl={econ.offIncl} duration={econ.duration} primary={theme.primary} />
                      </div>
                    )}
                    <div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                        <thead>
                          <tr style={{ background: theme.primary, color: '#fff' }}>
                            <th style={{ padding: '6px 8px', textAlign: 'left' }}>{econ.duration} Months</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right' }}>Excl. GST</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right' }}>GST ({econ.gstPct}%)</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right' }}>Incl. GST</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr style={{ background: '#F8FAFC' }}>
                            <td style={{ padding: '6px 8px' }}>Standard Rate</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.stdExcl)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.stdGst)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.stdIncl)}</td>
                          </tr>
                          <tr>
                            <td style={{ padding: '6px 8px', fontWeight: 800, color: theme.primary }}>Practo Offer Rate</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{fmtInr(econ.offExcl)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{fmtInr(econ.offGst)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 800, color: theme.primary }}>{fmtInr(econ.offIncl)}</td>
                          </tr>
                          <tr style={{ background: '#ECFDF5', color: '#065F46', fontWeight: 800 }}>
                            <td style={{ padding: '6px 8px' }}>Your Saving ({econ.savingPct}%)</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.savingExcl)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.savingGst)}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtInr(econ.savingIncl)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {doc.sections.paymentStatus && (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5, marginTop: 10 }}>
                          <thead>
                            <tr style={{ background: '#0F172A', color: '#fff' }}>
                              <th style={{ padding: '5px 8px', textAlign: 'left' }}>Payment Status</th>
                              <th style={{ padding: '5px 8px', textAlign: 'right' }}>Amount (incl. GST)</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td style={{ padding: '5px 8px' }}>Total payable ({econ.duration} months · {fmtInr(econ.monthlyOffer)}/mo)</td>
                              <td className="font-mono-data" style={{ padding: '5px 8px', textAlign: 'right' }}>{fmtInr(econ.offIncl)}</td>
                            </tr>
                            <tr style={{ background: '#F8FAFC' }}>
                              <td style={{ padding: '5px 8px' }}>Advance received</td>
                              <td className="font-mono-data" style={{ padding: '5px 8px', textAlign: 'right', color: '#059669', fontWeight: 700 }}>− {fmtInr(econ.advance)}</td>
                            </tr>
                            <tr style={{ background: '#FEF2F2' }}>
                              <td style={{ padding: '5px 8px', fontWeight: 800 }}>Balance pending</td>
                              <td className="font-mono-data" style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 800, color: '#B91C1C' }}>{fmtInr(econ.balancePending)}</td>
                            </tr>
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* ── PAGE 3: BREAK-EVEN ROI, COMPETITORS, PRIME AI & GOOGLE AI MAX ─ */}
              <div className={`proposal-page-sheet ${view3D ? 'card-3d' : ''}`}>
                {doc.sections.breakEvenRoi && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      5. Estimated CPC & Break-Even ROI Model
                    </h3>
                    <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#334155' }}>
                      At an assumed <strong>{econ.sharePct}% share</strong> ({econ.estClicks} estimated clicks), effective CPC is <strong>{fmtInr(econ.estCpc)}/click</strong> (down to <strong>{fmtInr(econ.fullShareCpc)}/click</strong> at 100% zone click capture).
                    </p>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ background: theme.primary, color: '#fff' }}>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Average Revenue / New Patient</th>
                          <th style={{ padding: '6px 8px', textAlign: 'right' }}>Patients to Break Even</th>
                          <th style={{ padding: '6px 8px', textAlign: 'right' }}>Click-to-Patient Conversion Needed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {econ.breakEvenRows.map((row, idx) => (
                          <tr key={idx} style={{ background: idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF' }}>
                            <td style={{ padding: '6px 8px' }}>{row.label}</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 800 }}>{row.needed} patients</td>
                            <td className="font-mono-data" style={{ padding: '6px 8px', textAlign: 'right' }}>{row.convPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {doc.sections.competitorPool && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      Nearby Competitors & Positioning Advantage
                    </h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ background: '#1E293B', color: '#fff' }}>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Clinic / Chain</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Proximity</th>
                          <th style={{ padding: '6px 8px', textAlign: 'left' }}>Your Spotlight Edge</th>
                        </tr>
                      </thead>
                      <tbody>
                        {doc.competitors.map((c, idx) => (
                          <tr key={idx} style={{ background: idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF' }}>
                            <td style={{ padding: '5px 8px', fontWeight: 700 }}>{c.name}</td>
                            <td style={{ padding: '5px 8px' }}>{c.location}</td>
                            <td style={{ padding: '5px 8px' }}>{c.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {doc.sections.primeMigration && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      Prime to Prime AI: Review, Migration & 24x7 Call Capture
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                      {doc.primeSteps.map((st, idx) => (
                        <div key={idx} style={{ padding: '10px 12px', borderRadius: 8, background: theme.softBg, border: `1px solid ${theme.border}` }}>
                          <div style={{ fontWeight: 800, fontSize: 12, color: theme.primary, marginBottom: 4 }}>{st.step}</div>
                          <div style={{ fontSize: 11, color: '#334155', lineHeight: 1.45 }}>{st.detail}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {doc.sections.googleAiMax && (
                  <div style={{ marginBottom: 18 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      Practo + Google AI Max Case Study Validation
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, background: theme.softBg, padding: 12, borderRadius: 8, border: `1px solid ${theme.border}` }}>
                      {[
                        { num: '127%', label: 'Increase in conversions' },
                        { num: '59%', label: 'Lower cost per click' },
                        { num: '590%', label: 'Surge in qualified clicks' },
                        { num: '180x', label: 'More landing page diversity' },
                      ].map((m, idx) => (
                        <div key={idx} style={{ textAlign: 'center' }}>
                          <div className="font-mono-data" style={{ fontSize: 18, fontWeight: 800, color: theme.primary }}>{m.num}</div>
                          <div style={{ fontSize: 10.5, color: '#475569', fontWeight: 600 }}>{m.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {doc.sections.benefitsAndNextSteps && (
                  <div>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: theme.primary, margin: '0 0 6px' }}>
                      Next Steps, Terms & Dedicated Contact
                    </h3>
                    <ol style={{ margin: '0 0 10px 18px', padding: 0, fontSize: 11.5, color: '#1E293B', lineHeight: 1.55 }}>
                      {doc.nextSteps.map((step, i) => <li key={i}>{step}</li>)}
                    </ol>
                    <ul style={{ margin: '0 0 12px 18px', padding: 0, fontSize: 11, color: '#475569', lineHeight: 1.5 }}>
                      {doc.terms.map((term, i) => <li key={i}>{term}</li>)}
                    </ul>
                    <div style={{ background: theme.primary, color: '#FFFFFF', borderRadius: 8, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800 }}>{doc.repName}</div>
                        <div style={{ fontSize: 11.5, color: '#CBD5E1' }}>{doc.repOrg}</div>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: 11.5 }}>
                        <div>Phone: <strong>{doc.repPhone}</strong></div>
                        <div>Email: <strong>{doc.repEmail}</strong></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Figma Code Spec Modal */}
      {figmaModalOpen && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setFigmaModalOpen(false)}>
          <div className="modal fade-in" style={{ maxWidth: 640 }}>
            <div className="modal-header">
              <div>
                <h3 className="section-title">Figma Design & Code Workflow Spec</h3>
                <p className="text-xs text-secondary mt-0.5">
                  Motion curves (`cubic-bezier(0.22, 1, 0.36, 1)`), 3D scene perspective (`1100px`), shader uniforms, and deck JSON ready for Figma sync.
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFigmaModalOpen(false)}>✕</button>
            </div>
            <pre
              className="font-mono-data"
              style={{
                background: '#09090b',
                color: '#e4e4e7',
                padding: 14,
                borderRadius: 10,
                fontSize: 11.5,
                maxHeight: 320,
                overflow: 'auto',
              }}
            >
              {JSON.stringify({
                figmaTargetHint: 'Pass a Figma Design file URL to import editable Design layers or Code Layers via figma-code-workflows',
                motionSpec: { enterKeyframes: 'springRise 420ms cubic-bezier(0.22,1,0.36,1)', reducedMotion: true },
                transform3dSpec: { scenePerspective: 1100, preserve3d: true, maxRotateDeg: 7 },
                shaderSpec: { kind: 'fill', uniforms: ['u_time', 'u_mouse', 'u_primary', 'u_accent'] },
                proposalSummary: {
                  title: doc.proposalTitle,
                  clinic: doc.clinicName,
                  zone: doc.zone,
                  offerInclGst: econ.offIncl,
                  savingPct: econ.savingPct,
                },
              }, null, 2)}
            </pre>
            <div className="flex justify-end gap-2 mt-3">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(JSON.stringify(doc, null, 2));
                  showNotice('success', 'Copied full deck JSON payload to clipboard.');
                  setFigmaModalOpen(false);
                }}
              >
                Copy Full Proposal JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
