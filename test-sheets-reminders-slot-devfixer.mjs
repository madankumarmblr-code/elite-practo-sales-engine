import { createApp } from './backend/src/app.js';
import { bootstrap } from './backend/src/db/seed.js';
import db from './backend/src/db/db.js';
import { issueAuthToken } from './backend/src/auth/token.js';
import { parseCsvMatrix, normalizeGoogleSheetCsvUrl, getSheetsOverview } from './backend/src/services/userSheetsService.js';

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
  console.log(`✓ ${msg}`);
}

async function req(app, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const srv = app.listen(0, async () => {
      const url = `http://127.0.0.1:${srv.address().port}${path}`;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      try {
        const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const data = await r.json().catch(() => null);
        srv.close(() => resolve({ status: r.status, data }));
      } catch (e) {
        srv.close(() => reject(e));
      }
    });
  });
}

async function run() {
  bootstrap();
  const app = createApp();

  const superAdmin = db.prepare("SELECT * FROM users WHERE role = 'superadmin' LIMIT 1").get();
  const agent = db.prepare("SELECT * FROM users WHERE role != 'superadmin' LIMIT 1").get();
  assert(Boolean(superAdmin), 'SuperAdmin exists');
  const adminToken = issueAuthToken(superAdmin).token;
  const agentToken = agent ? issueAuthToken(agent).token : null;

  // 1. Google Sheet URL normalization & CSV parsing (pipelines, follows, lines, category, order, user)
  const normUrl = normalizeGoogleSheetCsvUrl('https://docs.google.com/spreadsheets/d/abc123XYZ/edit#gid=456');
  assert(normUrl === 'https://docs.google.com/spreadsheets/d/abc123XYZ/export?format=csv&gid=456', 'Google Sheet URL normalizes to CSV export URL');

  const parsed = parseCsvMatrix('Name,Order ID,User,Pipeline,Follows,Lines,Category\nDr. Rao,ORD-99,Karan,proposal,Call Friday,Practo Reach,Dermatology');
  assert(parsed.rows.length === 1 && parsed.rows[0].Pipeline === 'proposal' && parsed.rows[0].Follows === 'Call Friday', 'CSV matrix parses pipeline & follows');

  // 2. Leads filtering by category & sortBy
  const leadCreate = await req(app, 'POST', '/api/leads', {
    name: 'Dr. Category Test',
    phone: '+919900112233',
    category: 'Dermatology',
    productLine: 'Practo Reach Spotlight',
    orderId: 'ORD-778',
    assignedTo: 'Karan Patel',
    followUpAt: new Date(Date.now() + 3600000).toISOString(),
  }, adminToken);
  assert(leadCreate.status === 201 && leadCreate.data.category === 'Dermatology', 'Lead created with category, productLine & orderId');

  const leadList = await req(app, 'GET', '/api/leads?category=Dermatology&sortBy=order_id', null, adminToken);
  assert(leadList.status === 200 && leadList.data.leads.some((l) => l.id === leadCreate.data.id), 'Leads filter by category & sortBy=order_id');
  await req(app, 'DELETE', `/api/leads/${leadCreate.data.id}`, null, adminToken);

  // 3. Reminders CRUD & Multi-channel In-App send
  const remCreate = await req(app, 'POST', '/api/reminders', {
    userId: superAdmin.id,
    title: 'Follow up Indiranagar Slot',
    category: 'Renewal',
    pipelineStage: 'proposal',
    productLine: 'Reach',
    orderId: 'ORD-778',
    channels: ['in_app'],
    sendImmediately: true,
  }, adminToken);
  assert(remCreate.status === 201 && remCreate.data.reminder.status === 'sent', 'Reminder created and sent via in_app');
  await req(app, 'DELETE', `/api/reminders/${remCreate.data.reminder.id}`, null, adminToken);

  // 4. Alert channels readiness & send
  const chStatus = await req(app, 'GET', '/api/alerts/channels', null, adminToken);
  assert(chStatus.status === 200 && chStatus.data.in_app.configured === true, 'Alert channels readiness returns 200');

  // 5. Missing GET /api/proposals/:id check & AI snapshot check
  const propsList = await req(app, 'GET', '/api/proposals', null, adminToken);
  assert(propsList.status === 200, 'GET /api/proposals returns 200');
  const prop404 = await req(app, 'GET', '/api/proposals/nonexistent_id', null, adminToken);
  assert(prop404.status === 404, 'GET /api/proposals/:id implemented (404 on unknown ID)');

  // 6. SuperAdmin AI Fixer & Dev Studio RBAC + Self-Test Runner
  if (agentToken) {
    const denied = await req(app, 'GET', '/api/dev-fixer/context', null, agentToken);
    assert(denied.status === 403, 'Non-superadmin rejected from /api/dev-fixer/context');
  }
  const devCtx = await req(app, 'GET', '/api/dev-fixer/context', null, adminToken);
  assert(devCtx.status === 200 && Array.isArray(devCtx.data.files) && devCtx.data.files.length > 0, 'SuperAdmin /api/dev-fixer/context returns source files');

  const testRun = await req(app, 'POST', '/api/dev-fixer/test-run', {}, adminToken);
  assert(testRun.status === 200 && testRun.data.ok === true && testRun.data.failed === 0, 'SuperAdmin self-test runner passes all checks');

  // 7. Scraper search deduplication (insert duplicate phone/name rows and verify single clinic returned)
  const dupCity = 'TestDedupCity';
  const dupPhone = '+919988776655';
  const tsNow = new Date().toISOString();
  db.prepare("DELETE FROM scraped_clinics WHERE city = ?").run(dupCity);
  db.prepare(`
    INSERT INTO scraped_clinics (id, clinic_name, city, locality, speciality, owner_phone, reception_phone, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'dup_1', 'Apex Skin Clinic', dupCity, 'Zone A', 'Dermatology', dupPhone, dupPhone, tsNow, tsNow,
    'dup_2', 'Apex Skin Clinic', dupCity, 'Zone A', 'Dermatology', dupPhone, dupPhone, tsNow, tsNow
  );
  const scraperRes = await req(app, 'GET', `/api/scraper/search?city=${dupCity}&locality=Zone%20A&speciality=Dermatology`, null, adminToken);
  db.prepare("DELETE FROM scraped_clinics WHERE city = ?").run(dupCity);
  assert(scraperRes.status === 200 && scraperRes.data.clinics.length === 1, 'Lead Scraper deduplicates duplicate phone/clinic rows');

  const overview = getSheetsOverview({ groupBy: 'user' });
  assert(Array.isArray(overview.groups), 'getSheetsOverview returns groups');

  console.log('\n🎉 All new feature & regression tests passed!');
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
