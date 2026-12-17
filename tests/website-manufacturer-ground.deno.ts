import {assertEquals} from 'jsr:@std/assert';
import {APR_COIL_ID,manufacturerGroundAvailable} from '../base44/shared/websiteManufacturerGround.ts';
import {checkoutSupplierQuote,matchingSupplierEvidence} from '../base44/shared/websiteSupplierCheckoutLive.ts';
import {quoteWebsiteCart} from '../base44/shared/websiteCartQuote.ts';

Deno.test('APR direct checkout uses a fixed rate, not supplier API credentials or shop stock',async()=>{
 const evidence={source:'turn14_dealer_manufacturer',supplier_sku:'aprMS100209',warehouse_quantity:0,quantity:100,checked_at:new Date().toISOString()};
 const part={id:APR_COIL_ID,manufacturer_part_number:'MS100209',turn14_supplier_sku:'aprMS100209',
 website_brand:'APR',part_number:' MS100209',name:'APR coil',status:'active',website_published:true,website_inventory_policy:'tracked',
 quantity_on_hand:0,turn14_available_quantity:0,sell_price:70,turn14_purchase_cost:29.75,turn14_map_price:33.26,website_shipping_requires_quote:true,
 website_supplier_direct_stock_check:evidence};
 const svc={entities:{Part:{filter:async()=>[part]},Turn14StoreStockCheck:{filter:async()=>[{finished_at:new Date().toISOString(),summary:'{"records":[]}'}]}}};
 const cart=[{type:'part',id:APR_COIL_ID,quantity:1}];
 assertEquals(manufacturerGroundAvailable(part,null),true);
 assertEquals(manufacturerGroundAvailable(part,null,5),false);
 assertEquals(manufacturerGroundAvailable({...part,turn14_available_quantity:1},null),false);
 assertEquals(manufacturerGroundAvailable({...part,sell_price:30},null),false);
 assertEquals(manufacturerGroundAvailable(part,null,1,Date.now()+24*3600_000),false);
 const q=await quoteWebsiteCart(svc,cart);
 assertEquals(q.quote?.shipsOnly,true);
 assertEquals(q.quote?.missingShippingItems,[]);
 assertEquals(q.supplierLines?.[0].manualGround,true);
 assertEquals((await quoteWebsiteCart(svc,[...cart,...cart])).status,409);
 const address={line1:'400 Civic Center',city:'Tulsa',state:'OK',postal_code:'74103',country:'US'};
 const req=new Request('https://eliteenginedevelopment.com',{headers:{origin:'https://eliteenginedevelopment.com'}});
 const args={req,address,lines:q.supplierLines,subtotalCents:7000};
 const result=await checkoutSupplierQuote(args);
 assertEquals(result.evidence?.shippingCents,2378);
 assertEquals(result.evidence && "quoteId" in result.evidence ? result.evidence.quoteId : undefined,undefined);
 assertEquals(matchingSupplierEvidence(result.evidence,q.supplierLines??[],address,7000),true);
 assertEquals(matchingSupplierEvidence({...result.evidence,shippingCents:0},q.supplierLines??[],address,7000),false);
 assertEquals((await checkoutSupplierQuote({...args,address:{...address,state:'CA',postal_code:'90210'}})).status,409);
 assertEquals((await checkoutSupplierQuote({...args,address:{...address,postal_code:'90210'}})).status,409);
 assertEquals((await checkoutSupplierQuote({...args,address:{...address,state:'AK',postal_code:'99501'}})).status,409);
 assertEquals((await checkoutSupplierQuote({...args,address:{...address,line1:'PO Box 77'}})).status,409);
});
