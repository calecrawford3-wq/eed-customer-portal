import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {voipMsCall,VoipMsError} from '../../shared/voipMsApi.ts';
import {documentSmsAction} from '../../shared/documentSms.ts';
import {requiresMms,isLengthRejection,sendWithLengthFallback} from '../../shared/smsEncoding.js';

export default async function(req:Request){
 const reply=(status:number,data:any)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
 try{
  const api=createClientFromRequest(req),user=await api.auth.me().catch(()=>null);
  const body=await req.json().catch(()=>null);
  const d=String(Deno.env.get('VOIP_MS_FROM_NUMBER')||'').replace(/\D/g,'');
  const from=d.length===10?'1'+d:/^1\d{10}$/.test(d)?d:'';
  const result=await documentSmsAction(api.asServiceRole,user,body,{from,send:async({to,message}:any)=>{
   try{
    const sent=await sendWithLengthFallback(voipMsCall,requiresMms(message)?'sendMMS':'sendSMS',{did:from.slice(1),dst:to.slice(1),message});
    const r=sent.data;
    return {status:r?.status==='success'?'sent':'failed',providerId:String(r?.sms||r?.sms_id||r?.message_id||r?.id||'')||null,channel:sent.method==='sendMMS'?'mms':'sms'};
   }catch(e){
    return {status:e instanceof VoipMsError&&(e.permanent||isLengthRejection(e))?'failed':'unknown',providerId:null,channel:e?.smsMethod==='sendMMS'?'mms':requiresMms(message)?'mms':'sms'};
   }
  }});
  return reply(result.status,result.data);
 }catch(e){console.error('Document texting failed',e?.name);return reply(503,{error:'Texting could not be confirmed. Check the inbox before retrying.'});}
}
