import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = path => readFileSync(path, 'utf8');
function load(path, requires = {}) {
  const exports = {};
  const compiled = ts.transpile(read(path), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  new Function('exports', 'require', compiled)(exports, path => requires[path] || {});
  return exports;
}
function fixture() {
  const app = { id: 'application', customer_id: 'customer', customer_engine_id: 'engine', build_id: 'build', offer_id: 'offer', application_number: 'EAF-2026-9999', status: 'approved', platform_id: 'platform' };
  const offer = { id: 'offer', application_id: app.id, customer_id: app.customer_id, customer_engine_id: '', build_id: '', status: 'viewed', line_items: [{ item_name: 'Gasket', part_id: 'p1', quantity: 2, unit_price: 150 }], payments: [] };
  const engine = { id: 'engine', customer_id: 'customer', platform_id: 'platform', engine_serial_number: 'TEST123' };
  const build = { id: 'build', build_number: app.application_number, customer_id: app.customer_id, customer_engine_id: engine.id, platform_id: engine.platform_id };
  const jobs = [];
  const builds = [build];
  const estimates = [];
  const match = (row, q) => Object.entries(q).every(([key, v]) => key === '$or' ? v.some(clause => match(row, clause)) : v === null ? row[key] == null : v && typeof v === 'object' ? row[key] < v.$lt : row[key] === v);
  const table = rows => ({
    filter: async q => rows.filter(r => match(r, q)).map(r => structuredClone(r)),
    update: async (id, patch) => Object.assign(rows.find(r => r.id === id), patch),
    updateMany: async (q, patch) => {
      const affected = rows.filter(row => match(row, q));
      affected.forEach(row => {
        Object.assign(row, patch.$set);
        for (const [key, value] of Object.entries(patch.$push || {})) (row[key] ??= []).push(value);
      });
      return { updated: affected.length };
    },
    create: async value => {
      const row = { id: 'new-' + (rows.length + 1), ...value };
      rows.push(row);
      return row;
    },
  });
  const svc = {
    EngineAssistanceApplication: table([app]), EngineAssistanceOffer: table([offer]),
    CustomerEngine: table([engine]), EngineBuild: table(builds), Job: table(jobs), Estimate: table(estimates),
    Customer: table([{ id: 'customer', first_name: 'Fixture' }]),
    EngineAssistanceInternalLoan: table([]),
  };
  const sdk = { asServiceRole: { entities: svc }, auth: { me: async () => ({role: 'admin', email: 'staff@example.test'}) } };
  const m = load('base44/shared/engineAssistance.ts');
  const require = {
    'npm:@base44/sdk@0.8.54': { createClientFromRequest: () => sdk },
    '../../shared/engineAssistance.ts': {
      ...m,
      ensureSettings: async () => ({}),
      offerPaymentPlan: o => ({ totals: m.computeOfferTotals(o), deposit_verified: false, deposit_amount: 150 }),
    }
  };
  const admin = load('base44/functions/engineAssistanceAdmin/entry.ts', require).default;
  const send = (data = {}, action = 'create_job') => admin(new Request('https://example.test', { method: 'POST', body: JSON.stringify({
    action, data: { offer_id: offer.id, application_id: app.id, ...data }
  }) }));
  return { app, offer, engine, build, builds, jobs, estimates, sdk, send, m };
}

test('admin override links the existing build and creates one job without funding the offer', async () => {
  const f = fixture();
  assert.equal((await f.send()).status, 409);
  assert.equal(f.jobs.length, 0);
  const response = await f.send({ authorized: true });
  assert.equal(response.status, 200, await response.clone().text());
  const { job_id, payment_pending } = await response.json();
  assert.equal(payment_pending, true);
  assert.equal(f.offer.build_id, f.build.id);
  assert.equal(f.offer.job_id, job_id);
  assert.equal(f.app.job_id, job_id);
  const job = f.jobs[0];
  assert.equal(job.stage, 'queued');
  assert.equal(job.estimate_id, f.estimates[0].id);
  assert.equal(f.estimates[0].total, 300);
  assert.equal(f.estimates[0].status, 'draft');
  assert.equal(f.estimates[0].public_access_token, undefined);
  assert.deepEqual(f.estimates[0].payments, []);
  assert.equal(job.is_active, true);
  assert.equal(job.deposit_met, false);
  assert.equal(job.deposit_met_at, undefined);
  assert.deepEqual(job.secondary_tags, ['awaiting_deposit']);
  assert.equal(f.m.computeOfferTotals(f.offer).balance_due, 300);
  assert.equal(f.offer.status, 'viewed');
  assert.equal(f.app.status, 'approved');
  assert.deepEqual(f.offer.payments, []);
  assert.equal(f.offer.audit_trail.at(-1).action, 'job_opened_payment_pending');
  assert.equal((await (await f.send({ authorized: true })).json()).job_id, job_id);
  assert.equal(f.jobs.length, 1);
});

test('the combined action creates a build from the linked engine without asking for its serial again', async () => {
  const f = fixture();
  f.app.build_id = '';
  f.builds.length = 0;
  const response = await f.send({ authorized: true }, 'create_build_and_job');
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(f.builds.length, 1);
  assert.equal(f.builds[0].engine_serial_number, 'TEST123');
  assert.equal(f.offer.build_id, f.builds[0].id);
  assert.equal(f.jobs[0].build_id, f.builds[0].id);
  assert.equal(f.offer.payments.length, 0);
});

test('a concurrent job creation claim does not create duplicate jobs', async () => {
  const f = fixture();
  const offer = await f.m.resolveAssistanceBuild(f.sdk, f.offer, f.app, 'Staff');
  await Promise.all([f.m.ensureAssistanceJob(f.sdk, offer, 'Staff', { early: true }),
    f.m.ensureAssistanceJob(f.sdk, offer, 'Staff', { early: true })]);
  assert.equal(f.jobs.length, 1);
  assert.equal(f.offer.job_id, f.jobs[0].id);
});

test('an existing same-build estimate is linked instead of creating a duplicate', async () => {
  const f = fixture();
  f.estimates.push({ id: 'existing-estimate', estimate_number: 'EST-001', build_id: f.build.id, customer_id: f.app.customer_id, customer_engine_id: f.engine.id, status: 'draft' });
  const response = await f.send({ authorized: true });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(f.estimates.length, 1);
  assert.equal(f.jobs[0].estimate_id, 'existing-estimate');
});

test('an earlier assistance job gets its estimate without leaving the shop queue', async () => {
  const f = fixture();
  const job = { id: 'current-job', build_id: f.build.id, customer_id: f.app.customer_id, customer_engine_id: f.engine.id,
    stage: 'queued', is_active: true, deposit_met: false };
  f.jobs.push(job);
  f.offer.job_id = job.id;
  const response = await f.send({ authorized: true });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(f.estimates.length, 1);
  assert.equal(job.estimate_id, f.estimates[0].id);
  assert.equal(job.stage, 'queued');
  assert.equal(job.deposit_met, false);
});

test('non-admin, draft, expired, mismatched or conflicting jobs cannot be opened', async () => {
  let f = fixture();
  f.sdk.auth.me = async () => ({ role: 'user' });
  assert.equal((await f.send({ authorized: true })).status, 403);
  for (const issue of ['draft', 'expired', 'foreign', 'active']) {
    f = fixture();
    if (issue === 'draft') f.offer.status = 'draft';
    if (issue === 'expired') f.offer.expires_on = '2000-01-01';
    if (issue === 'foreign') f.build.customer_id = 'other';
    if (issue === 'active') f.jobs.push({ id: 'other', build_id: 'different', customer_engine_id: 'engine', stage: 'queued' });
    assert.equal((await f.send({ authorized: true })).status, 409);
    assert.equal(f.jobs.length, issue === 'active' ? 1 : 0);
  }
});

test('verified funding can update the existing early job rather than opening a duplicate', async () => {
  const f = fixture();
  const opened = await f.send({ authorized: true });
  const { job_id } = await opened.json();
  f.offer.payments.push({ amount: 300 });
  f.offer.status = 'paid';
  assert.equal(await f.m.ensureAssistanceJob(f.sdk, f.offer, 'Stripe'), job_id);
  assert.equal(f.jobs.length, 1);
  assert.equal(f.jobs[0].deposit_met, true);
  assert.deepEqual(f.jobs[0].secondary_tags, []);
});

test('PO offer sourcing remains draft-only and pickup still considers the assistance balance', () => {
  const po = read('src/pages/PurchaseOrderDetail.jsx');
  assert.match(po, /job_id: sourceJob.id, build_id: sourceJob.build_id/);
  assert.match(po, /sourceOffer.line_items/);
  assert.match(po, /l.is_core_credit \|\| l.core_id/);
  const pickup = read('base44/functions/finalizeJobPickup/entry.ts');
  assert.match(pickup, /Math.max\(totalBalance, assistanceBalance\)/);
  assert.match(pickup, /!overrideReason && outstandingBalance > 0.01/);
});
