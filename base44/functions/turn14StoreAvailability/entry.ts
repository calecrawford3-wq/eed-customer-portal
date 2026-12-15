import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {verifiedManufacturerStock} from '../../shared/websiteSupplierCheckout.ts';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
import {collectPages,idOf,supplierFields,validBrand} from '../../shared/turn14FeedSync.ts';

const prod='https://api.turn14.com';
const list=(r:any):any[]=>Array.isArray(r)?r:r?.items??[];
const hours=(n:number)=>n*60*60*1000;
const neverCache={'Cache-Control':'private, no-store'};
const reply=(data:any,status=200)=>Response.json(data,{status,headers:neverCache});
const trackedItem=(p:any)=>/^\d+$/.test(String(p.turn14_item_id??''));
const readTime=(x:any)=>Date.parse(String(x??''));

async function localRows(entity:any,query:any){
 const data:any[]=[];
 const seen=new Set();
 for(let skip=0;skip<3000;skip+=100){
  const page=list(await entity.filter(query,'id',100,skip));
  for(const row of page){if(!row.id||seen.has(row.id))throw Error('Local catalog changed during the scan');seen.add(row.id);data.push(row);}
  if(page.length<100)return data;
 }
 throw Error('Local catalog scan exceeded its safety limit');
}

export default async function(req:Request){
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const sdk=createClientFromRequest(req);
 if(!await staffOrAutomation(sdk))return reply({error:'Admin access is required'},403);
 const body=await req.json().catch(()=>null);
 const action=body?.action??'read';
 if(!['read','refresh'].includes(action))return reply({error:'Invalid action'},400);
 const svc=sdk.asServiceRole.entities;
 const now=Date.now();
 try{
  const products=(await localRows(svc.Part,{website_published:true})).filter(p=>trackedItem(p)&&p.status!=='discontinued');
  const previous=list(await svc.Turn14StoreStockCheck.filter({status:'success'},'-finished_at',1))[0];
  const render=(run:any, extra={}, status=200)=>{
   const checkedAt=run?.finished_at||null;
   const age=now-readTime(checkedAt);
   const fresh=age>=-60000&&age<hours(30);
   let records:any[]=[];
   try{const decoded=JSON.parse(run?.summary||'{}');if(Array.isArray(decoded.records))records=decoded.records;}catch{/* Ignore invalid cache */}
   const byPart=new Map(records.map(row=>[String(row.partId),row]));
   const parts=products.map(p=>{
    const found=byPart.get(String(p.id));
    const match=String(p.turn14_item_id)===found?.item&&String(p.part_number||'')===found?.sku;
    return {id:String(p.id),name:String(p.website_store_name||p.name||''),sku:String(p.part_number||''),quoteOnly:p.website_quote_only===true,shopQuantity:Math.max(0,Number(p.quantity_on_hand)||0),
     manufacturerQuantity:verifiedManufacturerStock(p,now),supplierQuantity:match&&Number.isSafeInteger(found.quantity)&&found.quantity>=0?found.quantity:null,
     canPurchase:match&&typeof found.canPurchase==='boolean'?found.canPurchase:null};
   }).sort((a,b)=>a.name.localeCompare(b.name));
   return reply({parts,checkedAt,fresh,requests:run?.feed_requests??null,...extra},status);
  };
  if(action==='read')return render(previous);
  if(previous&&now-readTime(previous.finished_at)<hours(18))return render(previous,{cached:true});
  const latest=list(await svc.Turn14StoreStockCheck.filter({},'-started_at',1))[0];
  if(latest&&now-readTime(latest.started_at)<(latest.status==='running'?120000:1800000)){
   return render(previous,{cached:true,message:latest.status==='running'?'A supplier check is already running.':'The last check stopped. Wait 30 minutes before trying again.'});
  }
  const run=await svc.Turn14StoreStockCheck.create({status:'running',started_at:new Date(now).toISOString()});
  let phase='mapping',requests=0;
  try{
   const maps=await localRows(svc.Turn14ItemMap,{match_status:'matched'});
   const byPart=new Map<string,any[]>();
   for(const map of maps){
    const id=String(map.elite_part_id??'');
    const rows=byPart.get(id)??[];
    rows.push(map);byPart.set(id,rows);
   }
   const byItem=new Map<string,{p:any,brand:string}>();
   const duplicated=new Set<string>();
   for(const p of products){
    const rows=byPart.get(String(p.id))??[];
    const item=String(p.turn14_item_id);
    const brand=String(rows[0]?.brand_id??'');
    if(rows.length!==1||String(rows[0].turn14_item_id)!==item||!validBrand(brand))continue;
    if(byItem.has(item))duplicated.add(item);
    byItem.set(item,{p,brand});
   }
   duplicated.forEach(id=>byItem.delete(id));
   const brands=[...new Set([...byItem.values()].map(x=>x.brand))];
   if(!brands.length||brands.length>15||byItem.size>200)throw Error('No verified mappings or too many mapped brands');
   phase='authentication';
   const id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID'),secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET');
   const client_id=id&&secret?id:Deno.env.get('TURN14_CLIENT_ID');
   const client_secret=id&&secret?secret:Deno.env.get('TURN14_CLIENT_SECRET');
   if(!client_id||!client_secret)throw Error('Live Turn 14 credentials are unavailable');
   const auth=await fetch(prod+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
   if(auth.status!==200)throw Error('Turn 14 token HTTP '+auth.status);
   const token=(await auth.json()).access_token;
   if(typeof token!=='string'||!token)throw Error('No Turn 14 token was returned');
   const request=async(path:string)=>{
    if(!/^\/v1\/(inventory|pricing)\/brand\/[1-9]\d*\?page=[1-9]\d*$/.test(path))throw Error('Unsupported inventory route');
    requests++;
    const res=await fetch(prod+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(9500)});
    if(res.status!==200)throw Error('Turn 14 feed HTTP '+res.status+'; stopped without retry');
    return res.json();
   };
   const quantities=new Map<string,number>(),purchase=new Map<string,boolean|null>();
   for(const feed of ['inventory','pricing'] as const){
    phase=feed;
    const seen=new Set<string>();
    await collectPages({feed,brands,request,maxPages:55,deadline:now+48000,accept:(row,brand)=>{
     const id=idOf(row);
     if(byItem.get(id)?.brand!==brand)return;
     if(seen.has(id))throw Error('Duplicate catalog item in Turn 14 '+feed);
     seen.add(id);
     if(feed==='inventory'){
      const n=supplierFields('inventory',row).turn14_available_quantity;
      if(!Number.isSafeInteger(n)||n===undefined||n<0)throw Error('Invalid Turn 14 inventory quantity');
      quantities.set(id,n);
     }else purchase.set(id,typeof row?.attributes?.can_purchase==='boolean'?row.attributes.can_purchase:null);
    }});
   }
   phase='save snapshot';
   const records=[...byItem].map(([item,{p}])=>({partId:String(p.id),sku:String(p.part_number||''),item,quantity:quantities.get(item)??null,canPurchase:purchase.get(item)??null}));
   if(!quantities.size)throw Error('No linked parts matched live supplier inventory');
   const values={status:'success',finished_at:new Date().toISOString(),checked:quantities.size,unmatched:products.length-quantities.size,feed_requests:requests,summary:JSON.stringify({records})};
   await svc.Turn14StoreStockCheck.update(run.id,values);
   return render(values);
  }catch(e){
   const error=phase+': '+String((e as Error)?.message??'Supplier check failed').slice(0,135);
   await svc.Turn14StoreStockCheck.update(run.id,{status:'failed',finished_at:new Date().toISOString(),error,feed_requests:requests}).catch(()=>{});
   return render(previous,{error},502);
  }
 }catch{return reply({error:'Could not read the Turn 14 availability view'},503);}
}
