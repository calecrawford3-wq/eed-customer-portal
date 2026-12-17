import {createClientFromRequest} from 'npm:@base44/sdk';
import {initializeEngineIdentity} from '../../shared/engineIdentity.ts';
const rows=(v:any)=>Array.isArray(v)?v:v?.items||[];
Deno.serve(async req=>{try{
 const base44=createClientFromRequest(req);const body=await req.json();const service=base44.asServiceRole;const engineId=body?.customer_engine_id||body?.engine_id;
 const me=await base44.auth.me();if(me?.role!=='admin')return Response.json({error:'Admin required'},{status:403});
 if(!engineId)return Response.json({error:'Engine ID required'},{status:400});
 let engine=rows(await service.entities.CustomerEngine.filter({id:engineId}))[0];if(!engine)return Response.json({error:'Engine not found'},{status:404});
 const result=await initializeEngineIdentity(service,engine);
 return Response.json({success:true,...result});
}catch(e){console.error('[initializeEngineIdentity]',e);return Response.json({error:e.message},{status:500});}});
