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
