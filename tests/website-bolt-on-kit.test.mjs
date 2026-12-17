import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteWebsiteCart} from '../base44/shared/websiteCartQuote.ts';
import {allocateWebsiteCartOrder} from '../base44/shared/websiteCartAllocation.ts';
import {websiteBoltOnShipAllowed} from '../base44/shared/websiteBoltOnKit.ts';
const id='6b2404adc0933b7bc9168c37';
const kitId='6b2404acf4ecdfb4a62c4fed';
const pan='6a963fba256883bdc3f7dc24';
const plate='6b2403b8375ff218a3040ffe';
const kit={id,part_number:'EED-R6-BOLTON',name:'R6 kit',sell_price:481,website_inventory_policy:'unlimited',website_published:true,quantity_on_hand:0,status:'special_order'};
const bom={id:kitId,part_number:kit.part_number,status:'active',components:[
 {part_id:pan,part_number:'556-0104',name:'Pan',unit_price:450,quantity:1},
 {part_id:plate,part_number:'557-600',name:'Valve cover plate',unit_price:15.50,quantity:2}
]};
const parts=[kit,{id:pan,part_number:'556-0104',status:'active'},{id:plate,part_number:'557-600',status:'active'}];
const base={entities:{Part:{filter:async ({id})=>parts.filter(p=>Array.isArray(id?.$in)?id.$in.includes(p.id):p.id===id)},PartKit:{filter:async ({id})=>id===kitId?[bom]:[]}}};
const selections={[pan]:'Remove',[plate]:'Include'};
const line=(optionChoices)=>({id,type:'part',quantity:1,optionChoices,price:1});
test('bolt-on quotes only selected components, quantities and catalog prices',async()=>{
 const r=await quoteWebsiteCart(base,[line(selections)]);
 assert.equal(r.quote.subtotalCents,3100);
 assert.deepEqual(r.quote.lines[0].kitComponents.map(x=>[x.sku,x.quantity]),[['557-600',2]]);
 assert.equal(r.supplierLines.length,0);
 assert.equal(r.quote.shippingStatus,'flat_rate');
 assert.equal(websiteBoltOnShipAllowed(r.quote,{state:'CA'}),false);
 assert.equal(websiteBoltOnShipAllowed(r.quote,{state:'AK'}),false);
 assert.equal(websiteBoltOnShipAllowed(r.quote,{state:'OK'}),true);
 assert.equal(websiteBoltOnShipAllowed((await quoteWebsiteCart(base,[line({[pan]:'Include',[plate]:'Remove'})])).quote,{state:'CA'}),true);
});
test('reject empty, stale and unknown choices',async()=>{
 for(const options of [{[pan]:'Remove',[plate]:'Remove'},{[pan]:'Include'},{[pan]:'Include',[plate]:'Remove',extra:'Include'},{[pan]:'discount',[plate]:'Include'}]){
  assert.equal((await quoteWebsiteCart(base,[line(options)])).status,400);
 }
});
test('paid kit creates supplier-pending pick lines and does not decrement shop stock',async()=>{
 const quoted=await quoteWebsiteCart(base,[line(selections)]);
 const order={id:'order',customer_id:'cust',order_reference:'KITTEST',paid_at:'2026-12-17',stripe_payment_intent:'pi_mock',stripe_session_id:'cs_mock',items_snapshot:quoted.quote.lines,subtotal_cents:3100,due_today_cents:3100,remaining_engine_cents:0,shipping_cents:0,tax_cents:0,total_charge_cents:3100};
 let prepared;
 const svc={entities:{...base.entities,
  WebsiteCartOrder:{filter:async()=>[order],updateMany:async(_q,{$set})=>Object.assign(order,$set),update:async(_id,v)=>Object.assign(order,v)},
  Invoice:{filter:async()=>[{id:'invoice'}]},
  WebsitePartsFulfillment:{filter:async()=>[],create:async fields=>{prepared=fields;return {id:'fulfillment'}}},
  Part:{...base.entities.Part,update:async()=>{throw Error('unexpected inventory mutation');}},
 }};
 await allocateWebsiteCartOrder(svc,order.id);
 assert.equal(prepared.status,'on_hold');
 assert.match(prepared.supplier_shipping_status,/procure selected/);
 assert.deepEqual(prepared.line_items.map(p=>[p.sku,p.quantity,p.unit_price_cents]),[['557-600',2,1550]]);
});
