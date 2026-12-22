import {smsRows,smsStaffSender} from './smsInboxAccess.ts';

const PORTAL='https://portal.eedpower.com';
const SHOP='Elite Engine Development';
export const validDocId=(x:any)=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
const tokenOK=(x:any)=>typeof x==='string'&&/^[a-zA-Z0-9_-]{16,160}$/.test(x);
const trim=(x:any,len:number)=>String(x||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,len);
const phone=(x:any)=>{const d=String(x||'').replace(/\D/g,'');return d.length===10&&/^[2-9]/.test(d)?'1'+d:(/^1[2-9]\d{9}$/.test(d)?d:'');};
const fmtUsd=(n:number)=>'$'+n.toFixed(2);
const failure=(status:number,error:string)=>({status,data:{error}});
const ok=(data:any)=>({status:200,data});
async function one(entity:any,id:string){
 const rows=smsRows(await entity.filter({id},'id',2));
 return rows.length===1&&rows[0].id===id?rows[0]:null;
}
export function smsEligibility(customer:any,category:string,allowUnrecordedManual=false){
 if(!customer||!phone(customer.phone))return 'No valid US or Canadian mobile number on file.';
 if(customer.sms_opt_out===true)return 'This customer opted out of texts. Send by email instead.';
 if(customer[category]===false)return 'This customer has turned off these texts. Send by email instead.';
 if(customer.sms_consent!==true&&!(customer.sms_consent==null&&allowUnrecordedManual))return 'Texting permission is not recorded for this customer. Send by email or verify their permission first.';
 return '';
}
const docs:any={
 estimate:{table:'Estimate',pref:'notification_estimates',number:'estimate_number',statuses:['draft','sent','approved']},
 invoice:{table:'Invoice',pref:'notification_invoices',number:'invoice_number',statuses:['draft','sent','partial','overdue','paid']},
 additional_work:{table:'AdditionalWork',pref:'notification_estimates',number:'work_number',statuses:['pending']}
};
const jobStages:any={
 received:'received',teardown:'in teardown',inspection:'in inspection',waiting_on_parts:'waiting on parts',
 parts_ordered:'parts ordered',machining:'in machining',assembly:'in assembly',dyno:'in dyno testing',
 dyno_testing:'in dyno testing',quality_check:'in final checks',ready_for_pickup:'ready for pickup',
 shipped:'shipped',completed:'complete',complete:'complete'
};
function docCopy(kind:string,doc:any,customer:any,token:string){
 const name=trim(customer.first_name,40)||'there',context=docs[kind],number=trim(doc[context.number],45);
 if(!number)return '';
 const path=kind==='additional_work'?'additional-work':kind;
 const link=PORTAL+'/'+path+'/'+encodeURIComponent(token);
 if(kind==='additional_work')return `Hi ${name}, ${SHOP} has additional work (${number}) for your review: ${link}`;
 const total=doc.total;
 if(total===null||total===undefined||!Number.isFinite(Number(total))||Number(total)<0)return '';
 if(kind==='estimate')return `Hi ${name}, your ${SHOP} estimate ${number}: ${fmtUsd(Number(total))}. ${doc.status==='approved'?'View':'Review & approve'}: ${link}`;
 const due=Number(doc.balance_due??(Number(total)-(Number(doc.amount_paid)||0)));
 if(!Number.isFinite(due))return '';
 const amount=doc.status==='paid'?0:Math.max(0,due);
 return `Hi ${name}, your ${SHOP} invoice ${number}. Amount due: ${fmtUsd(amount)}. ${amount>0?'View & pay':'View invoice'}: ${link}`;
}
async function digest(value:string){
 const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
}
function unchanged(field:string,prior:any){
 return prior==null?{$or:[{[field]:null},{[field]:{$exists:false}}]}:{[field]:prior};
}
export async function documentSmsAction(svc:any,user:any,body:any,transport:any){
 if(!user?.id)return failure(401,'Sign in required.');
 if(user.role!=='admin')return failure(403,'An admin account is required.');
 const {action,kind,documentId}=body||{};
 const cfg=Object.hasOwn(docs,kind)?docs[kind]:null;
 if(!cfg||!validDocId(documentId)||!['preview','send','prepare_copy'].includes(action))return failure(400,'Choose a saved estimate, invoice, or work approval.');
 const entity=svc.entities[cfg.table];
 let doc=await one(entity,documentId);
 if(!doc||!validDocId(doc.customer_id))return failure(404,'Document or linked customer not found.');
 if(!cfg.statuses.includes(doc.status)||doc.archived===true)return failure(409,'This document is no longer available to text.');
 if(kind==='estimate'&&/^\d{4}-\d{2}-\d{2}$/.test(doc.expiry_date||'')){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const today=['year','month','day'].map(t=>parts.find(p=>p.type===t)?.value).join('-');
  if(doc.expiry_date<today)return failure(409,'This estimate has expired. Update it before texting.');
 }
 let customer=await one(svc.entities.Customer,doc.customer_id);
 if(!customer)return failure(404,'Linked customer not found.');
 const eligible=smsEligibility(customer,cfg.pref,true);
 const placeholder='LINK_PREVIEW_ONLY';
 if(doc.public_access_token&&!tokenOK(doc.public_access_token))return failure(409,'The saved customer link needs review.');
 const to=phone(customer.phone);
 // Unsupported numbers can use a manual share, never the SMS transport.
 if(!to&&['preview','prepare_copy'].includes(action)){
  if(customer.sms_opt_out===true||customer[cfg.pref]===false)return failure(409,'This customer has opted out of these texts. Send by email instead.');
  const needsPublish=doc.status==='draft';
  const draftText=docCopy(kind,doc,customer,doc.public_access_token||placeholder);
  if(!draftText)return failure(409,'Save a valid document number and total before copying.');
  if(action==='prepare_copy'){
   if(needsPublish&&body.confirmPublish!==true)return failure(409,'Confirm making the draft available to the customer first.');
   const token=doc.public_access_token||crypto.randomUUID().replace(/-/g,'');
   await entity.updateMany({id:doc.id,$and:[unchanged('public_access_token',doc.public_access_token),{customer_id:customer.id},{status:doc.status}]},{$set:{public_access_token:token,...(needsPublish?{status:'sent'}:{})}});
   const fresh=await one(entity,doc.id),recipient=await one(svc.entities.Customer,customer.id);
   if(!fresh||!recipient||fresh.customer_id!==customer.id||fresh.archived===true||fresh.status!==(needsPublish?'sent':doc.status)||!tokenOK(fresh.public_access_token)||phone(recipient.phone)||recipient.sms_opt_out===true||recipient[cfg.pref]===false)
    return failure(409,'The document or recipient changed. Reopen the preview.');
   doc=fresh;customer=recipient;
  }
  const needsPreparation=!tokenOK(doc.public_access_token)||doc.status==='draft';
  const copyBody=docCopy(kind,doc,customer,doc.public_access_token||placeholder);
  if(!copyBody)return failure(409,'Save a valid document number and total before copying.');
  return ok({copyOnly:true,needsPreparation,needsPublish:doc.status==='draft',recipient:trim([customer.first_name,customer.last_name].filter(Boolean).join(' '),100),body:needsPreparation?copyBody.replace(PORTAL+'/'+(kind==='additional_work'?'additional-work':kind)+'/'+(doc.public_access_token||placeholder),'[Customer link added when prepared]'):copyBody});
 }
 if(action==='prepare_copy')return failure(409,'Use the shop number for this customer.');
 if(eligible)return failure(409,eligible);
 const needsPermission=customer.sms_consent!==true;
 const reviewed=docCopy(kind,doc,customer,doc.public_access_token||placeholder);
 if(!reviewed)return failure(409,'Save a valid document number and total before texting.');
 const review=await digest(JSON.stringify([kind,doc.id,customer.id,to,doc.status,reviewed,needsPermission]));
 if(action==='preview')return ok({review,needsPermission,to:'+'+to,recipient:trim([customer.first_name,customer.last_name].filter(Boolean).join(' '),100),body:reviewed.replace(PORTAL+'/'+(kind==='additional_work'?'additional-work':kind)+'/'+placeholder,'[Secure customer link added when sent]'),number:doc[cfg.number]});
 if(needsPermission&&body.confirmedPermission!==true)return failure(409,'Confirm the customer agreed to this text before sending.');
 if(body.review!==review)return failure(409,'The document or phone number changed. Reopen the preview before sending.');
 if(typeof body.requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(body.requestId))return failure(400,'A send request ID is required.');
 if(!transport.from)return failure(503,'The Elite shop text number is not configured.');
 const prior=doc.document_sms_claim;
 if(String(prior||"").split(":")[0]===body.requestId)return failure(409,'This send was already attempted. Check the text inbox before trying again.');
 const priorTime=Date.parse(doc.document_sms_attempted_at||'');
 if(Number.isFinite(priorTime)&&Date.now()-priorTime<120000)return failure(409,'This document was just texted or is sending. Check the inbox before retrying.');
 const token=doc.public_access_token||crypto.randomUUID().replace(/-/g,'');
 const claim=body.requestId+':'+crypto.randomUUID();
 const sentAt=new Date().toISOString();
 await entity.updateMany({id:doc.id,$and:[unchanged('document_sms_claim',prior),unchanged('public_access_token',doc.public_access_token),{customer_id:customer.id},{status:doc.status}]},{$set:{document_sms_claim:claim,document_sms_attempted_at:sentAt,public_access_token:token}});
 const current=await one(entity,doc.id);
 if(!current||current.document_sms_claim!==claim||current.public_access_token!==token)return failure(409,'Another send is in progress. Reopen the text preview.');
 const fresh=await one(svc.entities.Customer,customer.id);
 if(!fresh||smsEligibility(fresh,cfg.pref,body.confirmedPermission===true)||phone(fresh.phone)!==to||current.customer_id!==customer.id||current.status!==doc.status||
    docCopy(kind,current,fresh,doc.public_access_token||placeholder)!==reviewed)
  return failure(409,'The document or recipient changed. No text was sent.');
 const message=docCopy(kind,current,fresh,token);
 let result:any={status:'unknown',providerId:null};
 try{result=await transport.send({to,message});}catch { /* Unknown delivery must not be retried automatically. */ }
 const outcome=['sent','failed','unknown'].includes(result?.status)?result.status:'unknown';
 let logged=true;
 try{
  await svc.entities.Message.create({customer_id:customer.id,customer_name:trim([fresh.first_name,fresh.last_name].filter(Boolean).join(' '),100),direction:'outbound',phone_number:to,from_number:transport.from,to_number:to,body:message,document_sms_permission:needsPermission?"confirmed_for_this_text":"on_file",media_urls:[],channel:message.length>160?'mms':'sms',status:outcome,message_id:result?.providerId||null,staff_sender_name:smsStaffSender(user),is_read:true,sent_at:sentAt});
 }catch{logged=false;}
 let status=current.status;
 if(outcome==='sent'&&current.status==='draft'&&kind!=='additional_work'){
  try{
   await entity.updateMany({id:doc.id,status:'draft',document_sms_claim:claim},{$set:{status:'sent'}});
   status=(await one(entity,doc.id))?.status||status;
  }catch{/* A confirmed text never becomes retryable because a status write failed. */}
 }
 return ok({status:outcome,documentStatus:status,logged});
}
export async function notificationSmsCopy(svc:any,fields:any,customer:any){
 const {event_type,entity_id,job_id}=fields;
 if(!validDocId(entity_id))return '';
 if(event_type==='estimate_ready'||event_type==='additional_work_ready'){
  const kind=event_type==='estimate_ready'?'estimate':'additional_work';
  const c=docs[kind], doc=await one(svc.entities[c.table],entity_id);
  if(!doc||doc.customer_id!==customer.id||!c.statuses.includes(doc.status)||doc.archived===true||!tokenOK(doc.public_access_token))return '';
  return docCopy(kind,doc,customer,doc.public_access_token);
 }
 const job=await one(svc.entities.Job,entity_id);
 if(!job||job.id!==job_id||job.customer_id!==customer.id)return '';
 const name=trim(customer.first_name,40)||'there',stage=String(job.stage||'');
 if(event_type==='completion'){
  if(!['ready_for_pickup','completed','complete','shipped'].includes(stage))return '';
  const update=stage==='shipped'?'has shipped':'is complete';
  return `Hi ${name}, your ${SHOP} engine build ${update}. View the update: ${PORTAL}`;
 }
 if(event_type!=='stage_change')return '';
 const known=Object.hasOwn(jobStages,stage)?jobStages[stage]:trim(stage.replace(/_/g,' '),40);
 return known?`Hi ${name}, your ${SHOP} build status: ${known}. View details: ${PORTAL}`:'';
}
