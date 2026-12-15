import { assertEquals, assertThrows } from 'jsr:@std/assert';
import {supplierPartEligibility,verifiedSupplierGroundQuote,supplierShippingCharge} from '../base44/shared/websiteSupplierCheckout.ts';
const now=Date.parse('2026-12-15T19:00:00Z'), checkedAt='2026-12-15T18:00:00Z';
const part={id:'partA',part_number:'GSL392',turn14_item_id:'3048',website_published:true,quantity_on_hand:0};
const r={partId:'partA',item:'3048',sku:'GSL392',quantity:8,canPurchase:true};
const a={itemId:'3048',quantity:1},b={itemId:'259641',quantity:2};
const s={items:[a],shippingId:'77',shippingCents:999,isStandardGround:true,destinationEligible:true};
const t={items:[b],shippingId:'78',shippingCents:799,isStandardGround:true,destinationEligible:true};
Deno.test('supplier stock does not require shop stock and is never inferred from unknown or stale records',()=>{
 assertEquals(supplierPartEligibility(part,r,checkedAt,8,now).eligible,true);
 assertEquals(supplierPartEligibility(part,r,checkedAt,9,now).reason,'stock');
 assertEquals(supplierPartEligibility(part,r,'2026-12-14T01:00:00Z',1,now).reason,'stale');
 assertEquals(supplierPartEligibility(part,{...r,sku:'WRONG'},checkedAt,1,now).reason,'mapping');
 assertEquals(supplierPartEligibility(part,{...r,canPurchase:null},checkedAt,1,now).reason,'not_orderable');
 assertEquals(supplierPartEligibility(part,{...r,quantity:null},checkedAt,1,now).reason,'stock');
});
Deno.test('only complete, destination-approved shipments exactly covering the cart can be priced',()=>{
 assertEquals(verifiedSupplierGroundQuote([a,b],[s,t]),{carrierCents:1798,shippingIds:['77','78']});
 assertThrows(()=>verifiedSupplierGroundQuote([a,b],[s]));
 assertThrows(()=>verifiedSupplierGroundQuote([a],[{...s,destinationEligible:false}]));
 assertThrows(()=>verifiedSupplierGroundQuote([a],[{...s,isStandardGround:false}]));
 assertThrows(()=>verifiedSupplierGroundQuote([a,b],[s,{...t,shippingId:'77'}]));
 assertThrows(()=>verifiedSupplierGroundQuote([a,b],[s,{...t,shippingCents:undefined as unknown as number}]));
 assertThrows(()=>verifiedSupplierGroundQuote([a],[s,t]));
});
Deno.test('free shipping is limited by carrier price, contribution, destination and promo eligibility',()=>{
 const x={itemSubtotalCents:29000,landedCostCents:21000,carrierCents:1200,freeThresholdCents:25000,state:'OK',eligibleForPromotion:true};
 assertEquals(supplierShippingCharge(x),{free:true,shippingCents:0});
 assertEquals(supplierShippingCharge({...x,state:'HI'}),{free:false,shippingCents:1200});
 assertEquals(supplierShippingCharge({...x,eligibleForPromotion:false}),{free:false,shippingCents:1200});
 assertEquals(supplierShippingCharge({...x,carrierCents:1550}),{free:false,shippingCents:1550});
 assertEquals(supplierShippingCharge({...x,landedCostCents:25000}),{free:false,shippingCents:1200});
 assertThrows(()=>supplierShippingCharge({...x,landedCostCents:29000}));
});

import {normalizeTurn14CheckoutQuote} from '../base44/shared/websiteSupplierCheckout.ts';
Deno.test('normalize sandbox freight wire format and reject backorders or unknown fees',()=>{
 const shipping={shipping_quote_id:701,shipping_code:27,cost:12.93};
 const item={item_id:710535,quantity:1,unit_price:54.2,core_charge:0,line_total:54.2};
 const shipment={type:'in_stock',items:[item],shipping:[shipping]};
 const q=(s:unknown)=>({data:{id:300,attributes:{shipment:[s]}}});
 const items=[{itemId:'710535',quantity:1}];
 assertEquals(normalizeTurn14CheckoutQuote(q(shipment),items),{carrierCents:1293,shippingIds:['701'],landedCostCents:5420,quoteId:'300'});
 assertThrows(()=>normalizeTurn14CheckoutQuote(q({...shipment,type:'backorder'}),items));
 assertThrows(()=>normalizeTurn14CheckoutQuote(q({...shipment,shipping:[{...shipping,cost:undefined}]}),items));
 assertThrows(()=>normalizeTurn14CheckoutQuote(q({...shipment,items:[{...item,core_charge:3.11}]}),items));
});

import {verifiedManufacturerStock} from '../base44/shared/websiteSupplierCheckout.ts';
Deno.test('manufacturer stock is separate, exact and expires; zero has a different meaning than unknown',()=>{
 const p={...part,website_supplier_direct_stock_check:{sku:part.part_number,item:part.turn14_item_id,quantity:98,checked_at:checkedAt}};
 assertEquals(verifiedManufacturerStock(p,now),98);
 assertEquals(verifiedManufacturerStock({...p,part_number:'different package'},now),null);
 assertEquals(verifiedManufacturerStock(p,now+25*60*60*1000),null);
 assertEquals(verifiedManufacturerStock({...p,website_supplier_direct_stock_check:{...p.website_supplier_direct_stock_check,quantity:0}},now),0);
 assertEquals(supplierPartEligibility(p,{...r,quantity:0},checkedAt,1,now).eligible,false);
});
