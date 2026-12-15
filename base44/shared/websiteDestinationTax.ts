// Oklahoma Tax Commission street-range file + exact COPO rates for the same quarter.
// The public shards contain government-published street ranges only. Customer
// street, recipient name, and ZIP+4 never leave this server for tax lookup.
type Address={line1?:string;city?:string;state?:string;postal_code?:string;country?:string};
type Segment=[number,number,'B'|'E'|'O',number,number,number,number,number];
type Shard={v:1;quarter:string;data:Record<string,Record<string,Segment[]>>};
export type WebsiteDestinationTax={source:'ok-otc-quarterly'|'out_of_state'|'no_taxable_parts';rateMilliPercent:number;quarter?:string;countyCode?:string;cityCode?:string;method:'ship'|'pickup'};
export function sameWebsiteTaxDecision(a:WebsiteDestinationTax,b:any){
 return !!b&&a.source===b.source&&a.rateMilliPercent===b.rateMilliPercent&&
  a.method===b.method&&(a.quarter||'')===(b.quarter||'')&&
  (a.countyCode||'')===(b.countyCode||'')&&(a.cityCode||'')===(b.cityCode||'');
}
const host='https://eliteenginedevelopment.com';
const settingsError='Oklahoma sales tax lookup is temporarily unavailable. Please try again shortly.';
const verifyAddress='We couldn’t verify the Oklahoma tax rate for this address. Check the street number, street name, and ZIP code. If available, enter your ZIP+4.';
const states=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const names:Record<string,string>={NORTH:'N',SOUTH:'S',EAST:'E',WEST:'W',NORTHEAST:'NE',NORTHWEST:'NW',SOUTHEAST:'SE',SOUTHWEST:'SW',ROAD:'RD',STREET:'ST',AVENUE:'AVE',DRIVE:'DR',LANE:'LN',COURT:'CT',CIRCLE:'CIR',TRAIL:'TRL',TERRACE:'TER',PLACE:'PL',BOULEVARD:'BLVD',PARKWAY:'PKWY',HIGHWAY:'HWY',AV:'AVE',TURNPIKE:'TPKE',POINT:'PT'};
const zipRE=/^(\d{5})(?:-(\d{4}))?$/;
const own=(obj:object,k:string)=>Object.hasOwn(obj,k);
const shards=new Map<string,Promise<Shard>>();
const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'numeric'});
export const websiteAdaptiveTaxEnabled=()=>Deno.env.get('EED_ADDRESS_TAX_ENABLED')==='true';
export function okTaxQuarter(now=new Date()){
 const parts=Object.fromEntries(format.formatToParts(now).map(x=>[x.type,x.value]));
 return parts.year+'-q'+Math.ceil(Number(parts.month)/3);
}

export function lookupOkStreetTax(doc:Shard,address:Address) {
 const zip=String(address.postal_code||'').trim().match(zipRE), raw=String(address.line1||'').trim();
 const h=raw.match(/^(\d{1,9})\s+(.+)$/);
 if(!zip||!h||!own(doc?.data||{},zip[1]))return null;
 const num=Number(h[1]),zip4=zip[2]?Number(zip[2]):null;
 const street=h[2].toUpperCase().split(/\s+(?:APT|UNIT|STE|SUITE|#)\s*|\s+#/)[0].replace(/\./g,'').replace(/[^A-Z0-9 ]/g,' ').trim().split(/\s+/).map(x=>names[x]||x.replace(/^(\d+)(?:ST|ND|RD|TH)$/,'$1')).join(' ');
 const byStreet=doc.data[zip[1]],s=own(byStreet,street)?byStreet[street]:null;
 if(!s)return null;
 const matches=s.filter(([lo,hi,p,rate,county,city,zlo,zhi])=>
   num>=lo&&num<=hi&&(p==='B'||p===(num%2===0?'E':'O'))&&
   (zip4===null||zlo===-1||zhi===-1||(zip4>=zlo&&zip4<=zhi))&&Number.isSafeInteger(rate)&&rate>=4500&&rate<=18000&&Number.isSafeInteger(county)&&Number.isSafeInteger(city));
 const exact=new Map(matches.map(([, , ,rate,county,city])=>[rate+':'+county+':'+city,{rateMilliPercent:rate,countyCode:String(county).padStart(4,'0'),cityCode:city<10000?String(city).padStart(4,'0'):undefined}]));
 return exact.size===1?[...exact.values()][0]:null;
}

async function loadShard(quarter:string,zipcode:string):Promise<Shard>{
 const prefix=zipcode.slice(0,4);
 if(!/^20\d\d-q[1-4]$/.test(quarter)||!/^7\d{3}$/.test(prefix))throw Error(settingsError);
 const path='/tax-data/ok/'+quarter+'/'+prefix+'.txt';
 const hit=shards.get(path);
 if(hit)return hit;
 const p=(async()=>{
  const response=await fetch(host+path,{signal:AbortSignal.timeout(3500),redirect:'manual'});
  if(!response.ok)throw Error(settingsError);
  const content=await response.text();
  if(content.length<25||content.length>800_000||!/^[A-Za-z0-9+/=]+$/.test(content))throw Error(settingsError);
  const bytes=Uint8Array.from(atob(content),ch=>ch.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data=await new Response(stream).json();
  if(data?.v!==1||data?.quarter!==quarter||!data.data||typeof data.data!=='object')throw Error(settingsError);
  return data as Shard;
 })();
 if(shards.size>=3)shards.delete(shards.keys().next().value!);
 shards.set(path,p);p.catch(()=>{if(shards.get(path)===p)shards.delete(path)});
 return p;
}

export async function resolveWebsiteDestinationTax({method,address,pickupAddress,hasParts,now=new Date()}:{
 method:'ship'|'pickup';address?:Address;pickupAddress?:Address;hasParts:boolean;now?:Date;
 }):Promise<{tax:WebsiteDestinationTax}|{error:string;status:number}>{
 if(!hasParts)return {tax:{source:'no_taxable_parts',rateMilliPercent:0,method}};
 const addr=(method==='pickup'?pickupAddress:address)||{};
 const state=String(addr.state||'').trim().toUpperCase();
 if(!states.has(state))return {error:'Enter a valid two-letter delivery state.',status:400};
 const zip=String(addr.postal_code||'').trim().match(zipRE);
 if(!zip)return {error:verifyAddress,status:409};
 if(state!=='OK'){
  // Oklahoma shares some ZIP boundaries with neighboring states. Do not
  // override a confirmed OK street destination by typing another state.
  if(/^7(3[014-9]|4\d)\d{2}$/.test(zip[1])){
   try{const data=await loadShard(okTaxQuarter(now),zip[1]);if(lookupOkStreetTax(data,addr))return {error:'The street and ZIP match an Oklahoma address. Check the state before paying.',status:409};}catch{/* Out-of-state stays out unless positively matched in the OK file. */}
  }
  return method==='pickup'?{error:settingsError,status:503}:{tax:{source:'out_of_state',rateMilliPercent:0,method}};
 }
 const quarter=okTaxQuarter(now);
 if(!/^7(3[014-9]|4\d)\d{2}$/.test(zip[1]))return {error:verifyAddress,status:409};
 try{
  const data=await loadShard(quarter,zip[1]);
  const result=lookupOkStreetTax(data,addr);
  if(!result)return method==='pickup'?{error:settingsError,status:503}:{error:verifyAddress,status:409};
  return {tax:{...result,source:'ok-otc-quarterly',quarter,method}};
 }catch{return {error:settingsError,status:503}}
}
