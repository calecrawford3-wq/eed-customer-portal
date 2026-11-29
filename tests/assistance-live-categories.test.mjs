import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveCategoryTotals,averageMonthlyInflows,monthlySpendingAverages} from '../src/lib/assistanceCategories.js';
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

test('statement-based average uses included statement count rather than calendar months',()=>{
 const months=[{inflows_cents:100000},{inflows_cents:500000},{inflows_cents:400000},{inflows_cents:200000}];
 const statements=[{id:'a',included_in_totals:true},{id:'b',included_in_totals:true},{id:'c',included_in_totals:true},{id:'duplicate',included_in_totals:false},{id:'unprocessed',included_in_totals:false}];
 assert.equal(averageMonthlyInflows(months,statements,'statements'),400000);
 assert.equal(averageMonthlyInflows(months,statements,'stripe'),300000);
 assert.equal(averageMonthlyInflows(months,[],'statements'),null);
});

test('monthly spending buckets use statement denominator and update with recategorization',()=>{
 const rows=[row('a','rent payment',-120000),row('b','auto loan',-60000),row('c','grocery store',-30000),row('d','restaurant',-24000),row('e','unknown merchant',-9000),row('f','transfer',-15000),row('g','insurance',-12000,{statement_included:false})];
 const original=monthlySpendingAverages(liveCategoryTotals(rows,[],now).category_totals,3);
 assert.deepEqual(original,{necessities:70000,other:8000,unclassified:3000,transfers:5000});
 const changed=monthlySpendingAverages(liveCategoryTotals(rows,[{transaction_id:'e',category:'utilities'},{transaction_id:'d',category:'groceries'}],now).category_totals,3);
 assert.deepEqual(changed,{necessities:81000,other:0,unclassified:0,transfers:5000});
 assert.equal(monthlySpendingAverages([],0).necessities,null);
});
