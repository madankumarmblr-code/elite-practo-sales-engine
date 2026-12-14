import React, { useState, useEffect } from 'react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';

export default function SuperAdminDevPage() {
  const [ctx, setCtx] = useState({ files: [], runs: [], runtime: '', canWriteLocalFiles: false });
  const [loadingCtx, setLoadingCtx] = useState(true);
  const [kind, setKind] = useState('bug_fix'); // 'bug_fix' | 'new_feature'
  const [preferredProvider, setPreferredProvider] = useState('auto'); // 'auto' | 'nvidia_nemotron'
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [fileFilter, setFileFilter] = useState('');
  const [previewFile, setPreviewFile] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [latestAnalysis, setLatestAnalysis] = useState(null);

  const [testing, setTesting] = useState(false);
  const [testReport, setTestReport] = useState(null);
  const [repairing, setRepairing] = useState(false);

  // Safe local patch applier (when running locally on writable Node)
  const [patchPath, setPatchPath] = useState('');
  const [patchTarget, setPatchTarget] = useState('');
  const [patchReplacement, setPatchReplacement] = useState('');
  const [patchStatus, setPatchStatus] = useState(null);

  async function loadContext() {
    setLoadingCtx(true);
    try {
      const res = await api.getDevFixerContext();
      setCtx(res);
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    } finally {
      setLoadingCtx(false);
    }
  }

  useEffect(() => {
    loadContext();
  }, []);

  async function handleRunTests() {
    setTesting(true);
    setPatchStatus(null);
    try {
      const res = await api.runDevFixerTests();
      setTestReport(res);
      await loadContext();
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    } finally {
      setTesting(false);
    }
  }

  async function handleRepair(action) {
    setRepairing(true);
    try {
      const res = await api.repairDevFixerRuntime(action);
      setTestReport(res.testResults);
      setPatchStatus({ type: 'success', text: `Completed: ${(res.actionsTaken || []).join(', ')}` });
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    } finally {
      setRepairing(false);
    }
  }

  async function handleAnalyze(e) {
    e.preventDefault();
    setAnalyzing(true);
    setPatchStatus(null);
    try {
      const res = await api.analyzeWithDevFixer({
        kind,
        title,
        prompt,
        targetFiles: selectedFiles,
        preferredProvider,
        runTestsAfter: true,
      });
      setLatestAnalysis(res);
      if (res.testResults) setTestReport(res.testResults);
      await loadContext();
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleInspectFile(filePath) {
    try {
      const res = await api.getDevFixerFile(filePath);
      setPreviewFile(res);
      setPatchPath(filePath);
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    }
  }

  async function handleApplyLocalPatch(e) {
    e.preventDefault();
    try {
      const res = await api.applyDevFixerLocal({
        path: patchPath,
        target: patchTarget,
        replacement: patchReplacement,
      });
      if (res.testResults) setTestReport(res.testResults);
      setPatchStatus({ type: 'success', text: `Patch applied to ${res.path} (syntax: ${res.syntaxCheck}, backup: ${res.backupPath})` });
    } catch (err) {
      setPatchStatus({ type: 'error', text: err.message });
    }
  }

  const filteredFiles = (ctx.files || []).filter((f) => !fileFilter || f.toLowerCase().includes(fileFilter.toLowerCase())).slice(0, 40);

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">SuperAdmin AI Fixer &amp; Developer Studio</h1>
          <p className="text-sm text-secondary mt-1">
            Diagnose bugs, architect features, run live platform self-tests, and verify runtime health (Super Admin only)
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`badge ${ctx.canWriteLocalFiles ? 'badge-green' : 'badge-yellow'}`}>
            {ctx.canWriteLocalFiles ? 'Local Writable Runtime' : 'Vercel Serverless (Read-Only Disk)'}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRepair('all')} disabled={repairing}>
            {repairing ? 'Repairing...' : 'Run Runtime Repair'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleRunTests} disabled={testing}>
            <EnterpriseIcon name="zap" size={14} />
            <span>{testing ? 'Running Self-Tests...' : 'Run Full Test Suite'}</span>
          </button>
        </div>
      </div>

      {patchStatus && (
        <div className={`alert ${patchStatus.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {patchStatus.text}
        </div>
      )}

      {/* Test Run Results */}
      {testReport && (
        <div className="card mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="section-title">Platform Self-Test Report</h2>
            <span className={`badge ${testReport.ok ? 'badge-green' : 'badge-red'}`}>
              {testReport.passed} Passed · {testReport.failed} Failed
            </span>
          </div>
          <div className="grid-3" style={{ gap: 10 }}>
            {(testReport.checks || []).map((chk) => (
              <div key={chk.name} style={{ padding: 12, borderRadius: 10, background: chk.ok ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${chk.ok ? '#A7F3D0' : '#FECACA'}` }}>
                <div className="flex items-center justify-between">
                  <strong style={{ fontSize: 12.5 }}>{chk.name}</strong>
                  <span className="mono-metric text-xs">{chk.durationMs}ms</span>
                </div>
                <div className="text-xs mt-1" style={{ color: chk.ok ? '#065F46' : '#991B1B' }}>{chk.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid-2" style={{ gap: 20, alignItems: 'start' }}>
        {/* Left: AI Bug Fixer / Feature Assistant */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={handleAnalyze} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex items-center justify-between">
              <h2 className="section-title">Describe Issue or New Feature</h2>
              <div className="tab-group">
                <button type="button" className={`tab-btn ${kind === 'bug_fix' ? 'active' : ''}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setKind('bug_fix')}>
                  Fix Bug
                </button>
                <button type="button" className={`tab-btn ${kind === 'new_feature' ? 'active' : ''}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setKind('new_feature')}>
                  Add Feature
                </button>
              </div>
            </div>

            <input className="input" placeholder="Short title (e.g., Fix WhatsApp template fallback or add ROI export)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea
              className="input"
              rows={5}
              required
              placeholder="Describe the issue, error message, or new feature behavior you want..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-muted uppercase">Attach Source Files ({selectedFiles.length}/4)</label>
                <input className="input" style={{ width: 200, padding: '4px 8px', fontSize: 12 }} placeholder="Filter files..." value={fileFilter} onChange={(e) => setFileFilter(e.target.value)} />
              </div>
              <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: 8, padding: 8, background: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {loadingCtx ? (
                  <span className="text-xs text-muted">Loading repo files...</span>
                ) : (
                  filteredFiles.map((fp) => {
                    const checked = selectedFiles.includes(fp);
                    return (
                      <div key={fp} className="flex items-center justify-between text-xs">
                        <label className="flex items-center gap-2" style={{ cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setSelectedFiles((prev) => checked ? prev.filter((x) => x !== fp) : [...prev, fp].slice(0, 4))}
                          />
                          <span className="mono-metric">{fp}</span>
                        </label>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 6px', fontSize: 10.5 }} onClick={() => handleInspectFile(fp)}>
                          Inspect
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                className="input"
                style={{ width: 'auto', padding: '5px 28px 5px 10px', fontSize: 12 }}
                value={preferredProvider}
                onChange={(e) => setPreferredProvider(e.target.value)}
              >
                <option value="auto">Fast Gemini Flash + Nemotron Fallback</option>
                <option value="nvidia_nemotron">NVIDIA Nemotron 3 Ultra First</option>
              </select>
              <button type="submit" className="btn btn-primary" disabled={analyzing}>
                <EnterpriseIcon name="zap" size={14} />
                <span>{analyzing ? 'Analyzing Codebase & Running Tests...' : 'Analyze, Generate Patch & Test Run'}</span>
              </button>
            </div>
          </form>

          {ctx.canWriteLocalFiles && (
            <form onSubmit={handleApplyLocalPatch} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 className="section-title">Apply Local Patch (with .bak Backup &amp; Syntax Check)</h3>
              <input className="input mono-metric" required placeholder="backend/src/..." value={patchPath} onChange={(e) => setPatchPath(e.target.value)} />
              <textarea className="input mono-metric" rows={3} required placeholder="Exact target code snippet to replace..." value={patchTarget} onChange={(e) => setPatchTarget(e.target.value)} />
              <textarea className="input mono-metric" rows={3} required placeholder="Replacement code..." value={patchReplacement} onChange={(e) => setPatchReplacement(e.target.value)} />
              <button type="submit" className="btn btn-teal btn-sm">Apply Patch &amp; Verify</button>
            </form>
          )}
        </div>

        {/* Right: AI Output + File Inspector + Run History */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {latestAnalysis && (
            <div style={{ background: '#0B1020', color: '#FFFFFF', borderRadius: 16, padding: 20 }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase" style={{ color: '#14B8A6' }}>AI Developer Output ({latestAnalysis.provider})</span>
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap', color: '#E2E8F0' }}>
                {latestAnalysis.analysis}
              </div>
            </div>
          )}

          {previewFile && (
            <div className="card">
              <div className="flex items-center justify-between mb-2">
                <span className="mono-metric text-xs font-bold">{previewFile.path}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewFile(null)}>Close</button>
              </div>
              <pre style={{ maxHeight: 240, overflow: 'auto', fontSize: 11, background: '#F8FAFC', padding: 10, borderRadius: 8, border: '1px solid #E2E8F0' }}>
                {previewFile.content}
              </pre>
            </div>
          )}

          <div className="card">
            <h2 className="section-title mb-3">Recent Fixer &amp; Test Runs</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(ctx.runs || []).length === 0 ? (
                <p className="text-xs text-muted">No runs yet.</p>
              ) : (
                ctx.runs.slice(0, 10).map((r) => (
                  <div key={r.id} style={{ padding: 10, borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="flex items-center justify-between">
                      <strong style={{ fontSize: 12.5 }}>{r.title}</strong>
                      <span className={`badge ${r.status === 'failed' ? 'badge-red' : 'badge-green'}`}>{r.kind} · {r.status}</span>
                    </div>
                    <div className="text-xs text-muted mt-0.5">{new Date(r.created_at).toLocaleString()} · {r.actor_name}</div>
                    {r.analysis && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm mt-1"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => setLatestAnalysis({ provider: r.patch_preview || 'ai', analysis: r.analysis })}
                      >
                        View Analysis
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
