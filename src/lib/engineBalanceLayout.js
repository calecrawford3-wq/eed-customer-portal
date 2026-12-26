const range=[0,1,2,3];
function permutations(items) {
 if(!items.length)return [[]];
 return items.flatMap((v,i)=>permutations(items.filter((_,j)=>i!==j)).map(xs=>[v,...xs]));
}
const orders=permutations(range);
const spread=v=>Math.max(...v)-Math.min(...v);
const add=v=>v.reduce((a,b)=>a+b,0);
function lower(a,b){if(!b)return true;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]<b[i];return false;}
// Conventional 180° inline-four, equally spaced throws. These are mass
// residuals for comparing layouts, not force or vibration at a given RPM.
const inline4Force=w=>w[0]-w[1]-w[2]+w[3];
const inline4Moment2=w=>-3*w[0]+w[1]-w[2]+3*w[3];
export function inline4Residual(w){
 return {pairGap:Math.abs(inline4Force(w)),rocking:Math.abs(inline4Moment2(w))/2};
}
function inline4Score(w){
 // Normalize the rocking proxy by the outermost throw distance, so it has
 // the same mass units as the force proxy. Weight the two proxies equally.
 const f=inline4Force(w)*3,c=inline4Moment2(w);
 return f*f+c*c;
}
function matchLayout(data){
 const {pistons,pins,rods,bearings,hardware,pairedPistonParts,pairRings,pairLocks,locks,bolts,locked,recTarget,rotTarget,phaseMode}=data;
 const phased=phaseMode==='inline180';
 const constrained=(collection)=>orders.filter(order=>order.every((i,c)=>collection[i].allowed.includes(c)));
 const ps=constrained(pistons),is=constrained(pins),rs=constrained(rods);
 const shellOrders=locks?constrained(bearings):[range];
 const boltOrders=bolts?constrained(bolts):[range];
 const lockOrders=locks?constrained(locks):[range];
 const rotating=rs.map(r=>{
  let best=null;
  for(const b of shellOrders)for(const t of boltOrders){
   const rot=range.map(k=>rods[r[k]].big+(locks?bearings[b[k]].mass:bearings[k])+(bolts?bolts[t[k]].mass:0));
   const width=spread(rot);
   const phaseScore=phased?inline4Score(rot):0;
   const score=phased?[Math.max(0,width-rotTarget),phaseScore,width]:[width];
   if(lower(score,best?.score))best={b,t,rot,phaseScore,score};
  }
  return best;
 });
 const fits=(q,p)=>q.some(other=>other.every((n,k)=>n===p[k]));
 let baseline=null,planned=null,count=0;
 function candidate(p,i,r,b,l,t,rec,rot,rotPhase,delta){
  const final=rec.map((x,k)=>x-delta[k]),recSpread=spread(final),rotSpread=spread(rot);
  const recExcess=recTarget==null?0:Math.max(0,recSpread-recTarget);
  const rotExcess=rotTarget==null?0:Math.max(0,rotSpread-rotTarget);
  const unspecified=(recTarget==null?recSpread:0)+(rotTarget==null?rotSpread:0);
  const removal=add(delta);
  return {p,i,r,b,l,t,rec,rot,final,delta,recSpread,rotSpread,recExcess,rotExcess,removal,
   score:[recExcess+rotExcess,Math.max(recExcess,rotExcess),removal,unspecified,...(phased?[inline4Score(final)+rotPhase]:[]),recSpread+rotSpread]};
 }
 for(const p of ps)
 for(const i of (locked||pairedPistonParts)?(fits(is,p)?[p]:[]):is)
 for(let j=0;j<rs.length;j++){
  const r=rs[j], shell=rotating[j];
  if(!shell)continue;
  const {b,t,rot,phaseScore}=shell;
  const partial=range.map(k=>pistons[p[k]].mass+pins[i[k]].mass+rods[r[k]].small+
   (locks?hardware[pairRings?p[k]:k].rings:hardware?hardware[pairedPistonParts?p[k]:k].rings+hardware[pairedPistonParts?p[k]:k].locks:pistons[p[k]].rings+pistons[p[k]].locks));
  for(const l of pairLocks?(fits(lockOrders,p)?[p]:[]):lockOrders){
  count+=shellOrders.length*boltOrders.length;
  const rec=locks?partial.map((v,k)=>v+locks[l[k]].mass):partial;
  const base=candidate(p,i,r,b,l,t,rec,rot,phaseScore,[0,0,0,0]);
  if(lower(base.score,baseline?.score))baseline=base;
  if(recTarget!=null){
   const low=Math.min(...rec);
   const bestPossible=Math.max(0,Math.max(...rec.map((v,k)=>v-pistons[p[k]].limit))-low);
   const attainable=Math.max(bestPossible,recTarget);
   const delta=rec.map(v=>Math.max(0,v-low-attainable));
   const plan=candidate(p,i,r,b,l,t,rec,rot,phaseScore,delta);
   if(lower(plan.score,planned?.score))planned=plan;
  }
 }
 }
 return {baseline,planned,count};
}
export {matchLayout};

export const DEFAULT_BALANCE_TARGET_G='0.50';
const oldPistonFields=[['mass','Bare piston (g)'],['rings','Ring pack (g)'],['locks','Locks / buttons (g)'],['limit','Trim cap (g)'],['allowed','Allowed cylinders']];
const oldGroups={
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
 ? {pistons:oldPistonFields,pins:oldGroups.pins,rods:oldGroups.rods,bearings:oldGroups.bearings}
 : oldGroups;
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
    ...Object.fromEntries(Object.entries(oldGroups).map(([g,fields])=>[g,range.map(i=>Object.fromEntries(fields.map(([f])=>[f,cleanText(raw?.[g]?.[i]?.[f])])))])),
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
export const balanceGroups={
  pistons:oldGroups.pistons,
  hardware:[['rings','Ring pack (g)']],
  pins:oldGroups.pins,
  locks:[['mass','Locks / buttons (g)'],['allowed','Allowed cylinders']],
  rods:oldGroups.rods,
  bolts:[['mass','Two-bolt set (g)'],['allowed','Allowed cylinders']],
  bearings:[...oldGroups.bearings,['allowed','Allowed cylinders']],
};
function buildCurrent(raw,version=5,{restoreRodWeights=false,defaultPhase=false}={}){
  const prior=buildDraft(raw);
  const current=[4,5].includes(raw?.v);
  const separate=raw?.v===5;
  const paired=prior.pairedPistonParts;
  const parts=(group,oldMass)=>range.map(i=>({
    mass:cleanText(current?raw[group]?.[i]?.mass:oldMass(i)),
    allowed:cleanText(current?raw[group]?.[i]?.allowed:''),
  }));
  return {
    v:version,
    ...(version===5&&(raw?.phaseMode!==undefined||defaultPhase)?{phaseMode:raw?.phaseMode==='spread'?'spread':'inline180'}:{}),
    locked:current?raw.locked===true:prior.locked||paired,
    pairRings:current?raw.pairRings===true:paired,
    pairLocks:current?raw.pairLocks===true:paired,
    recTarget:current?cleanText(raw.recTarget):prior.recTarget,
    rotTarget:current?cleanText(raw.rotTarget):prior.rotTarget,
    pistons:prior.pistons,
    hardware:prior.hardware.map(h=>({rings:h.rings})),
    pairedHardware:prior.pairedHardware.map(h=>({rings:h.rings})),
    pins:prior.pins,
    locks:parts('locks',i=>(paired?prior.pairedHardware:prior.hardware)[i].locks),
    rods:version===5&&restoreRodWeights?prior.rods.map((r,i)=>{
      const earlier=separate?raw.previousRodWeights?.[i]:null;
      return {...r,...Object.fromEntries(['small','big','total'].map(key=>[key,r[key]||cleanText(earlier?.[key])]))};
    }):version===5&&!separate?prior.rods.map(r=>({small:'',big:'',total:'',allowed:r.allowed})):prior.rods,
    ...(version===5?{
      bolts:parts('bolts',()=> ''),
      previousRodWeights:range.map(i=>{
        const row=restoreRodWeights?null:separate?raw.previousRodWeights?.[i]:prior.rods[i];
        return {small:cleanText(row?.small),big:cleanText(row?.big),total:cleanText(row?.total)};
      }),
    }:{}),
    bearings:parts('bearings',i=>prior.bearings[i].mass),
    legacyHardware:current?range.map(i=>({rings:cleanText(raw.legacyHardware?.[i]?.rings),locks:cleanText(raw.legacyHardware?.[i]?.locks)})):prior.legacyHardware,
    // Optional flags preserve the exact semantics of older saved v5 layouts.
    ...(version===5&&(!raw||raw.rodWeightMode==='derived')?{rodWeightMode:'derived'}:{}),
    ...(version===5&&raw?.rodBoltsIncluded===true?{rodBoltsIncluded:true}:{}),
  };
}
export function balanceWeightsReady(draft) {
  if([4,5].includes(draft.v))return draft.pistons.every(p=>p.mass.trim())&&draft.pins.every(p=>p.mass.trim())&&
    draft.rods.every(r=>(draft.v===5&&draft.rodWeightMode==='derived'?r.total.trim():r.small.trim())&&r.big.trim())&&draft.bearings.every(b=>b.mass.trim())&&
    (draft.v!==5||draft.rodBoltsIncluded===true||draft.bolts.every(t=>t.mass.trim()))&&draft.locks.every(l=>l.mass.trim())&&(draft.pairRings?draft.pairedHardware:draft.hardware).every(h=>h.rings.trim());
  // Don't show missing-field errors while the operator is still weighing.
  return draft.pistons.every(p=>p.mass.trim())&&draft.pins.every(p=>p.mass.trim())&&
    draft.rods.every(r=>r.small.trim()&&r.big.trim())&&draft.bearings.every(b=>b.mass.trim())&&
    (draft.pairedPistonParts?draft.pairedHardware:draft.hardware).every(h=>h.rings.trim()&&h.locks.trim());
}
export function readBalanceDraft(serialized) {
  try{return buildCurrent(JSON.parse(serialized||'null'),5,{restoreRodWeights:true,defaultPhase:true});}catch{return buildCurrent(null,5,{defaultPhase:true});}
}
function milligrams(value,label,{optional=false,zero=false,fallback=null,max=4000}={}) {
  const t=value.trim();
  if(!t&&optional)return fallback;
  if(!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(t)||(!zero&&Number(t)<=0)||Number(t)>max)throw Error(label+' needs a gram weight'+(zero?' (use 0 if not applicable).':'.'));
  return Math.round(Number(t)*1000);
}
// Return an empty display value until both valid measurements are available.
export function derivedSmallEnd(row) {
  try {
    const total=milligrams(row.total,'Whole rod'),big=milligrams(row.big,'Big end');
    return total>big?balanceGram(total-big):'';
  } catch { return ''; }
}
function cylinders(value,label) {
  const t=value.trim();if(!t)return range;
  if(!/^[1-4](?:[ ,]+[1-4])*$/.test(t))throw Error(label+' accepts cylinder numbers 1–4, separated by commas.');
  return [...new Set(t.split(/[ ,]+/).map(x=>Number(x)-1))];
}
export function calculateBuildBalance(raw,{legacy=false}={}) {
  const modern=[4,5].includes(raw?.v)&&!legacy;
  const d=legacy?buildLegacyDraft(raw):modern?buildCurrent(raw,raw.v):buildDraft(raw);
  const data={
    locked:d.locked,
    phaseMode:d.phaseMode,
    recTarget:milligrams(legacy?d.recTarget:d.recTarget||DEFAULT_BALANCE_TARGET_G,'Reciprocating spread target',{optional:true,zero:true,max:100}),
    rotTarget:milligrams(legacy?d.rotTarget:d.rotTarget||DEFAULT_BALANCE_TARGET_G,'Rotating spread target',{optional:true,zero:true,max:100}),
    pistons:d.pistons.map((p,i)=>{
      const label='Piston '+balanceLetters[i], mass=milligrams(p.mass,label);
      const limit=milligrams(p.limit,label+' trim cap',{optional:true,zero:true,fallback:0});
      if(limit>=mass)throw Error(label+' trim cap must be less than the piston weight.');
      return {mass,limit,...(legacy?{rings:milligrams(p.rings,label+' rings',{zero:true}),locks:milligrams(p.locks,label+' locks',{zero:true})}:{}),allowed:cylinders(p.allowed,label)};
    }),
    ...(legacy?{}:modern?{
      pairRings:d.pairRings,pairLocks:d.pairLocks,
      hardware:(d.pairRings?d.pairedHardware:d.hardware).map((h,i)=>({
        rings:milligrams(h.rings,(d.pairRings?'Piston '+balanceLetters[i]:'Cylinder '+(i+1))+' ring pack',{zero:true}),
      })),
      locks:d.locks.map((l,i)=>({mass:milligrams(l.mass,'Lock set '+balanceLetters[i],{zero:true}),allowed:cylinders(l.allowed,'Lock set '+balanceLetters[i])})),
    }:{
      pairedPistonParts:d.pairedPistonParts,
      hardware:(d.pairedPistonParts?d.pairedHardware:d.hardware).map((h,i)=>{
        const label=d.pairedPistonParts?'Piston '+balanceLetters[i]:'Cylinder '+(i+1);
        return {rings:milligrams(h.rings,label+' ring pack',{zero:true}),locks:milligrams(h.locks,label+' locks / buttons',{zero:true})};
      }),
    }),
    pins:d.pins.map((p,i)=>({mass:milligrams(p.mass,'Pin '+balanceLetters[i]),allowed:cylinders(p.allowed,'Pin '+balanceLetters[i])})),
    rods:d.rods.map((r,i)=>{
      const label='Rod '+balanceLetters[i];
      const derived=d.v===5&&d.rodWeightMode==='derived';
      const big=milligrams(r.big,label+' big end'),total=milligrams(r.total,label+' whole weight',{optional:!derived});
      if(derived&&total<=big)throw Error(label+' whole weight must be greater than its big-end weight.');
      const small=derived?total-big:milligrams(r.small,label+' small end');
      return {small,big,total,allowed:cylinders(r.allowed,label)};
    }),
    ...(d.v===5&&d.rodWeightMode==='derived'?{rodWeightMode:'derived'}:{}),
    ...(d.v===5&&d.rodBoltsIncluded===true?{rodBoltsIncluded:true}:{}),
    ...(d.v===5&&!d.rodBoltsIncluded?{bolts:d.bolts.map((t,i)=>({mass:milligrams(t.mass,'Rod bolt set '+balanceLetters[i]),allowed:cylinders(t.allowed,'Rod bolt set '+balanceLetters[i])}))}:{}),
    bearings:d.bearings.map((b,i)=>modern?{mass:milligrams(b.mass,'Shell pair '+balanceLetters[i]),allowed:cylinders(b.allowed,'Shell pair '+balanceLetters[i])}:milligrams(b.mass,'Cylinder '+(i+1)+' shell pair')),
  };
  const out=matchLayout(data);
  if(!out.baseline)throw Error('No valid one-to-one layout. Check cylinder restrictions and piston pairings.');
  return {data,...out};
}
export function encodeBuildBalance(draft,mode) {
  const normalized=[4,5].includes(draft?.v)?buildCurrent(draft,draft.v):buildDraft(draft), result=calculateBuildBalance(normalized);
  if(!['baseline','planned'].includes(mode)||!result[mode])throw Error('Choose a calculated layout.');
  return JSON.stringify({v:normalized.v,mode,draft:normalized});
}
export function readSavedBuildBalance(serialized) {
  try {
    const payload=JSON.parse(serialized||'null');
    if(![1,2,3,4,5].includes(payload?.v) || !['baseline','planned'].includes(payload.mode))return null;
    if([4,5].includes(payload.v)&&payload.draft?.v!==payload.v)return null;
    const raw=payload.v===2?{...payload.draft,v:2,pairedPistonParts:false}:payload.draft;
    const result=calculateBuildBalance(raw,{legacy:payload.v===1});
    return result[payload.mode] ? {...result,mode:payload.mode,plan:result[payload.mode]} : null;
  } catch {return null;}
}
export function validBalanceRecord(field,value) {
  if(typeof value!=='string'||value.length>8192)return false;
  if(value==='')return field==='balance_draft_json';
  if(field==='balance_layout_json')return !!readSavedBuildBalance(value);
  try {const raw=JSON.parse(value);return JSON.stringify([4,5].includes(raw?.v)?buildCurrent(raw,raw.v):[2,3].includes(raw?.v)?buildDraft(raw,raw.v):buildLegacyDraft(raw))===value;}catch{return false;}
}
export const balanceGram=x=>(x/1000).toFixed(3).replace(/(\.\d\d)0$/,'$1');

// Excess versus the lightest assembly plus the target. A diagnostic only, not
// a material-removal authorization or a direction to modify a connecting rod.
export function balanceOverBand(weights,target) {
  if(target==null)return weights.map(()=>0);
  const ceiling=Math.min(...weights)+target;
  return weights.map(x=>Math.max(0,x-ceiling));
}
