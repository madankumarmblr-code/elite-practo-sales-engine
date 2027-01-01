import { getBantuSettingsInternal } from './bantuSettingsService.js';

const CACHE = new Map();
const TTL_MS = 10 * 60 * 1000;

function resolveApiKey(queryKey, settings) {
  if (queryKey === 'inventory') return settings.redash_4328_api_key || settings.redash_api_key || '';
  if (queryKey === 'keywords') return settings.redash_27314_api_key || settings.redash_api_key || '';
  if (queryKey === 'czl') return settings.redash_27313_api_key || settings.redash_api_key || '';
  return settings.redash_api_key || '';
}

function resolveQueryId(queryKey, settings) {
  if (queryKey === 'inventory') return String(settings.redash_query_inventory_id || '4328').trim();
  if (queryKey === 'keywords') return String(settings.redash_query_keywords_id || '27314').trim();
  if (queryKey === 'czl') return String(settings.redash_query_czl_id || '27313').trim();
  return String(queryKey);
}

export async function fetchRedashQuery(queryKey, { force = false, format = 'json' } = {}) {
  const settings = getBantuSettingsInternal();
  const baseUrl = String(settings.redash_base_url || 'https://redash.practo.com').replace(/\/+$/, '');
  const queryId = resolveQueryId(queryKey, settings);
  const apiKey = resolveApiKey(queryKey, settings);

  if (!apiKey) {
    return {
      ok: false,
      source: 'not_configured',
      queryId,
      error: `Redash API key not configured for query ${queryId}. Add it in Bantu Settings & Vault (or REDASH_API_KEY env var).`,
      rows: [],
    };
  }

  const cacheKey = `${queryId}:${format}`;
  const cached = CACHE.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < TTL_MS) {
    return { ...cached.payload, cached: true };
  }

  const url = `${baseUrl}/api/queries/${encodeURIComponent(queryId)}/results.${format}?api_key=${encodeURIComponent(apiKey)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: format === 'json' ? 'application/json' : 'text/csv',
        Authorization: `Key ${apiKey}`,
      },
      signal: AbortSignal.timeout(20000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location') || '';
      return {
        ok: false,
        source: 'auth_redirect',
        queryId,
        error: `Redash redirected to SSO login (${loc.slice(0, 80)}). Check the query API key in Bantu Settings & Vault.`,
        rows: [],
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        source: 'http_error',
        queryId,
        status: res.status,
        error: `Redash query ${queryId} returned HTTP ${res.status}.`,
        rows: [],
      };
    }

    if (format === 'csv') {
      const csv = await res.text();
      if (/^\s*<!doctype|^\s*<html/i.test(csv.slice(0, 400))) {
        return {
          ok: false,
          source: 'auth_html',
          queryId,
          error: `Redash query ${queryId} returned HTML login page instead of CSV.`,
          rows: [],
        };
      }
      const payload = { ok: true, source: 'redash_live', queryId, csv, fetchedAt: new Date().toISOString() };
      CACHE.set(cacheKey, { at: Date.now(), payload });
      return payload;
    }

    const data = await res.json();
    const rows = data?.query_result?.data?.rows || [];
    const columns = data?.query_result?.data?.columns || [];
    const payload = {
      ok: true,
      source: 'redash_live',
      queryId,
      rowCount: rows.length,
      columns,
      rows,
      retrievedAt: data?.query_result?.retrieved_at || new Date().toISOString(),
    };
    CACHE.set(cacheKey, { at: Date.now(), payload });
    return payload;
  } catch (err) {
    return {
      ok: false,
      source: 'network_error',
      queryId,
      error: err.message,
      rows: [],
    };
  }
}

export async function getRedashStatus() {
  const settings = getBantuSettingsInternal();
  const makeEntry = (key, label) => {
    const queryId = resolveQueryId(key, settings);
    const hasKey = Boolean(resolveApiKey(key, settings));
    const cached = CACHE.get(`${queryId}:json`);
    return {
      key,
      label,
      queryId,
      configured: hasKey,
      endpoint: `${String(settings.redash_base_url || 'https://redash.practo.com').replace(/\/+$/, '')}/api/queries/${queryId}/results.json`,
      cachedRows: cached?.payload?.rowCount || 0,
      lastFetchedAt: cached?.payload?.retrievedAt || null,
    };
  };
  return {
    baseUrl: settings.redash_base_url,
    queries: [
      makeEntry('inventory', 'Reach Inventory (Keyword-Zone)'),
      makeEntry('keywords', 'Reach Keyword Values'),
      makeEntry('czl', 'City-Zone-Locality Mapping'),
    ],
  };
}
