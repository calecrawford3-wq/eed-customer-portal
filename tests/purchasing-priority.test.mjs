import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
const moduleOf=(path,requires={},deno={})=>{
  const exports={};
  new Function('exports','require','Deno',ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(exports,key=>requires[key],deno);
  return exports;
};
const lib=moduleOf('base44/shared/purchasingPriority.ts');
const {purchasingCommitments,reserveFunding}=lib;
const po=(id,status,total,extra={})=>({id,po_number:id,status,total,order_date:'2026-12-04',...extra});
const exp=(id,po_id)=>({id,po_id});
const posting=(id,amount_cents)=>({source_id:id,source_type:'expense',amount_cents});
test('sent POs count without a customer payment; drafts, cancelled POs, and sandbox orders do not',()=>{
  const result=purchasingCommitments([
    po('PO-900403','sent',719.68),po('PO-854588','sent',985.20),po('draft','draft',200),
    po('cancelled','cancelled',100),po('sandbox','sent',154.49,{notes:'Sandbox test order.'}),
  ],[],[]);
  assert.equal(result.total,170488);
  assert.deepEqual(result.orders.map(x=>x.number),['PO-900403','PO-854588']);
  assert.equal(reserveFunding(result.total,71968,0),0);
  assert.equal(71968-result.total,-98520);
  assert.equal(reserveFunding(result.total,71968,50000),50000);
});
test('posted supplier payments reduce commitments once; unposted expenses do not',()=>{
  const orders=[po('sent','sent',719.68),po('paid','received',452.64),
    po('old','received',500,{order_date:'2026-10-10'}),po('partial','partial',100)];
  const result=purchasingCommitments(orders,[exp('p','paid'),exp('partial','partial'),exp('pending','sent')],
    [posting('p',-45264),posting('partial',-5000),posting('partial',1000)]);
  assert.deepEqual(result.orders.map(p=>[p.number,p.remaining]),[['sent',71968],['partial',6000]]);
  assert.equal(reserveFunding(result.total,result.total,100000),0);
});
function fixture(entryAmount=3000) {
  const entries=[];
  const lists={
    VirtualAccount:[{id:'clearing',kind:'clearing'},{id:'reserve',kind:'reserve'},{id:'payroll',kind:'payroll'}],
    AllocationRule:[],MonthlyFundingItem:[{active:true,account_kind:'payroll',amount:5000}],
    VirtualLedgerEntry:entries,ManualPayment:[],
    Invoice:entryAmount?[{id:'unrelated-invoice',payments:[{method:'cash',date:'2026-12-04',amount:entryAmount}]}]:[],
    Estimate:[],Job:[],PurchaseOrder:[po('PO-900403','sent',719.68),po('PO-854588','sent',985.20)],
    Expense:[],WebsitePartsFulfillment:[],
  };
  const entities=Object.fromEntries(Object.entries(lists).map(([name,rows])=>[name,{
    list:async()=>rows.slice(),create:async row=>{rows.push(row);return row;},
    updateMany:async(q,patch)=>{
      const row=rows.find(x=>x.id===q.id);
      if(!row||('allocation_sync_lock' in q&&q.allocation_sync_lock!==row.allocation_sync_lock)||
        (q.$or&&row.allocation_sync_lock))return {updated:0};
      Object.assign(row,patch.$set);return {updated:1};
    },
  }]));
  const sdk={auth:{me:async()=>({role:'admin'})},asServiceRole:{entities}};
  const handler=moduleOf('base44/functions/syncAccounting/entry.ts',{
    '../../shared/purchasingPriority.ts':lib,
    '../../shared/expensePosting.ts':{allRecords:async entity=>entity.list(),reconcileOne:async()=>[]},
    'npm:@base44/sdk@0.8.54':{createClientFromRequest:()=>sdk},
    'npm:stripe@13.11.0':{default:class {}},
  },{env:{get:()=>undefined}}).default;
  const run=()=>handler(new Request('https://example.test',{method:'POST'}));
  const balances=()=>Object.fromEntries(lists.VirtualAccount.map(a=>[a.id,entries.filter(e=>e.account_id===a.id).reduce((n,e)=>n+e.amount_cents,0)]));
  return {entries,lists,run,balances};
}
test('provider-independent receipts fund sent PO commitments before Payroll, idempotently',async()=>{
  const f=fixture();
  const response=await f.run();
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.funded_purchasing_cents,170488);
  assert.equal(result.purchasing_available_cents,0);
  assert.deepEqual(f.balances(),{clearing:0,reserve:170488,payroll:129512});
  assert.equal((await (await f.run()).json()).funded_purchasing_cents,0);
  assert.equal(f.entries.length,5);
});
test('insufficient funds are a negative forecast, not a duplicate expense or invented cash',async()=>{
  const f=fixture(500);
  const result=await (await f.run()).json();
  assert.equal(result.purchasing_available_cents,-120488);
  assert.deepEqual(f.balances(),{clearing:0,reserve:50000,payroll:0});
  assert.equal(f.entries.filter(e=>e.source_type==='expense').length,0);
  const noCash=fixture(0);
  assert.equal((await (await noCash.run()).json()).purchasing_available_cents,-170488);
  assert.equal(noCash.entries.length,0);
});
test('interrupted funding credit is repaired once and concurrent sync is excluded',async()=>{
  const f=fixture(0);
  f.entries.push({transaction_key:'sent-po-funding:old-out',account_id:'clearing',amount_cents:-5000,
    source_type:'purchasing_commitment_funding',source_id:'reserve',occurred_at:'2026-12-04'});
  const [a,b]=await Promise.all([f.run(),f.run()]);
  assert.deepEqual([a.status,b.status].sort((x,y)=>x-y),[200,409]);
  assert.equal(f.entries.filter(x=>x.transaction_key==='sent-po-funding:old-in').length,1);
  await f.run();
  assert.equal(f.entries.length,2);
});
