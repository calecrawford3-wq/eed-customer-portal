import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSharedDocumentWrite, canAutosaveDocument, persistSharedDocumentDraft } from '../src/lib/sharedDocumentDraft.js';

const base = { id: 'draft-1', status: 'draft', updated_date: 'rev1', notes: 'Original', payments: [], applied_credits: 0 };
const write = (updates, kind = 'estimate', baseline = base) =>
  buildSharedDocumentWrite({ kind, id: 'draft-1', revision: baseline.updated_date, baseline, current: { ...baseline, ...updates } });

test('both document types write only the changed content using native record, original version, and original field values', () => {
  for (const kind of ['estimate', 'invoice']) {
    const result = write({ notes: 'Shared draft', total: 20 }, kind);
    assert.deepEqual(result.patch, { notes: 'Shared draft', total: 20 });
    assert.equal(result.query.id, 'draft-1');
    assert.equal(result.query.status, 'draft');
    assert.equal(result.query.updated_date, 'rev1');
    assert.equal(result.query.notes, 'Original');
    assert.equal(result.query.total, null);
    const lines = write({ line_items: ['new'] }, kind, { ...base, line_items: [] });
    assert.deepEqual(lines.query.line_items, { $eq: [] });
  }
});
test('new documents, previously published documents, paid/credit/linked records and sensitive edits are excluded', () => {
  assert.equal(canAutosaveDocument(base, null), false);
  assert.equal(canAutosaveDocument(base, 'different-id'), false);
  for (const excluded of [
    { status: 'sent' }, { status: 'paid' }, { status: 'approved' }, { public_access_token: 'public' },
    { guest_payment_token: 'guest' }, { comparison_public_token: 'comparison' },
    { amount_paid: 1 }, { applied_credits: 1 }, { payments: [{ amount: 25 }] }, { deposit_paid: true },
    { invoice_id: 'linked' }, { estimate_id: 'linked' }, { build_id: 'linked' }, { is_combined: true },
    { archived: true }, { stripe_conversion_claim: 'claimed' }, { due_on_completion: true },
  ]) assert.equal(write({ notes: 'Draft' }, 'estimate', { ...base, ...excluded }), null, JSON.stringify(excluded));
  for (const edits of [
    { notes: 'Updated', customer_id: 'different-customer' },
    { notes: 'Updated', payments: [{ amount: 5 }] },
    { notes: 'Updated', is_engine_build: true },
    { notes: 'Updated', status: 'approved' },
    { notes: 'Updated', invoice_number: 'different-invoice' },
  ]) assert.equal(write(edits), null, JSON.stringify(edits));
});
const valuesEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function memoryEntity(initial) {
  let row = initial;
  return {
    get: async () => ({ ...row }),
    updateMany: async (predicates, { $set }) => {
      function match(query) {
        return Object.entries(query).every(([key, pred]) => {
          if (key === '$and') return pred.every(match);
          if (key === '$or') return pred.some(match);
          if (pred?.$in) return pred.$in.some(item => item === null ? row[key] == null : valuesEqual(item, row[key]));
          if (pred && '$size' in Object(pred)) return row[key]?.length === pred.$size;
          if (pred && '$eq' in Object(pred)) return valuesEqual(pred.$eq, row[key]);
          return pred === null ? row[key] == null : valuesEqual(pred, row[key]);
        });
      }
      const matched = match(predicates);
      if (!matched) return { updated: 0 };
      row = { ...row, ...$set, updated_date: 'rev2' };
      return { updated: 1 };
    },
  };
}
test('issue, token creation and concurrent edit win over any stale autosave, without writing or retrying', async () => {
  const intent = write({ notes: 'My edit' });
  for (const change of [
    { status: 'sent' }, { status: 'approved' }, { status: 'paid' },
    { public_access_token: 'public' }, { guest_payment_token: 'guest' },
    { updated_date: 'another-editor' }, { notes: 'Their edit' }, { payments: [{ amount: 5 }] },
  ]) {
    const latest = { ...base, ...change };
    const entity = memoryEntity(latest);
    assert.deepEqual(await persistSharedDocumentDraft(entity, intent), { conflict: true }, JSON.stringify(change));
    assert.deepEqual(await entity.get(), latest);
  }
});
test('the first acknowledged write is visible to another editor, and its competing stale write is rejected', async () => {
  const entity = memoryEntity(base);
  const first = write({ notes: 'First writer' });
  const second = write({ notes: 'Stale writer' });
  assert.deepEqual(await persistSharedDocumentDraft(entity, first), { revision: 'rev2' });
  assert.equal((await entity.get()).notes, 'First writer');
  assert.deepEqual(await persistSharedDocumentDraft(entity, second), { conflict: true });
});
test('no portal-save acknowledgement without a confirmed matching server version', async () => {
  const mutation = write({ notes: 'My edit' });
  const entity = { updateMany: async () => ({ updated: 1 }), get: async () => ({ ...base, notes: 'My edit' }) };
  assert.deepEqual(await persistSharedDocumentDraft(entity, mutation), { conflict: true });
});
test('native rows are admin-only, and customer reads omit drafts', () => {
  for (const kind of ['Estimate', 'Invoice']) {
    const schema = JSON.parse(readFileSync(new URL('../base44/entities/' + kind + '.jsonc', import.meta.url), 'utf8'));
    for (const op of ['read', 'create', 'update', 'delete']) assert.deepEqual(schema.rls[op], { user_condition: { role: 'admin' } });
  }
  const list = readFileSync(new URL('../base44/functions/getPortalData/entry.ts', import.meta.url), 'utf8');
  assert.match(list, /estimates: owned\(estimatesRes\)\.filter\(.*\["sent", "approved", "declined", "expired"\]/);
  assert.match(list, /invoices: owned\(invoicesRes\)\.filter\(.*\["sent", "partial", "paid", "overdue", "void"\]/);
  const detail = readFileSync(new URL('../base44/functions/portalDocument/entry.ts', import.meta.url), 'utf8');
  assert.match(detail, /if \(!visible\) return Response\.json\(\{ error: 'This document has not been shared yet'/);
});
