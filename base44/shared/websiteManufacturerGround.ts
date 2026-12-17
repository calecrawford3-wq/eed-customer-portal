// Approved manufacturer-direct, staff-placed checkout pilot. This is not a Turn 14
// API quote and must never be submitted to the supplier automatically.
export const APR_COIL_ID='6ad165f4fcbb226979aab5e7';
export const MANUFACTURER_GROUND_CENTS=2378;
export const MANUFACTURER_GROUND_KIND='manufacturer_ground_manual';
const states=new Set('AL AZ AR CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
export function manufacturerGroundAvailable(p:any, warehouse:any, quantity=1, now=Date.now()){
 const check=p?.website_supplier_direct_stock_check;
 const age=now-Date.parse(String(check?.checked_at||''));
 const mappedWarehousePositive=!!p?.turn14_item_id&&warehouse?.item===String(p.turn14_item_id)&&warehouse?.sku===p.part_number&&Number(warehouse.quantity)>0;
 return p?.id===APR_COIL_ID&&p.website_published===true&&p.status==='active'&&p.website_inventory_policy==='tracked'&&
   p.manufacturer_part_number==='MS100209'&&p.turn14_supplier_sku==='aprMS100209'&&
   p.website_brand==='APR'&&Number(p.quantity_on_hand)===0&&Number(p.turn14_available_quantity)===0&&!mappedWarehousePositive&&
   check?.source==='turn14_dealer_manufacturer'&&check.supplier_sku===p.turn14_supplier_sku&&check.warehouse_quantity===0&&
   Number.isSafeInteger(check.quantity)&&Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=4&&check.quantity>=quantity&&
   Number.isFinite(age)&&age>=0&&age<=24*60*60_000-35*60_000&&
   Number.isFinite(p.turn14_purchase_cost)&&p.turn14_purchase_cost>0&&Number.isFinite(p.turn14_map_price)&&p.turn14_map_price>0&&
   Number.isFinite(p.sell_price)&&p.sell_price>=p.turn14_map_price&&
   Math.round((p.sell_price-p.turn14_purchase_cost)*100)*quantity>Math.ceil((Math.round(p.sell_price*100)*quantity+MANUFACTURER_GROUND_CENTS)*.035)+30;
}
export function manufacturerGroundAddress(address:any){
 const state=String(address?.state??'').trim().toUpperCase();
 const zip=String(address?.postal_code??'').trim();
 const line1=String(address?.line1??'').trim();
 return address?.country==='US'&&states.has(state)&&/^\d{5}(?:-\d{4})?$/.test(zip)&&
   !/^(?:9[0-5]\d|96[01])/.test(zip)&&line1&&String(address?.city??'').trim()&&
   !/\b(?:P\.?\s*O\.?|POST OFFICE)\s*BOX\b/i.test(line1);
}
