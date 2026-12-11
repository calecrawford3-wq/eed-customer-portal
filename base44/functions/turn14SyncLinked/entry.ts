// The sandbox transport rejects redirects by treating them as non-200 responses.
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {turn14Request} from '../../shared/turn14.ts';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
import {feeds, validBrand, idOf, normPart, collectPages, supplierFields, inventoryWindows} from '../../shared/turn14FeedSync.ts';

const asRows=(r:any):any[]=>Array.isArray(r)?r:r?.items??[];
async function readLocal(entity:any,query:any){
 const records:any[]=[]; const seen=new Set();
 for(let skip=0;skip<20000;skip+=100){
  const rows=asRows(await entity.filter(query,'id',100,skip));
  for(const row of rows){if(!row.id||seen.has(row.id))throw Error('Local catalog changed during pagination');seen.add(row.id);records.push(row);}
  if(rows.length<100)return records;
 }
 throw Error('Local catalog limit reached; no data applied');
}
export default async function(req:Request){
 if(req.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 const sdk=createClientFromRequest(req);
 if(!await staffOrAutomation(sdk))return Response.json({error:'Admin or verified automation access required'},{status:403});
 const body=(await req.json().catch(()=>null))??{};
 const mode=String(body.mode||'inventory') as typeof feeds[number];
 const scope=body.scope??'brands';
 const delta=scope==='delta';
 const powersports=scope==='powersports';
 const dry=body.apply!==true;
 const stage=body.sandbox_stage===true;
 const minutes=body.delta_minutes??60;
 if(!feeds.includes(mode)||!['brands','delta','powersports'].includes(scope)||
    (stage&&!dry)||(body.delta_minutes!==undefined&&(!delta||mode!=='inventory'||!inventoryWindows.includes(minutes)))||
    (delta&&mode==='pricing')||(powersports&&mode!=='items')||
    (body.brand_ids!==undefined&&(!Array.isArray(body.brand_ids)||body.brand_ids.length>20||body.brand_ids.some((v:any)=>typeof v!=='string'||!validBrand(v))||scope!=='brands')))
  return Response.json({error:'Invalid feed, scope or brand IDs'},{status:400});
 // Sandbox responses are not authorized to change production-facing values until the data run is reviewed.
 if(!dry&&Deno.env.get('TURN14_SANDBOX_ALLOW_APPLY')!=='true')
  return Response.json({error:'Turn 14 sync is in test-only review mode; products were not changed'},{status:409});
 const trigger=String(body.triggered_by||'manual').slice(0,40);
 const svc=sdk.asServiceRole.entities;
 const started=Date.now();
 const active=asRows(await svc.Turn14FeedRun.filter({mode:'linked_parts_sync',feed:mode,status:'running'},'-created_date',10))
   .find(x=>started-Date.parse(x.started_at||'')<120000);
 if(active)return Response.json({error:'This feed already has a run in progress',existing_run_id:active.id},{status:409});
 const run=await svc.Turn14FeedRun.create({feed:mode,mode:'linked_parts_sync',status:'running',page:0,
   started_at:new Date(started).toISOString(),requested_by:trigger,triggered_by:trigger,test_environment:true,
   sync_scope:scope,dry_run:dry,lookback_minutes:delta?(mode==='inventory'?minutes:1440):0});
 let checked=0,updated=0,unchanged=0,missing=0,failed=0,flagged=0,unavailable=0,pages=0,rows=0,eligible=0,staged=0,stageBatches=0;
 const requests:Record<string,number>={};
 const notes:any[]=[];const changes:any[]=[];const flaggedProducts:any[]=[];
 const flags=(p:any,reason:string,more:any={})=>{flagged++;if(flaggedProducts.length<100)flaggedProducts.push({part_id:p.id,part_number:p.part_number,name:p.name,reason,...more});};
 const note=(p:any,error:string)=>{if(notes.length<100)notes.push({sku:p.part_number,error});};
 const metrics=()=>({staged,stage_batches:stageBatches,checked,updated,unchanged,failed,flagged,unavailable,unmatched:missing,feed_requests:Object.values(requests).reduce((a,b)=>a+b,0),
    request_counts:requests,batches:pages,page:pages,total_pages:pages,rows_received:rows,eligible_rows:eligible,flagged_products:flaggedProducts});
 try{
  const parts=(await readLocal(svc.Part,{turn14_item_id:{'$exists':true}})).filter(p=>p.turn14_item_id);
  const maps=await readLocal(svc.Turn14ItemMap,{match_status:'matched'});
  const byPart=new Map<string,any[]>();
  for(const m of maps){if(!m.elite_part_id)continue;const list=byPart.get(m.elite_part_id)||[];list.push(m);byPart.set(m.elite_part_id,list);}
  const explicit=new Set<string>(body.brand_ids||[]);
  const linked=new Map<string,any[]>();
  const brands=new Set<string>(explicit);
  for(const p of parts){
   const id=String(p.turn14_item_id);
   const links=byPart.get(p.id)||[];
   const brandSet=new Set(links.filter(m=>String(m.turn14_item_id)===id).map(m=>String(m.brand_id||'')).filter(validBrand));
   if(brandSet.size!==1||links.some(m=>String(m.turn14_item_id)!==id)){
    if(!explicit.size){missing++;note(p,'Missing or conflicting brand/item mapping');}continue;
   }
   const brand=[...brandSet][0];
   if(explicit.size&&!explicit.has(brand))continue;
   brands.add(brand);const group=linked.get(id)||[];group.push({p,brand});linked.set(id,group);
  }
  if(brands.size>20)throw Error('More than 20 brands; run narrower brand batches');
  if(scope==='brands'&&!brands.size)throw Error('No mapped Turn 14 brands yet; select a brand to test');
  if(!dry&&!linked.size)throw Error('No mapped parts to update');
  const candidate=new Map<string,any>();const duplicates=new Set<string>();
  const stats=await collectPages({feed:mode,brands:scope==='brands'?[...brands]:[],powersports,delta,minutes,
   deadline:started+45000,maxPages:delta?24:80,onPage:(p,r)=>{pages=p;rows=r;},
   request:(path)=>turn14Request(path,'GET',undefined,{strict200:true,timeoutMs:delta?18000:8000,onRequest:(route)=>{const key=route.split('?')[0].replace(/\/brand\/\d+$/,'/brand/{brand_id}');requests[key]=(requests[key]||0)+1;}}),
   accept:(row,brand)=>{
    eligible++;
    const id=idOf(row);const matches=linked.get(id);
    if(!matches)return;
    if(candidate.has(id)){duplicates.add(id);return;}
    candidate.set(id,{row,brand});
   }
  });
  pages=stats.pages;rows=stats.rows;
  // Nothing is written until all supplier requests have passed and changes are validated.
  const pending:any[]=[];const snapshot:any[]=[];
  for(const [id, group] of linked){
   if(!candidate.has(id)){
    if(!delta&&!powersports){missing+=group.length;for(const {p} of group)note(p,'Not found in completed supplier feed; unchanged');}
    continue;
   }
   for(const {p,brand} of group){
    checked++;
    try{
     const entry=candidate.get(id);const a=entry.row.attributes||{};
     if(group.length!==1||duplicates.has(id)||(entry.brand&&entry.brand!==brand))throw Error('Ambiguous supplier item mapping');
     if(mode==='items'){
      const supplierSku=normPart(a.part_number);const mfr=normPart(a.mfr_part_number??a.manufacturer_part_number);
      if(String(a.brand_id??brand)!==brand || ![supplierSku,mfr].some(value=>value&&[p.part_number,p.turn14_supplier_sku,p.manufacturer_part_number,p.supplier_part_number].some(k=>normPart(k)===value)))
       throw Error('Brand and part number do not match the linked supplier item');
      if(stage)snapshot.push({item_id:id,part_id:p.id,brand_id:brand,supplier_part_number:supplierSku,manufacturer_part_number:mfr});
      unchanged++;continue;
     }
     const fields=supplierFields(mode,entry.row);
     if(stage)snapshot.push({item_id:id,part_id:p.id,brand_id:brand,...fields});
     const diff=Object.entries(fields).filter(([k,v])=>p[k]!==v).map(([k,v])=>({field:k,before:p[k]??null,after:v}));
     if(mode==='inventory'&&fields.turn14_available_quantity===0){unavailable++;if(Number(p.turn14_available_quantity)>0)flags(p,'supplier_out_of_stock',{previous_quantity:p.turn14_available_quantity,quantity:0});}
     if(mode==='pricing'&&fields.turn14_can_purchase===false)flags(p,'supplier_not_purchasable');
     if(mode==='pricing'&&Number(fields.turn14_map_price)>0&&Number(p.sell_price)<Number(fields.turn14_map_price))flags(p,'sell_price_below_map',{sell_price:p.sell_price,map_price:fields.turn14_map_price});
     if(diff.length){pending.push({p,fields});if(changes.length<100)changes.push({sku:p.part_number,changes:diff});}
     else unchanged++;
    }catch(e){failed++;note(p,String((e as Error).message).slice(0,180));}
   }
  }
  // Store only verified supplier values, in an admin-only shelf. No storefront
  // or purchase flow reads this shelf. Only successful runs are complete snapshots.
  if(stage&&!missing&&!failed){
   const batchSize=100;
   const total=Math.max(1,Math.ceil(snapshot.length/batchSize));
   for(let batch=0;batch<total;batch++){
    if(Date.now()-started>70000)throw Error('Time limit while staging; snapshot is incomplete');
    const records=snapshot.slice(batch*batchSize,(batch+1)*batchSize);
    await svc.Turn14SandboxSnapshot.create({run_id:run.id,feed:mode,scope,batch:batch+1,total_batches:total,records});
    stageBatches++;staged+=records.length;
   }
  }
  if(!dry){
   for(const [i,{p,fields}] of pending.entries()){
    if(Date.now()-started>70000){failed+=pending.length-i;break;}
    try{await svc.Part.update(p.id,{...fields,turn14_last_synced_at:new Date().toISOString()});updated++;}
    catch{failed++;note(p,'Portal could not save supplier fields');}
   }
  }
  const status=failed||missing?'partial':'success';
  await svc.Turn14FeedRun.update(run.id,{...metrics(),status,finished_at:new Date().toISOString(),
   summary:mode+' '+status+': '+pages+' supplier pages; '+checked+' linked matches; '+pending.length+' proposed updates',
   error:notes.length?JSON.stringify(notes).slice(0,950):''});
  return Response.json({success:status==='success',status,mode,scope,dry_run:dry,triggered_by:trigger,...metrics(),would_update:pending.length,
   changes,errors:notes,run_id:run.id,test_environment:true});
 }catch(e){
  const error=String((e as Error)?.message||'Turn 14 sync stopped').slice(0,250);
  await svc.Turn14FeedRun.update(run.id,{...metrics(),status:'failed',stopped_early:true,error,finished_at:new Date().toISOString()});
  return Response.json({error,stopped:true,...metrics(),run_id:run.id},{status:502});
 }
}
