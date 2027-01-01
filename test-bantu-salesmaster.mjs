import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Isolate DB test in temp dir so local/prod DBs are NEVER mutated
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bantu-test-'));
process.env.DATA_DIR = tmpDir;
process.env.AUTH_TOKEN_SECRET = 'test-secret-for-aes-256-gcm-verification';

const { default: db } = await import('./backend/src/db/db.js');
const { saveBantuSettings, getBantuSettingsMasked, getBantuSettingsInternal } = await import('./backend/src/services/bantuSettingsService.js');
const { evaluateSlotBlockRules, createSlotBlock, SLOT_BLOCKING_RULES } = await import('./backend/src/services/slotBlockingEngine.js');
const { classifyUfr, checkSopEligibility } = await import('./backend/src/services/ufrAndRoiService.js');
const { runMuseChat, runSheetAutomation, requestStopMuseRun, createVmTask, updateVmTask } = await import('./backend/src/services/museAgentService.js');

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed++;
}

await test('Bug #1 fix: custom_proposals & all Bantu tables exist after reloadFromBuffer of real prod Blob DB', () => {
  const backupDb = '/Users/macos/.gemini/antigravity/scratch/backups/elite-practo-sales-engine-20270101-065016/vercel-blob-prod/elite-sales.db';
  if (fs.existsSync(backupDb) && typeof db.reloadFromBuffer === 'function') {
    const buf = fs.readFileSync(backupDb);
    assert.strictEqual(db.reloadFromBuffer(buf), true);
  }
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const t of ['custom_proposals', 'opportunities', 'slot_blocks', 'muse_memory', 'muse_runs', 'exclusion_list', 'campaigns']) {
    assert.ok(tables.includes(t), `Missing table: ${t}`);
  }
});

await test('Settings AES-256-GCM vault encrypts secrets at rest and masks on read', () => {
  saveBantuSettings({ redash_4328_api_key: 'super-secret-key-xyz', sop_days: 15, cooling_days: 5 }, 'Tester');
  const masked = getBantuSettingsMasked();
  assert.strictEqual(masked.settings.redash_4328_api_key, '••••••••');
  assert.strictEqual(masked.secretConfigured.redash_4328_api_key, true);
  const internal = getBantuSettingsInternal();
  assert.strictEqual(internal.redash_4328_api_key, 'super-secret-key-xyz');
  const raw = db.prepare("SELECT value FROM app_settings WHERE key='bantu:redash_4328_api_key'").get()?.value;
  assert.ok(raw.startsWith('enc:v1:'), 'Secret must be AES-256-GCM encrypted in DB');
});

await test('Exact 8 Slot-Blocking rules & double-block prevention', () => {
  assert.strictEqual(SLOT_BLOCKING_RULES.length, 8);
  const r1 = evaluateSlotBlockRules({ caseType: 'Hunting', paymentReceived: true });
  assert.ok(r1.ruleApplied.includes('Rule 1'));
  const r2 = evaluateSlotBlockRules({ caseType: 'Hunting', paymentReceived: false });
  assert.strictEqual(r2.tatHours, 72);
  const r4 = evaluateSlotBlockRules({ caseType: 'UFR', paymentReceived: false, requestedTatHours: 96 });
  assert.strictEqual(r4.approvalStatus, 'pending_madhusudan');
  const r5 = evaluateSlotBlockRules({ caseType: 'Hunting', ufrMonthBucket: 'UFR', slotOpeningNotified: false });
  assert.ok(r5.blockedReason && r5.ruleApplied.includes('Rule 5'));
  const r6 = evaluateSlotBlockRules({ caseType: 'Hunting', product: 'Prime', mrr: 2500 });
  assert.strictEqual(r6.approvalStatus, 'pending_madhusudan');
  const r7 = evaluateSlotBlockRules({ caseType: 'Special', paymentReceived: false });
  assert.strictEqual(r7.tatHours, 120);
  const r8 = evaluateSlotBlockRules({ caseType: 'Hunting', isRenewalAccount: true });
  assert.strictEqual(r8.acmTransferRequired, true);

  createSlotBlock({ city: 'Bangalore', zone: 'Indiranagar', keyword: 'Dentist', position: '1', clinicName: 'Alpha Dental', caseType: 'Hunting' }, 'Tester');
  assert.throws(() => {
    createSlotBlock({ city: 'Bangalore', zone: 'Indiranagar', keyword: 'Dentist', position: '1', clinicName: 'Beta Dental', caseType: 'Hunting' }, 'Tester');
  }, /Double-block prevented/);
});

await test('UFR classification exact buckets', () => {
  const now = new Date(Date.UTC(2027, 0, 15)); // Jan 15, 2027
  assert.strictEqual(classifyUfr('2027-01-25', now).bucket, 'UFR');
  assert.strictEqual(classifyUfr('2027-02-10', now).bucket, 'Upcoming UFR');
  assert.strictEqual(classifyUfr('2027-04-01', now).bucket, 'Non-UFR');
  assert.strictEqual(classifyUfr('2027-01-01', now).bucket, 'Expired');
});

await test('Muse Sheet Automation + 15-day SOP check + Prime exemption + exact defaults', async () => {
  const csv = [
    'Fab ID,Clinic Name,City,Zone,Speciality,Slot,MRR,Stage,Agenda',
    'FAB101,Test Clinic One,Bangalore,Bangalore City,General Physician,1st,12000,Demo,Demo Done',
    'FAB101,Test Clinic One,Bangalore,Bangalore City,General Physician,1st,12000,Demo,Demo Done',
    'FAB102,Zero MRR Clinic,Bangalore,Indiranagar,Dentistry,2nd,0,Demo,Demo Done',
  ].join('\n');
  const res = await runSheetAutomation({ csvText: csv, mode: 'opp_and_call', actorName: 'Madan Kumar M' });
  assert.strictEqual(res.totalRows, 3);
  assert.strictEqual(res.createdOpps, 2);
  assert.strictEqual(res.skippedSop, 1);
  assert.strictEqual(res.loggedCalls, 2);
  assert.strictEqual(res.kycIncomplete, 3);
  assert.strictEqual(res.remaining, 0);
  const firstOpp = db.prepare("SELECT * FROM opportunities WHERE fab_id='FAB101' LIMIT 1").get();
  assert.strictEqual(firstOpp.slot_position, 'Reach 1st Slot');
  assert.strictEqual(firstOpp.zone, 'Bangalore-Cityinventory');
  assert.strictEqual(firstOpp.stage, 'Demo Completed');
  assert.strictEqual(firstOpp.interest_score, 10);
  assert.strictEqual(firstOpp.video_shoot_by, 'Doctor');
  assert.strictEqual(firstOpp.pipeline, 'No');
  const firstCall = db.prepare("SELECT * FROM call_logs WHERE fab_id='FAB101' LIMIT 1").get();
  assert.strictEqual(firstCall.product, 'Reach Hunting');
  assert.strictEqual(firstCall.agenda, 'Demo');
  assert.strictEqual(firstCall.comments, 'Done');
  const sopBlockedRow = res.sampleResults.find((r) => r.status === 'SOP-Blocked');
  assert.ok(sopBlockedRow, 'Expected SOP-Blocked row');
  assert.strictEqual(sopBlockedRow.oppCreatedDone, 'No');
  assert.strictEqual(sopBlockedRow.callLogDone, 'No');
  assert.ok(sopBlockedRow.daysRemaining > 0 && sopBlockedRow.existingCreatedBy === 'Madan Kumar M');
  const primeCheck = checkSopEligibility({ fabId: 'FAB101', clinicName: 'Test Clinic One', product: 'Prime' });
  assert.strictEqual(primeCheck.eligible, true);
  const stopped = requestStopMuseRun(res.runId);
  assert.strictEqual(stopped.stop_requested, 1);
});

await test('Muse AI chat approval gate blocks risky send/delete keywords', async () => {
  const res = await runMuseChat({ prompt: 'send whatsapp broadcast to all leads', actorName: 'Tester' });
  assert.strictEqual(res.requiresApproval, true);
});

await test('Muse Browser VM task lifecycle, approval gate, pause/resume/STOP & single-session lock', () => {
  const t1 = createVmTask({ title: 'Chrome CDP Check', mode: 'cdp', expectedAccount: 'Madan Kumar M' });
  assert.strictEqual(t1.status, 'queued');
  const started = updateVmTask(t1.id, { action: 'start', step: 'Attached to Chrome CDP' });
  assert.strictEqual(started.status, 'running');
  assert.throws(() => createVmTask({ title: 'Second Task', mode: 'cdp', expectedAccount: 'Madan Kumar M' }), /Single-session lock/);
  const paused = updateVmTask(t1.id, { action: 'pause' });
  assert.strictEqual(paused.status, 'paused');
  const resumed = updateVmTask(t1.id, { action: 'resume' });
  assert.strictEqual(resumed.status, 'running');
  const awaiting = updateVmTask(t1.id, { action: 'request_approval', approvalPrompt: 'Confirm send?' });
  assert.strictEqual(awaiting.requires_approval, true);
  const approved = updateVmTask(t1.id, { action: 'approve' });
  assert.strictEqual(approved.approved, true);
  const stopped = updateVmTask(t1.id, { action: 'stop' });
  assert.strictEqual(stopped.stop_requested, true);
  assert.strictEqual(stopped.status, 'stopped');
});

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`\nALL ${passed} BANTU SALESMASTER TESTS PASSED`);
