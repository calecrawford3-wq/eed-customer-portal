import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Save } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import MultiPartPickerModal from "@/components/estimates/MultiPartPickerModal";
import PartPickerModal from "@/components/estimates/PartPickerModal";
import LaborMachiningPickerModal from "@/components/estimates/LaborMachiningPickerModal";
import { normalizePart, normalizeKit, normalizeCoreSale, normalizeCoreCredit } from "@/lib/normalizeLineItem";
import CannedJobPicker from "@/components/estimates/CannedJobPicker";
import { toast } from "sonner";

const blank = (kind) => (kind === "part"
  ? { item_name: "", description: "", quantity: 1, unit_price: 0 }
  : kind === "machining"
    ? { item_name: "", description: "", quantity: 1, price: 0 }
    : { item_name: "", description: "", price: 0 });

function ItemRows({ kind, items, setItems, disabled }) {
  const update = (index, patch) => setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <div key={index} className="grid grid-cols-12 gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="col-span-12 sm:col-span-5">
            <Input
              value={item.item_name || ""}
              disabled={disabled}
              placeholder={kind === "part" ? "Part or kit name" : kind === "labor" ? "Labor description" : "Machining description"}
              onChange={(e) => update(index, { item_name: e.target.value })}
            />
            {item.part_number&&<p className="text-[11px] text-slate-500 mt-1">{item.part_number}</p>}
          </div>
          {kind === "part" && (
            <div className="col-span-4 sm:col-span-2">
              <Input type="number" min="0" step="1" value={item.quantity ?? 1} disabled={disabled||item.is_core_credit} onChange={(e) => update(index, { quantity: e.target.value })} placeholder="Qty" />
            </div>
          )}
          {kind === "machining" && (
            <div className="col-span-4 sm:col-span-2">
              <Input type="number" min="0" step="1" value={item.quantity ?? 1} disabled={disabled} onChange={(e) => update(index, { quantity: e.target.value })} placeholder="Qty" />
            </div>
          )}
          <div className={kind === "labor" ? "col-span-8 sm:col-span-6" : "col-span-4 sm:col-span-3"}>
            <Input
              type="number"
              min={kind==="part"&&item.is_core_credit?undefined:0}
              max={kind==="part"&&item.is_core_credit?0:undefined}
              step="0.01"
              value={kind === "part" ? item.unit_price ?? 0 : item.price ?? 0}
              disabled={disabled}
              onChange={(e) => update(index, kind === "part" ? { unit_price: e.target.value } : { price: e.target.value })}
              placeholder={kind === "part" ? "Unit price" : "Price"}
            />
          </div>
          <div className="col-span-3 sm:col-span-1 flex items-center justify-end">
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              {formatMoney(kind === "part" ? (Number(item.quantity) || 0) * (Number(item.unit_price) || 0) : (Number(item.price) || 0) * (kind === "machining" ? Number(item.quantity) || 1 : 1))}
            </span>
          </div>
          <div className="col-span-1 flex items-center justify-end">
            <button type="button" disabled={disabled} onClick={() => setItems(items.filter((_, i) => i !== index))} className="text-slate-400 hover:text-red-600" aria-label="Remove line">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setItems([...items, blank(kind)])}>
        <Plus className="h-4 w-4" /> Add {kind === "part" ? "part" : kind === "labor" ? "labor" : "machining"} line
      </Button>
    </div>
  );
}

export default function OfferEditor({ offer, onSave, busy }) {
  const locked = offer.status !== "draft";
  const [lineItems, setLineItems] = useState([]);
  const [laborItems, setLaborItems] = useState([]);
  const [machiningItems, setMachiningItems] = useState([]);
  const [stage1Base,setStage1Base]=useState("");
  const [percent, setPercent] = useState(0);

  const [expiresOn, setExpiresOn] = useState("");
  const [terms, setTerms] = useState("");
  const [depositPercent, setDepositPercent] = useState(50);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [inventoryPicker,setInventoryPicker]=useState("");
  const [taxRate,setTaxRate]=useState("");
  const [allowanceRate,setAllowanceRate]=useState(5);
  const [shipping,setShipping]=useState(0);
  const {data:billingSettings,isLoading:loadingSettings,isError:settingsError}=useQuery({queryKey:["aef-offer-billing-settings"],queryFn:async()=>{const rows=await base44.entities.AppSettings.filter({key:"global"});return (Array.isArray(rows)?rows:rows?.items||[])[0]||{};},enabled:!locked});
  const {data:customer,isLoading:loadingCustomer,isError:customerError}=useQuery({queryKey:["aef-offer-customer",offer.customer_id],queryFn:async()=>{const rows=await base44.entities.Customer.filter({id:offer.customer_id});const c=(Array.isArray(rows)?rows:rows?.items||[])[0];if(!c)throw Error("Customer record unavailable");return c;},enabled:!locked&&!!offer.customer_id});
  const {data:catalog,isFetching:loadingCatalog,isError:catalogError,refetch:reloadCatalog}=useQuery({queryKey:["aef-offer-inventory"],enabled:!locked&&!!inventoryPicker,queryFn:async()=>{
    const list=async(entity)=>{const all=[];for(let skip=0;skip<20000;skip+=500){const response=await entity.list("id",500,skip);const batch=Array.isArray(response)?response:response?.items||[];all.push(...batch);if(batch.length<500)break;}return [...new Map(all.map(x=>[x.id,x])).values()];};
    const [parts,kits,cores,labor,machining]=await Promise.all([list(base44.entities.Part),list(base44.entities.PartKit),list(base44.entities.EngineCore),list(base44.entities.LaborItem),list(base44.entities.MachiningItem)]);return {parts,kits,cores,labor,machining};
  }});
  const effectiveTaxRate=locked?Number(offer.tax_rate)||0:customer?.tax_exempt?0:taxRate===""?Number(billingSettings?.default_tax_rate)||0:Number(taxRate)||0;
  const billingReady=locked||(!loadingSettings&&!loadingCustomer&&!settingsError&&!customerError&&!!customer);
  const priceFor=(item,basePrice)=>{const override=customer?.parts_markup_override;return Math.round(Math.max(0,override!==null&&override!==undefined&&override!==""?(Number(item.unit_cost)||0)*(1+Number(override)/100):Number(basePrice)||0)*100)/100;};
  const append=(setter,existing,items)=>{if(existing.length+items.length>100){toast.error("Offer limit is 100 lines per item type.");return false;}setter(prev=>[...prev.filter(x=>x.item_name),...items]);return true;};
  const addParts=parts=>append(setLineItems,lineItems,parts.map(part=>normalizePart({},part,priceFor(part,part.sell_price))));
  const addKit=(kit,mode)=>{
    const components=kit.components||[],labor=(kit.labor_items||[]).map(l=>({item_name:l.name||"Kit labor",description:l.description||"",price:Number(l.price)||0}));
    if(mode==="whole"){
      const cost=components.reduce((n,c)=>n+(Number(c.unit_cost)||0)*(Number(c.quantity)||1),0);
      const price=components.reduce((n,c)=>n+(Number(c.unit_price)||0)*(Number(c.quantity)||1),0)+labor.reduce((n,l)=>n+l.price,0);
      const costOverride=kit.kit_cost_override!=null&&kit.kit_cost_override!==""?Number(kit.kit_cost_override):cost;
      const priceOverride=kit.kit_price_override!=null&&kit.kit_price_override!==""?Number(kit.kit_price_override):price;
      append(setLineItems,lineItems,[normalizeKit({},kit,costOverride,priceOverride)]);
    }else{
      if(lineItems.length+components.length>100||laborItems.length+labor.length>100){toast.error("Offer limit is 100 lines per item type.");return;}
      append(setLineItems,lineItems,components.map(c=>({part_id:c.part_id||"",part_number:c.part_number||"",item_name:c.name||"Kit part",quantity:Number(c.quantity)||1,unit_cost:Number(c.unit_cost)||0,unit_price:priceFor(c,c.unit_price)})));
      append(setLaborItems,laborItems,labor);
    }
  };
  const addCore=(core,mode)=>append(setLineItems,lineItems,[mode==="credit"?normalizeCoreCredit({},core):normalizeCoreSale({},core)]);
  const addService=(item,kind)=>{const row={item_name:item.name||"",description:item.description||"",price:Number(item.price)||0};if(kind==="labor")append(setLaborItems,laborItems,[{...row,labor_item_id:item.id}]);else append(setMachiningItems,machiningItems,[{...row,machining_item_id:item.id,quantity:1}]);};

  const importJob = async (job) => {
    if (locked || busy || importing) return;
    setImporting(true);
    try {
      const lookup = async (entity, id, name) => {
        const found = id ? await entity.filter({id}, "-created_date", 1) : await entity.filter({name}, "-created_date", 2);
        return found.length === 1 ? found[0] : null;
      };
      const price = (record, key, name) => {
        if (!record || record[key] == null || record[key] === "" || !Number.isFinite(Number(record[key])) || Number(record[key]) < 0) throw new Error("Missing catalog price for " + name + ". Update the canned job or catalog before importing.");
        return Number(record[key]);
      };
      const [parts, labor, machining] = await Promise.all([
        Promise.all((job.line_items || []).map(async item => {
          const record = await lookup(base44.entities.Part, item.part_id, item.item_name);
          const name = item.item_name || record?.name || item.part_number;
          return {part_id: record?.id || "",part_number:record?.part_number||item.part_number||"",unit_cost:Number(record?.unit_cost)||0,item_name: name, description: item.description || "", quantity: Number(item.quantity) || 1, unit_price: priceFor(record,price(record,"sell_price",name))};
        })),
        Promise.all((job.labor_items || []).map(async item => {
          const record = await lookup(base44.entities.LaborItem,item.labor_item_id,item.name);
          return {labor_item_id:record?.id||"",item_name:item.name || record?.name,description:item.description || "",price:price(record,"price",item.name)};
        })),
        Promise.all((job.machining_items || []).map(async item => {
          const record = await lookup(base44.entities.MachiningItem,item.machining_item_id,item.name);
          return {machining_item_id:record?.id||"",item_name:item.name || record?.name,description:item.description || "",quantity:Number(item.quantity)||1,price:price(record,"price",item.name)};
        })),
      ]);
      if (![...parts,...labor,...machining].length) throw new Error("This canned job has no line items.");
      if ([lineItems.length+parts.length,laborItems.length+labor.length,machiningItems.length+machining.length].some(n=>n>100)) throw new Error("Offer limit is 100 lines per item type.");
      setLineItems(prev=>[...prev.filter(i=>i.item_name),...parts]);
      setLaborItems(prev=>[...prev.filter(i=>i.item_name),...labor]);
      setMachiningItems(prev=>[...prev.filter(i=>i.item_name),...machining]);
      toast.success(job.name + " imported with current catalog prices. Save the offer to keep changes.");
    } catch(error) { toast.error(error.message || "Canned job import failed."); }
    finally {setImporting(false);}
  };

  useEffect(() => {
    setLineItems(offer.line_items || []);
    setTaxRate(offer.billing_version==="invoice-v1"?(offer.tax_rate??""):"");
    setAllowanceRate(offer.billing_version==="invoice-v1"?(offer.pricing_allowance_rate??5):5);
    setShipping(offer.shipping_cost||0);
    setLaborItems(offer.labor_items || []);
    setMachiningItems(offer.machining_items || []);
    setStage1Base(offer.stage1_base_amount ?? "");
    setPercent(Number(offer.assistance_percent) || 0);

    setExpiresOn(offer.expires_on || "");
    setTerms(offer.terms_text || "");
    setDepositPercent(Number(offer.deposit_percent) || 50);
  }, [offer]);

  // Match server integer-cent rounding and existing invoice-style billing.
  const cents=n=>Math.round((Number(n)||0)*100);
  const named=items=>items.filter(i=>String(i.item_name||"").trim());
  const partsCents=named(lineItems).reduce((n,l)=>n+Math.round(cents(l.is_core_credit?Math.min(0,Number(l.unit_price)||0):Math.max(0,Number(l.unit_price)||0))*(l.is_core_credit?1:Math.max(0,Number(l.quantity)||0))),0);
  const laborCents=named(laborItems).reduce((n,l)=>n+cents(Math.max(0,Number(l.price)||0)),0);
  const machiningCents=named(machiningItems).reduce((n,m)=>n+cents(Math.max(0,Number(m.price)||0))*Math.max(0,Number(m.quantity)||1),0);
  const baseCents=partsCents+laborCents+machiningCents;
  const allowance=Math.max(0,Math.min(100,Number(allowanceRate)||0));
  const allowanceCents=Math.round(Math.max(0,baseCents)*allowance/100);
  const subtotal=(baseCents+allowanceCents)/100;
  const tax=Math.round(Math.max(0,partsCents)*(1+allowance/100)*Math.max(0,Math.min(100,effectiveTaxRate))/100)/100;
  const validBasis=Number(stage1Base)>0&&Number(stage1Base)<=subtotal&&[10,15,20,25,30,35,40].includes(Number(percent));
  const assistance=locked?Number(offer.assistance_amount)||0:validBasis?Math.round(cents(stage1Base)*Number(percent)/100)/100:0;
  const total=Math.max(0,Math.round((subtotal-assistance+tax+Math.max(0,Number(shipping)||0))*100)/100);

  return (
    <div className="space-y-5">
      <Button type="button" variant="outline" disabled={locked || busy || importing || !billingReady} onClick={()=>setPickerOpen(true)}>{importing ? "Importing…" : "Import canned job"}</Button>
      <CannedJobPicker open={pickerOpen} onClose={()=>setPickerOpen(false)} onSelect={importJob} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={locked||busy||!billingReady} onClick={()=>setInventoryPicker("multi")}>Add inventory parts</Button>
        <Button type="button" variant="outline" disabled={locked||busy||!billingReady} onClick={()=>setInventoryPicker("inventory")}>Add part / kit / core</Button>
        <Button type="button" variant="outline" disabled={locked||busy||!billingReady} onClick={()=>setInventoryPicker("labor")}>Add catalog labor</Button>
        <Button type="button" variant="outline" disabled={locked||busy||!billingReady} onClick={()=>setInventoryPicker("machining")}>Add catalog machining</Button>
      </div>
      {inventoryPicker&&loadingCatalog&&!catalog&&<p className="text-sm text-slate-500">Loading inventory…</p>}
      {inventoryPicker&&catalogError&&<div className="flex gap-2 items-center text-sm text-red-700">Inventory could not be loaded.<Button size="sm" variant="outline" onClick={()=>reloadCatalog()}>Retry</Button><Button size="sm" variant="ghost" onClick={()=>setInventoryPicker("")}>Cancel</Button></div>}
      {catalog&&<><MultiPartPickerModal open={inventoryPicker==="multi"} onClose={()=>setInventoryPicker("")} parts={catalog.parts} onAddSelected={addParts}/>
      <PartPickerModal open={inventoryPicker==="inventory"} onClose={()=>setInventoryPicker("")} parts={catalog.parts} kits={catalog.kits} cores={catalog.cores} onSelect={part=>{addParts([part]);setInventoryPicker("");}} onSelectKit={addKit} onSelectCore={addCore}/>
      <LaborMachiningPickerModal open={inventoryPicker==="labor"||inventoryPicker==="machining"} onClose={()=>setInventoryPicker("")} type={inventoryPicker==="machining"?"machining":"labor"} items={inventoryPicker==="machining"?catalog.machining:catalog.labor} onSelect={item=>addService(item,inventoryPicker)}/></>}
      {!billingReady&&<p className="text-xs text-amber-800">{settingsError||customerError?"Customer pricing or billing settings failed to load. Reload before saving.":"Loading customer billing settings…"}</p>}
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Parts</h4>
        <ItemRows kind="part" items={lineItems} setItems={setLineItems} disabled={locked} />
      </div>
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Labor</h4>
        <ItemRows kind="labor" items={laborItems} setItems={setLaborItems} disabled={locked} />
      </div>
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Machining</h4>
        <ItemRows kind="machining" items={machiningItems} setItems={setMachiningItems} disabled={locked} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div><Label className="text-xs font-medium text-slate-600">Basic Stage 1 eligible subtotal ($)</Label><Input type="number" min="0" max={subtotal} step="0.01" className="mt-1" value={stage1Base} disabled={locked} onChange={e=>setStage1Base(e.target.value)} placeholder="Eligible base only"/><p className="text-xs text-slate-500 mt-1">Confirm base-package price only. Exclude upgrades and damage-related extras.</p></div>
        <div><Label className="text-xs font-medium text-slate-600">Manual award percentage</Label><Select value={String(percent||"")} disabled={locked} onValueChange={setPercent}><SelectTrigger className="mt-1"><SelectValue placeholder="Choose percentage"/></SelectTrigger><SelectContent>{[10,15,20,25,30,35,40].map(p=><SelectItem key={p} value={String(p)}>{p}%</SelectItem>)}</SelectContent></Select></div>
        <div>
          <Label className="text-xs font-medium text-slate-600">Offer expires</Label>
          <Input type="date" className="mt-1" disabled={locked} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div><Label className="text-xs">Sales tax (%)</Label><Input type="number" min="0" max="100" step="0.01" value={effectiveTaxRate} onChange={e=>setTaxRate(e.target.value)} disabled={locked||!billingReady||customer?.tax_exempt}/><p className="text-xs text-slate-500">{customer?.tax_exempt?"Customer is tax exempt.":"Tax on parts, including allocated allowance."}</p></div>
        <div><Label className="text-xs">Pricing allowance (%)</Label><Input type="number" min="0" max="100" step="0.01" value={allowanceRate} onChange={e=>setAllowanceRate(e.target.value)} disabled={locked}/></div>
        <div><Label className="text-xs">Shipping ($)</Label><Input type="number" min="0" step="0.01" value={shipping} onChange={e=>setShipping(e.target.value)} disabled={locked}/></div>
      </div>
      <div>
        <Label className="text-xs font-medium text-slate-600">Required deposit if the customer splits the balance</Label>
        <div className="mt-1 flex items-center gap-2">
          <Input type="number" min="10" max="90" step="5" className="w-28" disabled={locked} value={depositPercent} onChange={(e) => setDepositPercent(e.target.value)} />
          <span className="text-xs text-slate-500">
            % · {formatMoney(total * (Math.min(90, Math.max(10, Number(depositPercent) || 50)) / 100))} deposit, {formatMoney(Math.max(0, total - total * (Math.min(90, Math.max(10, Number(depositPercent) || 50)) / 100)))} financed by Elite
          </span>
        </div>
      </div>

      <div>
        <Label className="text-xs font-medium text-slate-600">Offer terms</Label>
        <Textarea className="mt-1 min-h-24" disabled={locked} value={terms} onChange={(e) => setTerms(e.target.value)} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <div className="flex justify-between"><span className="text-slate-600">Parts, labor and machining</span><span>{formatMoney(baseCents/100)}</span></div>
        <div className="flex justify-between"><span className="text-slate-600">Pricing allowance</span><span>{formatMoney(allowanceCents/100)}</span></div>
        <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="tabular-nums">{formatMoney(subtotal)}</span></div>
        <div className="flex justify-between"><span className="text-slate-600">Assistance</span><span className="tabular-nums text-emerald-700">− {formatMoney(assistance)}</span></div>
        <div className="flex justify-between"><span>Sales tax ({effectiveTaxRate}%)</span><span>{formatMoney(tax)}</span></div>
        {Number(shipping)>0&&<div className="flex justify-between"><span>Shipping</span><span>{formatMoney(shipping)}</span></div>}
        <div className="flex justify-between border-t border-slate-300 mt-1.5 pt-1.5 font-bold"><span>Amount due</span><span className="tabular-nums">{formatMoney(total)}</span></div>
      </div>

      {locked ? (
        <p className="text-xs text-slate-500">This offer has been sent and can no longer be edited. Revoke it to issue a new one.</p>
      ) : (
        <Button
          disabled={busy || importing || !validBasis || !billingReady}
          onClick={() => onSave({
            offer_id: offer.id,
            tax_rate:effectiveTaxRate,pricing_allowance_rate:allowance,shipping_cost:Math.max(0,Number(shipping)||0),
            line_items: lineItems,
            labor_items: laborItems,
            machining_items: machiningItems,
            assistance_type: "percent",
            stage1_base_amount:Number(stage1Base),
            assistance_percent: percent,
            requested_assistance_amount: 0,
            expires_on: expiresOn,
            terms_text: terms,
            deposit_percent: depositPercent,
          })}
        >
          <Save className="h-4 w-4" /> {busy ? "Saving…" : "Save offer"}
        </Button>
      )}
    </div>
  );
}