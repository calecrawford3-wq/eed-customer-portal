import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
function status(row,fresh){
 if(row.manufacturerQuantity>0)return 'Manufacturer stock confirmed · verify destination';
 if(!fresh)return 'Needs a current check';
 if(row.canPurchase===false)return 'Not currently orderable';
 if(row.supplierQuantity===null)return 'Not verified';
 if(row.supplierQuantity===0)return row.manufacturerQuantity===0?'No stock reported':'No warehouse stock · manufacturer not verified';
 return row.canPurchase===true?'Available to quote':'Stock reported · verify orderability';
}
export default function Turn14StoreAvailability(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[query,setQuery]=useState('');
 async function load(action){
  setBusy(action);setError('');
  try{
   const result=await base44.functions.invoke('turn14StoreAvailability',{action});
   const next=result.data||result;
   if(next.parts)setData(next);
   if(next.error)setError(next.error);
  }catch(e){setError(e?.response?.data?.error||'Could not check supplier availability.');}
  finally{setBusy('');}
 }
 const parts=(data?.parts||[]).filter(p=>[p.name,p.sku].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 return <details className="mt-5 rounded-lg border bg-white p-4 space-y-3" onToggle={e=>{if(e.currentTarget.open&&!data&&!busy&&!error)load('read')}}>
  <summary className="cursor-pointer font-semibold">Turn 14 Dropship Availability</summary>
  <div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm text-slate-600">Staff only. Warehouse stock is separate from Elite stock. Use a shipping quote to confirm the destination, restrictions, and freight.</p></div><Button variant="outline" disabled={!!busy} onClick={()=>load('refresh')}>{busy==='refresh'?'Checking Turn 14…':'Check Turn 14'}</Button></div>
  <p className="text-sm text-slate-600" role="status">{data?.checkedAt?'Last successful check: '+new Date(data.checkedAt).toLocaleString():'No successful production check recorded yet.'}{data?.checkedAt&&!data.fresh?' · Stale':''}{data?.message?' · '+data.message:''}</p>
  {error&&<p className="text-sm text-red-700" role="alert">{error}</p>}
  <label className="block text-sm">Find a part <input className="ml-2 rounded border px-2 py-1" placeholder="Name or SKU" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Part / SKU</th><th className="p-2">Elite stock</th><th className="p-2">Turn 14 stock</th><th className="p-2">Manufacturer stock</th><th className="p-2">Supplier status</th></tr></thead>
  <tbody>{parts.map(p=><tr key={p.id} className="border-b"><td className="p-2">{p.name}<span className="block text-xs text-slate-600">{p.sku}</span></td><td className="p-2">{p.shopQuantity}</td><td className="p-2">{data?.fresh?p.supplierQuantity??'—':'—'}</td><td className="p-2">{p.manufacturerQuantity??'—'}</td><td className="p-2">{status(p,data?.fresh)}</td></tr>)}</tbody></table></div>
 </details>;
}
