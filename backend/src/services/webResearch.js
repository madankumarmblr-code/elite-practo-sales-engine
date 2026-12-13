import dns from 'dns/promises';
import net from 'net';
import { decodeHtmlEntities } from '../routes/scraper.js';

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
}

export async function validatePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Please enter a valid URL starting with https:// or http://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local network URLs are not allowed');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP addresses are not allowed');
  } else {
    const addrs = await dns.lookup(host, { all: true }).catch(() => []);
    if (!addrs.length) throw new Error(`Could not resolve host "${host}"`);
    for (const a of addrs) {
      if (isPrivateIp(a.address)) throw new Error('Target host resolves to a restricted private IP');
    }
  }
  return parsed.toString();
}

function stripHtmlToText(html) {
  const withoutScripts = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  const withBreaks = withoutScripts
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withBreaks)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractContacts(text) {
  const phones = Array.from(
    new Set((text.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+91[\s-]?\d{2,4}[\s-]?\d{6,8}/g) || []).map((p) => p.trim()))
  ).slice(0, 10);
  const emails = Array.from(
    new Set((text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []).map((e) => e.toLowerCase()))
  ).slice(0, 10);
  return { phones, emails };
}

/**
 * Search the public web via DuckDuckGo HTML endpoint (with fast timeout & Instant Answer fallback).
 */
export async function searchWeb(query, { limit = 8 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  const results = [];
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(6500),
    });

    if (res.ok) {
      const html = await res.text();
      const blockRegex = /<div class="result results_links[\s\S]*?<\/div>\s*<\/div>/gi;
      const blocks = html.match(blockRegex) || [];

      for (const block of blocks) {
        const linkMatch = block.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        let href = decodeHtmlEntities(linkMatch[1]);
        if (href.startsWith('//')) href = `https:${href}`;
        try {
          const u = new URL(href);
          const uddg = u.searchParams.get('uddg');
          if (uddg) href = uddg;
        } catch {}
        const title = stripHtmlToText(linkMatch[2]);
        const snipMatch = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i);
        const snippet = snipMatch ? stripHtmlToText(snipMatch[1] || snipMatch[2] || '') : '';
        let domain = '';
        try { domain = new URL(href).hostname.replace(/^www\./, ''); } catch {}

        if (title && href.startsWith('http')) {
          results.push({ title, url: href, domain, snippet });
        }
        if (results.length >= limit) break;
      }

      if (results.length === 0) {
        const anchorRegex = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let m;
        while ((m = anchorRegex.exec(html)) !== null && results.length < limit) {
          let href = decodeHtmlEntities(m[1]);
          if (href.startsWith('//')) href = `https:${href}`;
          try {
            const u = new URL(href);
            const uddg = u.searchParams.get('uddg');
            if (uddg) href = uddg;
          } catch {}
          const title = stripHtmlToText(m[2]);
          let domain = '';
          try { domain = new URL(href).hostname.replace(/^www\./, ''); } catch {}
          if (title && href.startsWith('http')) {
            results.push({ title, url: href, domain, snippet: '' });
          }
        }
      }
    }
  } catch {
    // fallback to DuckDuckGo Instant Answer API below
  }

  if (results.length === 0) {
    try {
      const iaRes = await fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (iaRes.ok) {
        const ia = await iaRes.json();
        if (ia.AbstractURL && ia.AbstractText) {
          results.push({
            title: ia.Heading || q,
            url: ia.AbstractURL,
            domain: (() => { try { return new URL(ia.AbstractURL).hostname; } catch { return ''; } })(),
            snippet: ia.AbstractText,
          });
        }
        for (const t of (ia.RelatedTopics || []).slice(0, limit)) {
          if (t?.FirstURL && t?.Text) {
            results.push({
              title: t.Text.split(' - ')[0].slice(0, 90),
              url: t.FirstURL,
              domain: (() => { try { return new URL(t.FirstURL).hostname; } catch { return ''; } })(),
              snippet: t.Text,
            });
          }
          if (results.length >= limit) break;
        }
      }
    } catch {}
  }

  return results;
}

/**
 * Fetch and extract clean text, metadata, links, and contacts from a public URL.
 */
export async function browseWebPage(rawUrl) {
  const safeUrl = await validatePublicUrl(rawUrl);
  const res = await fetch(safeUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(14000),
  });

  if (!res.ok) {
    throw new Error(`Target site returned HTTP ${res.status}`);
  }

  const finalUrl = res.url || safeUrl;
  await validatePublicUrl(finalUrl);

  const contentType = res.headers.get('content-type') || '';
  const rawBody = await res.text();
  const isHtml = contentType.includes('html') || /<html|<head|<body/i.test(rawBody.slice(0, 500));

  let title = finalUrl;
  let description = '';
  let text = '';
  const links = [];

  if (isHtml) {
    const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) title = stripHtmlToText(titleMatch[1]);
    const descMatch =
      rawBody.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      rawBody.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
    if (descMatch) description = decodeHtmlEntities(descMatch[1]);

    const linkRegex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const seenUrls = new Set();
    let lm;
    while ((lm = linkRegex.exec(rawBody)) !== null && links.length < 15) {
      try {
        const resolved = new URL(decodeHtmlEntities(lm[1]), finalUrl).toString();
        const label = stripHtmlToText(lm[2]).slice(0, 80);
        if ((resolved.startsWith('http://') || resolved.startsWith('https://')) && label && !seenUrls.has(resolved)) {
          seenUrls.add(resolved);
          links.push({ label, url: resolved });
        }
      } catch {}
    }

    text = stripHtmlToText(rawBody);
  } else {
    text = rawBody.trim();
  }

  const contacts = extractContacts(text);

  return {
    url: finalUrl,
    title: title || finalUrl,
    description,
    contentType,
    excerpt: text.slice(0, 12000),
    textLength: text.length,
    phones: contacts.phones,
    emails: contacts.emails,
    links,
  };
}
