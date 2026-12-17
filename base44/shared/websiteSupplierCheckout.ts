// Internal checkout rules. Do not expose warehouse amounts, supplier IDs,
// landed cost, quote IDs or shipment selections in shopper responses.
const positiveCents=(amount:unknown)=>typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>0;
const validItem=(id:unknown)=>/^[1-9]\d{0,14}$/.test(String(id??''));
const MAX_AGE_MS=30*60*60*1000;

export function verifiedManufacturerStock(part:any,now=Date.now()):number|null{
 const r=part?.website_supplier_direct_stock_check;
 const age=now-Date.parse(String(r?.checked_at??''));
 if(!r||r.sku!==part.part_number||String(r.item)!==String(part.turn14_item_id)||!Number.isFinite(age)||age<0||age>24*60*60_000||
    !Number.isSafeInteger(r.quantity)||r.quantity<0)return null;
 return r.quantity;
}
export function supplierPartEligibility(part:any, record:any, checkedAt:unknown, quantity=1, now=Date.now()){
 const age=now-Date.parse(String(checkedAt??''));
 const qty=record?.quantity;
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)return {eligible:false,reason:'quantity'};
 if(!part||part.website_published!==true||part.status==='discontinued'||part.website_inventory_policy==='unlimited'||part.website_variants?.length||!validItem(part.turn14_item_id)||
    String(part.id)!==String(record?.partId??'')||String(part.turn14_item_id)!==String(record?.item??'')||String(part.part_number)!==String(record?.sku??''))return {eligible:false,reason:'mapping'};
 if(!Number.isFinite(age)||age<0||age>MAX_AGE_MS)return {eligible:false,reason:'stale'};
 if(record.canPurchase!==true)return {eligible:false,reason:'not_orderable'};
 if(!Number.isSafeInteger(qty)||qty<quantity)return {eligible:false,reason:'stock'};
 return {eligible:true,reason:'warehouse_stock'};
}

export type ConfirmedGroundShipment={
 items:{itemId:string,quantity:number}[];
 shippingId:string;
 shippingCents:number;
 isStandardGround:boolean;
 destinationEligible:boolean;
};

export function verifiedSupplierGroundQuote(wanted:{itemId:string,quantity:number}[],shipments:ConfirmedGroundShipment[]){
 const requested=new Map<string,number>(),quoted=new Map<string,number>(),shippingIds=new Set<string>();
 let carrierCents=0;
 const count=(map:Map<string,number>,line:{itemId:string,quantity:number})=>{
  if(!validItem(line?.itemId)||!Number.isSafeInteger(line?.quantity)||line.quantity<1||line.quantity>99)throw Error('Invalid item quantity');
  map.set(String(line.itemId),(map.get(String(line.itemId))||0)+line.quantity);
 };
 if(!wanted.length||!Array.isArray(shipments)||!shipments.length)throw Error('No shipping quote for this cart');
 wanted.forEach(line=>count(requested,line));
 for(const s of shipments){
  if(!s?.destinationEligible||!s.isStandardGround||!validItem(s.shippingId)||shippingIds.has(String(s.shippingId))||
     !Array.isArray(s.items)||!s.items.length||!Number.isSafeInteger(s.shippingCents)||s.shippingCents<0)throw Error('Shipping must be verified for every shipment');
  shippingIds.add(String(s.shippingId));carrierCents+=s.shippingCents;
  s.items.forEach(line=>count(quoted,line));
 }
 if(!Number.isSafeInteger(carrierCents)||quoted.size!==requested.size||[...requested].some(([id,qty])=>quoted.get(id)!==qty))throw Error('Not all items can ship to this address');
 return {carrierCents,shippingIds:[...shippingIds]};
}

export function supplierShippingCharge({itemSubtotalCents,landedCostCents,carrierCents,freeThresholdCents,state,eligibleForPromotion}:{
 itemSubtotalCents:number;landedCostCents:number;carrierCents:number;freeThresholdCents:number;state:string;eligibleForPromotion:boolean;
}){
 if(!positiveCents(itemSubtotalCents)||!positiveCents(landedCostCents)||!Number.isSafeInteger(carrierCents)||carrierCents<0)throw Error('Missing verified checkout costs');
 // Require a positive margin even if the shopper is paying actual freight.
 // Conservatively reserve processing fees and a profit cushion before subsidizing freight.
 const chargedFees=Math.ceil((itemSubtotalCents+carrierCents)*0.035)+30;
 if(itemSubtotalCents-landedCostCents-chargedFees<=0)throw Error('Price needs shop review');
 const promotionMargin=itemSubtotalCents-landedCostCents-carrierCents-Math.ceil(itemSubtotalCents*0.035)-30;
 const lower48=/^(AL|AZ|AR|CA|CO|CT|DE|DC|FL|GA|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$/.test(state);
 const free=lower48&&eligibleForPromotion===true&&positiveCents(freeThresholdCents)&&itemSubtotalCents>=freeThresholdCents&&
  carrierCents<=1500&&promotionMargin>=Math.max(2500,Math.ceil(itemSubtotalCents*0.10));
 return {shippingCents:free?0:carrierCents,free};
}

// Mark confirmed the first returned shipping option for every shipment is
// the cheapest permitted ground rate. No second option or fallback is used.
export const AG1601_PART_ID='6b2171eb4b0180d33ab4304b';
export const AG1601_ITEM_ID='464750';
export const DEFAULT_TURN14_GROUND_CENTS=2378;
export function turn14FlatRateHasMargin(subtotal:number,landedCost:number,underlyingFreight=DEFAULT_TURN14_GROUND_CENTS){
 return [subtotal,landedCost,underlyingFreight].every(Number.isSafeInteger)&&subtotal>0&&landedCost>0&&underlyingFreight>=0&&
   subtotal+DEFAULT_TURN14_GROUND_CENTS-landedCost-underlyingFreight-Math.ceil((subtotal+DEFAULT_TURN14_GROUND_CENTS)*.035)-30>0;
}
const batteryGroundName=/^(?:ups ground|fedex ground|fedex (?:ground )?home delivery)$/i;
export function turn14BatteryGroundCodes(payload:any){
 const records=payload?.data;
 if(!Array.isArray(records))return new Set<string>();
 const approved=new Map<string,boolean>();
 for(const row of records){
  const a=row?.attributes||{};
  const code=String(a.shipping_code??row?.id??'');
  if(!validItem(code))continue;
  const matched=[a.name,a.shipping_name,a.shipping_method_name,a.shipping_description,a.shipping_code_description,a.description,a.shipping_method].some(x=>typeof x==='string'&&batteryGroundName.test(x.trim()));
  approved.set(code,matched&&(approved.get(code)??true));
 }
 return new Set([...approved].filter(([,ok])=>ok).map(([code])=>code));
}
export function normalizeTurn14CheckoutQuote(response:any,wanted:{itemId:string,quantity:number}[],groundCodes?:Set<string>,allowMissingPrice=false){
 const data=response?.data;
 if(!validItem(data?.id)||!Array.isArray(data?.attributes?.shipment))throw Error('Shipping quote was not returned');
 const dollars=(n:unknown)=>{
  if((typeof n!=='number'&&typeof n!=='string')||!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(n)))throw Error('Invalid shipping or product cost');
  const cents=Math.round(Number(n)*100);
  if(!Number.isSafeInteger(cents)||cents>25_000_000)throw Error('Invalid shipping or product cost');
  return cents;
 };
 let landedCostCents=0;
 let carrierCostEstimated=false;
 const estimateEnabled=allowMissingPrice||(groundCodes!==undefined&&wanted.length===1&&wanted[0].itemId===AG1601_ITEM_ID&&wanted[0].quantity===1);
 const singleShipmentFallback=estimateEnabled&&data.attributes.shipment.length===1;
 const shipments=data.attributes.shipment.map((shipment:any)=>{
  if(shipment?.type!=='in_stock'||!Array.isArray(shipment?.items)||!shipment.items.length)throw Error('Not all items are available to ship');
  const option=groundCodes===undefined?shipment?.shipping?.[0]:(Array.isArray(shipment?.shipping)?shipment.shipping.find((rate:any)=>groundCodes.has(String(rate?.shipping_code??''))):null);
  if(!option||!validItem(option.shipping_code))throw Error('No verified ground rate for this shipment');
  const items=shipment.items.map((item:any)=>{
   if(dollars(item.core_charge)!==0)throw Error('A core charge requires review');
   const cost=dollars(item.unit_price),lineTotal=dollars(item.line_total);
   if(!positiveCents(cost)||!Number.isSafeInteger(item.quantity)||cost*item.quantity!==lineTotal)throw Error('Supplier costs do not reconcile');
   landedCostCents+=lineTotal;
   return {itemId:String(item.item_id),quantity:item.quantity};
  });
  // A missing price is different from missing shipment, service, or quote ID.
  // Keep a real zero rate; reject nonempty malformed rates as before.
  const useEstimate=singleShipmentFallback&&(option.cost===null||option.cost===undefined);
  if(useEstimate)carrierCostEstimated=true;
  return {items,shippingId:String(option.shipping_quote_id),shippingCents:useEstimate?DEFAULT_TURN14_GROUND_CENTS:dollars(option.cost),isStandardGround:true,destinationEligible:true};
 });
 const verified=verifiedSupplierGroundQuote(wanted,shipments);
 return {...verified,landedCostCents,quoteId:String(data.id),...(carrierCostEstimated?{carrierCostEstimated:true}:{})};
}
