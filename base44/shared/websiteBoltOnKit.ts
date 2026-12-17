// The two supplier-sourced website bundles are priced from their portal BOM.
const config:Record<string,{kitId:string;sku:string}>={
 '6b2404adc0933b7bc9168c36':{kitId:'6b2404acf4ecdfb4a62c4fec',sku:'EED-GSXR600-BOLTON'},
 '6b2404adc0933b7bc9168c37':{kitId:'6b2404acf4ecdfb4a62c4fed',sku:'EED-R6-BOLTON'},
};
const list=(x:any):any[]=>Array.isArray(x)?x:x?.items||[];
export const isWebsiteBoltOnKit=(p:any)=>!!(p&&config[p.id]?.sku===p.part_number);
export async function websiteBoltOnComponents(svc:any,p:any){
 if(!isWebsiteBoltOnKit(p))return null;
 const {kitId,sku}=config[p.id];
 const k=list(await svc.entities.PartKit.filter({id:kitId}))[0];
 if(k?.part_number!==sku||k.status!=='active'||!Array.isArray(k.components)||k.components.length<1||k.components.length>12)return null;
 const unique=new Set<string>();
 const components=[];
 for(const component of k.components){
  const {part_id:id,part_number:sku,name,quantity,unit_price:unit}=component;
  const price=Math.round(Number(unit)*100);
  if(typeof id!=='string'||!/^[a-zA-Z0-9]{20,40}$/.test(id)||unique.has(id)||typeof sku!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(sku)||/^(?:600-501[015]|14181-46E10|4FM-14613-00-00)$/i.test(sku)||typeof name!=='string'||!name.trim()||!Number.isSafeInteger(quantity)||quantity<1||quantity>12||!Number.isSafeInteger(price)||price<=0||price>1_000_000)return null;
  unique.add(id);components.push({id,sku,name:name.trim().slice(0,120),quantity,unitCents:price});
 }
 return components;
}
export function websiteBoltOnSelection(components:any[],selections:any){
 if(!Array.isArray(components)||!components.length||!selections||typeof selections!=='object'||Array.isArray(selections))return null;
 const keys=Object.keys(selections);
 if(keys.length!==components.length||keys.some(id=>!components.some(p=>p.id===id)||!['Include','Remove'].includes(selections[id])))return null;
 const selected=components.filter(p=>selections[p.id]==='Include');
 return selected.length?selected:null;
}
export function websiteBoltOnShipAllowed(quote:any,address:any){
 const selected=quote?.lines?.flatMap((l:any)=>Array.isArray(l.kitComponents)?l.kitComponents:[])||[];
 if(!selected.length)return true;
 const state=String(address?.state||'').trim().toUpperCase();
 if(!state||['AK','HI','AS','FM','GU','MH','MP','PR','PW','VI','AA','AE','AP'].includes(state))return false;
 return state!=='CA'||!selected.some((c:any)=>c.sku==='557-600');
}
