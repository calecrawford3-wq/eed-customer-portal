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
 const {pistons,pins,rods,bearings,hardware,pairedPistonParts,locked,recTarget,rotTarget}=data;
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
 for(const p of ps)for(const i of (locked||pairedPistonParts)?(is.some(other=>other.every((n,k)=>n===p[k]))?[p]:[]):is)for(const r of rs){
  count++;
  const rec=range.map(k=>pistons[p[k]].mass+(hardware?hardware[pairedPistonParts?p[k]:k].rings+hardware[pairedPistonParts?p[k]:k].locks:pistons[p[k]].rings+pistons[p[k]].locks)+pins[i[k]].mass+rods[r[k]].small);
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

export const DEFAULT_BALANCE_TARGET_G='0.50';
const oldPistonFields=[['mass','Bare piston (g)'],['rings','Ring pack (g)'],['locks','Locks / buttons (g)'],['limit','Trim cap (g)'],['allowed','Allowed cylinders']];
export const balanceGroups={
  pistons:[['mass','Bare piston (g)'],['limit','Approved trim cap (g)'],['allowed','Piston bore lock']],
  hardware:[['rings','Ring pack (g)'],['locks','Locks / buttons (g)']],
  pins:[['mass','Pin weight (g)'],['allowed','Allowed cylinders']],
  rods:[['small','Small end (g)'],['big','Big end (g)'],['total','Whole rod (g)'],['allowed','Allowed cylinders']],
  bearings:[['mass','Shell pair (g)']],
};
export const balanceLetters='ABCD';
export const balanceRows=range;
const cleanText=v=>typeof v==='string'?v.slice(0,20):'';
const fieldsFor=legacy=>legacy
 ? {pistons:oldPistonFields,pins:balanceGroups.pins,rods:balanceGroups.rods,bearings:balanceGroups.bearings}
 : balanceGroups;
function buildLegacyDraft(raw) {
  return {
    locked:raw?.locked!==false,recTarget:cleanText(raw?.recTarget),rotTarget:cleanText(raw?.rotTarget),
    ...Object.fromEntries(Object.entries(fieldsFor(true)).map(([g,fields])=>[g,range.map(i=>Object.fromEntries(fields.map(([f])=>[f,cleanText(raw?.[g]?.[i]?.[f])])))])),
  };
}
function buildDraft(raw,version=3) {
  const previousLayout=raw && ![2,3].includes(raw.v) && !raw.hardware;
  return {
    v:version,
    locked:raw?.locked===true,
    recTarget:[2,3].includes(raw?.v)?cleanText(raw.recTarget):cleanText(raw?.recTarget)||DEFAULT_BALANCE_TARGET_G,
    rotTarget:[2,3].includes(raw?.v)?cleanText(raw.rotTarget):cleanText(raw?.rotTarget)||DEFAULT_BALANCE_TARGET_G,
    ...Object.fromEntries(Object.entries(balanceGroups).map(([g,fields])=>[g,range.map(i=>Object.fromEntries(fields.map(([f])=>[f,cleanText(raw?.[g]?.[i]?.[f])])))])),
    legacyHardware:range.map(i=>({
      rings:cleanText(previousLayout?raw.pistons?.[i]?.rings:raw?.legacyHardware?.[i]?.rings),
      locks:cleanText(previousLayout?raw.pistons?.[i]?.locks:raw?.legacyHardware?.[i]?.locks),
    })),
    ...(version===3?{
      pairedPistonParts:raw?.v===3&&raw.pairedPistonParts===true,
      pairedHardware:range.map(i=>({
        rings:cleanText(raw?.pairedHardware?.[i]?.rings),locks:cleanText(raw?.pairedHardware?.[i]?.locks),
      })),
    }:{}),
  };
}
export function balanceWeightsReady(draft) {
  // Don't show missing-field errors while the operator is still weighing.
  return draft.pistons.every(p=>p.mass.trim())&&draft.pins.every(p=>p.mass.trim())&&
    draft.rods.every(r=>r.small.trim()&&r.big.trim())&&draft.bearings.every(b=>b.mass.trim())&&
    (draft.pairedPistonParts?draft.pairedHardware:draft.hardware).every(h=>h.rings.trim()&&h.locks.trim());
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
export function calculateBuildBalance(raw,{legacy=false}={}) {
  const d=legacy?buildLegacyDraft(raw):buildDraft(raw);
  const data={
    locked:d.locked,
    recTarget:milligrams(legacy?d.recTarget:d.recTarget||DEFAULT_BALANCE_TARGET_G,'Reciprocating spread target',{optional:true,zero:true,max:100}),
    rotTarget:milligrams(legacy?d.rotTarget:d.rotTarget||DEFAULT_BALANCE_TARGET_G,'Rotating spread target',{optional:true,zero:true,max:100}),
    pistons:d.pistons.map((p,i)=>{
      const label='Piston '+balanceLetters[i], mass=milligrams(p.mass,label);
      const limit=milligrams(p.limit,label+' trim cap',{optional:true,zero:true,fallback:0});
      if(limit>=mass)throw Error(label+' trim cap must be less than the piston weight.');
      return {mass,limit,...(legacy?{rings:milligrams(p.rings,label+' rings',{zero:true}),locks:milligrams(p.locks,label+' locks',{zero:true})}:{}),allowed:cylinders(p.allowed,label)};
    }),
    ...(legacy?{}:{
      pairedPistonParts:d.pairedPistonParts,
      hardware:(d.pairedPistonParts?d.pairedHardware:d.hardware).map((h,i)=>{
        const label=d.pairedPistonParts?'Piston '+balanceLetters[i]:'Cylinder '+(i+1);
        return {rings:milligrams(h.rings,label+' ring pack',{zero:true}),locks:milligrams(h.locks,label+' locks / buttons',{zero:true})};
      }),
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
  return JSON.stringify({v:3,mode,draft:normalized});
}
export function readSavedBuildBalance(serialized) {
  try {
    const payload=JSON.parse(serialized||'null');
    if(![1,2,3].includes(payload?.v) || !['baseline','planned'].includes(payload.mode))return null;
    const raw=payload.v===2?{...payload.draft,v:2,pairedPistonParts:false}:payload.draft;
    const result=calculateBuildBalance(raw,{legacy:payload.v===1});
    return result[payload.mode] ? {...result,mode:payload.mode,plan:result[payload.mode]} : null;
  } catch {return null;}
}
export function validBalanceRecord(field,value) {
  if(typeof value!=='string'||value.length>8192)return false;
  if(value==='')return field==='balance_draft_json';
  if(field==='balance_layout_json')return !!readSavedBuildBalance(value);
  try {const raw=JSON.parse(value);return JSON.stringify([2,3].includes(raw?.v)?buildDraft(raw,raw.v):buildLegacyDraft(raw))===value;}catch{return false;}
}
export const balanceGram=x=>(x/1000).toFixed(3).replace(/(\.\d\d)0$/,'$1');

// Excess versus the lightest assembly plus the target. A diagnostic only, not
// a material-removal authorization or a direction to modify a connecting rod.
export function balanceOverBand(weights,target) {
  if(target==null)return weights.map(()=>0);
  const ceiling=Math.min(...weights)+target;
  return weights.map(x=>Math.max(0,x-ceiling));
}
