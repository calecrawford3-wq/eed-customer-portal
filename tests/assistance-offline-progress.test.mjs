import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const js=ts.transpile(readFileSync('src/components/assistance/admin/applicationStage.js','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
const exports={};
new Function('exports','require',js)(exports,()=>({formatMoney:n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n)}));
const {applicationStage}=exports;
const application={status:'approved',job_id:'existing-job'};
const offer={status:'partially_paid',sent_at:'2026-11-30',paid_amount:1900,balance_due:1872.04,deposit_verified:true};
test('deposit-paid offer without loan can continue on existing job without identity or recording future cash',()=>{
 const result=applicationStage({application,offer,loan:null});
 assert.equal(result.current,'payment');
 assert.match(result.action.label,/Continue shop job/);
 assert.match(result.action.detail,/\$1,872.04 still due/);
 assert.equal(result.stages.some(x=>x.key==='identity'),false);
 assert.equal(result.stages.find(x=>x.key==='payment').done,false);
});
test('accepted alone is not proof of full payment',()=>{
 const result=applicationStage({application,offer:{...offer,accepted_at:'2026-12-18'}});
 assert.equal(result.current,'payment');
});
test('paid cash offer goes to the shop after confirmed full payment',()=>{
 const result=applicationStage({application:{...application,status:'funded'},offer:{...offer,status:'paid',balance_due:0}});
 assert.equal(result.current,'shop');
 assert.equal(result.action.label,'Paid in full');
});
test('financing request still stops at identity until verified',()=>{
 const args={application,offer,loan:{status:'pending_approval',requested_term_months:3,requested_monthly_payment:250}};
 assert.equal(applicationStage(args).current,'identity');
 assert.equal(applicationStage({...args,verification:{status:'verified'}}).current,'terms');
});

