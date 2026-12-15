import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStoreFamilies,selectFamilyOption,storeCatalogCards,storePartHref} from '../src/lib/storeProductFamilies.js';
import {storeProductInquiryHref} from '../src/lib/storeProductInquiry.js';
const product=(sku,extra={})=>({id:sku,sku,manufacturerPartNumber:sku,name:'Product '+sku,price:100,quoteOnly:true,storeCategories:['oil'],...extra});
const five=product('30-23901');
const ten=product('30-01901',{price:120});
const gal=product('30-019128',{price:200,imageUrl:'gal.jpg'});
const local=product('DW550-48-14-14-1',{quoteOnly:false,inStock:true});
const products=[five,ten,gal,local];

test('one card per family, exact variant search and grouped category counts',()=>{
 assert.equal(storeCatalogCards(products).length,2);
 assert.equal(storeCatalogCards(products)[0].family.options.length,3);
 assert.equal(storeCatalogCards(products,'All','30-019128')[0].id,gal.id);
 assert.equal(storeCatalogCards(products,'oil','10W-30 gallon')[0].id,gal.id);
 assert.equal(storeCatalogCards(products,'brakes').length,0);
 assert.equal(storeCatalogCards(products)[1],local);
});
test('weight selection keeps packaging when possible and otherwise picks a real SKU',()=>{
 const [family]=resolveStoreFamilies(products);
 assert.equal(selectFamilyOption(family,five.id,0,'10W-30').product,ten);
 assert.equal(selectFamilyOption(family,ten.id,1,'4 × 1-gallon jugs').product,gal);
 assert.equal(selectFamilyOption(family,gal.id,0,'5W-40').product,five);
 assert.equal(selectFamilyOption(family,five.id,1,'4 × 1-gallon jugs'),null);
 assert.equal(storePartHref(gal),'/site/store/product/30-019128/index.html');
 assert.equal(new URL(storeProductInquiryHref(gal),'https://example.com').searchParams.get('part'),gal.sku);
});
test('groups by verified MPN, never by fuzzy title or ambiguous record',()=>{
 const c=[product('ELITE-ID',{manufacturerPartNumber:'30-23901'}),ten,product('fake',{name:'Maxima Pro Plus+'})];
 assert.equal(storeCatalogCards(c).length,2);
 assert.equal(resolveStoreFamilies([...c,product('duplicate',{manufacturerPartNumber:'30-23901'})]).length,0);
 assert.equal(resolveStoreFamilies([product('14-203H'),product('14-418')]).length,0);
 assert.equal(resolveStoreFamilies([product('FI114962-60S-4'),product('FI114961-60T-4')]).length,0);
});
