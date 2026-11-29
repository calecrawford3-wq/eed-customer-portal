import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveCategoryTotals,averageMonthlyInflows} from '../src/lib/assistanceCategories.js';
const now=new Date('2026-11-29T12:00:00Z');
const row=(id,description,amount,extra={})=>({id,description,amount_cents:amount,date:'2026-11-15',status:'posted',currency:'usd',...extra});
test('live totals reflect edits and learned matches while excluding ineligible rows',()=>{
 const rows=[row('a','ACME PAYMENT',10000),row('b','ACME PAYMENT',20000),row('c','ACME PAYMENT',50000,{statement_included:false}),row('d','ACME PAYMENT',90000,{status:'pending'}),row('e','AFFIRM',-5000)];
 const original=liveCategoryTotals(rows,[],now);
 assert.equal(original.income_candidates_cents,0);assert.equal(original.debt_payments_cents,5000);
 const changed=liveCategoryTotals(rows,[{transaction_id:'a',category:'employment_income'},{transaction_id:'e',category:'shopping'}],now);
 assert.equal(changed.income_candidates_cents,30000);assert.equal(changed.debt_payments_cents,0);
 assert.equal(changed.category_totals.find(x=>x.category==='employment_income').count,2);
 assert.equal(changed.category_totals.find(x=>x.category==='shopping').outflows_cents,5000);
});
test('monthly money in averages available month totals, including zero inflow months',()=>{
 assert.equal(averageMonthlyInflows([]),null);
 assert.equal(averageMonthlyInflows([{inflows_cents:300000},{inflows_cents:0},{inflows_cents:600000}]),300000);
});
