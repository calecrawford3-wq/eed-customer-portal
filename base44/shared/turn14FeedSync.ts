// Turn 14 bulk data feeds. Keep page requests sequential, bounded and fail closed.
export const feeds=['items','pricing','inventory'] as const;
type Feed=typeof feeds[number];
export const validBrand=(id:string)=>/^[1-9][0-9]{0,9}$/.test(id);
export const idOf=(r:any)=>String(r?.id??'').trim();
export const normPart=(s:unknown)=>String(s??'').trim().toUpperCase();
export const inventoryWindows=[15,30,60,240,480,1440];
export function feedPath(feed:Feed,page:number,brand='',delta=false,minutes=60){
 if(!feeds.includes(feed)||!Number.isSafeInteger(page)||page<1||page>100000||
    (brand&&!validBrand(brand))||(delta&&(brand||feed==='pricing'||(feed==='inventory'&&!inventoryWindows.includes(minutes))))) throw Error('Invalid Turn 14 feed selection');
 if(delta)return '/v1/'+feed+'/updates?page='+page+(feed==='inventory'?'&minutes='+minutes:'&days=1');
 return '/v1/'+feed+(brand?'/brand/'+brand:'')+'?page='+page;
}
export async function collectPages({feed,brands=[],powersports=false,delta=false,minutes=60,request,maxPages=80,deadline=Infinity,onPage,accept}:{
 feed:Feed;brands?:string[];powersports?:boolean;delta?:boolean;minutes?:number;request:(path:string)=>Promise<any>;
 maxPages?:number;deadline?:number;onPage?:(pages:number,rows:number)=>void;accept:(row:any,brand:string)=>void;
}){
 let pages=0,rows=0;
 for(const brand of new Set(brands.length?brands:[''])){
  let total=1;
  for(let page=1;page<=total;page++){
   if(pages>=maxPages||Date.now()>=deadline)throw Error('Feed exceeded the page or time budget; narrow the brand selection');
   const payload=await request(feedPath(feed,page,brand,delta,minutes));
   if(!Array.isArray(payload?.data))throw Error('Turn 14 returned an invalid page');
   total=Number(payload.meta?.total_pages);
   if(!Number.isSafeInteger(total)||total<0||total>100000||(total===0&&(page!==1||payload.data.length))||(total>0&&page>total))
    throw Error('Turn 14 returned invalid pagination metadata');
   pages++; rows+=payload.data.length;onPage?.(pages,rows);
   if(pages+Math.max(0,total-page)>maxPages)throw Error('Turn 14 reports '+total+' pages for this feed, above this run’s '+maxPages+'-page budget; no data staged');
   for(const row of payload.data){
    if(powersports&&row?.attributes?.powersports_indicator!==true)continue;
    accept(row,brand);
   }
  }
 }
 return {pages,rows};
}
export function supplierFields(mode:Feed, row:any){
 const a=row?.attributes;
 if(!a||typeof a!=='object')throw Error('Missing supplier attributes');
 if(mode==='pricing'){
  const cost=toNumber(a.purchase_cost);
  const map=toNumber(a.pricelists?.find((r:any)=>String(r.name||'').toUpperCase()==='MAP')?.price);
  if(!Number.isFinite(cost)||cost<0||typeof a.has_map!=='boolean')throw Error('Invalid supplier cost or MAP flag');
  if(a.has_map&&(!Number.isFinite(map)||map<=0))throw Error('Missing required MAP');
  return {turn14_purchase_cost:cost,turn14_map_price:a.has_map?map:0,
    ...(typeof a.can_purchase==='boolean'?{turn14_can_purchase:a.can_purchase}:{})};
 }
 if(mode==='inventory'){
  if(!a.inventory||typeof a.inventory!=='object'||Array.isArray(a.inventory))throw Error('Missing warehouse inventory');
  const counts=Object.values(a.inventory).map(toNumber);
  if(counts.some(n=>!Number.isSafeInteger(n)||n<0))throw Error('Invalid warehouse inventory quantity');
  return {turn14_available_quantity:counts.reduce((s,n)=>s+n,0)};
 }
 return {};
}
function toNumber(v:unknown){return (typeof v==='number'||(typeof v==='string'&&v.trim()!==''))?Number(v):NaN;}
