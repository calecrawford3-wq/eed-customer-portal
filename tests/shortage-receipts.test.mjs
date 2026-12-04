import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const exports = {};
new Function('exports', ts.transpile(
  readFileSync('base44/shared/inventoryReservation.ts', 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
))(exports);
const { consumeReservationsForBuild, allocateReceiptToShortages } = exports;
const matches = (row, where) => Object.entries(where).every(([key, value]) => {
  if (key === '$or') return value.some(condition => matches(row, condition));
  if (value && typeof value === 'object') {
    if ('$in' in value) return value.$in.includes(row[key]);
    if ('$gt' in value) return row[key] > value.$gt;
    if ('$lt' in value) return row[key] < value.$lt;
    if ('$exists' in value) return (key in row) === value.$exists;
    if ('$ne' in value) return !row[key]?.includes(value.$ne);
    throw new Error('Unsupported query');
  }
  return row[key] === value;
});
const res = (id, build_id, part_id, quantity_reserved, quantity_short, estimate_id = build_id) => ({
  id, build_id, estimate_id, part_id, quantity_reserved, quantity_short,
  quantity_consumed: 0, status: 'reserved',
});
function fixture(rows, builds, estimates = []) {
  const stock = ['gasket', 'bolt'].map(id => ({ id, quantity_on_hand: 10 }));
  const filter = rows => async where => rows.filter(row => matches(row, where)).map(row => ({ ...row }));
  const base = { entities: {
    PartReservation: {
      filter: filter(rows),
      update: async (id, patch) => Object.assign(rows.find(row => row.id === id), patch),
    },
    Estimate: { filter: filter(estimates) },
    EngineBuild: { filter: filter(builds) },
    Part: {
      filter: filter(stock),
      updateMany: async (where, patch) => {
        const row = stock.find(item => matches(item, where));
        if (!row) return { updated: 0 };
        Object.assign(row, patch.$set);
        if (patch.$inc) row.quantity_on_hand += patch.$inc.quantity_on_hand;
        if (patch.$addToSet) (row.inventory_operation_keys ??= []).push(patch.$addToSet.inventory_operation_keys);
        return { updated: 1 };
      },
    },
  } };
  return { base, stock };
}
test('override preserves both shortages as history and a later receipt goes only to open demand', async () => {
  const empty = res('old-gasket', 'finishing', 'gasket', 0, 2);
  const mixed = res('old-bolt', 'finishing', 'bolt', 3, 1);
  const openGasket = res('next-gasket', 'active', 'gasket', 0, 2);
  const openBolt = res('next-bolt', 'active', 'bolt', 0, 1);
  const { base, stock } = fixture([empty, mixed, openGasket, openBolt], [
    { id: 'finishing', status: 'testing' }, { id: 'active', status: 'in_progress' },
  ]);
  const input = { build_id: 'finishing', operation_id: 'complete:finishing' };
  assert.equal((await consumeReservationsForBuild(base, input)).blocked, true);
  const result = await consumeReservationsForBuild(base, { ...input, allowShortageOverride: true });
  assert.deepEqual(result.deducted.map(r => r.deducted), [3]);
  assert.equal(stock.find(r => r.id === 'gasket').quantity_on_hand, 10);
  assert.equal(stock.find(r => r.id === 'bolt').quantity_on_hand, 7);
  assert.equal(empty.status, 'released');
  assert.equal(empty.quantity_short, 2);
  assert.equal(empty.quantity_consumed, 0);
  assert.equal(mixed.status, 'consumed');
  assert.equal(mixed.quantity_short, 1);
  assert.equal(mixed.quantity_consumed, 3);
  assert.equal((await consumeReservationsForBuild(base, input)).already_consumed, true);

  for (const [part, id] of [['gasket', 'next-gasket'], ['bolt', 'next-bolt']]) {
    const receipt = await allocateReceiptToShortages(base, { part_id: part, received_qty: 3, operation_id: 'receipt-1' });
    assert.deepEqual(receipt.allocated.map(row => row.reservation_id), [id]);
    assert.ok(receipt.unallocated > 0);
  }
  assert.equal(empty.quantity_short, 2);
  assert.equal(mixed.quantity_short, 1);
});
test('older open shortage records on complete or shipped builds cannot claim new stock', async () => {
  const legacy = res('legacy-gasket', undefined, 'gasket', 0, 2, 'legacy-estimate');
  const shipped = res('shipped-gasket', 'shipped', 'gasket', 0, 4);
  const open = res('open-gasket', 'testing', 'gasket', 0, 3);
  const { base } = fixture([legacy, shipped, open], [
    { id: 'complete', status: 'complete' }, { id: 'shipped', status: 'shipped' }, { id: 'testing', status: 'testing' },
  ], [{ id: 'legacy-estimate', build_id: 'complete' }]);
  const result = await allocateReceiptToShortages(base, { part_id: 'gasket', received_qty: 4, operation_id: 'receipt-2' });
  assert.deepEqual(result.allocated.map(row => row.reservation_id), ['open-gasket']);
  assert.equal(result.unallocated, 1);
  assert.equal(legacy.quantity_short, 2);
  assert.equal(shipped.quantity_short, 4);
});
