import React,{useMemo,useState} from 'react';
const money=(cents)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const itemLabel=(item)=>item.sku==='25890'||item.sku==='25880-V2'?'Engine cradle mount kit':item.sku==='557-600'?'Valve cover block-off plates':item.name;
export default function WebsiteBoltOnConfigurator({product,onAdd}){
 const [removed,setRemoved]=useState(()=>new Set());
 const [added,setAdded]=useState(false);
 const items=product.kitComponents||[];
 const selected=useMemo(()=>items.filter(item=>!removed.has(item.id)),[items,removed]);
 const total=selected.reduce((sum,item)=>sum+item.quantity*item.unitCents,0);
 function toggle(id){setAdded(false);setRemoved(prior=>{const next=new Set(prior);if(next.has(id))next.delete(id);else next.add(id);return next;});}
 function add(){
  if(!product.inStock||total<=0)return;
  onAdd({...product,price:total/100,quantity:1,kitLabels:selected.map(item=>item.quantity+" × "+itemLabel(item)),optionChoices:Object.fromEntries(items.map(item=>[item.id,removed.has(item.id)?'Remove':'Include']))});
  setAdded(true);
 }
 return <section aria-label="Customize your bolt-on kit" className="mt-6 border border-white/20 bg-[#17191c] p-4 sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">Customize your kit</h2><p className="mt-1 text-sm text-zinc-400">Uncheck any part you don’t need. The price updates as you go.</p></div><button type="button" className="underline text-sm text-red-400" onClick={()=>{setRemoved(new Set());setAdded(false)}}>Select all</button></div>
  <fieldset className="mt-4"><legend className="sr-only">Included bolt-ons</legend>
   {items.map(item=><label key={item.id} className="flex items-start gap-3 border-t border-white/10 py-3 cursor-pointer">
    <input type="checkbox" className="mt-1 w-5 h-5 accent-red-600 shrink-0" checked={!removed.has(item.id)} onChange={()=>toggle(item.id)}/>
    <span className="flex-1 text-sm font-semibold">{itemLabel(item)}<span className="block text-xs font-normal text-zinc-400">{item.quantity} × {item.sku}</span></span>
    <span className="whitespace-nowrap text-sm font-bold">{money(item.quantity*item.unitCents)}</span>
   </label>)}
  </fieldset>
  <div className="border-t border-white/20 pt-4 flex flex-wrap justify-between items-center gap-4">
   <div aria-live="polite"><p className="text-xs text-zinc-400">{selected.length} selected · before tax and shipping</p><p className="font-black text-3xl">{money(total)}</p></div>
   <button type="button" onClick={add} disabled={!product.inStock||!selected.length} className="bg-white px-5 py-3 text-black text-xs uppercase tracking-wide font-bold disabled:opacity-40">Add kit to cart</button>
  </div>
  <p role="status" className="mt-3 text-sm text-zinc-400">{added?'Kit added to cart.':!selected.length?'Select at least one component.':'Elite orders the selected components from its suppliers after checkout. This is not same-day shop stock.'}</p>
 </section>;
}
