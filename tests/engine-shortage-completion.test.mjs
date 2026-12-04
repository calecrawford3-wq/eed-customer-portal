import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { requestEngineCompletion, completionShortages } from '../src/lib/engineCompletion.js';
const read = path => readFileSync(path, 'utf8');
const source = 'base44/functions/completeEngineBuild/entry.ts';
function setup(options = {}) {
  const events = [];
  const shortages = [{ part_id: 'part-1', name: 'Gasket', short: 2 }];
  const consume = async (_base, input) => {
    events.push('check stock');
    if (options.shortage !== false && !input.allowShortageOverride) return { blocked: true, shortages };
    if (options.shortage !== false) await input.onShortageOverride(shortages);
    events.push('deduct reserved stock');
    return { deducted: [{ deducted: 1 }], shortages: options.shortage === false ? [] : shortages };
  };
  const entities = {
    EngineBuild: { filter: async () => [{ id: 'test-build', status: 'testing' }] },
    BuildTask: { update: async () => events.push('override required task') },
    ActivityLog: { create: async value => { if (options.auditFails) throw Error('audit unavailable'); events.push(value); } },
    Invoice: {
      filter: async () => [{ id: 'test-invoice', status: 'sent', due_on_completion: true }],
      update: async (_id, patch) => events.push(patch),
    },
  };
  const sdk = { auth: { me: async () => ({ id: 'staff', role: options.role || 'admin' }) }, asServiceRole: { entities } };
  const modules = {
    'npm:@base44/sdk@0.8.38': { createClientFromRequest: () => sdk },
    '../../shared/inventoryReservation.ts': { consumeReservationsForBuild: consume, chicagoTodayDate: () => '2026-12-04' },
    '../../shared/workflowAssignment.ts': { checkRequiredTasks: async () => options.incomplete ? { blocked: true, incomplete_required: [{ id: 'test-task' }] } : { blocked: false, incomplete_required: [] } },
  };
  let handler;
  const compiled = ts.transpile(read(source), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  new Function('exports', 'require', 'Deno', compiled)({}, path => modules[path], { serve: cb => { handler = cb; } });
  return { events, shortages, send: body => handler(new Request('https://example.test/complete', { method: 'POST', body: JSON.stringify({build_id:'test-build', ...body}) })) };
}
test('completion requires admin and blocks shortages without touching stock or invoice', async () => {
  assert.equal((await setup({ role: 'user' }).send({ allow_shortage_override: true, override_reason: 'customer supplied' })).status, 403);
  const h = setup();
  const response = await h.send({});
  assert.equal(response.status, 409);
  assert.deepEqual(completionShortages(await response.json()), h.shortages);
  assert.deepEqual(h.events, ['check stock']);
});
test('authorized override records shortage and reason before consuming reserved stock, then only changes invoice due date', async () => {
  const h = setup();
  const response = await h.send({ allow_shortage_override: true, override_reason: ' customer supplied ' });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).shortages, h.shortages);
  assert.equal(h.events[0], 'check stock');
  assert.equal(h.events[1].actor, 'staff');
  assert.match(h.events[1].description, /^customer supplied\nShortages: Gasket × 2$/);
  assert.equal(h.events[2], 'deduct reserved stock');
  assert.deepEqual(h.events[3], { due_date: '2026-12-04', due_on_completion: false });
});
test('blank reasons, required tasks, and audit failures do not complete a build', async () => {
  const noReason = setup();
  assert.equal((await noReason.send({ allow_shortage_override: true, override_reason: '  ' })).status, 400);
  assert.deepEqual(noReason.events, []);
  const blocked = setup({ incomplete: true });
  const response = await blocked.send({ allow_shortage_override: true, override_reason: 'supplied' });
  assert.equal((await response.json()).reason, 'incomplete_required_tasks');
  assert.deepEqual(blocked.events, []);
  const audit = setup({ auditFails: true });
  assert.equal((await audit.send({ allow_shortage_override: true, override_reason: 'supplied' })).status, 500);
  assert.deepEqual(audit.events, ['check stock']);
});
test('UI handles success and 409, but does not offer a shortage override for task errors', async () => {
  const blocked = { blocked: true, reason: 'parts_shortage', shortages: [{ part_id: 'p', short: 2 }] };
  const response = await requestEngineCompletion(async (name, body) => {
    assert.equal(name, 'completeEngineBuild');
    assert.deepEqual(body, { build_id: 'b' });
    throw { response: { data: blocked } };
  }, 'b');
  assert.deepEqual(completionShortages(response), blocked.shortages);
  assert.equal(completionShortages({ ...blocked, reason: 'incomplete_required_tasks' }), null);
  const success = await requestEngineCompletion(async (_name, body) => {
    assert.deepEqual(body, { build_id: 'b', allow_shortage_override: true, override_reason: 'supplied' });
    return { data: { success: true } };
  }, 'b', ' supplied ');
  assert.equal(success.success, true);
});
test('guided final completion uses shared operation, not the generic stage bypass', () => {
  const finish = read('src/components/jobs/FinishStageButton.jsx');
  assert.match(finish, /moveJobStage\(job, result.nextStage, build, \{ shortageReason \}\)/);
  assert.match(finish, /!requiresComponentVerification && <Button/);
  const reservation = read('base44/shared/inventoryReservation.ts');
  assert.match(reservation, /\$inc: \{ quantity_on_hand: -consumeQty \}/);
  assert.match(reservation, /movementKey = `consume:\$\{r.id\}`/);
  const consume = reservation.slice(reservation.indexOf('async function consumeReservationsForBuild'),reservation.indexOf('// --- Allocate receipt'));
  assert.doesNotMatch(consume, /quantity_short\s*:/);
});
