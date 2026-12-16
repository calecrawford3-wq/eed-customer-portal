import {hasSmsInboxAccess,isSmsOwner,smsRows,SMS_OWNER_ID} from './smsInboxAccess.ts';
const idOk=(id:any)=>typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id);
export async function smsInboxAction(svc:any,user:any,body:any) {
 const fail=(status:number,error:string)=>({status,data:{error}});
 if(!user?.id) return fail(401,'Sign in required');
 const ok=(data:any)=>({status:200,data});
 const action=body?.action;
 const owner=isSmsOwner(user);
 if(action==='access'){const allowed=await hasSmsInboxAccess(svc,user);return ok({owner,canSend:allowed,allowed});}
 if(action==='listAdmins'||action==='setAccess'){
  if(!owner)return fail(403,'Only Cale can manage text access');
  const grants=svc.entities.SmsInboxAccess;
  if(action==='listAdmins'){
   const [admins,records]=await Promise.all([svc.entities.User.filter({role:'admin'},'email',200),grants.list('id',500)]);
   const g=smsRows(records);
   return ok({admins:smsRows(admins).filter(a=>a.id!==SMS_OWNER_ID&&a.role==='admin').map(a=>{
    const matches=g.filter(r=>r.user_id===a.id);
    return {id:a.id,name:a.full_name||a.email,email:a.email,enabled:matches.length===1&&matches[0].enabled===true};
   })});
  }
  const id=body.userId;
  if(!idOk(id)||id===SMS_OWNER_ID||typeof body.enabled!=='boolean')return fail(400,'Choose another admin and an access level');
  const accounts=smsRows(await svc.entities.User.filter({id,role:'admin'},'id',2));
  if(accounts.length!==1||accounts[0].id!==id||accounts[0].role!=='admin')return fail(404,'Admin account not found');
  const existing=smsRows(await grants.filter({user_id:id},'id',50));
  if(existing.length>1){
   if(body.enabled)return fail(409,'Multiple access records; turn access off first');
   for(const row of existing)await grants.delete(row.id);
  }else if(existing.length===1){await grants.update(existing[0].id,{enabled:body.enabled});}
  else if(body.enabled){await grants.create({user_id:id,enabled:true});}
  return ok({enabled:body.enabled});
 }
 if(!await hasSmsInboxAccess(svc,user))return fail(403,'Text inbox access is off');
 const entity=svc.entities.Message;
 if(action==='list')return ok({messages:smsRows(await entity.list('-sent_at',500))});
 if(action==='count')return ok({count:Number(await entity.count({is_read:false,direction:'inbound'}))||0});
 if(action==='thread'){
  if(typeof body.phone!=='string'||!/^\+?[0-9]{10,15}$/.test(body.phone))return ok({messages:[]});
  return ok({messages:smsRows(await entity.filter({phone_number:body.phone},'-sent_at',20))});
 }
 if(action==='markRead'||action==='delete'){
  if(action==='delete'&&!owner)return fail(403,'Only Cale can delete text history');
  if(!Array.isArray(body.ids)||body.ids.length>500||body.ids.some((id:any)=>!idOk(id)))return fail(400,'Invalid message selection');
  await Promise.all([...new Set(body.ids)].map((id:any)=>action==='delete'?entity.delete(id):entity.update(id,{is_read:true})));
  return ok({success:true});
 }
 return fail(400,'Unknown text inbox action');
}
