import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadModule(path, dependencies) {
  const code = ts.transpile(readFileSync(path, 'utf8'), {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022});
  const exports = {};
  new Function('require','exports',code)(key => {
    if (!dependencies[key]) throw Error('Unexpected import ' + key);
    return dependencies[key];
  }, exports);
  return exports;
}
const shared = loadModule('base44/shared/ownerDraw.ts', {});
function matches(row, query) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some(part => matches(row, part));
    if (value && typeof value === 'object') {
      if ('$exists' in value) return (key in row) === value.$exists;
      if ('$lt' in value) return row[key] < value.$lt;
      if ('$ne' in value) return row[key] !== value.$ne;
      throw Error('Unhandled filter');
    }
    return row[key] === value;
  });
}
function table(records = []) {
  return {
    records, list: async () => structuredClone(records),
    filter: async query => structuredClone(records.filter(row => matches(row, query))),
    update: async (id, patch) => Object.assign(records.find(row => row.id === id), patch),
    updateMany: async (query, { $set }) => {
      const found = records.filter(row => matches(row, query));
      found.forEach(row => Object.assign(row, $set));
      return {updated:found.length};
    },
    create: async fields => {
      const row = {id:'entry-' + records.length, ...fields};
      records.push(row);
      return row;
    },
  };
}
function setup({role = 'admin', balance = 10000, transaction = {}} = {}) {
  const row = {id:'bank-1',date:'2026-12-02',amount:39.99,pending:false,status:'review',merchant:'Example',...transaction};
  const entities = {
    VirtualLedgerEntry: table([{id:'fund',account_id:'dist',amount_cents:balance}]),
    BankTransaction: table([row]), VirtualAccount:table([{id:'dist',kind:'equity',active:true},{id:'ops',kind:'operating'}]),
    Expense: table(), PurchaseOrder: table(),
  };
  const sdk = {auth:{me:async () => ({id:'admin-1',role})}, asServiceRole:{entities}};
  const deps = {'npm:@base44/sdk@0.8.54':{createClientFromRequest:() => sdk}, '../../shared/ownerDraw.ts':shared};
  const handler = loadModule('base44/functions/reviewBankPurchase/entry.ts',deps).default;
  const manual = loadModule('base44/functions/recordExternalFunding/entry.ts',deps).default;
  async function invoke(fn, body) {
    const res = await fn(new Request('https://example.test', {method:'POST', body:JSON.stringify(body)}));
    return {status:res.status, data: await res.json()};
  }
  return {entities,row,post:(changes = {}) => invoke(handler,{action:'owner_draw', transaction_id:row.id,distribution_account_id:'dist',...changes}),
    manual:() => invoke(manual,{account_id:'dist',funding_type:'owner_draw',amount:39.99,funding_date:'2026-12-02',request_id:'manual-12345',memo:'Owner payment'})};
}
test('bank purchase posts once to Distributions with the bank date and amount', async () => {
  const h = setup();
  const both = await Promise.all([h.post({amount:999,date:'2020-01-01'}),h.post()]);
  assert.ok(both.some(r => r.status === 200));
  assert.equal((await h.post()).status,200);
  const ledger = h.entities.VirtualLedgerEntry.records;
  assert.equal(ledger.length,2);
  assert.deepEqual([ledger[1].account_id,ledger[1].amount_cents,ledger[1].occurred_at,ledger[1].source_type],['dist',-3999,'2026-12-02T12:00:00.000Z','owner_draw']);
  assert.deepEqual([h.row.status,h.row.owner_draw_entry_id,h.entities.Expense.records.length],['owner_draw',ledger[1].id,0]);
  assert.equal((await h.post({action:'finalize',category:'other'})).status,400);
});
test('wrong account, non-admin and ineligible rows never post', async () => {
  for (const options of [{role:'user'},{transaction:{pending:true}},{transaction:{amount:-10}},{transaction:{status:'pending_po',po_id:'po'}},{transaction:{status:'ignored'}},{transaction:{status:'matched',expense_id:'e'}}]) {
    const h = setup(options);
    assert.ok((await h.post()).status >= 400);
    assert.equal(h.entities.VirtualLedgerEntry.records.length,1);
    assert.equal(h.entities.Expense.records.length,0);
  }
  const h = setup();
  assert.equal((await h.post({distribution_account_id:'ops'})).status,400);
  assert.equal((await h.post()).status,200);
});
test('concurrent withdrawals serialize ledger writes', async () => {
  const h = setup({balance:3999});
  h.entities.BankTransaction.records.push({...h.row,id:'second'});
  const attempts = await Promise.all([h.post(), h.post({transaction_id:'second'})]);
  assert.equal(attempts.filter(r => r.status === 200).length,1);
  assert.equal(h.entities.VirtualLedgerEntry.records.filter(e => e.source_type === 'owner_draw').length,1);
});
test('bank and manual draws can take Distributions below zero', async () => {
  const h = setup({balance:0});
  assert.equal((await h.post()).status,200);
  assert.equal((await h.manual()).status,200);
  assert.equal((await h.post()).status,200);
  const balance = h.entities.VirtualLedgerEntry.records.reduce((sum, row) => sum + row.amount_cents, 0);
  assert.equal(balance,-7998);
});
test('a manual draw can be linked once without a second withdrawal', async () => {
  const h = setup({balance:3999});
  assert.equal((await h.manual()).status,200);
  const entry = h.entities.VirtualLedgerEntry.records[1];
  assert.equal((await h.post({draw_entry_id:entry.id})).status,200);
  assert.equal(h.row.owner_draw_entry_id,entry.id);
  assert.equal(h.entities.VirtualLedgerEntry.records.length,2);
  h.entities.BankTransaction.records.push({...h.row,id:'other',status:'review',owner_draw_entry_id:''});
  assert.equal((await h.post({transaction_id:'other',draw_entry_id:entry.id})).status,400);
});
test('retry recovers a posted draw when saving the bank audit fails', async () => {
  const h = setup();
  const bank = h.entities.BankTransaction;
  const save = bank.update;
  bank.update = async () => {throw Error('Simulated audit failure')};
  assert.equal((await h.post()).status,400);
  bank.update = save;
  const retry = await h.post({action:'finalize',category:'other'});
  assert.equal(retry.data.status,'owner_draw');
  assert.equal(h.entities.VirtualLedgerEntry.records.length,2);
  assert.equal(h.entities.Expense.records.length,0);
});
test('ordinary expense and ignore actions still work', async () => {
  const h = setup();
  assert.equal((await h.post({action:'finalize',category:'supplies'})).data.status,'matched');
  assert.equal(h.entities.Expense.records[0].category,'supplies');
  assert.equal(h.entities.VirtualLedgerEntry.records.length,1);
  const ignored = setup();
  assert.equal((await ignored.post({action:'ignore'})).data.status,'ignored');
  assert.equal(ignored.entities.Expense.records.length,0);
});
