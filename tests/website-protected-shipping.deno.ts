// Run with: deno run --no-prompt tests/website-protected-shipping.deno.ts
import {protectedGroundDecision as decide} from '../base44/shared/websiteProtectedShipping.ts';
import {settleWebsiteCart} from '../base44/shared/websiteCartPricing.ts';
import {quoteWebsiteCart} from '../base44/shared/websiteCartQuote.ts';
const now=Date.now(),expiry=new Date(now+7*864e5).toISOString();
const evidence={maxGroundPostageCents:1500,landedUnitCostCents:20000,verifiedThrough:expiry};
const base={partsSubtotalCents:25000,state:'OK',evidence};
const eq=(a:any,b:any,label:string)=>{if(a!==b)throw Error(label+': '+a+' != '+b);};
const cases=[
 [base,0,'qualifying ground'],
 [{...base,state:'ca'},0,'normalize state'],
 [{...base,partsSubtotalCents:24999},1500,'below threshold'],
 [{...base,evidence:{...evidence,landedUnitCostCents:21100}},1500,'low margin'],
 [{...base,state:'HI'},null,'Hawaii'],
 [{...base,state:'AK'},null,'Alaska'],
 [{...base,state:'PR'},null,'territory'],
 [{...base,evidence:null},null,'unverified'],
 [{...base,evidence:{...evidence,maxGroundPostageCents:1501}},null,'high shipping'],
 [{...base,evidence:{...evidence,verifiedThrough:'2025-01-01'}},null,'stale evidence'],
 [{...base,evidence:{...evidence,landedUnitCostCents:26000}},null,'loss making'],
];
for(const [x,want,label] of cases)eq(decide(x,now).amountCents,want,String(label));
const q={lines:[{type:'part',totalCents:25000}]}, settings={taxRatePercent:5,freeThresholdCents:20000,flatShippingCents:1500};
eq(settleWebsiteCart(q,'ship','AK',settings).shippingCents,0,'legacy unchanged behind disabled gate');
eq(settleWebsiteCart(q,'ship','AK',{...settings,protectedGroundEnabled:true},evidence).shippingQuoteRequired,true,'live gate manual');
eq(settleWebsiteCart(q,'ship','OK',{...settings,protectedGroundEnabled:true},evidence).shippingCents,0,'live gate free');
eq(settleWebsiteCart(q,'pickup','HI',{...settings,protectedGroundEnabled:true}).shippingQuoteRequired,false,'pickup unchanged');
const fixture={id:'abc',part_number:'ABC',sell_price:250,website_published:true,quantity_on_hand:3,website_shipping_weight_oz:16,website_shipping_width_in:4,website_shipping_length_in:8,website_shipping_height_in:2,website_ground_parcel_review:{landed_unit_cost_cents:20000,max_ground_postage_cents:1500,verified_through:expiry}};
const cart=[{type:'part',id:'abc',quantity:1}];
const quote=(record:any,entries:any[])=>quoteWebsiteCart({entities:{Part:{filter:async(query:any)=>query.id.$in.includes(record.id)?[record]:[]}}},entries);
const ready=await quote(fixture,cart);
eq(ready.shippingEvidence?.landedUnitCostCents,20000,'evidence from inventory');
eq(JSON.stringify(ready.quote).includes('landedUnitCostCents'),false,'cost not exposed');
eq((await quote({...fixture,turn14_item_id:'7'},cart)).shippingEvidence,null,'supplier excluded');
eq((await quote({...fixture,website_shipping_requires_quote:true},cart)).shippingEvidence,null,'freight excluded');
eq((await quote({...fixture,website_shipping_weight_oz:null},cart)).shippingEvidence,null,'missing packaging excluded');
eq((await quote(fixture,[{...cart[0],quantity:2}])).shippingEvidence,null,'multiple pieces excluded');
eq((await quote(fixture,[...cart,...cart])).shippingEvidence,null,'multiple lines excluded');
console.log('22 protected shipping cases passed');
