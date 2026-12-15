import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteQuoteOnly} from '../base44/functions/getPublicStoreCatalog/websiteQuoteOnly.ts';
import {storeProductInquiryHref,storeProductInquiryPrefill} from '../src/lib/storeProductInquiry.js';

const candidate={website_published:true,website_quote_only:true,turn14_item_id:'078595',quantity_on_hand:0,website_inventory_policy:'tracked'};
test('only eligible explicitly published supplier products without local stock show inquiry',()=>{
 assert.equal(websiteQuoteOnly(candidate),true);
 for(const [field,values] of Object.entries({
  website_published:[false,undefined],website_quote_only:[false,'true',undefined],turn14_item_id:['',null,'invalid/id'],
  status:['discontinued'],quantity_on_hand:[1,'2','not a quantity'],website_inventory_policy:['unlimited'],
  website_variants:[[{partId:'still-a-variant'}]],
 })){
  for(const value of values)assert.equal(websiteQuoteOnly({...candidate,[field]:value}),false,`${field}: ${JSON.stringify(value)}`);
 }
});
test('inquiry URL preserves SKU and product name without data beyond the public fields',()=>{
 const p={sku:'FI114962-60S-4',name:'DeatschWerks injector & hardware',internalCost:18};
 const url=new URL(storeProductInquiryHref(p),'https://eliteenginedevelopment.com');
 assert.equal(url.pathname,'/site/inquiry');
 assert.deepEqual([...url.searchParams.keys()],['part','product']);
 assert.deepEqual(storeProductInquiryPrefill(url.searchParams),{category:'Other',message:'Please confirm availability, price, and lead time for DeatschWerks injector & hardware (FI114962-60S-4).'});
 assert.equal(storeProductInquiryPrefill(new URLSearchParams()),null);
 assert.equal(storeProductInquiryHref(null),'/site/inquiry');
});
