import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';

export default function MuseAiCorePage() {
  const [skills, setSkills] = useState([]);
  const [briefing, setBriefing] = useState(null);
  const [memory, setMemory] = useState([]);
  const [runs, setRuns] = useState([]);
  const [nvStatus, setNvStatus] = useState(null);
  const [approachForm, setApproachForm] = useState({ clinicName: '', doctorName: '', city: '', zone: '', keyword: '', product: 'Reach Spotlight', mrr: '', objection: '' });
  const [approachOut, setApproachOut] = useState('');
  const [approachBusy, setApproachBusy] = useState(false);
  const [meetingClinic, setMeetingClinic] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [meetingOut, setMeetingOut] = useState('');
  const [meetingBusy, setMeetingBusy] = useState(false);
  const [vmTasks, setVmTasks] = useState([]);
  const [vmCmds, setVmCmds] = useState(null);
  const [vmTitle, setVmTitle] = useState('');
  const [vmMode, setVmMode] = useState('cdp');
  const [vmPort, setVmPort] = useState(9222);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Bantu SalesMaster Muse AI Core ready. Ask for a daily briefing, UFR status, slot blocks, SOP/KYC defaults, or launch a checkpointed Sheet Automation run below.',
    },
  ]);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);

  // Sheet Automation controls
  const [sheetUrl, setSheetUrl] = useState('');
  const [csvText, setCsvText] = useState('');
  const [mode, setMode] = useState('opp_and_call');
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState('');
  const [runReport, setRunReport] = useState(null);
  const [error, setError] = useState('');

  // Memory form
  const [memKey, setMemKey] = useState('');
  const [memCat, setMemCat] = useState('preference');
  const [memVal, setMemVal] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [sk, br, mem, rn, nv, vmt, vmc] = await Promise.all([
        api.bantuMuseSkills(),
        api.bantuMuseBriefing(),
        api.bantuMuseMemory(),
        api.bantuMuseRuns(),
        api.bantuNemotronStatus().catch(() => null),
        api.bantuVmTasks().catch(() => ({ items: [] })),
        api.bantuVmCommands({ port: vmPort, mode }).catch(() => null),
      ]);
      setSkills(sk.skills || []);
      setBriefing(br);
      setMemory(mem.items || []);
      setRuns(rn.items || []);
      setNvStatus(nv);
      setVmTasks(vmt.items || []);
      setVmCmds(vmc);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function handleChat(e) {
    e.preventDefault();
    if (!prompt.trim() || sending) return;
    const text = prompt.trim();
    setPrompt('');
    setMessages((m) => [...m, { role: 'user', text }]);
    setSending(true);
    try {
      const res = await api.bantuMuseChat(text, true);
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          text: res.reply,
          skills: res.selectedSkills,
          requiresApproval: res.requiresApproval,
          meta: res.provider === 'nvidia_nemotron' ? `Nemotron (${res.latencyMs}ms)` : res.provider,
        },
      ]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', text: `Error: ${err.message}` }]);
    } finally {
      setSending(false);
    }
  }

  async function handleStartRun(resumeRunId = '') {
    setRunning(true);
    setError('');
    setRunReport(null);
    try {
      const res = await api.bantuStartMuseRun({ sheetUrl, csvText, mode, resumeRunId });
      setActiveRunId(res.runId || '');
      setRunReport(res);
      loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  async function handleStopRun() {
    const id = activeRunId || runs.find((r) => r.status === 'running')?.id;
    if (!id) return;
    try {
      const res = await api.bantuStopMuseRun(id);
      setRunReport({ ...runReport, status: 'stopped', ...res });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddMemory(e) {
    e.preventDefault();
    if (!memKey.trim() || !memVal.trim()) return;
    try {
      await api.bantuSaveMuseMemory({ key: memKey.trim(), category: memCat, value: memVal.trim() });
      setMemKey(''); setMemVal('');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleApproach(e) {
    e.preventDefault();
    if (!approachForm.clinicName.trim()) return;
    setApproachBusy(true); setApproachOut('');
    try {
      const r = await api.bantuNemotronApproach({ ...approachForm, mrr: Number(approachForm.mrr) || 0 });
      setApproachOut(`${r.plan}\n\n— ${r.model} (${r.latencyMs}ms)`);
    } catch (err) {
      setApproachOut(`Error: ${err.message}`);
    } finally {
      setApproachBusy(false);
    }
  }

  async function handleMeetingNotes(e) {
    e.preventDefault();
    if (!meetingNotes.trim()) return;
    setMeetingBusy(true); setMeetingOut('');
    try {
      const r = await api.bantuNemotronMeetingNotes({ clinicName: meetingClinic, notes: meetingNotes });
      setMeetingOut(`${r.actions}\n\n— ${r.model} (${r.latencyMs}ms)`);
    } catch (err) {
      setMeetingOut(`Error: ${err.message}`);
    } finally {
      setMeetingBusy(false);
    }
  }

  async function handleCreateVmTask(e) {
    e.preventDefault();
    if (!vmTitle.trim()) return;
    setError('');
    try {
      await api.bantuCreateVmTask({
        title: vmTitle.trim(),
        mode: vmMode,
        cdpUrl: `http://127.0.0.1:${vmPort}`,
      });
      setVmTitle('');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleVmAction(id, action) {
    setError('');
    try {
      await api.bantuUpdateVmTask(id, { action });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  const m = briefing?.metrics || {};

  return (
    <div className="fade-in" data-testid="muse-ai-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Muse AI Core — Bantu SalesMaster</h1>
          <p className="text-sm text-secondary mt-1">
            Approval-gated sales copilot, persistent SOP memory, daily briefing &amp; checkpointed sheet automation
          </p>
        </div>
        <button type="button" className="btn btn-secondary" data-testid="muse-refresh-btn" onClick={loadAll}>
          <EnterpriseIcon name="refresh" size={14} /> Refresh Live State
        </button>
      </div>

      {error && <div className="alert alert-error mb-4" data-testid="muse-error">{error}</div>}

      {/* Skill Badges + NVIDIA Nemotron 3 Ultra Status */}
      <div className="card mb-4" style={{ padding: '12px 16px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="text-xs font-bold text-muted" style={{ textTransform: 'uppercase' }}>Skills Active:</span>
          {skills.map((s) => (
            <span key={s} className="badge badge-teal" data-testid={`muse-skill-${s.toLowerCase().replace(/\s+/g, '-')}`}>{s}</span>
          ))}
        </div>
        <span
          data-testid="nemotron-status-badge"
          className="badge"
          style={{
            background: nvStatus?.configured ? '#ECFDF5' : '#FEF3C7',
            color: nvStatus?.configured ? '#047857' : '#92400E',
            fontWeight: 700,
          }}
        >
          {nvStatus?.configured ? `NVIDIA Nemotron Live · ${nvStatus.model}` : 'Nemotron Key Missing'}
        </span>
      </div>

      {/* Daily Briefing KPI Strip */}
      <div className="grid-4 mb-6">
        {[
          { label: 'Calls Today', val: `${m.callsToday ?? 0} / ${m.callTarget ?? 40}`, sub: `Gap: ${m.callGap ?? 0}`, color: '#1456FD' },
          { label: 'Opps Today', val: `${m.oppsToday ?? 0} / ${m.oppTarget ?? 10}`, sub: `Gap: ${m.oppGap ?? 0}`, color: '#0D9488' },
          { label: 'Won MRR (Month)', val: `₹${(m.wonMrrMonth ?? 0).toLocaleString('en-IN')}`, sub: `Target: ₹${(m.monthlyMrrTarget ?? 250000).toLocaleString('en-IN')}`, color: '#10B981' },
          { label: 'Active Slot Blocks', val: `${m.activeBlocks ?? 0}`, sub: `Pending approvals: ${m.pendingApprovals ?? 0}`, color: '#7C3AED' },
        ].map((k) => (
          <div key={k.label} className="card" style={{ padding: '14px 18px' }}>
            <div className="text-xs text-muted font-bold">{k.label}</div>
            <div className="mono-metric" style={{ fontSize: 22, fontWeight: 800, color: k.color, marginTop: 4 }}>{k.val}</div>
            <div className="text-xs text-secondary mt-1">{k.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 20, marginBottom: 20 }}>
        {/* Chat Panel */}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', minHeight: 380 }}>
          <h2 className="section-title mb-3">Muse Chat Agent</h2>
          <div style={{ flex: 1, overflowY: 'auto', maxHeight: 280, display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            {messages.map((msg, i) => (
              <div
                key={i}
                data-testid={`muse-msg-${msg.role}`}
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '90%',
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: msg.role === 'user' ? '#1456FD' : (msg.requiresApproval ? '#FEF3C7' : 'var(--bg-card-hover)'),
                  color: msg.role === 'user' ? '#FFFFFF' : 'var(--text-primary)',
                  fontSize: 13,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.requiresApproval && <div style={{ fontWeight: 800, fontSize: 11, color: '#92400E', marginBottom: 4 }}>APPROVAL REQUIRED</div>}
                {msg.text}
                {msg.skills?.length > 0 && (
                  <div className="text-xs mt-1" style={{ opacity: 0.75 }}>
                    Skills: {msg.skills.join(', ')}{msg.meta ? ` · ${msg.meta}` : ''}
                  </div>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={handleChat} style={{ display: 'flex', gap: 8 }}>
            <input
              data-testid="muse-chat-input"
              className="input"
              style={{ flex: 1 }}
              placeholder="Ask: daily briefing, UFR status, active slot blocks, show SOP defaults..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <button type="submit" data-testid="muse-chat-send" className="btn btn-primary" disabled={sending}>
              {sending ? 'Thinking...' : 'Run'}
            </button>
          </form>
        </div>

        {/* Sheet Automation Runner */}
        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-2">Checkpointed Sheet Automation</h2>
          <p className="text-xs text-secondary mb-3">
            Reads Fab ID, Clinic Name, City, Zone, Speciality, Slot, MRR, Stage, Agenda. Enforces 15-day Reach SOP &amp; KYC defaults (never invents contact info).
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              data-testid="muse-sheet-url"
              className="input"
              placeholder="Google Sheet URL (or blank to use Settings URL)"
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
            />
            <textarea
              data-testid="muse-sheet-csv"
              className="input"
              rows={4}
              placeholder="Optional: paste CSV rows directly (header: Fab ID,Clinic Name,City,Zone,Speciality,Slot,MRR,Stage,Agenda)"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <select data-testid="muse-run-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="opp_and_call">Opportunity + Call Log</option>
              <option value="opp_only">Opportunity Only</option>
              <option value="call_only">Call Log Only</option>
              <option value="ufr_renewal">UFR Renewal Mode</option>
              <option value="slot_opening">Slot-Opening Potential Mode</option>
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                data-testid="muse-run-start"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={running}
                onClick={() => handleStartRun()}
              >
                {running ? 'Running...' : 'Start Automation Run'}
              </button>
              <button
                type="button"
                data-testid="muse-run-stop"
                className="btn btn-danger"
                style={{ background: '#EF4444', color: '#fff', border: 'none' }}
                onClick={handleStopRun}
              >
                STOP
              </button>
            </div>
            {runReport && (
              <div data-testid="muse-run-report" className="alert" style={{ background: 'var(--bg-card-hover)', fontSize: 12 }}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <strong>Status: {runReport.status}</strong>
                  {runReport.runId && (
                    <a
                      data-testid="muse-run-export-csv"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 11, padding: '2px 8px' }}
                      href={api.bantuExportMuseRunUrl(runReport.runId)}
                    >
                      Export Tracking CSV
                    </a>
                  )}
                </div>
                Total given: <strong>{runReport.totalRows ?? 0}</strong> · Processed: <strong>{runReport.processed ?? 0}</strong> · Remaining: <strong>{runReport.remaining ?? 0}</strong> · Opps created: <strong>{runReport.createdOpps ?? 0}</strong> · Call logs done: <strong>{runReport.loggedCalls ?? 0}</strong> · SOP-blocked: <strong>{runReport.skippedSop ?? 0}</strong> · KYC-incomplete: <strong>{runReport.kycIncomplete ?? 0}</strong> · Mismatch/No Match: <strong>{runReport.skippedMismatch ?? 0}</strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* NVIDIA Nemotron Approach AI + Meeting Notes to Action Items */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-2">Nemotron Approach AI (Pitch &amp; Objections)</h2>
          <form onSubmit={handleApproach} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input data-testid="approach-clinic" className="input" required placeholder="Clinic Name *" value={approachForm.clinicName} onChange={(e) => setApproachForm({ ...approachForm, clinicName: e.target.value })} />
            <input className="input" placeholder="Doctor Name" value={approachForm.doctorName} onChange={(e) => setApproachForm({ ...approachForm, doctorName: e.target.value })} />
            <input className="input" placeholder="City" value={approachForm.city} onChange={(e) => setApproachForm({ ...approachForm, city: e.target.value })} />
            <input className="input" placeholder="Zone" value={approachForm.zone} onChange={(e) => setApproachForm({ ...approachForm, zone: e.target.value })} />
            <input className="input" placeholder="Speciality / Keyword" value={approachForm.keyword} onChange={(e) => setApproachForm({ ...approachForm, keyword: e.target.value })} />
            <input className="input" type="number" placeholder="MRR (₹)" value={approachForm.mrr} onChange={(e) => setApproachForm({ ...approachForm, mrr: e.target.value })} />
            <input className="input" style={{ gridColumn: '1 / -1' }} placeholder="Objection raised (optional)" value={approachForm.objection} onChange={(e) => setApproachForm({ ...approachForm, objection: e.target.value })} />
            <button type="submit" data-testid="approach-submit" className="btn btn-primary" style={{ gridColumn: '1 / -1' }} disabled={approachBusy}>
              {approachBusy ? 'Generating with Nemotron...' : 'Generate Approach Pitch'}
            </button>
          </form>
          {approachOut && (
            <pre data-testid="approach-output" style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--bg-card-hover)', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 240, overflowY: 'auto' }}>{approachOut}</pre>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-2">Meeting Notes → Action Items</h2>
          <form onSubmit={handleMeetingNotes} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input className="input" placeholder="Clinic Name (optional)" value={meetingClinic} onChange={(e) => setMeetingClinic(e.target.value)} />
            <textarea data-testid="meeting-notes-input" className="input" rows={5} required placeholder="Paste raw call/meeting notes here..." value={meetingNotes} onChange={(e) => setMeetingNotes(e.target.value)} />
            <button type="submit" data-testid="meeting-notes-submit" className="btn btn-primary" disabled={meetingBusy}>
              {meetingBusy ? 'Extracting with Nemotron...' : 'Extract Action Items'}
            </button>
          </form>
          {meetingOut && (
            <pre data-testid="meeting-notes-output" style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--bg-card-hover)', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 240, overflowY: 'auto' }}>{meetingOut}</pre>
          )}
        </div>
      </div>

      {/* Browser VM & Google Chrome Debugging (CDP) Runner */}
      <div className="card mb-6" style={{ padding: 18 }} data-testid="muse-vm-panel">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div>
            <h2 className="section-title">Muse Browser VM &amp; Google Chrome Debugging (CDP)</h2>
            <p className="text-xs text-secondary">
              Run persistent Chromium VM or attach directly to your signed-in Google Chrome (<code>--remote-debugging-port={vmPort}</code>). Single-session lock · Account verification · Live screenshots · Pause / Resume / STOP.
            </p>
          </div>
          <span className="badge badge-teal">{vmTasks.filter((t) => t.status === 'running').length} running</span>
        </div>

        <form onSubmit={handleCreateVmTask} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <input data-testid="vm-task-title" className="input" style={{ flex: 1, minWidth: 220 }} placeholder="VM task name (e.g. Sync Amoga + Verify 12 Bangalore clinics)" value={vmTitle} onChange={(e) => setVmTitle(e.target.value)} />
          <select data-testid="vm-task-mode" className="input" style={{ width: 170 }} value={vmMode} onChange={(e) => setVmMode(e.target.value)}>
            <option value="cdp">Chrome Debug (CDP)</option>
            <option value="persistent">Persistent VM</option>
          </select>
          <input className="input mono-metric" style={{ width: 92 }} type="number" value={vmPort} onChange={(e) => setVmPort(Number(e.target.value) || 9222)} title="Chrome CDP Port" />
          <button type="submit" data-testid="vm-task-create" className="btn btn-primary">Queue VM Task</button>
        </form>

        {vmCmds && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-card-hover)', fontSize: 11.5 }}>
              <div className="font-bold mb-1">1. Launch Chrome Debugging (macOS)</div>
              <code style={{ wordBreak: 'break-all', fontSize: 11 }}>{vmCmds.chromeMac}</code>
            </div>
            <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-card-hover)', fontSize: 11.5 }}>
              <div className="font-bold mb-1">2. Start Muse VM Runner ({vmMode === 'cdp' ? 'CDP Attach' : 'Persistent VM'})</div>
              <code style={{ wordBreak: 'break-all', fontSize: 11 }}>{vmMode === 'cdp' ? vmCmds.runnerCdp : vmCmds.runnerVm}</code>
            </div>
          </div>
        )}

        {vmTasks.length === 0 ? (
          <div className="text-xs text-muted">No VM tasks queued yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {vmTasks.map((t) => (
              <div key={t.id} data-testid={`vm-task-${t.id}`} style={{ padding: 12, borderRadius: 12, background: 'var(--bg-card-hover)', fontSize: 12 }}>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <strong>{t.title}</strong> <span className="badge badge-teal">{t.status}</span> <span className="mono-metric text-xs text-muted">{t.mode.toUpperCase()} · {t.id}</span>
                    <div className="text-xs text-secondary mt-1">{t.current_step} {t.verified_account ? `· Verified: ${t.verified_account}` : ''}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {t.requires_approval && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVmAction(t.id, 'approve')}>Approve</button>
                    )}
                    {t.status === 'queued' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVmAction(t.id, 'start')}>Start</button>
                    )}
                    {t.status === 'running' && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleVmAction(t.id, 'pause')}>Pause</button>
                    )}
                    {t.status === 'paused' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVmAction(t.id, 'resume')}>Resume</button>
                    )}
                    {(t.status === 'running' || t.status === 'paused' || t.status === 'queued') && (
                      <button type="button" className="btn btn-sm" style={{ background: '#EF4444', color: '#fff', border: 'none' }} onClick={() => handleVmAction(t.id, 'stop')}>STOP</button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.bantuDeleteVmTask(t.id).then(loadAll)}>Delete</button>
                  </div>
                </div>
                {t.last_screenshot_b64 && (
                  <img src={t.last_screenshot_b64} alt="VM live screenshot" style={{ marginTop: 8, maxWidth: '100%', maxHeight: 220, borderRadius: 8, border: '1px solid var(--border)' }} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Persistent Memory + Past Runs */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-3">Persistent Memory ({memory.length})</h2>
          <form onSubmit={handleAddMemory} style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
            <input data-testid="muse-mem-key" className="input" style={{ width: 130 }} placeholder="Key" value={memKey} onChange={(e) => setMemKey(e.target.value)} />
            <select className="input" style={{ width: 115 }} value={memCat} onChange={(e) => setMemCat(e.target.value)}>
              <option value="default">default</option>
              <option value="sop">sop</option>
              <option value="preference">preference</option>
              <option value="correction">correction</option>
            </select>
            <input data-testid="muse-mem-val" className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Value / rule" value={memVal} onChange={(e) => setMemVal(e.target.value)} />
            <button type="submit" data-testid="muse-mem-save" className="btn btn-secondary btn-sm">Save</button>
          </form>
          {memory.length === 0 ? (
            <div className="text-xs text-muted">No saved memories yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {memory.map((item) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '6px 10px', borderRadius: 8, background: 'var(--bg-card-hover)' }}>
                  <div><strong>{item.mem_key}</strong> <span className="badge badge-teal">{item.category}</span><div className="text-xs text-secondary">{item.value}</div></div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.bantuDeleteMuseMemory(item.id).then(loadAll)}>×</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-3">Recent Automation Runs ({runs.length})</h2>
          {runs.length === 0 ? (
            <div className="text-xs text-muted">No runs executed yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
              {runs.map((r) => (
                <div key={r.id} style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--bg-card-hover)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div className="font-bold">{r.mode} · <span className="mono-metric">{r.status}</span></div>
                    <div className="text-xs text-secondary">
                      {r.processed_rows}/{r.total_rows} rows · Opps: {r.created_opps} · Calls: {r.logged_calls} · SOP skip: {r.skipped_sop}
                    </div>
                  </div>
                  {r.status === 'stopped' && r.checkpoint_index < r.total_rows && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleStartRun(r.id)}>Resume</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
