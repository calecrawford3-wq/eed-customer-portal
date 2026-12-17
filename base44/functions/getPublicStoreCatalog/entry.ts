import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {websiteStoreSettings} from '../../shared/websiteCartPricing.ts';
import {reviewedSupplierStock,readReviewedSupplierStock} from '../../shared/websiteSupplierCheckoutLive.ts';
import {verifiedManufacturerStock} from '../../shared/websiteSupplierCheckout.ts';
import {websiteShopAvailable,websiteShopHolds} from '../../shared/websiteShopStock.ts';
import {manufacturerGroundAvailable} from '../../shared/websiteManufacturerGround.ts';
import {isWebsiteBoltOnKit,websiteBoltOnComponents} from '../../shared/websiteBoltOnKit.ts';
import {websiteQuoteOnly} from './websiteQuoteOnly.ts';
const rows=(x:any):any[]=>Array.isArray(x)?x:x?.items||[];
const images=(part:any)=>{
 const list=[part.website_image_url,...(Array.isArray(part.website_images)?part.website_images:[])].filter((u:any)=>typeof u==='string'&&/^https:\/\//.test(u));
 return [...new Set(list)].slice(0,8);
};
function webShipState(part:any,snapshot:any){
 if(Number(verifiedManufacturerStock(part))>0)return 'checkout_pending';
 const r=snapshot?.byPart?.get(String(part.id)), age=Date.now()-Date.parse(String(snapshot?.checkedAt??''));
 if(!r||String(r.item)!==String(part.turn14_item_id)||r.sku!==part.part_number||!Number.isFinite(age)||age<0||age>30*60*60_000)return 'pending';
 if(r.canPurchase===false)return 'out';
 if(r.canPurchase===true&&typeof r.quantity==='number'&&r.quantity>0)return 'checkout_pending';
 // Zero at the distributor alone does not rule out manufacturer fulfillment.
 if(r.quantity===0&&verifiedManufacturerStock(part)===0)return 'out';
 return 'pending';
}
const details=(part:any)=>(Array.isArray(part.website_details)?part.website_details:[])
 .map((d:any)=>({label:String(d?.label||'').trim().slice(0,80),content:String(d?.content||'').trim().slice(0,2000)}))
 .filter((d:any)=>d.label&&d.content)
 .slice(0,8);
export default async function(req:Request){
 if(req.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 try{
  const sdk=createClientFromRequest(req),svc=sdk.asServiceRole;
  const all=rows(await svc.entities.Part.list({limit:1000}));
  const published=rows(await svc.entities.Part.filter({website_published:true},{limit:1000}));
  const publishedIds=new Set(published.map((p:any)=>String(p.id)));
  for(const p of published)if(!all.some((x:any)=>String(x.id)===String(p.id)))all.push(p);
  const eligibleIds=new Set([...publishedIds,...published.flatMap((p:any)=>Array.isArray(p.website_variants)?p.website_variants.map((v:any)=>v.partId):[])]);
  const [stock,held]=await Promise.all([readReviewedSupplierStock(svc),websiteShopHolds(svc,eligibleIds)]);
  const kits=new Map(await Promise.all(published.filter(isWebsiteBoltOnKit).map(async(p:any)=>[p.id,await websiteBoltOnComponents(svc,p)] as const)));
  const products=all.filter((p:any)=>publishedIds.has(String(p.id))&&p.website_published===true&&p.status!=='discontinued'&&p.sell_price!==null&&p.sell_price!==undefined&&p.sell_price!==''&&Number.isFinite(Number(p.sell_price))&&Number(p.sell_price)>=0)
   .map((p:any)=>{const photos=images(p);const kit= kits.get(p.id)||null;const isBoltOnKit=isWebsiteBoltOnKit(p);const unlimited=p.website_inventory_policy==='unlimited';const shipOnly=Number(p.quantity_on_hand||0)===0&&(reviewedSupplierStock(p,stock)||(!!stock&&manufacturerGroundAvailable(p,stock.byPart.get(String(p.id)))));const inStock=isBoltOnKit?!!kit&&unlimited:(shipOnly||unlimited||websiteShopAvailable(p,held)>0);const quoteOnly=!shipOnly&&websiteQuoteOnly(p);const shippingStatus=quoteOnly?webShipState(p,stock):null;return {id:String(p.id),name:String(p.website_store_name||p.name||''),sku:String(p.part_number||''),manufacturerPartNumber:typeof p.manufacturer_part_number==='string'?p.manufacturer_part_number.trim().slice(0,100):'',seoTitle:String(p.website_seo_title||'').slice(0,100),seoDescription:String(p.website_seo_description||'').slice(0,200),brand:String(p.website_brand||'').slice(0,80),description:String(p.website_description||p.description||'').slice(0,600),category:String(p.category||'other'),storeCategories:Array.isArray(p.website_store_categories)?p.website_store_categories.filter((x:any)=>typeof x==='string'):[],price:kit?kit.reduce((sum,c)=>sum+c.unitCents*c.quantity,0)/100:Number(p.sell_price),...(isBoltOnKit?{kitComponents:kit||[],supplierSourced:true}:{}),imageUrl:photos[0]||'',images:photos,details:details(p),optionGroups:Array.isArray(p.website_option_groups)?p.website_option_groups.filter((g:any)=>g&&typeof g.label==='string'&&g.label.trim()).slice(0,8).map((g:any)=>({id:String(g.id||g.label).slice(0,100),label:g.label.slice(0,80),required:g.required===true,options:Array.isArray(g.options)?g.options.filter((o:any)=>o&&typeof o.label==='string'&&o.label.trim()).slice(0,30).map((o:any)=>({label:o.label.slice(0,80),price:Math.max(0,Number(o.price)||0),requiresUpload:o.requiresUpload===true})):[]})):[],customization:p.website_customization?.enabled===true?{enabled:true,price:Math.max(0,Number(p.website_customization.price)||0),label:String(p.website_customization.label||'Driver number').slice(0,80),required:p.website_customization.required===true,maxLength:Math.min(60,Math.max(1,Number(p.website_customization.maxLength)||20))}:null,variants:Array.isArray(p.website_variants)?p.website_variants.filter((v:any)=>v&&typeof v.partId==='string').map((v:any)=>{const child=all.find((x:any)=>String(x.id)===v.partId);return child&&child.status!=='discontinued'&&Number.isFinite(Number(child.sell_price))&&Number(child.sell_price)>=0?{partId:String(child.id),label:String(v.label||child.name).slice(0,80),sku:String(child.part_number||''),price:Number(child.sell_price||0),imageUrl:typeof v.imageUrl==='string'&&/^https:\/\//.test(v.imageUrl)?v.imageUrl:images(child)[0]||'',inStock:child.status!=='discontinued'&&(unlimited||child.website_inventory_policy==='unlimited'||websiteShopAvailable(child,held)>0)}:null}).filter(Boolean):[],featured:p.website_featured===true,inStock,quoteOnly,shipOnly,shippingStatus,stockQuantity:!shipOnly&&!quoteOnly&&!unlimited&&p.website_show_stock_quantity===true?Math.floor(websiteShopAvailable(p,held)):null,unlimited,availability:isBoltOnKit?(inStock?'In stock':'Currently unavailable'):shipOnly?'Available for shipping':quoteOnly?(shippingStatus==='out'?'Out of stock':shippingStatus==='checkout_pending'?'Online checkout coming soon':'Stock is being verified'):unlimited?'In stock':inStock?(p.status==='special_order'?'Special order':'In stock'):'Out of stock'};})
   .sort((a:any,b:any)=>Number(b.featured)-Number(a.featured)||a.name.localeCompare(b.name));
  const overrides=new Map<string,any>();rows(await svc.entities.StoreCategory.list()).forEach((c:any)=>overrides.set(String(c.category_key||''),c));
  const categories=[...overrides.values()].filter((c:any)=>c.visible!==false&&c.category_key!=='All').map((c:any)=>{
   const key=String(c.category_key||'');const matching=products.filter((p:any)=>p.storeCategories.includes(key));
   const image=typeof c.image_url==='string'&&/^https:\/\//.test(c.image_url)?c.image_url:matching.find((p:any)=>p.imageUrl)?.imageUrl||'';
   return {key,label:String(c.label||key).trim().slice(0,60),imageUrl:image,count:matching.length,sortOrder:Number(c.sort_order)||0};
  }).filter((c:any)=>c.key).sort((a:any,b:any)=>a.sortOrder-b.sortOrder||a.label.localeCompare(b.label));
  const settings=await websiteStoreSettings(svc);
  return Response.json({products,categories,checkoutEnabled:settings.checkoutEnabled,updatedAt:new Date().toISOString()},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:'Catalog temporarily unavailable'},{status:503});}
}