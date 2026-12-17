// Server-side cart pricing. Catalog prices, stock and core availability are read here,
// never trusted from the browser.
import {reviewedSupplierStock,readReviewedSupplierStock} from './websiteSupplierCheckoutLive.ts';
import {websiteShopAvailable,websiteShopHolds} from './websiteShopStock.ts';
import {AG1601_PART_ID,AG1601_ITEM_ID} from './websiteSupplierCheckout.ts';
import {APR_COIL_ID,manufacturerGroundAvailable} from './websiteManufacturerGround.ts';
import {isWebsiteBoltOnKit,websiteBoltOnComponents,websiteBoltOnSelection} from './websiteBoltOnKit.ts';
import {websitePartParcel} from './websiteCalculatedShipping.ts';
import {quoteEngineConfiguration} from './websiteEngineQuote.ts';
const rows=(x:any):any[]=>Array.isArray(x)?x:x?.items||[];
const cents=(x:any)=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))&&Number(x)>=0?Math.round(Number(x)*100):null;

export async function quoteWebsiteCart(svc:any,cart:any){
 if(!Array.isArray(cart)||cart.length<1||cart.length>40)return {error:'Cart must contain 1 to 40 items',status:400};
 const ids=new Set<string>();
 for(const item of cart){
  if(!item||!['part','engine'].includes(item.type))return {error:'Invalid cart item',status:400};
  if(item.type!=='part')continue;
  if(typeof item.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(item.id)||
     (item.parentId!=null&&item.parentId!==''&&(typeof item.parentId!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(item.parentId))))return {error:'Invalid product selection',status:400};
  ids.add(item.id);if(item.parentId)ids.add(item.parentId);
 }
 // Exact IDs replace transferring an entire page of the shop catalog.
 const parts=ids.size?rows(await svc.entities.Part.filter({id:{$in:[...ids]}},'id',ids.size)):[];
 const held=await websiteShopHolds(svc,ids);
 const pm=new Map(parts.map((p:any)=>[p.id,p]));
 let supplierStock:any=undefined;const supplierLines=new Map<string,any>();
 const kitConfigs=new Map<string,any>();
 const requestedParts=new Map<string,number>();const lines:any[]=[];
 let subtotal=0,due=0,engineCount=0,partCount=0,eliteCoreCount=0;
 const missingShipping:string[]=[];
 const localParcels:any[]=[];let unratedLocal=false;
 let candidateGroundEvidence:any=null;
 for(const item of cart){
  if(!item||!['part','engine'].includes(item.type))return {error:'Invalid cart item',status:400};
  if(item.type==='part'){
   const id=item.id,qty=item.quantity;
   const parentId=typeof item.parentId==='string'?item.parentId:'';
   const parent:any=parentId?pm.get(parentId):null;
   if(parentId&&(!parent||parent.website_published!==true||!Array.isArray(parent.website_variants)||!parent.website_variants.some((v:any)=>v.partId===id)))return {error:'Invalid product selection',status:409};
   const custom=typeof item.personalization==='string'?item.personalization.trim():'';
   const config:any=parentId?parent?.website_customization:pm.get(id)?.website_customization;
   if(custom.length>60||(!config?.enabled&&custom)||(config?.enabled&&config.required&&!custom)||(config?.enabled&&custom.length>Math.min(60,Math.max(1,Number(config.maxLength)||20))))return {error:'Invalid personalization for selected product',status:400};
   if(typeof id!=='string'||!Number.isSafeInteger(qty)||qty<1||qty>99)return {error:'Invalid part quantity',status:400};
   const supplierKit:any=pm.get(id);
   if(isWebsiteBoltOnKit(supplierKit)){
    if(parentId||custom||supplierKit.website_published!==true||supplierKit.status==='discontinued'||supplierKit.website_inventory_policy!=='unlimited'||(item.uploads&&Object.keys(item.uploads).length))return {error:'This kit is not available with those options',status:409};
    if(!kitConfigs.has(id))kitConfigs.set(id,await websiteBoltOnComponents(svc,supplierKit));
    const kitComponents=websiteBoltOnSelection(kitConfigs.get(id),item.optionChoices);
    if(!kitComponents)return {error:'Choose at least one current kit component',status:400};
    const componentRows=rows(await svc.entities.Part.filter({id:{$in:kitComponents.map(c=>c.id)}},'id',kitComponents.length));
    if(kitComponents.some(c=>!componentRows.some(p=>p.id===c.id&&p.part_number===c.sku&&p.status!=='discontinued')))return {error:'A selected kit component is no longer available',status:409};
    const manifest=kitComponents;
    // Kit components are supplier-sourced; don't rate them from Elite's address.
    unratedLocal=true;
    const unit=manifest.reduce((sum,c)=>sum+c.unitCents*c.quantity,0);
    const amount=unit*qty;
    if(!Number.isSafeInteger(amount)||amount<=0)return {error:'Invalid kit amount',status:409};
    const totalQty=(requestedParts.get(id)||0)+qty;if(totalQty>99)return {error:'Invalid kit quantity',status:400};requestedParts.set(id,totalQty);
    subtotal+=amount;due+=amount;partCount+=qty;
    if(supplierKit.website_shipping_requires_quote===true||componentRows.some(p=>p.website_shipping_requires_quote===true))missingShipping.push(String(supplierKit.part_number));
    lines.push({type:'part',partId:id,optionChoices:item.optionChoices,optionLabels:Object.fromEntries(manifest.map(c=>[c.sku,c.quantity+' × '+c.name])),kitComponents:manifest,sku:supplierKit.part_number,name:String(supplierKit.website_store_name||supplierKit.name||''),quantity:qty,unitCents:unit,totalCents:amount,dueCents:amount});
    continue;
   }
   const optionOwner:any=parentId?parent:pm.get(id);
   const groups=Array.isArray(optionOwner?.website_option_groups)?optionOwner.website_option_groups:[];
   const selections=item.optionChoices&&typeof item.optionChoices==='object'&&!Array.isArray(item.optionChoices)?item.optionChoices:{};
   const uploads=item.uploads&&typeof item.uploads==='object'&&!Array.isArray(item.uploads)?item.uploads:{};
   if(Object.keys(selections).length>groups.length)return {error:'Invalid product options',status:400};
   let addonCents=custom?cents(config?.price)||0:0;
   const optionLabels:any={};
   for(const group of groups){const key=String(group.id||group.label||'');const value=selections[key];if(value===undefined||value===''){if(group.required)return {error:'A required product option is missing',status:400};continue;}const choice=(Array.isArray(group.options)?group.options:[]).find((o:any)=>o.label===value);if(!choice)return {error:'Invalid product option',status:400};if(choice.requiresUpload===true&&!(typeof uploads[key]==='string'&&/^https:\/\/[^\s]{1,1800}$/.test(uploads[key])))return {error:'Artwork upload is required',status:400};const fee=cents(choice.price);if(fee===null||fee>10000000)return {error:'Invalid product option price',status:400};addonCents+=fee;optionLabels[String(group.label||key)]=String(value);}
   if(Object.keys(selections).some(key=>!groups.some((g:any)=>String(g.id||g.label||'')===key)))return {error:'Unknown product option',status:400};
   if(Object.keys(uploads).some(key=>!groups.some((g:any)=>String(g.id||g.label||'')===key&&g.options?.some((o:any)=>o.label===selections[key]&&o.requiresUpload===true))))return {error:'Invalid artwork upload',status:400};
   const p:any=pm.get(id),baseUnit=cents(p?.sell_price),unit=baseUnit===null?null:baseUnit+addonCents;
   if(!p||(!parentId&&p.website_published!==true)||p.status==='discontinued'||unit===null)return {error:'A part is no longer available',status:409};
   const totalQty=(requestedParts.get(id)||0)+qty;requestedParts.set(id,totalQty);
   const supplierOnly=!parentId&&!custom&&groups.length===0&&Number(p.quantity_on_hand||0)===0&&p.website_supplier_checkout_reviewed===true;
   const lacksPhysical=(parentId?parent?.website_inventory_policy:p.website_inventory_policy)!=='unlimited'&&p.website_inventory_policy!=='unlimited'&&websiteShopAvailable(p,held)<totalQty;
   let fromSupplier=false;
   const manualCandidate=lacksPhysical&&id===APR_COIL_ID&&!parentId&&!custom&&!groups.length;
   if(manualCandidate&&supplierStock===undefined)supplierStock=await readReviewedSupplierStock(svc);
   const manualGround=manualCandidate&&!!supplierStock&&manufacturerGroundAvailable(p,supplierStock.byPart.get(id),totalQty);
   if(lacksPhysical){
    if(supplierOnly&&supplierStock===undefined)supplierStock=await readReviewedSupplierStock(svc);
    fromSupplier=manualGround||(supplierOnly&&reviewedSupplierStock(p,supplierStock,totalQty));
    if(!fromSupplier)return {error:`Insufficient inventory for ${String(p.name||'a part')}`,status:409};
    const mapCents=cents(p.turn14_map_price);
    if(mapCents===null||unit<mapCents)return {error:'This part needs a price review before checkout',status:409};
    if([...supplierLines.values()].some(x=>x.partId!==id&&x.itemId===String(p.turn14_item_id)))return {error:'Conflicting part in cart',status:409};
    const batteryGround=id===AG1601_PART_ID;
    if(batteryGround&&(String(p.turn14_item_id)!==AG1601_ITEM_ID||p.turn14_supplier_sku!=='antAG-1601'||qty!==1||cart.length!==1))return {error:'Please check out one battery at a time, separately from other items.',status:409};
    supplierLines.set(id,{partId:id,manualGround,batteryGround,fallbackUnitCostCents:cents(p.turn14_purchase_cost),itemId:manualGround?'aprMS100209':String(p.turn14_item_id),quantity:totalQty,freeShippingEligible:p.website_supplier_free_shipping_reviewed===true,allowedStates:Array.isArray(p.website_supplier_allowed_states)?p.website_supplier_allowed_states:null});
   }
   if(!fromSupplier){
    const parcel=websitePartParcel(p);
    if(!parcel||qty+localParcels.length>4)unratedLocal=true;
    else for(let n=0;n<qty;n++)localParcels.push(parcel);
   }
   const pack=[p.website_shipping_weight_oz,p.website_shipping_length_in,p.website_shipping_width_in,p.website_shipping_height_in];
   if(cart.length===1&&qty===1&&!parentId&&!custom&&groups.length===0&&addonCents===0&&Number(p.quantity_on_hand)>=1&&p.website_shipping_requires_quote!==true&&!p.turn14_item_id&&p.turn14_dropship_enabled!==true&&pack.every((v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>0)){
    const review=p.website_ground_parcel_review;
    if(review)candidateGroundEvidence={landedUnitCostCents:review.landed_unit_cost_cents,maxGroundPostageCents:review.max_ground_postage_cents,verifiedThrough:review.verified_through};
   }
   const amount=unit*qty;subtotal+=amount;due+=amount;partCount+=qty;
   // Store shipping is a flat rate; oversized or special-handling parts need a staff quote.
   if(p.website_shipping_requires_quote===true&&!fromSupplier)missingShipping.push(String(p.part_number||p.name||id));
   lines.push({type:'part',partId:id,parentId:parentId||undefined,personalization:custom||undefined,optionChoices:selections,optionLabels,uploads,customizationCents:addonCents,sku:String(p.part_number||''),name:parentId?String(parent.website_store_name||parent.name||'')+' — '+String(parent.website_variants?.find((v:any)=>v.partId===id)?.label||p.name||''):String(p.website_store_name||p.name||''),quantity:qty,unitCents:unit,totalCents:amount,dueCents:amount});
  }else{
   if(item.quantity!==1||!Number.isInteger(item.stage)||!Array.isArray(item.addonIds))return {error:'Invalid engine configuration',status:400};
   const priced=await quoteEngineConfiguration(svc,{platform:item.platform,stage:item.stage,core:item.core,addonIds:item.addonIds});
   if(priced.error)return {error:'An engine configuration requires review or repricing',status:409};
   const q:any=priced.quote,amount=cents(q.subtotal),deposit=cents(q.depositDue);
   if(amount===null||deposit===null)return {error:'Engine pricing unavailable',status:409};
   if(q.core==='Elite-supplied')eliteCoreCount++;
   subtotal+=amount;due+=deposit;engineCount++;
   lines.push({type:'engine',platform:q.platform,stage:q.stage,core:q.core,addonIds:item.addonIds,quantity:1,name:`Stage ${q.stage} ${q.platform}`,totalCents:amount,dueCents:deposit,remainingCents:amount-deposit});
  }
 }
 if(eliteCoreCount>0){
  const offerings=rows(await svc.entities.WebsiteEngineOffering.list()),cores=rows(await svc.entities.EngineCore.list());
  const coreMap=new Map(cores.map((c:any)=>[c.id,c]));const demand=new Map<string,number>();
  for(const line of lines){
   if(line.type!=='engine'||line.core!=='Elite-supplied')continue;
   const offering=offerings.find((o:any)=>o.is_published===true&&o.platform===line.platform&&Number(o.stage)===line.stage);
   if(!offering?.core_id)return {error:'Engine core is no longer available',status:409};
   demand.set(offering.core_id,(demand.get(offering.core_id)||0)+1);
  }
  for(const [id,qty] of demand){const core:any=coreMap.get(id);if(!core||core.status!=='active'||Number(core.quantity_on_hand||0)<qty)return {error:'Insufficient Elite engine cores for this cart',status:409};}
 }
 if(!Number.isSafeInteger(subtotal)||!Number.isSafeInteger(due)||subtotal<=0)return {error:'Invalid cart amount',status:409};
 if([...supplierLines.values()].some(l=>l.manualGround)&&(cart.length!==1||supplierLines.size!==1))return {error:'Please check out this item separately.',status:409};
 if(supplierLines.size&&(engineCount>0||lines.some(l=>l.type!=='part'||!supplierLines.has(l.partId))))return {error:'Please check out the items that are available for shipping separately from the rest of your cart.',status:409};
 return {supplierLines:[...supplierLines.values()],shippingEvidence:candidateGroundEvidence,localParcels,unratedLocal,quote:{lines,shipsOnly:supplierLines.size>0,engineCount,partCount,subtotalCents:subtotal,dueTodayCents:due,remainingEngineCents:subtotal-due,shippingStatus:partCount===0?'engine_shipping_invoiced_separately':missingShipping.length?'manual_quote_required':'flat_rate',missingShippingItems:missingShipping,taxStatus:'calculated_at_checkout',pricedAt:new Date().toISOString()}};
}