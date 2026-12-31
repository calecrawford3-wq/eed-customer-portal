import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';

function loadFunction(name, sdk, extra={}) {
  let handler;
  const source = ts.transpile(readFileSync(`base44/functions/${name}/entry.ts`, 'utf8'), { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 });
  new Function('require','exports','Deno',source)(n => n.startsWith('npm:') ? {createClientFromRequest:()=>sdk} : extra, {}, {serve:fn=>{handler=fn;}});
  return body => handler(new Request('https://portal.test/functions/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
}
test('device alert test is authenticated and limited to current admin endpoint', async () => {
  let user={role:'admin',id:'owner'}, calls=[];
  const send=loadFunction('sendPushNotification',{auth:{me:async()=>user}},{sendPushToAllSubscriptions:async (_,payload)=>{calls.push(payload);return {sent:1,configured:true};}});
  assert.equal((await send({endpoint:'https://push.example/device'})).status,200);
  assert.equal(calls[0].recipientUserId,'owner');
  assert.equal(calls[0].recipientEndpoint,'https://push.example/device');
  assert.match(calls[0].body,/Message previews/);
  user={role:'user',id:'other'};
  assert.equal((await send({endpoint:'https://push.example/device'})).status,403);
  assert.equal(calls.length,1);
});
test('registration refreshes encryption keys for an existing device', async () => {
  let update;
  const fn=loadFunction('subscribeToPush',{auth:{me:async()=>({id:'owner'})},asServiceRole:{entities:{PushSubscription:{filter:async()=>[{id:'existing'}],update:async(id,data)=>{update={id,...data};}}}}});
  assert.equal((await fn({endpoint:'https://push.example/device',p256dh:'fresh-public',auth:'fresh-auth'})).status,200);
  assert.equal(update.id,'existing');
  assert.equal(update.p256dh_key,'fresh-public');
  assert.equal(update.auth_key,'fresh-auth');
});
test('owner-targeted push test filters by device and avoids other subscriptions', async () => {
  let sent=[], filter;
  const webpush={setVapidDetails(){},sendNotification:async(sub,raw,opts)=>sent.push({sub,payload:JSON.parse(raw),opts})};
  const source=ts.transpile(readFileSync('base44/shared/sendPush.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true});
  const exports={};new Function('require','exports','Deno',source)(()=>webpush,exports,{env:{get:()=> 'configured'}});
  const records=[{user_id:'owner',endpoint:'https://push.example/1',p256dh_key:'k',auth_key:'a'},{user_id:'owner',endpoint:'https://push.example/2',p256dh_key:'k',auth_key:'a'},{user_id:'other',endpoint:'https://push.example/1',p256dh_key:'k',auth_key:'a'}];
  const result=await exports.sendPushToAllSubscriptions({asServiceRole:{entities:{PushSubscription:{filter:async q=>{filter=q;return records},delete:async()=>{}}}}},{title:'New SMS from Racer',body:'Hello',url:'/Messaging?phone=15551234567',recipientUserId:'owner',recipientEndpoint:'https://push.example/1',urgent:true});
  assert.deepEqual(filter,{user_id:'owner',endpoint:'https://push.example/1'});
  assert.equal(result.sent,1);
  assert.equal(sent[0].payload.body,'Hello');
  assert.equal(sent[0].opts.urgency,'high');
});
test('worker uses sender preview, unique notification events, and opens the right conversation', async () => {
  const events={}, displayed=[], navigated=[];
  const self={location:{origin:'https://portal.test'},registration:{showNotification:async(title,options)=>displayed.push({title,options})},clients:{matchAll:async()=>[],openWindow:async url=>navigated.push(url)},addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self,URL,Promise});
  let finished;
  const payload={title:'New SMS from Racer',body:'Hello from the pits',url:'/Messaging?phone=15551234567'};
  events.push({data:{json:()=>payload},waitUntil:p=>finished=p});await finished;
  events.push({data:{json:()=>({...payload,body:'Second message'})},waitUntil:p=>finished=p});await finished;
  assert.equal(displayed.length,2);
  assert.equal(displayed[0].title,payload.title);
  assert.equal(displayed[0].options.body,payload.body);
  assert.equal(displayed[0].options.tag,undefined);
  events.notificationclick({notification:{close(){},data:displayed[0].options.data},waitUntil:p=>finished=p});await finished;
  assert.deepEqual(navigated,['https://portal.test/Messaging?phone=15551234567']);
});
