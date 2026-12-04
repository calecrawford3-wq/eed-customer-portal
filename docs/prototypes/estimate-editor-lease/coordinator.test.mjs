import test from 'node:test';
import assert from 'node:assert/strict';
import { planEstimateLease, commitEstimateLease } from './coordinator.mjs';

const casey = { role: 'admin', activeStaff: true, id: 'u1', full_name: 'Casey' };
const jordan = { role: 'admin', activeStaff: true, id: 'u2', full_name: 'Jordan' };
const ca = '10000000-0000-4000-8000-000000000000';
const jo = '20000000-0000-4000-8000-000000000000';
const base = { id: 'the-estimate', status: 'draft', updated_date: 'rev-0', notes: 'old' };
const plan = (row, action, extra = {}) => planEstimateLease({ row, actor: casey, session: ca, action, now: 6000, nonce: 'second-version', ...extra });
function store(initial = base) {
  let row = initial;
  let revisions = 0;
  const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const entity = {
    async updateMany(query, update) {
      function matches(q) {
        return Object.entries(q).every(([key, value]) => {
          if (key === '$and') return value.every(matches);
          if (key === '$or') return value.some(matches);
          if (value && Object.hasOwn(value,'$eq')) return eq(row[key], value.$eq);
          if (value && Object.hasOwn(value,'$size')) return row[key]?.length === value.$size;
          if (value?.$in) return value.$in.some(v => v === null ? row[key] == null : eq(v,row[key]));
          return value === null ? row[key] == null : eq(row[key], value);
        });
      }
      if (!matches(query)) return { updated: 0 };
      row = { ...row, ...update.$set, updated_date: 'rev-' + (++revisions) };
      return { updated: 1 };
    },
  };
  return { entity, read: () => structuredClone(row), exec: async(p) => commitEstimateLease(entity,p) };
}
async function setup() {
  const state = store();
  const acquired = await state.exec(plan(state.read(), 'acquire', { now: 1000, nonce: 'first-version' }));
  assert.equal(acquired.status,'acquired');
  return state;
}
const jordanFrom = (row, action, extra = {}) => plan(row, action, { actor: jordan, session: jo, ...extra });

test('competing same-row acquisitions cannot both win; second devices observe read-only', async () => {
  const state = store();
  const a = plan(base,'acquire'), b = jordanFrom(base,'acquire');
  const outcomes = await Promise.all([state.exec(a),state.exec(b)]);
  assert.deepEqual(outcomes.map(x => x.status).sort(), ['acquired','changed_retry']);
  const peek = jordanFrom(state.read(),'observe');
  assert.equal(peek.status,'read_only');
  assert.equal(peek.presence.editor,'Casey');
  assert.equal(Object.hasOwn(peek.presence,'session'),false);
  assert.equal(jordanFrom(state.read(),'save').status,'read_only');
  assert.equal(plan(state.read(),'observe',{ session: jo }).status,'read_only');
});
test('a takeover is only a request until the owner atomically saves and transfers', async () => {
  const state = await setup();
  const lastOpen = state.read();
  assert.equal((await state.exec(jordanFrom(lastOpen,'request_takeover'))).status,'takeover_pending');
  const pending = state.read();
  assert.equal(pending.staff_edit_lease.holder,casey.id);
  assert.equal(pending.notes,'old');
  const staged = { ...lastOpen, notes:'latest pending edit' };
  assert.equal(plan(pending,'handoff',{ before:lastOpen, current:staged, expectedActivity:'first-version' }).status,'stale_snapshot');
  const handoff = plan(pending,'handoff',{
    before:lastOpen, current:staged, expectedActivity:pending.staff_edit_lease.nonce, now:8000, nonce:'handoff',
  });
  assert.equal((await state.exec(handoff)).status,'handed_off');
  assert.equal(state.read().notes,'latest pending edit');
  assert.equal(state.read().staff_edit_lease.holder,jordan.id);
  assert.equal(state.read().staff_edit_lease.lastActivity,8000);
  assert.equal(plan(state.read(),'save').status,'read_only');
  assert.equal((await state.exec(handoff)).status,'changed_retry');
});
test('expired and disconnected holders are not evicted or permitted to write without resuming', async () => {
  const state = await setup();
  const row = state.read();
  assert.equal(jordanFrom(row,'request_takeover',{now:60000}).status,'offline_hold');
  assert.equal(plan(row,'save',{now:60000}).status,'lease_expired');
  assert.equal(plan(row,'release',{now:60000}).status,'lease_expired');
  assert.equal(jordanFrom(row,'resume',{now:60000}).status,'read_only');
  assert.equal((await state.exec(plan(row,'resume',{now:60000,nonce:'resumed'}))).status,'resumed');
  assert.equal(state.read().staff_edit_lease.holder,casey.id);
});
test('released lease can be acquired; pending or expired requests do not silently evict', async () => {
  const state = await setup();
  const first = state.read();
  await state.exec(jordanFrom(first,'request_takeover'));
  const pending = state.read();
  const safe = { before:first,current:first,expectedActivity:pending.staff_edit_lease.nonce };
  assert.equal(plan(pending,'release',safe).status,'flush_requested');
  await state.exec(plan(pending,'heartbeat',{now:29000,nonce:'heartbeat'}));
  const newest = state.read();
  const confirmed = { ...safe, expectedActivity:newest.staff_edit_lease.nonce, now:48000 };
  assert.equal(plan(newest,'handoff',confirmed).status,'request_expired');
  assert.equal((await state.exec(plan(newest,'release',confirmed))).status,'released');
  assert.equal((await state.exec(jordanFrom(state.read(),'acquire'))).status,'acquired');
});
test('ineligible, misidentified and off-band revisions do not allow handoffs and saves', async () => {
  for (const actor of [null,{ ...casey, role:'user' },{ ...casey, activeStaff:false }]) assert.equal(plan(base,'acquire',{actor}).status,'forbidden');
  assert.equal(plan({ ...base, status:'sent' },'acquire').status,'not_editable');
  const state = await setup();
  const first = state.read();
  await state.exec(jordanFrom(first,'request_takeover'));
  const pending = state.read();
  const status = { before:first, expectedActivity:pending.staff_edit_lease.nonce };
  assert.equal(plan(pending,'handoff',{ ...status, current:{ ...first, deposit_paid:true } }).status,'save_required');
  assert.equal(plan({ ...pending, notes:'off-band edit' },'handoff',{ ...status,current:first }).status,'stale_snapshot');
  assert.equal(plan(pending,'handoff',status).status,'save_required');
});

for (const { name, change } of [
  { name: 'an authorized cash payment', change: { payments: [{ amount: 75, method: 'cash' }] } },
  { name: 'an authorized customer approval', change: { status: 'approved' } },
]) {
  test('a prepared handoff cannot overwrite ' + name, async () => {
    const state = await setup();
    const before = state.read();
    await state.exec(jordanFrom(before, 'request_takeover'));
    const pending = state.read();
    const current = { ...before, notes: 'local edit awaiting confirmation' };
    const options = { before, current, expectedActivity: pending.staff_edit_lease.nonce };
    const planned = plan(pending, 'handoff', options);
    assert.equal(planned.status, 'handed_off');
    assert.deepEqual(await state.entity.updateMany({ id: pending.id, updated_date: pending.updated_date }, { $set: change }), { updated: 1 });
    assert.equal((await state.exec(planned)).status, 'changed_retry');
    assert.equal(plan(state.read(), 'handoff', options).status, 'not_editable');
    assert.equal(state.read().staff_edit_lease.holder, casey.id);
    assert.equal(state.read().notes, 'old');
    for (const [key, value] of Object.entries(change)) assert.deepEqual(state.read()[key], value);
    assert.equal(current.notes, 'local edit awaiting confirmation');
  });
}

test('a delayed former-editor write cannot overwrite edits acknowledged after takeover', async () => {
  const state = await setup();
  const before = state.read();
  const delayed = plan(before, 'save', { before, current: { ...before, notes: 'old editor delayed' }, expectedActivity: before.staff_edit_lease.nonce });
  assert.equal(delayed.status, 'saved');
  await state.exec(jordanFrom(before, 'request_takeover'));
  const pending = state.read();
  assert.equal((await state.exec(plan(pending, 'handoff', {
    before, current: { ...before, notes: 'old editor final' }, expectedActivity: pending.staff_edit_lease.nonce,
  }))).status, 'handed_off');
  const handed = state.read();
  assert.equal((await state.exec(jordanFrom(handed, 'save', {
    before: handed, current: { ...handed, notes: 'new editor accepted' }, expectedActivity: handed.staff_edit_lease.nonce,
  }))).status, 'saved');
  assert.equal((await state.exec(delayed)).status, 'changed_retry');
  assert.equal(state.read().notes, 'new editor accepted');
});
