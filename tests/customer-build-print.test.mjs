import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {transform} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {letterPrintStyle,printCustomerDocument} from '../src/lib/printCustomerDocument.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const jsx=read('src/components/PrintableBuildSheet.jsx').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('import {usePublicCompanyLogo} from "@/hooks/useCompanyLogo";','const usePublicCompanyLogo=()=>({logoUrl:"https://example.com/logo.svg"});');
const {code}=await transform(jsx,{loader:'jsx',format:'esm'});
const {default:Sheet}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('customer build sheet includes branded identification, service specs, recorded lash but no private balance or notes',()=>{
 const html=renderToStaticMarkup(createElement(Sheet,{build:{customer_name:'Example Customer',eed_id:'EED1234',engine_serial_number:'GSXR-123',build_number:'BLD-123',invoice_number:'INV-123',max_rpm:14500,oil_recommendation:'10W-40',valve_lash_intake:{valve_1:'.004',valve_2:0},valve_lash_exhaust:{valve_1:'.008'},assembly_notes:'SECRET ASSEMBLY NOTE',balance_layout_json:'PRIVATE CYLINDER MAP'},platform:{manufacturer:'Suzuki',name:'GSX-R600',displacement_cc:600},specSheet:{spec_type:'stage_3',specs:{block:{bore_diameter_mm:67},rotating_assembly:{stroke_mm:42.5}}}}));
 for(const v of ['Elite Engine Development','Engine Build Sheet','EED1234','BLD-123','INV-123','Suzuki','GSX-R600','67 mm','42.5 mm','14,500','10W-40','.004','.008','>0<','Recorded valve lash'])assert.ok(html.includes(v),v);
 for(const v of ['SECRET ASSEMBLY NOTE','PRIVATE CYLINDER MAP','Engine Balance','Piston trim'])assert.ok(!html.includes(v),v);
 assert.match(letterPrintStyle,/letter portrait/);
});
test('customer build and staff build print only isolated documents',()=>{
 for(const path of ['src/components/jobs/JobBuildTab.jsx','src/pages/BuildDetail.jsx','src/pages/CustomerPortal.jsx']){
  const src=read(path);
  assert.match(src,/printCustomerDocument\(.*?Engine Build Sheet/);
  assert.doesNotMatch(src,/internalBalanceLayout/);
 }
 const balance=read('src/components/builds/PrintBuildBalanceButton.jsx');
 assert.match(balance,/CustomerBalanceReport plan=\{saved.plan\}/);
 assert.match(balance,/disabled=\{!saved\|\|pending\}/);
 assert.match(read('src/components/builds/BuildBalanceTab.jsx'),/savedShopPrintRef/);
 assert.equal(printCustomerDocument(null,'test'),false);
});
