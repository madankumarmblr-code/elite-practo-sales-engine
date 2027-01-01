/**
 * Elite Practo Sales AI — Frontend API Client
 * Maps 1-to-1 to backend route handlers.
 */

const API_BASE = '/api';
const TOKEN_KEY = 'elite-auth-token';

// Clear any legacy persistent token so opening links requires fresh login
try { localStorage.removeItem(TOKEN_KEY); } catch { }

export function getToken() { return sessionStorage.getItem(TOKEN_KEY) || ''; }
export function setToken(token) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

function authHeaders(extra = {}) {
  const token = getToken();
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

async function handleResponse(res) {
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.message || `HTTP error ${res.status}`);
  }
  return res.json();
}

function qs(query = {}) {
  const params = Object.entries(query).filter(([, v]) => v != null && v !== '');
  return params.length ? '?' + new URLSearchParams(params).toString() : '';
}

const get = (path, query) => fetch(`${API_BASE}${path}${qs(query)}`, { headers: authHeaders() }).then(handleResponse);
const post = (path, body = {}) => fetch(`${API_BASE}${path}`, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) }).then(handleResponse);
const put = (path, body = {}) => fetch(`${API_BASE}${path}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(body) }).then(handleResponse);
const patch = (path, body = {}) => fetch(`${API_BASE}${path}`, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify(body) }).then(handleResponse);
const del = (path) => fetch(`${API_BASE}${path}`, { method: 'DELETE', headers: authHeaders() }).then(handleResponse);

export const api = {
  // ── Health ─────────────────────────────────────────────────────────────────
  async getHealth() {
    try { return await fetch(`${API_BASE}/health`).then(handleResponse); }
    catch (err) { return { ok: false, error: err.message }; }
  },

  // ── Auth ───────────────────────────────────────────────────────────────────
  login: (credentials) => post('/auth/login', credentials),
  logout: () => post('/auth/logout'),
  getMe: () => get('/auth/me'),
  getRoles: () => get('/auth/roles'),

  // ── Users ──────────────────────────────────────────────────────────────────
  getUsers: () => get('/users'),
  getUser: (id) => get(`/users/${id}`),
  getRolesAndPermissions: () => get('/users/roles-permissions'),
  createUser: (data) => post('/users', data),
  updateUser: (id, data) => put(`/users/${id}`, data),
  patchUser: (id, data) => patch(`/users/${id}`, data),
  resetUserPassword: (id, newPassword) => post(`/users/${id}/reset-password`, { newPassword }),
  deleteUser: (id) => del(`/users/${id}`),
  getMyUserSettings: () => get('/users/me/settings'),
  saveMyUserSettings: (data) => put('/users/me/settings', data),
  bantuCalendarLink: (params) => get('/bantu/calendar/event-link', params),

  // ── Leads ──────────────────────────────────────────────────────────────────
  getLeads: (params) => get('/leads', params),
  getLead: (id) => get(`/leads/${id}`),
  createLead: (data) => post('/leads', data),
  updateLead: (id, data) => put(`/leads/${id}`, data),
  deleteLead: (id) => del(`/leads/${id}`),
  bulkImportLeads: (leads, options = {}) => post('/leads/bulk-import', { leads, ...options }),
  addLeadActivity: (id, data) => post(`/leads/${id}/activities`, data),

  // ── Sarvam Voice ──────────────────────────────────────────────────────────
  sarvamGetConfig: () => get('/sarvam/config'),
  sarvamSaveConfig: (data) => post('/sarvam/config', data),
  sarvamTestConnection: () => post('/sarvam/test-connection'),
  sarvamOutboundCall: (params) => post('/sarvam/calls/outbound', params),
  sarvamGetInteractions: (params) => get('/sarvam/calls/interactions', params),
  sarvamGetTranscript: (id, appId) => get(`/sarvam/calls/transcripts/${id}`, appId ? { appId } : {}),
  sarvamGetRecording: (id, appId) => get(`/sarvam/calls/recordings/${id}`, appId ? { appId } : {}),
  sarvamCreateCampaign: (data) => post('/sarvam/campaigns', data),
  sarvamCallLogs: (params) => get('/sarvam/call-logs', params),

  // ── WhatsApp ───────────────────────────────────────────────────────────────
  whatsappGetConfig: () => get('/whatsapp/config'),
  whatsappSaveConfig: (data) => post('/whatsapp/config', data),
  whatsappTestConnection: () => post('/whatsapp/test-connection'),
  whatsappSendMessage: (params) => post('/whatsapp/send-message', params),
  whatsappSendTemplate: (params) => post('/whatsapp/send-template', params),
  whatsappMessages: (params) => get('/whatsapp/messages', params),
  whatsappSimulateReply: (params) => post('/whatsapp/simulate-reply', params),

  // ── Integrations ───────────────────────────────────────────────────────────
  getIntegrations: () => get('/integrations'),
  getIntegration: (provider) => get(`/integrations/${provider}`),
  updateIntegration: (provider, data) => put(`/integrations/${provider}`, data),

  // ── Enterprise Storage & Vercel Sync ─────────────────────────────────────
  getStorageStatus: () => get('/storage/status'),
  testStorage: (data) => post('/storage/test', data),
  syncStorageNow: () => post('/storage/sync-now'),
  exportStorageSnapshot: () => get('/storage/export-snapshot'),
  importStorageSnapshot: (snapshot) => post('/storage/import-snapshot', snapshot),

  // ── AI (NVIDIA Nemotron 3 Ultra + Search & Browser) ──────────────────────
  generatePitch: (lead, channel, product) => post('/ai/pitch', { lead, channel, product }),
  smartChannel: (lead) => post('/ai/smart-channel', { lead }),
  testAiConnection: () => post('/ai/test-connection'),
  aiAssistant: (data) => post('/ai/assistant', data),
  aiPageInsight: (data) => post('/ai/page-insight', data),
  aiWebSearch: (data) => post('/ai/web-search', data),
  aiBrowse: (data) => post('/ai/browse', data),
  testIntegration: (provider) => post(`/integrations/${provider}/test`),

  // ── Settings ───────────────────────────────────────────────────────────────
  getSettings: () => get('/settings'),
  saveSettings: (data) => put('/settings', data),

  // ── Dashboard ──────────────────────────────────────────────────────────────
  getDashboardStats: () => get('/dashboard/stats'),

  // ── Audit & Compliance ─────────────────────────────────────────────────────
  getAuditLogs: (params) => get('/audit', params),
  getCompliance: () => get('/compliance'),

  // ── Notifications ──────────────────────────────────────────────────────────
  getNotifications: (limit) => get('/notifications', { limit }),
  markNotificationsRead: (ids) => post('/notifications/mark-read', { ids }),

  // ── Pipeline ───────────────────────────────────────────────────────────────
  getPipelineStages: () => get('/pipeline-stages'),

  // ── Scraper & Clinic Discovery ───────────────────────────────────────────
  searchClinics: (params) => get('/scraper/search', params),
  assignScrapedToCrm: (data) => post('/scraper/assign-crm', data),
  getScraperCities: () => get('/scraper/hierarchy/cities'),
  getScraperZones: (city) => get('/scraper/hierarchy/zones', { city }),
  getScraperLocalities: (city, zone) => get('/scraper/hierarchy/localities', { city, zone }),
  syncScraperHierarchy: (sheetUrl) => post('/scraper/hierarchy/sync', { sheetUrl }),

  // ── Reach Inventory & Master Catalog ──────────────────────────────────────
  getInventoryCities: () => get('/inventory/cities'),
  getInventoryZones: (city) => get('/inventory/zones', { city }),
  getInventorySpecialities: (city, zone) => get('/inventory/specialities', { city, zone }),
  checkInventory: (city, zone, speciality) => get('/inventory/check', { city, zone, speciality }),
  searchInventory: (params) => get('/inventory/search', params),
  getInventoryStats: () => get('/inventory/stats'),
  getNewlyOpenedSlots: (params) => get('/inventory/newly-opened', params),

  // ── Commercial Proposals ──────────────────────────────────────────────────
  createProposal: (data) => post('/proposals', data),
  getProposals: () => get('/proposals'),
  listCommercialProposals: () => get('/proposals'),
  getProposalById: (id) => get(`/proposals/${id}`),
  updateProposalStatus: (id, status) => patch(`/proposals/${id}/status`, { status }),
  generateWhatsAppSummary: (data) => post('/proposals/whatsapp-summary', data),
  listCustomProposals: () => get('/custom-proposals'),
  createCustomProposal: (data) => post('/custom-proposals', data),
  updateCustomProposal: (id, data) => put(`/custom-proposals/${id}`, data),
  deleteCustomProposal: (id) => del(`/custom-proposals/${id}`),
  aiDraftCustomProposal: (data) => post('/custom-proposals/ai-draft', data),

  // ── Autopilot AI Pipeline ─────────────────────────────────────────────────
  getAutopilotQueue: (params) => get('/autopilot/queue', params),
  getAutopilotQueueItem: (id) => get(`/autopilot/queue/${id}`),
  enqueueAutopilot: (data) => post('/autopilot/enqueue', data),
  triggerAutopilotCall: (id) => post(`/autopilot/queue/${id}/trigger-call`),
  triggerAutopilotWhatsApp: (id) => post(`/autopilot/queue/${id}/trigger-whatsapp`),
  triggerManualCall: (data) => post('/autopilot/manual-call', data),
  triggerManualWhatsApp: (data) => post('/autopilot/manual-whatsapp', data),
  advanceAutopilotQueue: (id, data) => post(`/autopilot/queue/${id}/advance`, data),
  transferAutopilotToHuman: (id, data) => post(`/autopilot/queue/${id}/transfer-human`, data),
  retryAutopilotCall: (id) => post(`/autopilot/queue/${id}/retry-call`),
  stepAutopilotQueue: () => post('/autopilot/step'),
  approveAutopilotEmail: (id, data) => post(`/autopilot/queue/${id}/approve-email`, data),
  getAutopilotStats: () => get('/autopilot/stats'),
  runFullAutopilot: (data) => post('/autopilot/run-all', data),
  autoEnqueueScrapedToAutopilot: (data) => post('/autopilot/auto-enqueue-scraped', data),
  getAutomationStatus: () => get('/autopilot/automation-status'),
  getAvailableReachSlots: (params) => get('/autopilot/available-reach-slots', params),

  // ── Leads Batch Actions & Export ──────────────────────────────────────────
  batchActionLeads: (data) => post('/leads/batch-action', data),
  exportLeadsUrl: (params) => `/api/leads/export${qs({ ...params, token: getToken() })}`,

  // ── Proprietary Voice Agent, Telephony & Dual Sentiment ───────────────────
  getVoiceAgentConfig: () => get('/voice-agent/config'),
  saveVoiceAgentConfig: (data) => post('/voice-agent/config', data),
  dialVoiceAgent: (data) => post('/voice-agent/dial', data),
  getVoiceAgentCalls: (params) => get('/voice-agent/calls', params),
  getVoiceAgentCallById: (id) => get(`/voice-agent/calls/${id}`),
  analyzeCallSentiment: (data) => post('/voice-agent/analyze-sentiment', data),
  syncVoiceCall: (id) => post(`/voice-agent/calls/${id}/sync`),
  syncSarvamCall: (attemptId) => post(`/sarvam/calls/${attemptId}/sync`),
  exportVoiceCallsUrl: (params) => `/api/voice-agent/calls/export${qs({ ...params, token: getToken() })}`,
  exportSnapshotUrl: () => `/api/storage/export-snapshot${qs({ token: getToken() })}`,

  // ── Reach Toolkit - ISS Dashboards ─────────────────────────────────────────
  toolkitStatus: () => get('/toolkit/status'),
  toolkitSync: (scope = 'all') => post('/toolkit/sync', { scope }),
  toolkitOrderStatus: (params) => get('/toolkit/order-status', params),
  toolkitRoiPractices: (params) => get('/toolkit/roi-practices', params),
  toolkitRoiOverall: (params) => get('/toolkit/roi-overall', params),
  toolkitSlotHistory: (params) => get('/toolkit/slot-history', params),
  toolkitReachAlerts: (params) => get('/toolkit/reach-alerts', params),

  // ── User Sheets, Reminders & Multi-Channel Alerts ──────────────────────────
  getUserSheets: () => get('/user-sheets'),
  getUserSheetsOverview: (params) => get('/user-sheets/overview', params),
  createUserSheet: (data) => post('/user-sheets', data),
  syncUserSheet: (id, data) => post(`/user-sheets/${id}/sync`, data),
  deleteUserSheet: (id) => del(`/user-sheets/${id}`),

  getReminders: (params) => get('/reminders', params),
  createReminder: (data) => post('/reminders', data),
  updateReminder: (id, data) => patch(`/reminders/${id}`, data),
  sendReminderNow: (id, data) => post(`/reminders/${id}/send`, data),
  dispatchDueReminders: () => post('/reminders/dispatch-due'),
  deleteReminder: (id) => del(`/reminders/${id}`),

  getAlertChannels: () => get('/alerts/channels'),
  sendAlert: (data) => post('/alerts/send', data),
  testAlertChannel: (data) => post('/alerts/test-channel', data),

  // ── SuperAdmin AI Fixer & Developer Studio ─────────────────────────────────
  getDevFixerContext: () => get('/dev-fixer/context'),
  getDevFixerFile: (filePath) => get('/dev-fixer/file', { path: filePath }),
  runDevFixerTests: () => post('/dev-fixer/test-run'),
  analyzeWithDevFixer: (data) => post('/dev-fixer/analyze', data),
  applyDevFixerLocal: (data) => post('/dev-fixer/apply-local', data),
  repairDevFixerRuntime: (action = 'all') => post('/dev-fixer/repair-runtime', { action }),

  // ── Bantu SalesMaster Suite ────────────────────────────────────────────────
  bantuGetSettings: () => get('/bantu/settings'),
  bantuSaveSettings: (data) => put('/bantu/settings', data),
  bantuRedashStatus: () => get('/bantu/redash/status'),
  bantuFetchRedash: (key, params) => get(`/bantu/redash/${key}`, params),
  bantuAmogaStatus: () => get('/bantu/amoga/status'),
  bantuGetOpportunities: (params) => get('/bantu/opportunities', params),
  bantuCheckSop: (data) => post('/bantu/opportunities/check-sop', data),
  bantuCreateOpportunity: (data) => post('/bantu/opportunities', data),
  bantuUpdateOpportunity: (id, data) => put(`/bantu/opportunities/${id}`, data),
  bantuDeleteOpportunity: (id) => del(`/bantu/opportunities/${id}`),
  bantuExportOpportunitiesUrl: () => `/api/bantu/opportunities-export.csv${qs({ token: getToken() })}`,
  bantuGetCallLogs: (params) => get('/bantu/call-logs', params),
  bantuCreateCallLog: (data) => post('/bantu/call-logs', data),
  bantuGetSlotRules: () => get('/bantu/slot-blocks/rules'),
  bantuGetSlotBlocks: (params) => get('/bantu/slot-blocks', params),
  bantuEvaluateSlotBlock: (data) => post('/bantu/slot-blocks/evaluate', data),
  bantuCreateSlotBlock: (data) => post('/bantu/slot-blocks', data),
  bantuSlotBlockAction: (id, data) => post(`/bantu/slot-blocks/${id}/action`, data),
  bantuReleaseExpiredBlocks: () => post('/bantu/slot-blocks/release-expired'),
  bantuGetUfr: (params) => get('/bantu/ufr', params),
  bantuGetRoiOneSide: (params) => get('/bantu/roi-one-side', params),
  bantuGetHeatmap: () => get('/bantu/heatmap'),
  bantuGetExclusions: () => get('/bantu/exclusions'),
  bantuAddExclusion: (data) => post('/bantu/exclusions', data),
  bantuDeleteExclusion: (id) => del(`/bantu/exclusions/${id}`),
  bantuGetCampaigns: () => get('/bantu/campaigns'),
  bantuCreateCampaign: (data) => post('/bantu/campaigns', data),
  bantuUpdateCampaign: (id, status) => patch(`/bantu/campaigns/${id}`, { status }),
  bantuMuseSkills: () => get('/bantu/muse/skills'),
  bantuMuseBriefing: () => get('/bantu/muse/briefing'),
  bantuMuseChat: (prompt, useNemotron = true) => post('/bantu/muse/chat', { prompt, useNemotron }),
  bantuNemotronStatus: () => get('/bantu/nemotron/status'),
  bantuNemotronApproach: (data) => post('/bantu/nemotron/approach', data),
  bantuNemotronMeetingNotes: (data) => post('/bantu/nemotron/meeting-notes', data),
  bantuMuseMemory: () => get('/bantu/muse/memory'),
  bantuSaveMuseMemory: (data) => post('/bantu/muse/memory', data),
  bantuDeleteMuseMemory: (id) => del(`/bantu/muse/memory/${id}`),
  bantuMuseRuns: () => get('/bantu/muse/runs'),
  bantuStartMuseRun: (data) => post('/bantu/muse/runs/start', data),
  bantuStopMuseRun: (id) => post(`/bantu/muse/runs/${id}/stop`),
  bantuExportMuseRunUrl: (id) => `/api/bantu/muse/runs/${id}/export.csv${qs({ token: getToken() })}`,
  bantuVmCommands: (params) => get('/bantu/muse/vm/commands', params),
  bantuVmTasks: () => get('/bantu/muse/vm/tasks'),
  bantuCreateVmTask: (data) => post('/bantu/muse/vm/tasks', data),
  bantuUpdateVmTask: (id, data) => post(`/bantu/muse/vm/tasks/${id}/update`, data),
  bantuDeleteVmTask: (id) => del(`/bantu/muse/vm/tasks/${id}`),

  // ── System ─────────────────────────────────────────────────────────────────
  getSystemEvents: (params) => get('/system/events', params),
  getSystemHealth: () => get('/system/health'),
  getServerStatus: () => get('/system/status'),
};
