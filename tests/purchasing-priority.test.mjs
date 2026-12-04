import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
const exports={};
const source=readFileSync('base44/shared/purchasingPriority.ts','utf8');
new Function('exports', ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(exports);
const {purchasingNeeds}=exports;
const receipt={source_type:'manual_document_payment',source_id:'i',transaction_key:'manual-document:invoice:i:0',amount_cents:300000,occurred_at:'2026-12-04'};
const mock=()=>({
  jobs:[{id:'j',estimate_id:'e',build_id:'b',invoice_ids:['i']},{id:'aid',estimate_id:'e2',build_id:'b2',invoice_ids:[]}],
  estimates:[{id:'e',estimate_number:'EST-123',build_id:'b'},{id:'e2',estimate_number:'EST-EAF-2026-2222',build_id:'b2'}],
  invoices:[{id:'i',estimate_id:'e',build_id:'b',status:'sent'}],manualPayments:[],
  pos:[{id:'po',status:'sent',supplier_id:'supplier',notes:'Auto-generated from EST-123',total:719.68,order_date:'2026-12-04'},
    {id:'extra',status:'sent',supplier_id:'supplier',notes:'Auto-generated from EST-EAF-2026-2222',total:985.20,order_date:'2026-12-04'}],
  expenses:[],ledger:[receipt],reserveId:'reserve',reserveBalance:0,cutoff:Date.parse('2026-11-18'),
  paymentKey:receipt.transaction_key,
});
test('reserve for a sent PO from the matching manual invoice receipt; ignore the unpaid Assistance job',()=>{
  assert.deepEqual(purchasingNeeds(mock()),[{jobId:'j',cents:71968,reserved:0}]);
  const sync = readFileSync('base44/functions/syncAccounting/entry.ts','utf8');
  assert.match(sync,/await reserveOpenPurchasing\(key,cents,at\);\n  if\(monthly.length\)await allocateAvailable/);
});
test('ignore already funded or booked PO spend, drafts, sandbox and a conflicted link',()=>{
  const a=mock();
  a.ledger.push({source_type:'purchasing_reserve',source_id:'j',account_id:'reserve',amount_cents:71968,occurred_at:'2026-12-04'});
  a.reserveBalance=71968;
  assert.deepEqual(purchasingNeeds(a),[]);
  const b=mock(); b.expenses=[{po_id:'po',amount:719.68}]; assert.deepEqual(purchasingNeeds(b),[]);
  const c=mock(); c.pos[0].status='draft'; assert.deepEqual(purchasingNeeds(c),[]);
  const d=mock(); d.pos[0].website_order_number='MAN-test'; assert.deepEqual(purchasingNeeds(d),[]);
  const e=mock(); e.pos[0].job_id='aid'; assert.deepEqual(purchasingNeeds(e),[]);
});
test('fund no more than verified receipts, and no reserves from unidentified payouts or unrelated money',()=>{
  const a=mock(); a.ledger=[{...receipt,amount_cents:40000}];
  assert.deepEqual(purchasingNeeds(a),[{jobId:'j',cents:40000,reserved:0}]);
  a.reserveBalance=40000;assert.deepEqual(purchasingNeeds(a),[]);
  a.reserveBalance=0;a.paymentKey='unmatched';assert.deepEqual(purchasingNeeds(a),[]);
  a.paymentKey=receipt.transaction_key;a.ledger=[{...receipt,source_type:'stripe_payout'}];assert.deepEqual(purchasingNeeds(a),[]);
});
test('accounting sync posts matched purchasing first and allocates only the remainder to Payroll, once',async()=>{
  const f=mock();
  f.invoices[0].payments=[{method:'cash',date:'2026-12-04',amount:3000}];
  const entries=[];
  const lists={
    VirtualAccount:[{id:'clearing',kind:'clearing'},{id:'reserve',kind:'reserve'},{id:'payroll',kind:'payroll'}],
    AllocationRule:[], MonthlyFundingItem:[{active:true,account_kind:'payroll',amount:5000}],
    VirtualLedgerEntry:entries, ManualPayment:[], Invoice:f.invoices, Estimate:f.estimates, Job:f.jobs,
    PurchaseOrder:f.pos, Expense:[], WebsitePartsFulfillment:[],
  };
  const entities=Object.fromEntries(Object.entries(lists).map(([name,rows])=>[name,
    {list:async()=>rows.slice(),create:async row=>{rows.push(row);return row;}}]));
  const sdk={auth:{me:async()=>({role:'admin'})},asServiceRole:{entities}};
  const modules={
    '../../shared/purchasingPriority.ts':exports,
    '../../shared/expensePosting.ts':{allRecords:async entity=>entity.list(),reconcileOne:async()=>[]},
    'npm:@base44/sdk@0.8.54':{createClientFromRequest:()=>sdk},
    'npm:stripe@13.11.0':{default:class {}},
  };
  const dest={};
  const s=readFileSync('base44/functions/syncAccounting/entry.ts','utf8');
  new Function('exports','require','Deno',ts.transpile(s,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(
    dest, key=>modules[key], {env:{get:()=>undefined}},
  );
  const run=async()=>{
    const res=await dest.default(new Request('https://example.test',{method:'POST'}));
    assert.equal(res.status,200);
    return res.json();
  };
  assert.equal((await run()).funded_purchasing_cents,71968);
  const posted=entries.map(e=>[e.account_id,e.amount_cents]);
  assert.deepEqual(posted,[['clearing',300000],['clearing',-71968],['reserve',71968],['clearing',-228032],['payroll',228032]]);
  assert.equal((await run()).funded_purchasing_cents,0);
  assert.equal(entries.length,5);
});
