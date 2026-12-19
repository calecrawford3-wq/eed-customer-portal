import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=p=>readFileSync(p,'utf8');
function load(p,requires={}){const ex={};new Function('exports','require',ts.transpile(read(p),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(ex,id=>requires[id]||{});return ex;}
const lib=load('base44/shared/assistanceBilling.ts');
const {reserveRoute}=load('base44/shared/assistancePaymentRoute.ts');
const {guestPaymentState}=load('base44/shared/guestAccess.ts',{'./assistanceBilling.ts':lib,'./portalDocument.ts':{portalAmounts:()=>({balance:1872.04})}});
const totals=o=>{const paid=o.payments.reduce((a,p)=>a+Math.round(p.amount*100),0);return {total:3772.04,paid_amount:paid/100,balance_due:(377204-paid)/100,shipping_cost:0,assistance_amount:1000,subtotal:4772.04,line_items:[],labor_items:[],machining_items:[]};};
function fixture(){
 const estimate={id:'e',estimate_number:'EST-EAF-2026-9999',customer_id:'c',customer_engine_id:'engine',build_id:'build'};
 const offer={id:'o',status:'partially_paid',customer_id:'c',customer_engine_id:'engine',build_id:'build',job_id:'j',payments:[{method:'cash',amount:1900,date:'2026-12-15'}]};
 const job={id:'j',estimate_id:'e',customer_id:'c',build_id:'build',invoice_ids:[]};
 const row={Estimate:[estimate],EngineAssistanceOffer:[offer],Job:[job],EngineAssistanceInternalLoan:[],Invoice:[]};
 const svc=Object.fromEntries(Object.entries(row).map(([n,a])=>[n,{
   filter:async q=>structuredClone(a.filter(x=>Object.entries(q).every(([k,v])=>JSON.stringify(x[k]??null)===JSON.stringify(v??null)))),
   create:async x=>{const o={...x,id:'id'+(a.length+1)};a.push(o);return structuredClone(o);},
   update:async (id,patch)=>structuredClone(Object.assign(a.find(x=>x.id===id),patch)),
   updateMany:async (q,m)=>{let updated=0;for(const x of a)if(Object.entries(q).every(([k,v])=>JSON.stringify(x[k]??null)===JSON.stringify(v??null))){updated++;Object.assign(x,m.$set);}return {updated};},
 }]));
 return {offer,estimate,job,row,svc};
}
test('EAF estimate converts once, applies existing deposit and links same job',async()=>{
 const {svc,offer,estimate,job,row}=fixture();
 const a=await lib.convertAssistanceEstimate(svc,estimate,offer,totals,'2026-12-18');
 const b=await lib.convertAssistanceEstimate(svc,estimate,offer,totals,'2026-12-18');
 assert.equal(a.id,b.id);assert.equal(row.Invoice.length,1);assert.equal(job.invoice_ids.length,1);
 assert.equal(a.amount_paid,1900);assert.equal(a.balance_due,1872.04);assert.equal(a.status,'partial');
 assert.equal(estimate.invoice_id,a.id);assert.equal(offer.shop_invoice_id,a.id);assert.equal(offer.payments.length,1);
});
test('cash receipts update the same invoice instead of becoming another charge',async()=>{
 const {svc,offer,estimate,row}=fixture();
 await lib.convertAssistanceEstimate(svc,estimate,offer,totals,'2026-12-18');
 offer.payments.push({method:'cash',amount:1872.04,date:'2026-12-18'});
 const a=await lib.projectAssistanceInvoice(svc,offer,totals);
 assert.equal(a.amount_paid,3772.04);assert.equal(a.balance_due,0);assert.equal(a.status,'paid');assert.equal(a.payments.length,2);
 assert.equal(row.Invoice.length,1);
});
test('existing conflicting invoices, mismatched engine, and in-house plans reject conversion',async()=>{
 let f=fixture();f.row.Invoice.push({estimate_id:'e',id:'other',status:'sent'});
 await assert.rejects(()=>lib.convertAssistanceEstimate(f.svc,f.estimate,f.offer,totals,'2026-12-18'),/already linked/);
 f=fixture();f.estimate.customer_engine_id='different';
 await assert.rejects(()=>lib.convertAssistanceEstimate(f.svc,f.estimate,f.offer,totals,'2026-12-18'),/do not match/);
 f=fixture();f.row.EngineAssistanceInternalLoan.push({offer_id:'o',status:'active'});
 await assert.rejects(()=>lib.convertAssistanceEstimate(f.svc,f.estimate,f.offer,totals,'2026-12-18'),/in-house plan/);
});
test('no parallel online charge or new in-house loan on the same invoice',async()=>{
 const {svc,offer,estimate}=fixture();
 const inv=await lib.convertAssistanceEstimate(svc,estimate,offer,totals,'2026-12-18');
 globalThis.Deno??={env:{get:()=>undefined}};
 const state=await guestPaymentState({asServiceRole:{entities:svc}},inv,'invoice');
 assert.equal(state.payment_eligible,false);assert.deepEqual(state.payment_options,[]);
 await assert.rejects(()=>reserveRoute({asServiceRole:{entities:svc}},offer,'internal'),/linked to a shop invoice/);
});


test('editing the real shop estimate cannot replace offer or financial approval fields',async()=>{
 const {svc,offer,estimate,job,row}=fixture();
 const inv=await lib.convertAssistanceEstimate(svc,estimate,offer,totals,'2026-12-18');
 const revised=await lib.saveAssistanceEstimateDraft(svc,estimate.id,{
   notes:'Inspect old pump before assembly',line_items:[{item_name:'Water pump gasket',quantity:1,unit_price:12}],
   total:3784.04,invoice_id:'bad',status:'paid',customer_id:'bad',payments:[{amount:9999}],amount_paid:9999,deposit_paid:false,
 });
 assert.equal(revised.notes,'Inspect old pump before assembly');
 assert.equal(revised.line_items[0].item_name,'Water pump gasket');
 assert.equal(revised.invoice_id,inv.id);assert.equal(revised.customer_id,'c');assert.equal(revised.amount_paid,undefined);
 assert.equal(row.Invoice[0].balance_due,1872.04);assert.equal(offer.payments.length,1);assert.equal(job.estimate_id,estimate.id);
 const wrong=fixture();wrong.job.estimate_id='changed';
 await assert.rejects(()=>lib.saveAssistanceEstimateDraft(wrong.svc,wrong.estimate.id,{}),/not linked/);
});

test('covered EAF deposit advances the original job and estimate without a second receipt',async()=>{
 const f=fixture();
 f.offer.application_id='a1';
 f.offer.deposit_verified=true;
 f.offer.deposit_amount=1886.02;
 f.offer.deposit_verified_at='2026-12-15T15:00:00Z';
 f.offer.shop_billing_mode='cash';
 f.job.stage='testing';
 f.job.secondary_tags=['awaiting_deposit','important'];
 f.svc.EngineAssistanceApplication={filter:async()=>[{id:'a1',offer_id:'o',customer_id:'c',job_id:'j',status:'approved'}]};
 const inv=await lib.convertAssistanceEstimate(f.svc,f.estimate,f.offer,totals,'2026-12-18');
 const sync=await lib.projectAssistanceShopStatus(f.svc,f.offer,totals,f.estimate.id);
 assert.equal(sync.deposit_met,true);
 assert.equal(f.estimate.status,'approved');
 assert.equal(f.estimate.amount_paid,1900);
 assert.equal(f.estimate.amount_due,1872.04);
 assert.equal(f.estimate.deposit_paid,true);
 assert.equal(f.job.deposit_met,true);
 assert.equal(f.job.stage,'testing');
 assert.deepEqual(f.job.secondary_tags,['important']);
 assert.equal(inv.due_on_completion,true);
 assert.equal(f.offer.payments.length,1);
 assert.equal(lib.verifiedAssistanceDeposit({...f.offer,deposit_verified:false},totals(f.offer)),false);
 assert.equal(lib.verifiedAssistanceDeposit(f.offer,{paid_amount:1886.01}),false);
});
