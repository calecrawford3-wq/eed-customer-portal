import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {transform} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const file=new URL('../src/components/builds/CustomerBalanceReport.jsx',import.meta.url);
const jsx=readFileSync(file,'utf8').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('"../../lib/engineBalanceLayout.js"',JSON.stringify(new URL('../../lib/engineBalanceLayout.js',file).href));
const {code}=await transform(jsx,{loader:'jsx',format:'esm'});
const {default:Report,customerBalancePrintStyle}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const plan={delta:[0,0,0,0],final:[312300,312400,312250,312150],rot:[182100,182250,182000,182050],recSpread:250,rotSpread:250,recExcess:0,rotExcess:0,internalNotes:'CONFIDENTIAL',removal:386,p:['part A']};
test('customer report includes visible branding and cylinder weights, never shop fields',()=>{
 const markup=renderToStaticMarkup(createElement(Report,{plan,logoUrl:'https://example.com/logo.svg',reference:{jobNumber:'JOB-10',serial:'R6-A',engine:'Yamaha R6'},printed:'December 19, 2026'}));
 for(const x of ['Elite Engine Development','Engine Balance Report','JOB-10','R6-A','Yamaha R6','312.30','182.25','heaviest − lightest'])assert.ok(markup.includes(x),x);
 for(const x of ['CONFIDENTIAL','part A','386','Piston trim','Approved trim cap'])assert.ok(!markup.includes(x),x);
 assert.match(customerBalancePrintStyle,/size: letter portrait/);
});
test('projected reports are labeled and disclose misses without claiming dynamic balance',()=>{
 const markup=renderToStaticMarkup(createElement(Report,{plan:{...plan,delta:[10,0,0,0],rotExcess:5}}));
 assert.match(markup,/not assigned to a build/);assert.match(markup,/not post-adjustment measurements/);
 assert.match(markup,/rotating spread is above the worksheet target/);
 assert.match(markup,/not dynamic crankshaft balancing/);
});
test('both build surfaces use the shared report; private shop data is not added to the customer portal',()=>{
 for(const path of ['../src/components/jobs/JobBuildTab.jsx','../src/pages/BuildDetail.jsx'])assert.match(readFileSync(new URL(path,import.meta.url),'utf8'),/reportReference=/);
 const widget=readFileSync(new URL('../src/components/builds/BuildBalanceTab.jsx',import.meta.url),'utf8');
 assert.match(widget,/layoutJson===confirmedLayout\?saved\?\.plan/);
 assert.match(widget,/Print shop worksheet/);assert.match(widget,/Print customer report/);
 assert.doesNotMatch(readFileSync(new URL('../src/pages/CustomerPortal.jsx',import.meta.url),'utf8'),/CustomerBalanceReport|balance_layout_json/);
});
