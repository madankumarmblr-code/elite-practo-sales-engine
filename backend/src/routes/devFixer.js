import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { authRequired } from '../auth/middleware.js';
import { persistDurableDbNow } from '../services/dbSnapshot.js';
import { recordAuditLog } from '../services/auditLogger.js';
import { nemotronChat, getNvidiaCredentials, geminiGenerate, getGeminiCredentials } from '../services/aiAssist.js';
import { getAlertChannelsStatus } from '../services/alertDispatcher.js';

const execFileAsync = promisify(execFile);
const now = () => new Date().toISOString();
const WORKSPACE_ROOT = process.cwd();
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);

function requireSuperAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({ error: 'Super Admin access required for AI Fixer & Developer Studio' });
  }
  next();
}

function resolveSafeRepoFile(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '');
  if (!clean.startsWith('backend/src/') && !clean.startsWith('frontend/src/')) {
    throw new Error('Only files inside backend/src/ or frontend/src/ may be inspected or modified');
  }
  const abs = path.resolve(WORKSPACE_ROOT, clean);
  if (!abs.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Path traversal rejected');
  }
  return { clean, abs };
}

function listSourceFiles(relDir) {
  const root = path.resolve(WORKSPACE_ROOT, relDir);
  if (!fs.existsSync(root)) return [];
  const results = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|css|mjs)$/.test(entry.name)) {
        results.push(path.relative(WORKSPACE_ROOT, full));
      }
    }
  };
  walk(root);
  return results.sort();
}

async function runSelfTestSuite() {
  const checks = [];
  const runCheck = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      checks.push({ name, ok: true, durationMs: Date.now() - t0, detail: String(detail || 'OK') });
    } catch (err) {
      checks.push({ name, ok: false, durationMs: Date.now() - t0, detail: err.message });
    }
  };

  await runCheck('SQLite Core Tables', async () => {
    const required = ['users', 'leads', 'autopilot_queue', 'commercial_proposals', 'custom_proposals', 'call_logs', 'outreach_messages', 'notifications', 'api_integrations', 'user_google_sheets', 'user_reminders', 'dev_fixer_runs'];
    const counts = {};
    for (const t of required) {
      counts[t] = db.prepare(`SELECT COUNT(*) as c FROM ${t}`).get().c;
    }
    return `Verified ${required.length} tables (leads=${counts.leads}, users=${counts.users}, reminders=${counts.user_reminders})`;
  });

  await runCheck('Reach Inventory Service', async () => {
    const { reachInventoryService } = await import('../services/reachInventoryService.js');
    const stats = reachInventoryService.getStats();
    if (!stats || stats.totalSlots === 0) throw new Error('Inventory slots not loaded');
    return `${stats.totalRecords} records, ${stats.totalSlots} slots (${stats.availableSlots} available)`;
  });

  await runCheck('Reach Toolkit Cache & Sheet Link', async () => {
    const { TOOLKIT_SHEET_ID } = await import('../services/reachToolkitService.js');
    return `Toolkit Sheet ${TOOLKIT_SHEET_ID} configured`;
  });

  await runCheck('AI Providers (Nemotron / Gemini)', async () => {
    const nv = getNvidiaCredentials();
    const gm = getGeminiCredentials();
    return `Nemotron=${nv.apiKey ? 'configured' : 'missing'}, Gemini=${gm.apiKey ? 'configured' : 'missing'}`;
  });

  await runCheck('Alert Senders (Slack / WhatsApp / Gmail)', async () => {
    const status = getAlertChannelsStatus();
    return `Slack=${status.slack.mode}, WhatsApp=${status.whatsapp.mode}, Gmail=${status.gmail.mode}`;
  });

  await runCheck('User Sheets Overview Query', async () => {
    const { getSheetsOverview } = await import('../services/userSheetsService.js');
    const ov = getSheetsOverview();
    return `${ov.sheets.length} connected sheets, ${ov.totalRows} cached rows`;
  });

  const passed = checks.filter((c) => c.ok).length;
  return {
    ok: passed === checks.length,
    passed,
    failed: checks.length - passed,
    runtime: isServerless ? 'vercel_serverless_readonly' : 'local_writable_node',
    ranAt: now(),
    checks,
  };
}

export function registerDevFixerRoutes(app) {
  app.get('/api/dev-fixer/context', authRequired, requireSuperAdmin, (_req, res) => {
    const files = [...listSourceFiles('backend/src'), ...listSourceFiles('frontend/src')];
    const runs = db.prepare('SELECT * FROM dev_fixer_runs ORDER BY created_at DESC LIMIT 30').all().map((r) => ({
      ...r,
      target_files: (() => { try { return JSON.parse(r.target_files || '[]'); } catch { return []; } })(),
      test_results: (() => { try { return JSON.parse(r.test_results || '{}'); } catch { return {}; } })(),
    }));
    res.json({
      runtime: isServerless ? 'vercel_serverless_readonly' : 'local_writable_node',
      canWriteLocalFiles: !isServerless,
      files,
      runs,
    });
  });

  app.get('/api/dev-fixer/file', authRequired, requireSuperAdmin, (req, res) => {
    try {
      const { clean, abs } = resolveSafeRepoFile(req.query.path);
      if (!fs.existsSync(abs)) return res.status(404).json({ error: 'File not found' });
      const content = fs.readFileSync(abs, 'utf8');
      res.json({ path: clean, bytes: content.length, content: content.slice(0, 60000) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/dev-fixer/test-run', authRequired, requireSuperAdmin, async (req, res) => {
    const report = await runSelfTestSuite();
    const id = `fix_${nanoid(10)}`;
    db.prepare(`
      INSERT INTO dev_fixer_runs (id, actor_id, actor_name, kind, title, prompt, status, test_results, created_at)
      VALUES (?, ?, ?, 'test_run', 'Platform Self-Test & Health Verification', 'Automated diagnostics run', ?, ?, ?)
    `).run(id, req.user.id, req.user.name, report.ok ? 'passed' : 'failed', JSON.stringify(report), now());
    await persistDurableDbNow({ force: true });
    res.json({ id, ...report });
  });

  app.post('/api/dev-fixer/analyze', authRequired, requireSuperAdmin, async (req, res) => {
    const {
      kind = 'bug_fix',
      title = '',
      prompt = '',
      targetFiles = [],
      preferredProvider = 'auto',
      runTestsAfter = true,
    } = req.body || {};
    if (!String(prompt || '').trim()) {
      return res.status(400).json({ error: 'Describe the bug or feature in "prompt"' });
    }

    const allFiles = [...listSourceFiles('backend/src'), ...listSourceFiles('frontend/src')];

    // Auto-select relevant files when caller did not pick any manually
    let effectiveFiles = Array.isArray(targetFiles) ? targetFiles.filter(Boolean).slice(0, 4) : [];
    if (effectiveFiles.length === 0) {
      const words = `${title} ${prompt}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      const scored = allFiles
        .map((fp) => {
          const low = fp.toLowerCase();
          let score = 0;
          for (const w of words) {
            const stem = w.slice(0, 5);
            if (low.includes(w)) score += 3;
            else if (stem.length >= 4 && low.includes(stem)) score += 2;
          }
          return { fp, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map((x) => x.fp);
      effectiveFiles = scored;
    }

    const loadedSnippets = [];
    for (const rel of effectiveFiles) {
      try {
        const { clean, abs } = resolveSafeRepoFile(rel);
        if (fs.existsSync(abs)) {
          loadedSnippets.push(`--- FILE: ${clean} ---\n${fs.readFileSync(abs, 'utf8').slice(0, 4500)}`);
        }
      } catch {}
    }

    const systemPrompt = `You are the SuperAdmin AI Bug Fixer & Feature Architect inside Elite Practo Sales Engine (Node/Express/SQLite + React/Vite).
Return a concise, accurate engineering response with:
1. Root Cause / Architecture Plan
2. Exact Target Files
3. Concrete Code Patch (replacement blocks)
4. Verification Steps
Do not invent nonexistent files or APIs.`;

    const userPrompt = `Task Type: ${kind}
Title: ${title || 'SuperAdmin Request'}
Description: ${prompt}

Relevant Source Files (${allFiles.length} total in repo):
${allFiles.slice(0, 60).join('\n')}

${loadedSnippets.length > 0 ? `\nSelected File Contents:\n${loadedSnippets.join('\n\n')}` : ''}`;

    const callGemini = () =>
      geminiGenerate({
        prompt: `${systemPrompt}\n\n${userPrompt}`,
        maxTokens: 1200,
        temperature: 0.2,
        timeoutMs: 18000,
      });

    const callNemotron = () =>
      nemotronChat({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        maxTokens: 1200,
        temperature: 0.2,
        timeoutMs: 22000,
      });

    let analysis = '';
    let providerUsed = 'google_gemini';
    const order =
      preferredProvider === 'nvidia_nemotron'
        ? [
            { name: 'nvidia_nemotron', fn: callNemotron },
            { name: 'google_gemini', fn: callGemini },
          ]
        : [
            { name: 'google_gemini', fn: callGemini },
            { name: 'nvidia_nemotron', fn: callNemotron },
          ];

    const errors = [];
    for (const attempt of order) {
      try {
        const reply = await attempt.fn();
        if (reply && reply.trim()) {
          analysis = reply.trim();
          providerUsed = attempt.name;
          break;
        }
      } catch (err) {
        errors.push(`${attempt.name}: ${err.message}`);
      }
    }

    if (!analysis) {
      providerUsed = 'local_analyzer';
      analysis = [
        `### 1. Matched Files & Scope`,
        effectiveFiles.length > 0
          ? `Matched likely files:\n${effectiveFiles.map((f) => `- \`${f}\``).join('\n')}`
          : 'No exact filename match found—attach target files manually from the file selector.',
        ``,
        `### 2. AI Provider Notes`,
        `External LLM providers timed out or failed (${errors.join(' | ')}).`,
        ``,
        `### 3. Next Steps`,
        `- Inspect the matched files above using the inline **Inspect** button.`,
        `- Run the Platform Self-Test Suite to verify live subsystems.`,
      ].join('\n');
    }

    const testResults = runTestsAfter ? await runSelfTestSuite() : null;
    const id = `fix_${nanoid(10)}`;
    const ts = now();

    db.prepare(`
      INSERT INTO dev_fixer_runs (
        id, actor_id, actor_name, kind, title, prompt, status, target_files, analysis, patch_preview, test_results, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user.id,
      req.user.name,
      kind,
      String(title || prompt.slice(0, 60)),
      String(prompt),
      'analyzed',
      JSON.stringify(effectiveFiles),
      analysis,
      providerUsed,
      JSON.stringify(testResults || {}),
      ts
    );

    recordAuditLog({
      req,
      action: 'dev_fixer.analyze',
      entityType: 'dev_fixer_run',
      entityId: id,
      details: `SuperAdmin AI Fixer analyzed "${title || kind}" via ${providerUsed}`,
    });
    // Non-blocking snapshot flush so Vercel serverless never exceeds 60s
    persistDurableDbNow({ force: false }).catch(() => {});

    res.json({
      id,
      provider: providerUsed,
      matchedFiles: effectiveFiles,
      analysis,
      testResults,
      runtime: isServerless ? 'vercel_serverless_readonly' : 'local_writable_node',
    });
  });

  app.post('/api/dev-fixer/apply-local', authRequired, requireSuperAdmin, async (req, res) => {
    if (isServerless) {
      return res.status(400).json({
        error: 'Production Vercel serverless runtime is read-only. Run locally to auto-apply patches on disk, or use the generated patch/diff.',
      });
    }
    const { path: relPath, target, replacement } = req.body || {};
    if (!relPath || !target || replacement === undefined) {
      return res.status(400).json({ error: 'path, target, and replacement are required' });
    }
    try {
      const { clean, abs } = resolveSafeRepoFile(relPath);
      if (!fs.existsSync(abs)) return res.status(404).json({ error: 'Target file not found' });
      const current = fs.readFileSync(abs, 'utf8');
      if (!current.includes(target)) {
        return res.status(400).json({ error: 'Target snippet did not match current file content' });
      }
      const nextContent = current.replace(target, replacement);
      fs.writeFileSync(`${abs}.bak`, current, 'utf8');
      fs.writeFileSync(abs, nextContent, 'utf8');

      let syntaxCheck = 'skipped';
      if (clean.endsWith('.js') || clean.endsWith('.mjs')) {
        await execFileAsync('node', ['--check', abs]);
        syntaxCheck = 'passed';
      }

      const testResults = await runSelfTestSuite();
      recordAuditLog({
        req,
        action: 'dev_fixer.apply_local',
        entityType: 'file',
        entityId: clean,
        details: `Applied SuperAdmin AI patch to ${clean} (syntax: ${syntaxCheck})`,
      });
      res.json({ ok: true, path: clean, syntaxCheck, backupPath: `${clean}.bak`, testResults });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/dev-fixer/repair-runtime', authRequired, requireSuperAdmin, async (req, res) => {
    const { action = 'all' } = req.body || {};
    const actionsTaken = [];
    if (action === 'all' || action === 'reseed') {
      const { bootstrap } = await import('../db/seed.js');
      bootstrap();
      actionsTaken.push('Re-ran DB seed & integration hydration');
    }
    if (action === 'all' || action === 'clear_toolkit_cache') {
      const { reachToolkitService } = await import('../services/reachToolkitService.js');
      for (const slot of Object.values(reachToolkitService.cache || {})) {
        slot.loadedAt = 0;
        slot.data = null;
      }
      actionsTaken.push('Cleared Reach Toolkit CSV cache');
    }
    if (action === 'all' || action === 'flush_snapshot') {
      const snap = await persistDurableDbNow({ force: true });
      actionsTaken.push(`Persisted durable DB snapshot (${snap?.ok ? 'synced' : 'local'})`);
    }
    const testResults = await runSelfTestSuite();
    res.json({ ok: true, actionsTaken, testResults });
  });
}
