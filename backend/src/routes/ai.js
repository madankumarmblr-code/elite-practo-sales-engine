import db from '../db/db.js';
import { nemotronChat, getNvidiaCredentials } from '../services/aiAssist.js';
import { searchWeb, browseWebPage } from '../services/webResearch.js';
import { authRequired, requirePermission } from '../auth/middleware.js';
import { logEvent } from '../services/logger.js';

function getWorkspaceSnapshot() {
  try {
    const totalLeads = db.prepare('SELECT COUNT(*) as c FROM leads').get()?.c ?? 0;
    const wonLeads = db.prepare("SELECT COUNT(*) as c FROM leads WHERE stage IN ('won', 'closed_won') OR status = 'won'").get()?.c ?? 0;
    const queueCount = db.prepare('SELECT COUNT(*) as c FROM autopilot_queue').get()?.c ?? 0;
    const callsCount = db.prepare('SELECT COUNT(*) as c FROM call_logs').get()?.c ?? 0;
    const proposalsCount = db.prepare('SELECT COUNT(*) as c FROM commercial_proposals').get()?.c ?? 0;
    const topLeads = db
      .prepare('SELECT name, company, city, locality, speciality, stage, product_interest, score FROM leads ORDER BY updated_at DESC LIMIT 8')
      .all();
    return { totalLeads, wonLeads, queueCount, callsCount, proposalsCount, topLeads };
  } catch {
    return { totalLeads: 0, wonLeads: 0, queueCount: 0, callsCount: 0, proposalsCount: 0, topLeads: [] };
  }
}

export function registerAiRoutes(app) {
  // ── Global NVIDIA Nemotron 3 Ultra AI Assistant (AI for All Pages) ────────
  app.post('/api/ai/assistant', authRequired, requirePermission('leads:read'), async (req, res) => {
    const {
      message,
      history = [],
      activePage = 'dashboard',
      pageLabel = 'Dashboard',
      contextData = null,
      useWebSearch = false,
      targetUrl = '',
    } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: '"message" is required' });
    }

    const startTime = Date.now();
    const creds = getNvidiaCredentials();
    const snapshot = getWorkspaceSnapshot();

    let webResults = [];
    let browsedPage = null;

    try {
      if (targetUrl && String(targetUrl).trim()) {
        browsedPage = await browseWebPage(String(targetUrl).trim());
      } else if (useWebSearch) {
        webResults = await searchWeb(String(message).trim(), { limit: 6 }).catch(() => []);
      }

      const contextParts = [
        `Active Module: ${pageLabel} (${activePage})`,
        `CRM Snapshot: ${snapshot.totalLeads} leads (${snapshot.wonLeads} won), ${snapshot.queueCount} in Autopilot queue, ${snapshot.callsCount} voice calls, ${snapshot.proposalsCount} proposals.`,
      ];

      if (snapshot.topLeads.length > 0) {
        contextParts.push(
          `Recent Leads: ${snapshot.topLeads.map((l) => `${l.name} (${l.company}, ${l.locality || l.city}, ${l.speciality}, stage:${l.stage}, score:${l.score})`).join(' | ')}`
        );
      }
      if (contextData) {
        contextParts.push(`Current View Context: ${JSON.stringify(contextData).slice(0, 3000)}`);
      }
      if (browsedPage) {
        contextParts.push(
          `Browsed Webpage (${browsedPage.url} — "${browsedPage.title}"):\nPhones: ${browsedPage.phones.join(', ') || 'None'}\nEmails: ${browsedPage.emails.join(', ') || 'None'}\nContent:\n${browsedPage.excerpt.slice(0, 5000)}`
        );
      }
      if (webResults.length > 0) {
        contextParts.push(
          `Live Web Search Results:\n${webResults.map((r, i) => `[${i + 1}] ${r.title} (${r.url}) — ${r.snippet}`).join('\n')}`
        );
      }

      const messages = [
        {
          role: 'system',
          content: `You are the Elite Practo Sales AI Copilot, powered by NVIDIA Nemotron 3 Ultra (550B).
You assist healthcare sales managers and reps across Practo Prime, Practo Reach Spotlight slots, Sarvam AI Voice outreach, WhatsApp Cloud API, Reach Toolkit Order Status, Practice ROI, and Slot History.
Be concise, concrete, commercial, and accurate. Never invent fake numbers outside the provided context. Format responses cleanly with bullet points and actionable next steps.

WORKSPACE CONTEXT:
${contextParts.join('\n\n')}`,
        },
        ...history
          .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && h.content)
          .slice(-8)
          .map((h) => ({ role: h.role, content: String(h.content) })),
        { role: 'user', content: String(message).trim() },
      ];

      const reply = await nemotronChat({ messages, maxTokens: 950, temperature: 0.35 });

      res.json({
        reply: reply.trim(),
        provider: 'nvidia_nemotron',
        model: creds.model,
        latencyMs: Date.now() - startTime,
        sources: webResults,
        browsedPage: browsedPage
          ? { url: browsedPage.url, title: browsedPage.title, phones: browsedPage.phones, emails: browsedPage.emails }
          : null,
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'NVIDIA Nemotron AI Assistant failed' });
    }
  });

  // ── "AI for All" One-Click Page Insight Generator ──────────────────────────
  app.post('/api/ai/page-insight', authRequired, requirePermission('leads:read'), async (req, res) => {
    const { activePage = 'dashboard', pageLabel = 'Dashboard', contextData = null } = req.body || {};
    const startTime = Date.now();
    const creds = getNvidiaCredentials();
    const snapshot = getWorkspaceSnapshot();

    const pagePromptMap = {
      dashboard: 'Give an executive 4-bullet pipeline summary, conversion bottleneck, and top 2 actions for today.',
      scraper: 'Recommend the highest-opportunity specialty + locality focus and outreach angle for discovered clinics.',
      leads: 'Analyze current CRM pipeline health, top priority follow-ups, and how to move warm leads to Won.',
      autopilot: 'Evaluate autonomous queue throughput, RNR recovery strategy, and proposal conversion tactics.',
      voice: 'Suggest high-converting Sarvam Voice AI opening hooks and objection responses for Indian doctors.',
      whatsapp: 'Recommend high-reply WhatsApp template tweaks for busy OPD doctors and Reach slot urgency.',
      email: 'Suggest email subject line and proforma follow-up improvements to boost doctor open & approval rates.',
      proposals: 'Review Prime vs Reach bundling strategy, discounting guardrails, and closing script.',
      inventory: 'Highlight how to position high-search-volume Reach Position #1 slots and urgency.',
      'order-status': 'Summarize active campaign health, upcoming expiry/renewal opportunities (<30 days left), and upsell angles.',
      'roi-overall': 'Translate these Practice ROI metrics into a clear, persuasive doctor-facing value narrative and renewal pitch.',
      'slot-history': 'Explain the slot utilization rate, historical demand, and how to price/pitch this slot to a clinic.',
    };

    const goal = pagePromptMap[activePage] || `Provide concise, high-impact sales intelligence recommendations for ${pageLabel}.`;

    try {
      const reply = await nemotronChat({
        messages: [
          {
            role: 'system',
            content: 'You are NVIDIA Nemotron 3 Ultra (550B) embedded inside Elite Practo Sales AI. Provide crisp, bulleted commercial intelligence grounded strictly in the provided data.',
          },
          {
            role: 'user',
            content: `Page: ${pageLabel} (${activePage})
Workspace Stats: ${JSON.stringify(snapshot)}
Page Data Context: ${contextData ? JSON.stringify(contextData).slice(0, 3500) : 'None provided'}

Task: ${goal}`,
          },
        ],
        maxTokens: 700,
        temperature: 0.3,
      });

      res.json({
        insight: reply.trim(),
        provider: 'nvidia_nemotron',
        model: creds.model,
        latencyMs: Date.now() - startTime,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── NVIDIA Nemotron 3 Ultra Live Web Search & Synthesis ───────────────────
  app.post('/api/ai/web-search', authRequired, requirePermission('leads:read'), async (req, res) => {
    const { query, focus = 'healthcare_sales' } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: '"query" is required' });
    }

    const startTime = Date.now();
    const creds = getNvidiaCredentials();
    const q = String(query).trim();

    try {
      const [webResults, crmMatches] = await Promise.all([
        searchWeb(q, { limit: 8 }),
        Promise.resolve().then(() => {
          try {
            return db
              .prepare(
                'SELECT id, name, company, city, locality, speciality, phone, stage FROM leads WHERE lower(name) LIKE ? OR lower(company) LIKE ? OR lower(locality) LIKE ? OR lower(city) LIKE ? LIMIT 5'
              )
              .all(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`);
          } catch {
            return [];
          }
        }),
      ]);

      const sourcesText =
        webResults.length > 0
          ? webResults.map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`).join('\n\n')
          : 'No live web snippets returned.';

      const synthesis = await nemotronChat({
        messages: [
          {
            role: 'system',
            content: `You are NVIDIA Nemotron 3 Ultra (550B) Search Intelligence inside Elite Practo Sales AI (${focus}).
Synthesize the live web search results clearly with inline citations [1], [2], etc. Highlight verified facts, clinic/doctor details, market insights, and practical outreach recommendations. Never fabricate URLs or phone numbers not present in the results.`,
          },
          {
            role: 'user',
            content: `Search Query: ${q}

Live Web Results:
${sourcesText}

Internal CRM Matches:
${crmMatches.length ? JSON.stringify(crmMatches) : 'None'}

Provide a structured synthesis with Key Findings and Actionable Sales Angles.`,
          },
        ],
        maxTokens: 850,
        temperature: 0.25,
      });

      logEvent({ type: 'info', category: 'ai', message: `Nemotron Web Search: "${q}"`, detail: `${webResults.length} results` });

      res.json({
        query: q,
        synthesis: synthesis.trim(),
        results: webResults,
        crmMatches,
        provider: 'nvidia_nemotron',
        model: creds.model,
        latencyMs: Date.now() - startTime,
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Nemotron web search failed' });
    }
  });

  // ── NVIDIA Nemotron 3 Ultra Live Web Browser & Extractor ──────────────────
  app.post('/api/ai/browse', authRequired, requirePermission('leads:read'), async (req, res) => {
    const { url, prompt = '' } = req.body || {};
    if (!url || !String(url).trim()) {
      return res.status(400).json({ error: '"url" is required' });
    }

    const startTime = Date.now();
    const creds = getNvidiaCredentials();

    try {
      const page = await browseWebPage(String(url).trim());
      const userGoal = String(prompt).trim() ||
        'Summarize this webpage, extract any clinic/doctor/organization names, specialties, locations, contact details, and draft a tailored Practo Reach/Prime sales pitch.';

      const aiAnalysis = await nemotronChat({
        messages: [
          {
            role: 'system',
            content: 'You are NVIDIA Nemotron 3 Ultra (550B) Web Browser Analyst inside Elite Practo Sales AI. Analyze the fetched webpage content accurately without inventing missing details.',
          },
          {
            role: 'user',
            content: `URL: ${page.url}
Page Title: ${page.title}
Meta Description: ${page.description || 'N/A'}
Detected Phones: ${page.phones.join(', ') || 'None'}
Detected Emails: ${page.emails.join(', ') || 'None'}

Extracted Page Content:
${page.excerpt.slice(0, 9000)}

Instruction: ${userGoal}`,
          },
        ],
        maxTokens: 850,
        temperature: 0.25,
      });

      logEvent({ type: 'info', category: 'ai', message: `Nemotron Browsed: ${page.url}` });

      res.json({
        url: page.url,
        title: page.title,
        description: page.description,
        excerpt: page.excerpt.slice(0, 4000),
        textLength: page.textLength,
        phones: page.phones,
        emails: page.emails,
        links: page.links,
        aiAnalysis: aiAnalysis.trim(),
        provider: 'nvidia_nemotron',
        model: creds.model,
        latencyMs: Date.now() - startTime,
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to browse URL' });
    }
  });
}
