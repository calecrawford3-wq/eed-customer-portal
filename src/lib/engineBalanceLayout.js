const range=[0,1,2,3];
function permutations(items) {
 if(!items.length)return [[]];
 return items.flatMap((v,i)=>permutations(items.filter((_,j)=>i!==j)).map(xs=>[v,...xs]));
}
const orders=permutations(range);
const spread=v=>Math.max(...v)-Math.min(...v);
const add=v=>v.reduce((a,b)=>a+b,0);
function lower(a,b){if(!b)return true;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]<b[i];return false;}
function matchLayout(data){
 const {pistons,pins,rods,bearings,locked,recTarget,rotTarget}=data;
 const constrained=(collection)=>orders.filter(order=>order.every((i,c)=>collection[i].allowed.includes(c)));
 const ps=constrained(pistons),is=constrained(pins),rs=constrained(rods);
 let baseline=null,planned=null,count=0;
 function candidate(p,i,r,rec,rot,delta){
  const final=rec.map((x,k)=>x-delta[k]),recSpread=spread(final),rotSpread=spread(rot);
  const recExcess=recTarget==null?0:Math.max(0,recSpread-recTarget);
  const rotExcess=rotTarget==null?0:Math.max(0,rotSpread-rotTarget);
  const unspecified=(recTarget==null?recSpread:0)+(rotTarget==null?rotSpread:0);
  const removal=add(delta);
  return {p,i,r,rec,rot,final,delta,recSpread,rotSpread,recExcess,rotExcess,removal,
   score:[recExcess+rotExcess,Math.max(recExcess,rotExcess),removal,unspecified,recSpread+rotSpread]};
 }
 for(const p of ps)for(const i of locked?(is.some(other=>other.every((n,k)=>n===p[k]))?[p]:[]):is)for(const r of rs){
  count++;
  const rec=range.map(k=>pistons[p[k]].mass+pistons[p[k]].rings+pistons[p[k]].locks+pins[i[k]].mass+rods[r[k]].small);
  const rot=range.map(k=>rods[r[k]].big+bearings[k]);
  const base=candidate(p,i,r,rec,rot,[0,0,0,0]);
  if(lower(base.score,baseline?.score))baseline=base;
  if(recTarget!=null){
   const low=Math.min(...rec);
   const bestPossible=Math.max(0,Math.max(...rec.map((v,k)=>v-pistons[p[k]].limit))-low);
   const attainable=Math.max(bestPossible,recTarget);
   const delta=rec.map(v=>Math.max(0,v-low-attainable));
   const plan=candidate(p,i,r,rec,rot,delta);
   if(lower(plan.score,planned?.score))planned=plan;
  }
 }
 return {baseline,planned,count};
}
export {matchLayout};

export const balanceGroups={
  pistons:[['mass','Bare piston (g)'],['rings','Ring pack (g)'],['locks','Locks / buttons (g)'],['limit','Trim cap (g)'],['allowed','Allowed cylinders']],
  pins:[['mass','Pin weight (g)'],['allowed','Allowed cylinders']],
  rods:[['small','Small end (g)'],['big','Big end (g)'],['total','Whole rod (g)'],['allowed','Allowed cylinders']],
  bearings:[['mass','Shell pair (g)']],
};
export const balanceLetters='ABCD';
export const balanceRows=range;
const cleanText=v=>typeof v==='string'?v.slice(0,20):'';
function buildDraft(raw) {
  return {
    locked:raw?.locked!==false,recTarget:cleanText(raw?.recTarget),rotTarget:cleanText(raw?.rotTarget),
    ...Object.fromEntries(Object.entries(balanceGroups).map(([g,fields])=>[g,range.map(i=>Object.fromEntries(fields.map(([f])=>[f,cleanText(raw?.[g]?.[i]?.[f])])))])),
  };
}
export function readBalanceDraft(serialized) {
  try{return buildDraft(JSON.parse(serialized||'null'));}catch{return buildDraft(null);}
}
function milligrams(value,label,{optional=false,zero=false,fallback=null,max=4000}={}) {
  const t=value.trim();
  if(!t&&optional)return fallback;
  if(!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(t)||(!zero&&Number(t)<=0)||Number(t)>max)throw Error(label+' needs a gram weight'+(zero?' (use 0 if not applicable).':'.'));
  return Math.round(Number(t)*1000);
}
function cylinders(value,label) {
  const t=value.trim();if(!t)return range;
  if(!/^[1-4](?:[ ,]+[1-4])*$/.test(t))throw Error(label+' accepts cylinder numbers 1–4, separated by commas.');
  return [...new Set(t.split(/[ ,]+/).map(x=>Number(x)-1))];
}
export function calculateBuildBalance(raw) {
  const d=buildDraft(raw);
  const data={
    locked:d.locked,
    recTarget:milligrams(d.recTarget,'Reciprocating spread target',{optional:true,zero:true,max:100}),
    rotTarget:milligrams(d.rotTarget,'Rotating spread target',{optional:true,zero:true,max:100}),
    pistons:d.pistons.map((p,i)=>{
      const label='Piston '+balanceLetters[i], mass=milligrams(p.mass,label);
      const limit=milligrams(p.limit,label+' trim cap',{optional:true,zero:true,fallback:0});
      if(limit>=mass)throw Error(label+' trim cap must be less than the piston weight.');
      return {mass,limit,rings:milligrams(p.rings,label+' rings',{zero:true}),locks:milligrams(p.locks,label+' locks',{zero:true}),allowed:cylinders(p.allowed,label)};
    }),
    pins:d.pins.map((p,i)=>({mass:milligrams(p.mass,'Pin '+balanceLetters[i]),allowed:cylinders(p.allowed,'Pin '+balanceLetters[i])})),
    rods:d.rods.map((r,i)=>{
      const label='Rod '+balanceLetters[i];
      return {small:milligrams(r.small,label+' small end'),big:milligrams(r.big,label+' big end'),total:milligrams(r.total,label+' whole weight',{optional:true}),allowed:cylinders(r.allowed,label)};
    }),
    bearings:d.bearings.map((b,i)=>milligrams(b.mass,'Cylinder '+(i+1)+' shell pair')),
  };
  const out=matchLayout(data);
  if(!out.baseline)throw Error('No valid one-to-one layout. Check cylinder restrictions and locked pin pairings.');
  return {data,...out};
}
export function encodeBuildBalance(draft,mode) {
  const normalized=buildDraft(draft), result=calculateBuildBalance(normalized);
  if(!['baseline','planned'].includes(mode)||!result[mode])throw Error('Choose a calculated layout.');
  return JSON.stringify({v:1,mode,draft:normalized});
}
export function readSavedBuildBalance(serialized) {
  try {
    const payload=JSON.parse(serialized||'null');
    if(payload?.v!==1 || !['baseline','planned'].includes(payload.mode))return null;
    const result=calculateBuildBalance(payload.draft);
    return result[payload.mode] ? {...result,mode:payload.mode,plan:result[payload.mode]} : null;
  } catch {return null;}
}
export function validBalanceRecord(field,value) {
  if(typeof value!=='string'||value.length>8192)return false;
  if(value==='')return field==='balance_draft_json';
  if(field==='balance_layout_json')return !!readSavedBuildBalance(value);
  try {return JSON.stringify(buildDraft(JSON.parse(value)))===value;}catch{return false;}
}
export const balanceGram=x=>(x/1000).toFixed(3).replace(/(\.\d\d)0$/,'$1');
