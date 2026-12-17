import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateWebsiteLocalRate,websitePartParcel,shippingSelectionKey} from '../base44/shared/websiteCalculatedShipping.ts';
import {settleWebsiteCart} from '../base44/shared/websiteCartPricing.ts';

const rules={calculatedGroundEnabled:true,protectedGroundEnabled:false,taxRatePercent:0};
const cart=(amount,shipsOnly=false)=>({shipsOnly,lines:[{type:'part',totalCents:amount}]});
test('the whole parts cart qualifies together, below uses live or fallback, pickup stays free',()=>{
 const mixed={lines:[{type:'part',totalCents:20000},{type:'part',totalCents:5000}]};
 assert.equal(settleWebsiteCart(mixed,'ship','TX',rules,null,null,null,3800).shippingCents,0);
 assert.equal(settleWebsiteCart(cart(24999),'ship','TX',rules,null,null,null,1875).shippingCents,1875);
 assert.equal(settleWebsiteCart(cart(24999),'ship','TX',rules).shippingCents,2378);
 assert.equal(settleWebsiteCart(cart(5000),'pickup','TX',rules).shippingCents,0);
 assert.equal(settleWebsiteCart(cart(25000,true),'ship','TX',rules,null,4500).shippingCents,0);
 assert.equal(settleWebsiteCart(cart(24999,true),'ship','TX',rules,null,1925).shippingCents,1925);
 assert.equal(settleWebsiteCart(cart(25000,true),'ship','TX',rules).shippingQuoteRequired,true);
});
test('rate local parcels at ground and add one fallback for unrated pieces',async()=>{
 globalThis.Deno={env:{get:()=> 'mock'}};
 const address={line1:'test',city:'test',state:'TX',postal_code:'75001'};
 const svc={entities:{ShippingOrigin:{list:async()=>[{street1:'test',city:'test',state:'OK',zip:'74047'}]}}};
 const parcel=websitePartParcel({website_shipping_weight_oz:16,website_shipping_length_in:6,website_shipping_width_in:5,website_shipping_height_in:5});
 assert.ok(parcel);
 const fetch=async()=>Response.json({rates:[{service:'GroundAdvantage',currency:'USD',rate:'8.54'},{service:'Priority',currency:'USD',rate:'2.01'}]});
 assert.equal(await calculateWebsiteLocalRate(svc,address,[parcel],false,fetch),854);
 assert.equal(await calculateWebsiteLocalRate(svc,address,[parcel],true,fetch),3232);
 assert.equal(await calculateWebsiteLocalRate(svc,address,[parcel,parcel],false,async()=>new Response('',{status:502})),2378);
 assert.equal(await calculateWebsiteLocalRate(svc,address,[],true,fetch),2378);
});
test('quote identity includes selected kit components and not JSON property order',()=>{
 const part={type:'part',partId:'kit',quantity:1,totalCents:5000,kitComponents:[{id:'a',quantity:1,unitCents:5000}]};
 assert.equal(shippingSelectionKey([part]),shippingSelectionKey([{partId:'kit',...part}]));
 assert.notEqual(shippingSelectionKey([part]),shippingSelectionKey([{...part,kitComponents:[{id:'b',quantity:1,unitCents:5000}]}]));
});
