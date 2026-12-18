import {invalidateEngineVerification,recordIdentityEvent,syncSerializedCoreQuantity} from './identityAudit.ts';
const rows=(v:any)=>Array.isArray(v)?v:v?.items||[];
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomChars(n:number){const bytes=new Uint8Array(n);crypto.getRandomValues(bytes);return Array.from(bytes,b=>alphabet[b%alphabet.length]).join('');}
function randomDigits(n:number){const bytes=new Uint32Array(n);crypto.getRandomValues(bytes);return Array.from(bytes,b=>String(b%10)).join('');}
async function uniqueValue(entity:any,field:string,make:()=>string){for(let i=0;i<60;i++){const value=make();const found=rows(await entity.filter({[field]:value}));if(!found.length)return value;}throw new Error(`Could not allocate unique ${field}`);}
async function ensureTagVersion(service:any,{ownerType,engineId='',component,identityDisplay,tagCode,templateVersion='elite-tag-v1',widthMm=60,heightMm=25}:any){
 const existing=rows(await service.entities.IdentityTagVersion.filter({tag_code:tagCode}));
 if(existing.length){const same=existing.find((v:any)=>(engineId&&v.customer_engine_id===engineId)||(component?.id&&v.component_id===component.id));if(same)return same;throw new Error('Scan token collision detected. Regenerate the tag token.');}
 const versions=ownerType==='customer_engine'?rows(await service.entities.IdentityTagVersion.filter({customer_engine_id:engineId})):rows(await service.entities.IdentityTagVersion.filter({component_id:component?.id}));
 const linkedEngineId=engineId||component?.current_customer_engine_id||component?.origin_customer_engine_id||'';
 const shortScanCode=await uniqueValue(service.entities.IdentityTagVersion,'short_scan_code',()=>randomDigits(8));
 return service.entities.IdentityTagVersion.create({owner_type:ownerType,customer_engine_id:linkedEngineId,component_id:component?.id||'',component_type:component?.component_type||'engine_case',identity_display:identityDisplay,tag_code:tagCode,short_scan_code:shortScanCode,version_number:(Math.max(0,...versions.map((v:any)=>Number(v.version_number)||0))+1),status:'active',template_version:templateVersion,width_mm:widthMm,height_mm:heightMm,generated_at:new Date().toISOString(),generated_by:'Elite'});
}
export async function newTagCode(service:any,prefix:string){
 const engineEntity=service.entities.CustomerEngine,componentEntity=service.entities.EngineComponent,tagEntity=service.entities.IdentityTagVersion;
 for(let i=0;i<60;i++){const code=`${prefix}-${randomChars(12)}`;const [e,c,t]=await Promise.all([engineEntity.filter({tag_code:code}),componentEntity.filter({tag_code:code}),tagEntity.filter({tag_code:code})]);if(!rows(e).length&&!rows(c).length&&!rows(t).length)return code;}throw new Error('Could not allocate unique scan tag');
}
export async function newHeadCode(service:any){return uniqueValue(service.entities.EngineComponent,'component_code',()=>`HD-${randomDigits(6)}`);}
export async function newCaseCode(service:any){return uniqueValue(service.entities.EngineComponent,'component_code',()=>`CS-${randomDigits(6)}`);}
function assertPairable(component:any){if(['retired','scrapped'].includes(component?.lifecycle_status))throw new Error(`${component.component_code} is ${component.lifecycle_status} and cannot be paired. Reactivate it first.`);}
export async function ensureCaseComponent(service:any,engine:any){
 if(engine.current_case_component_id){const c=rows(await service.entities.EngineComponent.filter({id:engine.current_case_component_id}))[0];if(c){const active=rows(await service.entities.EngineComponentPairing.filter({component_id:c.id,customer_engine_id:engine.id,status:'active',component_type:'engine_case'}))[0];if(!active)await service.entities.EngineComponentPairing.create({component_id:c.id,component_code:c.component_code,component_type:'engine_case',customer_engine_id:engine.id,engine_eed_id:engine.eed_id||'',paired_at:engine.identity_initialized_at||new Date().toISOString(),status:'active',reason:'Initial/legacy case identity',reason_code:'initial',reason_note:'Initial/legacy case identity'});return c;}}
 const existing=rows(await service.entities.EngineComponent.filter({current_customer_engine_id:engine.id,component_type:'engine_case'}))[0];
 if(existing){await service.entities.CustomerEngine.update(engine.id,{current_case_component_id:existing.id,tag_code:existing.tag_code||engine.tag_code});const active=rows(await service.entities.EngineComponentPairing.filter({component_id:existing.id,customer_engine_id:engine.id,status:'active',component_type:'engine_case'}))[0];if(!active)await service.entities.EngineComponentPairing.create({component_id:existing.id,component_code:existing.component_code,component_type:'engine_case',customer_engine_id:engine.id,engine_eed_id:engine.eed_id||'',paired_at:engine.identity_initialized_at||new Date().toISOString(),status:'active',reason:'Initial/legacy case identity',reason_code:'initial',reason_note:'Initial/legacy case identity'});return existing;}
 const tagCode=engine.tag_code||await newTagCode(service,'CASE');
 const caseCode=await newCaseCode(service);
 const component=await service.entities.EngineComponent.create({component_code:caseCode,component_type:'engine_case',tag_code:tagCode,physical_serial_number:engine.engine_serial_number||'',platform_id:engine.platform_id||'',origin_customer_engine_id:engine.id,current_customer_engine_id:engine.id,status:'paired',lifecycle_status:'active',inventory_state:'customer_owned',storage_location:engine.storage_location||'',notes:'Permanent physical case identity'});
 const tag=await ensureTagVersion(service,{ownerType:'engine_component',component,identityDisplay:caseCode,tagCode});
 await service.entities.EngineComponent.update(component.id,{current_tag_version_id:tag.id});
 await service.entities.CustomerEngine.update(engine.id,{current_case_component_id:component.id,tag_code:tagCode,current_tag_version_id:tag.id});
 await service.entities.EngineComponentPairing.create({component_id:component.id,component_code:component.component_code,component_type:'engine_case',customer_engine_id:engine.id,engine_eed_id:engine.eed_id||'',paired_at:new Date().toISOString(),status:'active',reason:'Initial case identity',reason_code:'initial',reason_note:'Initial case identity'});
 return {...component,current_tag_version_id:tag.id};
}
export async function pairHead(service:any,{componentId,engineId,jobId='',reason='',reasonCode='other',allowTransfer=false,actor='Admin'}:{componentId:string,engineId:string,jobId?:string,reason?:string,reasonCode?:string,allowTransfer?:boolean,actor?:string}){
 const Component=service.entities.EngineComponent,Engine=service.entities.CustomerEngine,Pairing=service.entities.EngineComponentPairing;
 const component=rows(await Component.filter({id:componentId}))[0],engine=rows(await Engine.filter({id:engineId}))[0];
 if(!component||component.component_type!=='cylinder_head')throw new Error('Cylinder head not found');if(!engine)throw new Error('Engine not found');assertPairable(component);
 if(component.current_customer_engine_id&&component.current_customer_engine_id!==engineId&&!allowTransfer){
  const other=rows(await Engine.filter({id:component.current_customer_engine_id}))[0];
  const err:any=new Error(`${component.component_code} is already paired to ${other?.eed_id||'another engine'}. Use Transfer/Re-pair and record a reason.`);err.code='PAIRING_CONFLICT';err.current_engine=other;throw err;
 }
 if(component.current_customer_engine_id===engineId&&engine.current_head_component_id===componentId){
  const existing=rows(await Pairing.filter({component_id:componentId,customer_engine_id:engineId,status:'active'}))[0]||null;
  if(existing)return {pairing:existing,component,engine,no_op:true};
  const repaired=await Pairing.create({component_id:componentId,component_code:component.component_code,component_type:'cylinder_head',customer_engine_id:engineId,engine_eed_id:engine.eed_id||'',job_id:jobId,paired_at:new Date().toISOString(),status:'active',reason,reason_code:reasonCode,reason_note:reason});return {pairing:repaired,component,engine,repaired:true};
 }
 const now=new Date().toISOString();const priorCoreIds=new Set<string>();if(component.engine_core_id)priorCoreIds.add(component.engine_core_id);
 const [byHead,byEngine]=await Promise.all([Pairing.filter({component_id:componentId,status:'active'}),Pairing.filter({customer_engine_id:engineId,status:'active',component_type:'cylinder_head'})]);
 const active=[...rows(byHead),...rows(byEngine)].filter((x:any,i:number,a:any[])=>a.findIndex(y=>y.id===x.id)===i);
 for(const p of active){await Pairing.update(p.id,{status:'historical',unpaired_at:now});if(p.component_id!==componentId){const old=rows(await Component.filter({id:p.component_id}))[0];if(old?.engine_core_id)priorCoreIds.add(old.engine_core_id);const note=`${new Date().toISOString().slice(0,10)} · Removed from ${engine.eed_id||'engine'} during head change · ${reasonCode}${reason?`: ${reason}`:''}`;await Component.update(p.component_id,{current_customer_engine_id:'',status:'unpaired',inventory_state:old?.engine_core_id?'in_stock':(old?.inventory_state||'not_inventory'),lifecycle_status:['retired','scrapped','damaged'].includes(old?.lifecycle_status)?old.lifecycle_status:(old?.engine_core_id?'spare':old?.lifecycle_status||'active'),last_inventory_reason:`${reasonCode}${reason?`: ${reason}`:''}`,last_inventory_at:now,notes:[old?.notes,note].filter(Boolean).join('\n')});}if(p.customer_engine_id!==engineId)await Engine.update(p.customer_engine_id,{current_head_component_id:''});}
 if(component.current_customer_engine_id&&component.current_customer_engine_id!==engineId)await Engine.update(component.current_customer_engine_id,{current_head_component_id:''});
 if(engine.current_head_component_id&&engine.current_head_component_id!==componentId){const old=rows(await Component.filter({id:engine.current_head_component_id}))[0];if(old?.engine_core_id)priorCoreIds.add(old.engine_core_id);const note=`${new Date().toISOString().slice(0,10)} · Removed from ${engine.eed_id||'engine'} during head change · ${reasonCode}${reason?`: ${reason}`:''}`;await Component.update(engine.current_head_component_id,{current_customer_engine_id:'',status:'unpaired',inventory_state:old?.engine_core_id?'in_stock':(old?.inventory_state||'not_inventory'),lifecycle_status:['retired','scrapped','damaged'].includes(old?.lifecycle_status)?old.lifecycle_status:(old?.engine_core_id?'spare':old?.lifecycle_status||'active'),last_inventory_reason:`${reasonCode}${reason?`: ${reason}`:''}`,last_inventory_at:now,notes:[old?.notes,note].filter(Boolean).join('\n')});}
 await Component.update(componentId,{current_customer_engine_id:engineId,status:'paired',platform_id:component.platform_id||engine.platform_id||'',inventory_state:component.engine_core_id?'installed':(component.inventory_state||'not_inventory'),lifecycle_status:['spare','in_machining','waiting_on_parts'].includes(component.lifecycle_status)?'active':(component.lifecycle_status||'active')});
 await Engine.update(engineId,{current_head_component_id:componentId});
 const pairing=await Pairing.create({component_id:componentId,component_code:component.component_code,component_type:'cylinder_head',customer_engine_id:engineId,engine_eed_id:engine.eed_id||'',job_id:jobId,paired_at:now,status:'active',reason,reason_code:reasonCode,reason_note:reason});
 await invalidateEngineVerification(service,{engineId,componentId,jobId,reason:`Cylinder head pairing changed to ${component.component_code}: ${reasonCode}`,actor});
 await recordIdentityEvent(service,{eventType:'pair_changed',engineId,componentId,componentCode:component.component_code,jobId,eventKey:`pair:${engineId}:${componentId}:${now}`,details:{reason_code:reasonCode,reason,previous_engine_id:component.current_customer_engine_id||''},actor,dedupeSeconds:0});
 for(const coreId of priorCoreIds)await syncSerializedCoreQuantity(service,coreId);if(component.engine_core_id)await syncSerializedCoreQuantity(service,component.engine_core_id);
 return {pairing,component:{...component,current_customer_engine_id:engineId,status:'paired'},engine:{...engine,current_head_component_id:componentId}};
}
export async function pairCase(service:any,{componentId,engineId,jobId='',reason='',reasonCode='other',allowTransfer=false,actor='Admin'}:{componentId:string,engineId:string,jobId?:string,reason?:string,reasonCode?:string,allowTransfer?:boolean,actor?:string}){
 const Component=service.entities.EngineComponent,Engine=service.entities.CustomerEngine,Pairing=service.entities.EngineComponentPairing;
 const component=rows(await Component.filter({id:componentId}))[0],engine=rows(await Engine.filter({id:engineId}))[0];
 if(!component||component.component_type!=='engine_case')throw new Error('Engine case not found');if(!engine)throw new Error('Engine not found');assertPairable(component);
 if(component.current_customer_engine_id&&component.current_customer_engine_id!==engineId&&!allowTransfer){const other=rows(await Engine.filter({id:component.current_customer_engine_id}))[0];const err:any=new Error(`${component.component_code} is already installed in ${other?.eed_id||'another engine'}. Use Transfer/Re-pair and record a reason.`);err.code='PAIRING_CONFLICT';err.current_engine=other;throw err;}
 if(component.current_customer_engine_id===engineId&&engine.current_case_component_id===componentId)return {component,engine,no_op:true};
 const now=new Date().toISOString();const coreIds=new Set<string>();if(component.engine_core_id)coreIds.add(component.engine_core_id);
 const activeByEngine=rows(await Pairing.filter({customer_engine_id:engineId,status:'active',component_type:'engine_case'}));
 for(const p of activeByEngine){if(p.component_id===componentId)continue;const old=rows(await Component.filter({id:p.component_id}))[0];await Pairing.update(p.id,{status:'historical',unpaired_at:now,reason_code:reasonCode,reason_note:reason});if(old?.engine_core_id)coreIds.add(old.engine_core_id);if(old){const note=`${now.slice(0,10)} · Removed from ${engine.eed_id||'engine'} during case change · ${reasonCode}${reason?`: ${reason}`:''}`;await Component.update(old.id,{current_customer_engine_id:'',status:'unpaired',inventory_state:old.engine_core_id?'in_stock':(old.inventory_state||'not_inventory'),lifecycle_status:['retired','scrapped','damaged'].includes(old.lifecycle_status)?old.lifecycle_status:(old.engine_core_id?'spare':old.lifecycle_status||'active'),last_inventory_reason:`${reasonCode}${reason?`: ${reason}`:''}`,last_inventory_at:now,notes:[old.notes,note].filter(Boolean).join('\n')});}}
 if(component.current_customer_engine_id&&component.current_customer_engine_id!==engineId){const priorEngine=rows(await Engine.filter({id:component.current_customer_engine_id}))[0];if(priorEngine)await Engine.update(priorEngine.id,{current_case_component_id:'',tag_code:''});const priorPairs=rows(await Pairing.filter({component_id:component.id,status:'active',component_type:'engine_case'}));for(const p of priorPairs)await Pairing.update(p.id,{status:'historical',unpaired_at:now,reason_code:reasonCode,reason_note:reason});}
 await Component.update(component.id,{current_customer_engine_id:engine.id,status:'paired',inventory_state:component.engine_core_id?'installed':(component.inventory_state||'customer_owned'),lifecycle_status:['spare','in_machining','waiting_on_parts'].includes(component.lifecycle_status)?'active':(component.lifecycle_status||'active')});
 const enginePatch:any={current_case_component_id:component.id,tag_code:component.tag_code};if(component.physical_serial_number)enginePatch.engine_serial_number=component.physical_serial_number;await Engine.update(engine.id,enginePatch);
 const pairing=await Pairing.create({component_id:component.id,component_code:component.component_code,component_type:'engine_case',customer_engine_id:engine.id,engine_eed_id:engine.eed_id||'',job_id:jobId,paired_at:now,status:'active',reason,reason_code:reasonCode,reason_note:reason});
 await invalidateEngineVerification(service,{engineId:engine.id,componentId:component.id,jobId,reason:`Engine case changed to ${component.component_code}: ${reasonCode}`,actor});await recordIdentityEvent(service,{eventType:'pair_changed',engineId:engine.id,componentId:component.id,componentCode:component.component_code,jobId,eventKey:`casepair:${engine.id}:${component.id}:${now}`,details:{component_type:'engine_case',reason_code:reasonCode,reason},actor,dedupeSeconds:0});
 for(const coreId of coreIds)await syncSerializedCoreQuantity(service,coreId);if(component.engine_core_id)await syncSerializedCoreQuantity(service,component.engine_core_id);return {pairing,component:{...component,current_customer_engine_id:engine.id,status:'paired'},engine:{...engine,...enginePatch}};
}

export async function createHead(service:any,{engineId='',platformId='',notes='',pair=true,jobId='',reason='Initial engine identity',reasonCode='initial',engineCoreId='',inventoryState='not_inventory',coreCreditValue=0}:any={}){
 const component_code=await newHeadCode(service),tag_code=await newTagCode(service,'HEAD');let engine:any=null;if(engineId)engine=rows(await service.entities.CustomerEngine.filter({id:engineId}))[0]||null;
 const head=await service.entities.EngineComponent.create({component_code,component_type:'cylinder_head',tag_code,platform_id:platformId||engine?.platform_id||'',origin_customer_engine_id:engineId||'',current_customer_engine_id:'',status:'unpaired',lifecycle_status:engineId&&pair?'active':'spare',engine_core_id:engineCoreId,inventory_state:engineId&&pair?(engineCoreId?'installed':'not_inventory'):inventoryState,core_credit_value:coreCreditValue,notes});
 const tag=await ensureTagVersion(service,{ownerType:'engine_component',component:head,identityDisplay:component_code,tagCode:tag_code});await service.entities.EngineComponent.update(head.id,{current_tag_version_id:tag.id});
 if(pair&&engineId)return {...await pairHead(service,{componentId:head.id,engineId,jobId,reason,reasonCode,allowTransfer:true}),head:{...head,current_customer_engine_id:engineId,status:'paired',current_tag_version_id:tag.id}};
 if(engineCoreId)await syncSerializedCoreQuantity(service,engineCoreId);return {head:{...head,current_tag_version_id:tag.id}};
}
export async function createCaseCore(service:any,{platformId='',physicalSerialNumber='',notes='',engineCoreId='',inventoryState='in_stock',coreCreditValue=0,componentCode=''}:any={}){
 const code=componentCode||await newCaseCode(service),tag_code=await newTagCode(service,'CASE');
 const component=await service.entities.EngineComponent.create({component_code:code,component_type:'engine_case',tag_code,physical_serial_number:physicalSerialNumber,platform_id:platformId,current_customer_engine_id:'',origin_customer_engine_id:'',status:'unpaired',lifecycle_status:'spare',engine_core_id:engineCoreId,inventory_state:inventoryState,core_credit_value:coreCreditValue,notes});
 const tag=await ensureTagVersion(service,{ownerType:'engine_component',component,identityDisplay:code,tagCode:tag_code});await service.entities.EngineComponent.update(component.id,{current_tag_version_id:tag.id});if(engineCoreId)await syncSerializedCoreQuantity(service,engineCoreId);return {...component,current_tag_version_id:tag.id};
}
export async function createInitialTagVersion(service:any,{component,engine}:any){
 const tag=await ensureTagVersion(service,{ownerType:'engine_component',component,identityDisplay:component.component_code||engine?.eed_id,tagCode:component.tag_code||engine?.tag_code});await service.entities.EngineComponent.update(component.id,{current_tag_version_id:tag.id});if(engine?.id&&component.component_type==='engine_case')await service.entities.CustomerEngine.update(engine.id,{current_tag_version_id:tag.id});return tag;
}

// Resume a partially initialized engine in place. Physical identities and
// scan tokens may already have been assigned, even if a prior request failed
// before recording their tag versions.
export async function initializeEngineIdentity(service:any,engine:any){
 const engineId=engine.id;
 const initializedAt=engine.identity_initialized_at||new Date().toISOString();
 let caseComponent=await ensureCaseComponent(service,engine);
 let head:any=null;
 engine=rows(await service.entities.CustomerEngine.filter({id:engineId}))[0]||engine;
 if(engine.current_head_component_id)head=rows(await service.entities.EngineComponent.filter({id:engine.current_head_component_id}))[0]||null;
 if(!head){
   const origin=rows(await service.entities.EngineComponent.filter({origin_customer_engine_id:engineId,component_type:'cylinder_head'}))[0]||null;
   if(origin&&(!origin.current_customer_engine_id||origin.current_customer_engine_id===engineId)){
     head=origin;
     await pairHead(service,{componentId:origin.id,engineId,reason:'Initial engine identity',reasonCode:'initial'});
   }else{
     const created=await createHead(service,{engineId,platformId:engine.platform_id,pair:true,reason:'Initial engine identity',reasonCode:'initial'});
     head=created.head;
   }
 }
 if(!caseComponent.current_tag_version_id){
   const tag=await createInitialTagVersion(service,{component:caseComponent,engine});
   caseComponent={...caseComponent,current_tag_version_id:tag.id};
 }
 if(!head.current_tag_version_id){
   const tag=await createInitialTagVersion(service,{component:head});
   head={...head,current_tag_version_id:tag.id};
 }
 let fresh=rows(await service.entities.CustomerEngine.filter({id:engineId}))[0]||engine;
 const patch={identity_initialized_at:initializedAt,current_case_component_id:caseComponent.id,current_head_component_id:head.id,tag_code:caseComponent.tag_code||fresh.tag_code,current_tag_version_id:caseComponent.current_tag_version_id};
 if(Object.entries(patch).some(([field,value])=>fresh[field]!==value))fresh=await service.entities.CustomerEngine.update(engineId,patch);
 return {engine:fresh,case_component:caseComponent,head};
}

// Download preparation only touches the requested identity. It must not
// install a cylinder head as a side effect of preparing a case engraving.
export async function prepareEngineTag(service:any,engine:any,{kind,expectedComponentId=''}:any){
 const parts=service.entities.EngineComponent;
 const engines=service.entities.CustomerEngine;
 const type=kind==='head'?'cylinder_head':'engine_case';
 const linkedId=kind==='head'?engine.current_head_component_id:engine.current_case_component_id;
 let component=linkedId?rows(await parts.filter({id:linkedId}))[0]:null;
 if(!component&&!linkedId)component=rows(await parts.filter({current_customer_engine_id:engine.id,component_type:type}))[0]||null;
 if((expectedComponentId&&component?.id!==expectedComponentId)||
    (component&&(component.component_type!==type||component.current_customer_engine_id&&component.current_customer_engine_id!==engine.id))){
   throw new Error('The installed component changed. Reopen Engraving Files before downloading.');
 }
 if(kind==='head'&& !component)throw new Error('No cylinder head is linked to this engine.');
 if(kind==='case'&&!component){
   if(linkedId)throw new Error('The linked case is missing. Check the installed case before downloading.');
   component=await ensureCaseComponent(service,engine);
 }
 if(!component.tag_code){
   const tag_code=(kind==='case'&&engine.tag_code)||await newTagCode(service,kind==='case'?'CASE':'HEAD');
   component=await parts.update(component.id,{tag_code});
 }
 if(!component.current_tag_version_id){
   const tag=await createInitialTagVersion(service,{component,...(kind==='case'?{engine}:{})});
   component={...component,current_tag_version_id:tag.id};
 }
 if(kind==='head')return {engine,head:component};
 const fresh=rows(await engines.filter({id:engine.id}))[0]||engine;
 if(fresh.current_case_component_id&&fresh.current_case_component_id!==component.id){
   throw new Error('The installed case changed. Reopen Engraving Files before downloading.');
 }
 const patch={current_case_component_id:component.id,current_tag_version_id:component.current_tag_version_id,tag_code:component.tag_code};
 const updated=Object.entries(patch).some(([key,value])=>fresh[key]!==value)?await engines.update(engine.id,patch):fresh;
 return {engine:updated,case_component:component};
}
