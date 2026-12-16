import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {smsInboxAction} from '../../shared/smsInboxActions.ts';
export default async function(req:Request) {
 const respond=(status:number,data:any)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(req.method!=='POST')return respond(405,{error:'Method not allowed'});
 try {
  const api=createClientFromRequest(req);
  const user=await api.auth.me().catch(()=>null);
  const body=await req.json().catch(()=>({}));
  const result=await smsInboxAction(api.asServiceRole,user,body);
  return respond(result.status,result.data);
 }catch(err){
  console.error('Text inbox request failed',err?.name);
  return respond(503,{error:'Text inbox temporarily unavailable'});
 }
}
