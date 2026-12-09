import React, { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ArrowLeft, Plus, Trash2, Send, Printer, AlertTriangle, PackageCheck, Package, Boxes, FileText, Undo2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useDocumentPartCoverage } from "@/hooks/useDocumentPartCoverage";
import { coveredMap } from "@/lib/documentPartPlan";
import PoPartPickerModal from "@/components/estimates/PoPartPickerModal";
import PoKitPickerModal from "@/components/estimates/PoKitPickerModal";
import EmailsSection from "@/components/emails/EmailsSection";
import PackingSlipReceiveModal from "@/components/inventory/PackingSlipReceiveModal";
import {resolveCompanyLogo} from "@/lib/companyLogo";
import { CUSTOM_PO_PART, selectPurchaseOrderPart, poLineDetailsLocked, escapePurchaseOrderText, manualPurchaseOrderStatuses, saveManualPurchaseOrderStatus } from "@/lib/purchaseOrderLine";

const TURN14_SHOP_ADDRESS = "640 N 254 Rd, Mounds, OK 74047";
const isTurn14Supplier = (supplier) => /turn\s*14/i.test(supplier?.name||"");
const emptyLine = { part_id: "", part_number: "", description: "", quantity: 1, unit_cost: 0, total: 0, received_qty: 0 };

const STATUS_STYLES = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-100 text-blue-700",
  acknowledged: "bg-purple-100 text-purple-700",
  ready: "bg-teal-100 text-teal-700",
  partial: "bg-amber-100 text-amber-700",
  received: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700",
};

export default function PurchaseOrderDetail() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const isNew = params.get("new") === "1";
  const sourceJobId = isNew ? (params.get("job_id") || "") : "";
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({
    po_number: `PO-${Date.now().toString().slice(-6)}`,
    supplier_id: "", job_id: sourceJobId, status: "draft",
    order_date: new Date().toISOString().split("T")[0],
    expected_date: "",
    line_items: [{ ...emptyLine }],
    shipping_cost: 0, tax_amount: 0, notes: "", shipping_address: ""
  }));
  const [turn14Quote,setTurn14Quote]=useState(null);
  const autoQuoteRef=useRef('');
  const [trackingRefreshBusy,setTrackingRefreshBusy]=useState(false);
  const [turn14QuoteBusy,setTurn14QuoteBusy]=useState(false);
  const [turn14Shipping,setTurn14Shipping]=useState({});
  const [turn14Acknowledge,setTurn14Acknowledge]=useState(false);
  const [sending, setSending] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [pendingStatus, setPendingStatus] = useState("");
  const [postingSeconds,setPostingSeconds] = useState(0);
  const pendingReceiptId = useRef(null);
  useEffect(()=>{if(!receiving){setPostingSeconds(0);return}const started=Date.now();const interval=setInterval(()=>setPostingSeconds(Math.floor((Date.now()-started)/1000)),1000);return()=>clearInterval(interval)},[receiving]);
  const [receiveMode, setReceiveMode] = useState(false);
  const [supplierInvoiceNumber,setSupplierInvoiceNumber] = useState('');
  const [reviewReceipt,setReviewReceipt] = useState(false);
  const [receiveQtys, setReceiveQtys] = useState({});
  const [receiveCosts, setReceiveCosts] = useState({});
  const [receiveSellPrices, setReceiveSellPrices] = useState({});
  const [receiveUpdateCost, setReceiveUpdateCost] = useState({});
  const [receiveUpdateSell, setReceiveUpdateSell] = useState({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [kitPickerOpen, setKitPickerOpen] = useState(false);
  const [slipModalOpen, setSlipModalOpen] = useState(false);
  const [returnPickerOpen, setReturnPickerOpen] = useState(false);
  const prefilledJobRef = useRef("");

  const { data: settingsList = [] } = useQuery({
    queryKey: ["appSettings"],
    queryFn: () => base44.entities.AppSettings.filter({ key: "global" }),
  });
  const settings = settingsList[0];

  const { data: po } = useQuery({
    queryKey: ["po", id],
    queryFn: () => base44.entities.PurchaseOrder.filter({ id }),
    enabled: !!id,
  });

  const { data: sourceJobs = [] } = useQuery({
    queryKey: ["po-source-job", sourceJobId],
    queryFn: () => base44.entities.Job.filter({ id: sourceJobId }),
    enabled: !!sourceJobId,
  });
  const sourceJob = sourceJobs[0];
  const jobCoverage = useDocumentPartCoverage("estimate", sourceJob?.estimate_id);
  const fromAssistance = params.get("assistance_parts") === "1";
  const { data: sourceOffers = [], isLoading: loadingAssistance } = useQuery({
    queryKey: ["po-source-assistance-offer", sourceJobId, sourceJob?.build_id],
    queryFn: () => base44.entities.EngineAssistanceOffer.filter({ job_id: sourceJob.id, build_id: sourceJob.build_id }),
    enabled: !!(isNew && fromAssistance && sourceJob?.build_id),
  });
  const sourceOffer = sourceOffers.length === 1 && sourceOffers[0].customer_id === sourceJob?.customer_id ? sourceOffers[0] : null;

  useEffect(() => {
    if (isNew && sourceJob) setForm(f => ({ ...f, job_id: sourceJob.id, build_id: sourceJob.build_id || "" }));
  }, [isNew, sourceJob?.id, sourceJob?.build_id]);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => base44.entities.Supplier.list("-created_date", 200),
  });

  const { data: parts = [] } = useQuery({
    queryKey: ["parts"],
    queryFn: () => base44.entities.Part.list("-created_date", 500),
  });

  const { data: jobReservations = [], isLoading: loadingJobReservations } = useQuery({
    queryKey: ["po-job-reservations", sourceJob?.estimate_id],
    queryFn: () => base44.entities.PartReservation.filter({ estimate_id: sourceJob.estimate_id }, "-created_date", 200),
    enabled: !!sourceJob?.estimate_id,
  });
  const { data: jobEstimates = [] } = useQuery({
    queryKey: ["po-job-estimate", sourceJob?.estimate_id],
    queryFn: () => base44.entities.Estimate.filter({ id: sourceJob.estimate_id }),
    enabled: !!sourceJob?.estimate_id,
  });
  useEffect(() => {
    if (!isNew || !sourceJob || !parts.length || (sourceJob.estimate_id && !jobCoverage.ready) || (loadingJobReservations || (fromAssistance && loadingAssistance)) || prefilledJobRef.current === sourceJob.id) return;
    // Prefer actual inventory shortages. Before approval/reservation, use the estimate's parts.
    const shortageLines = jobReservations.filter(r => r.status !== "released" && Number(r.quantity_short) > 0)
      .map(r => ({ part_id: r.part_id, part_number: r.part_number, description: r.part_name, quantity: Number(r.quantity_short), requiredTotal: Number(r.quantity_required) }));
    const estimateLines = [];
    if (!jobReservations.length && jobEstimates[0]) {
      const est = jobEstimates[0];
      const collect = line => {
        if (line.is_core_credit) return;
        if (line.is_kit && line.kit_components?.length) {
          line.kit_components.forEach(c => estimateLines.push({ part_id: c.part_id, part_number: c.part_number, description: c.name, quantity: (Number(c.quantity) || 1) * (Number(line.quantity) || 1) }));
        } else if (line.part_id) {
          estimateLines.push({ part_id: line.part_id, part_number: line.part_number, description: line.item_name, quantity: Number(line.quantity) || 1 });
        }
      };
      (est.line_items || []).forEach(collect);
      (est.addons || []).filter(a => a.selection_state === "preselected" || a.selection_state === "customer_selected").forEach(a => (a.line_items || []).forEach(collect));
    }
    if (fromAssistance && sourceOffer && !sourceJob.estimate_id) {
      for (const l of sourceOffer.line_items || []) {
        const quantity = Number(l.quantity);
        if (l.is_core_credit || l.core_id || !(quantity > 0)) continue;
        if (l.is_kit && l.kit_components?.length) {
          for (const c of l.kit_components) {
            if (c.part_id && Number(c.quantity) > 0) estimateLines.push({
              part_id: c.part_id, part_number: c.part_number, description: c.name, quantity: quantity * Number(c.quantity), unit_cost: c.unit_cost,
            });
          }
        } else if (l.part_id) {
          estimateLines.push({ part_id: l.part_id, part_number: l.part_number, description: l.item_name, quantity, unit_cost: l.unit_cost });
        }
      }
    }
    const source = shortageLines.length ? shortageLines : (jobReservations.length ? [] : estimateLines);
    const grouped = new Map();
    source.forEach(l => {
      const key = l.part_id || l.part_number;
      if (!key) return;
      const prev = grouped.get(key);
      grouped.set(key, prev ? { ...prev, quantity: prev.quantity + l.quantity, requiredTotal: (prev.requiredTotal || prev.quantity) + (l.requiredTotal || l.quantity) } : { ...l });
    });
    const covered = coveredMap(jobCoverage.saved);
    const lines = [...grouped.values()].map(l => {
      const part = parts.find(p => p.id === l.part_id || (!!l.part_number && p.part_number === l.part_number));
      const mark = covered.get(`id:${part?.id || l.part_id}`) || 0;
      const quantity = Math.min(l.quantity, Math.max(0, (l.requiredTotal || l.quantity) - mark));
      const unit_cost = Number(part?.unit_cost ?? l.unit_cost) || 0;
      return { ...emptyLine, part_id: part?.id || l.part_id || "", part_number: part?.supplier_part_number || l.part_number || "", description: part?.name || l.description || "", quantity, unit_cost, total: quantity * unit_cost };
    }).filter(line => line.quantity > 0);
    // Wait until estimate data is loaded when no reservations exist.
    if (!jobReservations.length && sourceJob.estimate_id && !jobEstimates.length) return;
    if (fromAssistance && !sourceOffer && !sourceJob.estimate_id) return;
    prefilledJobRef.current = sourceJob.id;
    if (!lines.length) return;
    const supplierIds = [...new Set(lines.map(l => parts.find(p => p.id === l.part_id)?.supplier_id).filter(Boolean))];
    setForm(f => ({ ...f, line_items: lines, supplier_id: supplierIds.length === 1 ? supplierIds[0] : f.supplier_id, subtotal: lines.reduce((sum, l) => sum + l.total, 0), total: lines.reduce((sum, l) => sum + l.total, 0) + (Number(f.shipping_cost) || 0) + (Number(f.tax_amount) || 0) }));
  }, [isNew, sourceJob, parts, jobReservations, jobEstimates, loadingJobReservations, loadingAssistance, fromAssistance, sourceOffer, jobCoverage.ready, jobCoverage.saved]);

  const { data: kits = [] } = useQuery({
    queryKey: ["partKits"],
    queryFn: () => base44.entities.PartKit.list("-created_date", 200),
  });

  useEffect(() => {
    if (po && po[0]) setForm({ ...po[0] });
  }, [po]);

  const storedPO = po?.[0];
  const savedStatus = storedPO?.status || form.status;
  const statusChoices = manualPurchaseOrderStatuses(storedPO || form);
  const statusChangePending = !!pendingStatus && pendingStatus !== savedStatus;

  const saveMutation = useMutation({
    mutationFn: async ({ data, nextStatus = "", expectedStatus = "" }) => {
      if(isTurn14Supplier(suppliers.find(s=>s.id===data.supplier_id))&&data.website_fulfillment_mode!=="direct_to_customer")data={...data,shipping_address:TURN14_SHOP_ADDRESS};
      if (!id) return base44.entities.PurchaseOrder.create({ ...data, status: nextStatus || "draft" });
      // A regular Save must never rewrite receiving-managed quantities,
      // costs, totals, status, receipt IDs or invoice history.
      // Editable PO lines are saved only before any receiving has occurred.
      const currentResult = await base44.entities.PurchaseOrder.filter({id});
      const current = (Array.isArray(currentResult)?currentResult:currentResult?.items||[])[0];
      if (!current) throw new Error('Purchase order no longer exists');
      if (nextStatus && nextStatus !== expectedStatus && (current.status !== expectedStatus || !manualPurchaseOrderStatuses(current).includes(nextStatus))) {
        throw new Error("The PO status changed or receiving already started. Refresh and review before changing status.");
      }
      if (poLineDetailsLocked(current)) {
        return base44.entities.PurchaseOrder.update(id, {
          notes:data.notes||'', expected_date:data.expected_date||'',
          shipping_address:data.shipping_address||''
        });
      }
      const {receipt_log,receipt_history,receipt_price_history,supplier_invoice_number,received_date,turn14_quote_id,turn14_quote_response,turn14_quote_fingerprint,turn14_quote_created_at,turn14_order_id,turn14_order_response,turn14_order_submitted_at,...editable} = data;
      const {status: _status, ...withoutStatus} = editable;
      if (nextStatus && nextStatus !== expectedStatus) {
        return saveManualPurchaseOrderStatus(base44.entities.PurchaseOrder, current, expectedStatus, nextStatus, withoutStatus);
      }
      return base44.entities.PurchaseOrder.update(id, withoutStatus);
    },
    onSuccess: (result, { nextStatus }) => {
      setPendingStatus("");
      qc.invalidateQueries({ queryKey: ["sent-po-commitments"] });
      qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
      qc.invalidateQueries({ queryKey: ["po", id] });
      qc.invalidateQueries({ queryKey: ["job-pos"] });
      if(isTurn14Supplier(suppliers.find(x=>x.id===form.supplier_id))&&!form.turn14_order_id){
        const poId=id||result?.id;
        if(poId){
          setTurn14QuoteBusy(true);
          base44.functions.invoke('turn14PurchaseOrderQuote',{po_id:poId,action:'quote'})
            .then(r=>{const data=r.data||r;setTurn14Quote(data);if(data.quoted){toast.success('Turn 14 quote updated automatically');qc.invalidateQueries({queryKey:['po',poId]});}})
            .catch(e=>setTurn14Quote({error:e?.response?.data?.error||e.message||'Quote refresh failed'}))
            .finally(()=>setTurn14QuoteBusy(false));
        }
      }
      toast.success(nextStatus ? "Purchase order saved: " + nextStatus : "Purchase order saved");
      if (isNew) navigate(`/PurchaseOrderDetail?id=${result.id}`);
    },
    onError: (error) => toast.error(error?.message || "Unable to save purchase order"),
  });

  // Quote automatically on opening a saved, unsent Turn 14 PO. Never submit automatically.
  useEffect(()=>{
    const current=po?.[0];
    if(!id||!current||!isTurn14Supplier(suppliers.find(x=>x.id===current.supplier_id))||current.turn14_order_id||current.turn14_quote_id||!current.line_items?.some(x=>x.part_id))return;
    const signature=String(current.id)+':'+String(current.updated_date||current.turn14_quote_created_at||'');
    if(autoQuoteRef.current===signature)return;
    autoQuoteRef.current=signature;
    setTurn14QuoteBusy(true);
    base44.functions.invoke('turn14PurchaseOrderQuote',{po_id:id,action:'quote'})
      .then(r=>{const data=r.data||r;setTurn14Quote(data);if(data.quoted)qc.invalidateQueries({queryKey:['po',id]});})
      .catch(e=>setTurn14Quote({error:e?.response?.data?.error||e.message||'Quote unavailable'}))
      .finally(()=>setTurn14QuoteBusy(false));
  },[id,po?.[0]?.updated_date,po?.[0]?.turn14_order_id,suppliers.length]);
  const refreshTurn14Tracking=async()=>{
    if(!form.turn14_order_id)return;
    setTrackingRefreshBusy(true);
    try{
      const r=await base44.functions.invoke('turn14SyncOrderTracking',{order_id:form.turn14_order_id,limit:1});
      const data=r.data||r;
      if(data.errors?.length)toast.warning(data.errors[0]?.error||'Supplier tracking not available');
      else toast.success('Supplier tracking refreshed');
      await qc.invalidateQueries({queryKey:['po',id]});
    }catch(e){toast.error(e?.response?.data?.error||e.message||'Tracking refresh failed')}
    finally{setTrackingRefreshBusy(false)}
  };
  const updateLine = (idx, field, value) => {
    const lines = [...form.line_items];
    lines[idx] = { ...lines[idx], [field]: value };
    if (field === "part_id") lines[idx] = selectPurchaseOrderPart(form.line_items[idx], value, parts);
    if (field === "quantity" || field === "unit_cost") {
      lines[idx].total = (Number(lines[idx].quantity) || 0) * (Number(lines[idx].unit_cost) || 0);
    }
    recalc(lines, form.shipping_cost, form.tax_amount);
  };

  const recalc = (lines, shippingCost, taxAmount) => {
    const subtotal = lines.reduce((s, l) => s + (l.total || 0), 0);
    const tax = Number(taxAmount) || 0;
    const total = subtotal + (Number(shippingCost) || 0) + tax;
    setForm(f => ({ ...f, line_items: lines, subtotal, tax_amount: tax, total }));
  };

  const addLine = () => setForm(f => ({ ...f, line_items: [...f.line_items, { ...emptyLine }] }));
  const removeLine = (idx) => {
    const lines = form.line_items.filter((_, i) => i !== idx);
    recalc(lines, form.shipping_cost, form.tax_amount);
  };

  // --- Returns / Credits ---
  const emptyReturn = { part_id: "", part_number: "", description: "", quantity: 1, unit_cost: 0, total: 0, date: "", note: "" };

  const returnsTotal = (form.returns || []).reduce((s, r) => s + (Number(r.total) || 0), 0);

  const updateReturn = (idx, field, value) => {
    const returns = [...(form.returns || [])];
    returns[idx] = { ...returns[idx], [field]: value };
    if (field === "part_id") {
      const part = parts.find(p => p.id === value);
      if (part) {
        returns[idx].part_number = part.part_number;
        returns[idx].description = part.name;
        returns[idx].unit_cost = part.unit_cost || 0;
        returns[idx].total = (returns[idx].quantity || 1) * (part.unit_cost || 0);
      }
    }
    if (field === "quantity" || field === "unit_cost") {
      returns[idx].total = (Number(returns[idx].quantity) || 0) * (Number(returns[idx].unit_cost) || 0);
    }
    setForm(f => ({ ...f, returns }));
  };

  const addReturn = () => setForm(f => ({ ...f, returns: [...(f.returns || []), { ...emptyReturn, date: new Date().toISOString().split("T")[0] }] }));
  const removeReturn = (idx) => setForm(f => ({ ...f, returns: (f.returns || []).filter((_, i) => i !== idx) }));

  const turn14SupplierSelected=isTurn14Supplier(suppliers.find(s=>s.id===form.supplier_id));
  const savedTurn14Quote=po?.[0]?.turn14_quote_response;
  const turn14Shipments=savedTurn14Quote?.data?.attributes?.shipment||[];
  const cheapestTurn14Shipping=(shipment)=>{const options=Array.isArray(shipment?.shipping)?shipment.shipping:[];return options.filter(o=>o.shipping_quote_id!=null&&Number.isFinite(Number(o.cost))).slice().sort((a,b)=>Number(a.cost)-Number(b.cost))[0]||null;};
  const selectedTurn14Shipping=(shipment,i)=>{const options=Array.isArray(shipment?.shipping)?shipment.shipping:[];return options.find(o=>String(o.shipping_quote_id)===String(turn14Shipping[i]))||cheapestTurn14Shipping(shipment);};
  const turn14HasQuote=!!po?.[0]?.turn14_quote_id;
  const turn14ShippingUnavailable=turn14HasQuote&&(!turn14Shipments.length||turn14Shipments.some(x=>!Array.isArray(x.shipping)||!x.shipping.length));
  const handleTurn14Primary=async()=>{
    if(!id){toast.error("Save the purchase order first");return;}
    if(form.line_items.some((l,i)=>JSON.stringify(l)!==JSON.stringify(po?.[0]?.line_items?.[i]))||form.line_items.length!==(po?.[0]?.line_items||[]).length){toast.error("Save PO changes before requesting a quote or submitting an order");return;}
    setTurn14QuoteBusy(true);setTurn14Quote(null);
    try{
      const action=turn14HasQuote?'submit':'quote';
      const shipping_quote_ids=turn14Shipments.map((x,i)=>String(selectedTurn14Shipping(x,i)?.shipping_quote_id||""));
      const r=await base44.functions.invoke('turn14PurchaseOrderQuote',{po_id:id,action,shipping_quote_ids,acknowledge_regulatory:turn14Acknowledge});
      const data=r.data||r;setTurn14Quote(data);
      if(data.quoted)toast.success("Turn 14 test quote received");
      if(data.submitted)toast.success("Turn 14 TEST order submitted");
      await qc.invalidateQueries({queryKey:['po',id]});
      await qc.invalidateQueries({queryKey:['purchaseOrders']});
    }catch(e){setTurn14Quote({error:e.response?.data?.error||e.message||'Turn 14 request failed'});}
    finally{setTurn14QuoteBusy(false);}
  };
  const previewTurn14PO=async()=>{if(!id){toast.error("Save the purchase order first");return;}setTurn14QuoteBusy(true);setTurn14Quote(null);try{const response=await base44.functions.invoke("turn14PurchaseOrderQuote",{po_id:id});setTurn14Quote(response.data||response)}catch(e){setTurn14Quote({error:e.response?.data?.error||e.message})}finally{setTurn14QuoteBusy(false)}};
  const sendPO = async () => {
    if (statusChangePending) { toast.error("Save the status change before emailing the supplier"); return; }
    const supplier = suppliers.find(s => s.id === form.supplier_id);
    if (!supplier?.email) { toast.error("Supplier has no email address"); return; }
    setSending(true);
    try {
    const saved = await saveMutation.mutateAsync({ data: form });
    const poId = id || saved?.id;

    const link = await base44.functions.invoke("generatePurchaseOrderLink", { po_id: poId });
    const ackUrl = link?.data?.url;
    if (!ackUrl) throw new Error("Unable to prepare supplier link");

    const accountRef = supplier.account_number ? ` (Acct #${supplier.account_number})` : "";
    const subject = `Purchase Order ${form.po_number}${accountRef} from Elite Engine Development`;
    const lineRows = (form.line_items || []).map(l =>
      `<tr>
        <td style="padding:6px 12px 6px 0;border-bottom:1px solid #eee;font-family:monospace;font-size:13px">${escapePurchaseOrderText(l.part_number || "—")}</td>
        <td style="padding:6px 12px 6px 0;border-bottom:1px solid #eee">${l.description || ""}</td>
        <td style="padding:6px 0;border-bottom:1px solid #eee;text-align:center">${l.quantity}</td>
      </tr>`
    ).join("");
    const html = `
      <p>To: ${supplier.name}${supplier.contact_name ? ` / ${supplier.contact_name}` : ""}</p>
      <h3>Purchase Order #${form.po_number}</h3>
      ${supplier.account_number ? `<p style="font-size:15px;font-weight:600;color:#e20404">Our Account #: ${supplier.account_number}</p>` : ""}
      <p>Order Date: ${form.order_date || ""}${form.expected_date ? ` | Expected Delivery: ${form.expected_date}` : ""}</p>
      <hr/>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <thead>
          <tr>
            <th style="text-align:left;padding:6px 12px 6px 0;border-bottom:2px solid #ccc">Part #</th>
            <th style="text-align:left;padding:6px 12px 6px 0;border-bottom:2px solid #ccc">Description</th>
            <th style="text-align:center;padding:6px 0;border-bottom:2px solid #ccc">Qty</th>
          </tr>
        </thead>
        <tbody>${lineRows}</tbody>
      </table>
      <br/>
      ${form.shipping_address ? `<p>Ship To: ${form.shipping_address}</p>` : ""}
      ${form.notes ? `<p>Notes: ${form.notes}</p>` : ""}
      <p>Please use the buttons below to update the status of this order:</p>
      <table cellpadding="0" cellspacing="0" border="0" style="margin:24px auto">
        <tr>
          <td style="padding:0 8px">
            <a href="${ackUrl}" style="display:inline-block;background:#7c3aed;color:white;font-family:sans-serif;font-size:15px;font-weight:600;padding:14px 28px;border-radius:8px;text-decoration:none">
              &#10003; Acknowledge Order
            </a>
          </td>
          <td style="padding:0 8px">
            <a href="${ackUrl}&action=ready" style="display:inline-block;background:#0d9488;color:white;font-family:sans-serif;font-size:15px;font-weight:600;padding:14px 28px;border-radius:8px;text-decoration:none">
              &#128230; Order Ready
            </a>
          </td>
        </tr>
      </table>
      <p style="font-size:12px;color:#94a3b8">Click "Acknowledge Order" when you confirm the order, and "Order Ready" when the items are ready for shipment or pickup.</p>
      <p>Elite Engine Development</p>
    `;

    const result = await base44.functions.invoke("sendSmtpEmail", { to: supplier.email, subject, html, usePOSmtp: true });
    if (result?.data?.error) { toast.error("Failed to send email"); setSending(false); return; }

    // Resending an acknowledged order must not move it back to sent.
    if (form.status === "draft") await base44.entities.PurchaseOrder.update(poId, { status: "sent" });
    qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
    setForm(f => ({ ...f, status: f.status === "draft" ? "sent" : f.status }));
    toast.success(`PO sent to ${supplier.email}`);
    } catch {
      toast.error("Unable to send purchase order. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const supplier = suppliers.find(s => s.id === form.supplier_id);

  const openReceiveMode = () => {
    const initialQtys = {};
    const initialCosts = {};
    const initialSell = {}, initialApplyCost = {}, initialApplySell = {};
    (form.line_items || []).forEach((line, idx) => {
      const remaining = (line.quantity || 0) - (line.received_qty || 0);
      initialQtys[idx] = remaining > 0 ? remaining : 0;
      initialCosts[idx] = line.unit_cost || 0;
      const part = (parts || []).find(p => p.id === line.part_id);
      initialSell[idx] = part?.sell_price ?? 0;
      initialApplyCost[idx] = true;
      initialApplySell[idx] = false;
    });
    setSupplierInvoiceNumber('');setReviewReceipt(false);
    setReceiveQtys(initialQtys);
    setReceiveCosts(initialCosts);
    setReceiveSellPrices(initialSell);
    setReceiveUpdateCost(initialApplyCost);
    setReceiveUpdateSell(initialApplySell);
    setReceiveMode(true);
  };

  const handleReceiveItems = async () => {
    setReceiving(true);
    try {
      const receivedItems = (form.line_items || [])
        .map((line, idx) => ({ line_idx: idx, qty: Number(receiveQtys[idx] || 0), unit_cost: Number(receiveCosts[idx] ?? line.unit_cost ?? 0), update_cost:receiveUpdateCost[idx]!==false, update_sell_price:receiveUpdateSell[idx]===true, sell_price:Number(receiveSellPrices[idx]??0) }))
        .filter(item => item.qty > 0);

      if (receivedItems.length === 0) {
        toast.error("No quantities entered to receive");
        setReceiving(false);
        return;
      }

      // Keep the same receipt identifier across network retries of this submission.
      if (!pendingReceiptId.current) pendingReceiptId.current = crypto.randomUUID();
      const result = await base44.functions.invoke("receivePurchaseOrder", {
        po_id: id,
        received_items: receivedItems,
        receipt_id: pendingReceiptId.current,
        supplier_invoice_number:supplierInvoiceNumber.trim(),
      });

      const data = result?.data || result;
      if (data.error) { toast.error(data.error); setReceiving(false); return; }
      if (data.duplicate) {
        pendingReceiptId.current = null;
        qc.invalidateQueries({ queryKey: ["po", id] });
        toast.info("Receipt was already processed. Refreshed purchase order.");
        setReceiving(false);
        return;
      }
      pendingReceiptId.current = null;

      const allocCount = (data.shortage_allocations || []).reduce((s, a) => s + a.allocations.length, 0);
      const jobsUpdated = (data.jobs_updated || []).length;

      // Refresh local form from the updated PO
      const updatedLines = (form.line_items || []).map((line, idx) => {
        const item = receivedItems.find(r => r.line_idx === idx);
        if (!item) return line;
        return {
          ...line,
          received_qty: (line.received_qty || 0) + item.qty,
          unit_cost: item.unit_cost,
          total: (line.quantity || 0) * item.unit_cost,
        };
      });
      const allReceived = updatedLines.every(l => (l.received_qty || 0) >= (l.quantity || 0));
      const subtotal = updatedLines.reduce((s, l) => s + (l.total || 0), 0);
      setForm(f => ({
        ...f,
        line_items: updatedLines,
        subtotal,
        total: subtotal + (Number(f.shipping_cost) || 0) + (Number(f.tax_amount) || 0),
        status: data.po_status || f.status,
        received_date: allReceived ? new Date().toISOString().split("T")[0] : f.received_date,
      }));

      qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
      qc.invalidateQueries({ queryKey: ["job-pos"] });
      qc.invalidateQueries({ queryKey: ["parts"] });
      qc.invalidateQueries({ queryKey: ["job-parts-tab"] });
      qc.invalidateQueries({ queryKey: ["job-reservations"] });
      setReceiveMode(false);setReviewReceipt(false);

      let msg = `Items received — ${(data.inventory_updates || []).length} inventory record(s) updated`;
      if (allocCount > 0) msg += `, ${allocCount} shortage(s) resolved`;
      if (jobsUpdated > 0) msg += `, ${jobsUpdated} job(s) updated`;
      toast.success(msg);
    } catch (e) {
      toast.error("Failed to receive items: " + e.message);
    }
    setReceiving(false);
  };

  const addPartFromPicker = (newLine) => {
    setForm(f => {
      const existingIdx = (f.line_items || []).findIndex(l => l.part_id && l.part_id === newLine.part_id);
      let lines;
      if (existingIdx >= 0) {
        lines = f.line_items.map((l, j) => j === existingIdx
          ? { ...l, quantity: (Number(l.quantity) || 0) + (Number(newLine.quantity) || 0), total: ((Number(l.quantity) || 0) + (Number(newLine.quantity) || 0)) * (Number(l.unit_cost) || 0) }
          : l);
      } else {
        lines = [...(f.line_items || []), { ...newLine }];
      }
      recalc(lines, f.shipping_cost, f.tax_amount);
      return { ...f, line_items: lines };
    });
    toast.success(`${newLine.description} added to PO`);
  };

  const addKitFromPicker = (newLine) => {
    setForm(f => {
      const lines = [...(f.line_items || []), { ...newLine }];
      recalc(lines, f.shipping_cost, f.tax_amount);
      return { ...f, line_items: lines };
    });
    toast.success(`${newLine.description} added to PO`);
  };

  const fillLowStockItems = () => {
    if (!form.supplier_id) {
      toast.error("Select a supplier first");
      return;
    }
    const lowStockItems = parts.filter(p =>
      p.supplier_id === form.supplier_id &&
      p.reorder_point > 0 &&
      p.quantity_on_hand <= p.reorder_point
    );
    if (lowStockItems.length === 0) {
      toast.info("No low stock items found for this supplier");
      return;
    }
    const newLines = lowStockItems.map(p => {
      const maxStock = p.reorder_quantity || p.reorder_point * 2;
      const qtyToOrder = Math.max(1, maxStock - p.quantity_on_hand);
      return {
        part_id: p.id,
        part_number: p.part_number,
        description: p.name,
        quantity: qtyToOrder,
        unit_cost: p.unit_cost || 0,
        total: qtyToOrder * (p.unit_cost || 0),
        received_qty: 0,
      };
    });
    const subtotal = newLines.reduce((s, l) => s + l.total, 0);
    const total = subtotal + (Number(form.shipping_cost) || 0) + (Number(form.tax_amount) || 0);
    setForm(f => ({ ...f, line_items: newLines, subtotal, total }));
    toast.success(`Added ${newLines.length} low stock item(s) to order`);
  };

  const printPO = (poData, supplierData, settingsData) => {
    const logoUrl = resolveCompanyLogo(settingsData,"light");
    const fmtDate = (d) => d ? new Date(d).toLocaleDateString() : "N/A";
    const money = (n) => `$${Number(n || 0).toFixed(2)}`;

    const companyAddress = [
      settingsData?.company_address,
      settingsData?.company_city ? `${settingsData.company_city}, ${settingsData.company_state} ${settingsData.company_zip}` : null,
      settingsData?.company_phone,
      settingsData?.company_email,
    ].filter(Boolean).join("<br/>");

    const supplierLines = [
      supplierData?.name,
      supplierData?.contact_name,
      supplierData?.address_line1,
      supplierData?.address_line2,
      supplierData?.city ? `${supplierData.city}, ${supplierData.state} ${supplierData.zip}` : null,
      supplierData?.phone,
      supplierData?.email,
      supplierData?.account_number ? `<strong style="color:#e20404">Account #: ${supplierData.account_number}</strong>` : null,
    ].filter(Boolean).map(l => `<p style="margin:2px 0">${l}</p>`).join("");

    const itemRows = (poData.line_items || []).map((line, idx) => `
      <tr style="border-bottom:1px solid #eee">
        <td style="padding:8px 12px;color:#999">${idx + 1}</td>
        <td style="padding:8px 12px;font-family:monospace;font-size:12px">${escapePurchaseOrderText(line.part_number || "—")}</td>
        <td style="padding:8px 12px">${line.description || ""}</td>
        <td style="padding:8px 12px;text-align:center">${line.quantity}</td>
        <td style="padding:8px 12px;text-align:right">${money(line.unit_cost)}</td>
        <td style="padding:8px 12px;text-align:right;font-weight:500">${money(line.total)}</td>
      </tr>`).join("");

    const html = `<!DOCTYPE html><html><head><title>PO ${poData.po_number}</title>
      <style>
        * { box-sizing: border-box; }
        body { font-family: Arial, sans-serif; padding: 32px; max-width: 800px; margin: 0 auto; color: #1a1a1a; }
        @media print { @page { margin: 0.5in; } body { padding: 0; } }
      </style>
    </head><body>
      <div style="border-bottom:3px solid #e20404;padding-bottom:16px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:flex-end">
        <div>
          <img src="${logoUrl}" alt="Logo" style="height:56px;margin-bottom:8px"/>
          <h1 style="font-size:26px;font-weight:bold;margin:0;letter-spacing:1px">PURCHASE ORDER</h1>
          <p style="font-size:13px;color:#666;margin-top:4px">${settingsData?.company_name || "Elite Engine Development"}</p>
        </div>
        <div style="text-align:right">
          <p style="font-size:20px;font-weight:bold;color:#e20404;margin-bottom:6px">${poData.po_number}</p>
          <p style="font-size:13px;color:#666;margin:2px 0">Order Date: ${fmtDate(poData.order_date)}</p>
          <p style="font-size:13px;color:#666;margin:2px 0">Expected: ${fmtDate(poData.expected_date)}</p>
          <p style="font-size:13px;color:#666;margin:2px 0;text-transform:capitalize">Status: ${poData.status}</p>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:28px">
        <div>
          <h2 style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#999;margin-bottom:6px;border-bottom:1px solid #eee;padding-bottom:4px">Supplier / Vendor</h2>
          ${supplierLines}
        </div>
        <div>
          <h2 style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#999;margin-bottom:6px;border-bottom:1px solid #eee;padding-bottom:4px">Ship To</h2>
          <p style="font-size:13px;font-weight:bold;margin:2px 0">${settingsData?.company_name || "Elite Engine Development"}</p>
          <p style="font-size:13px;color:#555;margin:2px 0">${companyAddress}</p>
          ${poData.shipping_address ? `<p style="font-size:13px;margin-top:6px;color:#555;font-style:italic">Attn: ${poData.shipping_address.replace(/\n/g, ", ")}</p>` : ""}
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px">
        <thead>
          <tr style="background:#1a1a1a;color:#fff">
            <th style="text-align:left;padding:10px 12px;font-size:12px;text-transform:uppercase">#</th>
            <th style="text-align:left;padding:10px 12px;font-size:12px;text-transform:uppercase">Part Number</th>
            <th style="text-align:left;padding:10px 12px;font-size:12px;text-transform:uppercase">Description</th>
            <th style="text-align:center;padding:10px 12px;font-size:12px;text-transform:uppercase">Qty</th>
            <th style="text-align:right;padding:10px 12px;font-size:12px;text-transform:uppercase">Unit Cost</th>
            <th style="text-align:right;padding:10px 12px;font-size:12px;text-transform:uppercase">Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <div style="display:flex;justify-content:flex-end;margin-bottom:28px">
        <div style="width:280px;font-size:13px">
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee"><span style="color:#666">Subtotal</span><span>${money(poData.subtotal)}</span></div>
          ${Number(poData.shipping_cost) > 0 ? `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee"><span style="color:#666">Shipping</span><span>${money(poData.shipping_cost)}</span></div>` : ""}
          ${Number(poData.tax_amount) > 0 ? `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee"><span style="color:#666">Tax</span><span>${money(poData.tax_amount)}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between;padding:10px 0;font-weight:bold;font-size:16px;color:#e20404;border-top:2px solid #e20404"><span>Total</span><span>${money(poData.total)}</span></div>
        </div>
      </div>
      ${poData.notes ? `<div style="margin-bottom:32px"><h3 style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#999;margin-bottom:6px">Notes / Special Instructions</h3><p style="font-size:13px;color:#555;white-space:pre-wrap;padding:10px 14px;background:#f8f8f8;border-left:3px solid #e20404">${poData.notes}</p></div>` : ""}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:48px;padding-top:20px;border-top:1px solid #eee">
        <div><div style="border-top:1px solid #333;padding-top:6px;font-size:12px;color:#666">Authorized Signature</div><div style="font-size:11px;color:#999;margin-top:2px">${settingsData?.company_name || "Elite Engine Development"}</div></div>
        <div><div style="border-top:1px solid #333;padding-top:6px;font-size:12px;color:#666">Date</div><div style="font-size:11px;color:#999;margin-top:2px">&nbsp;</div></div>
      </div>
      <div style="margin-top:40px;padding-top:12px;border-top:2px solid #e20404;text-align:center">
        <p style="font-size:11px;color:#999">${settingsData?.company_name || "Elite Engine Development"}${settingsData?.company_website ? ` · ${settingsData.company_website}` : ""}${settingsData?.company_email ? ` · ${settingsData.company_email}` : ""}</p>
        <p style="font-size:10px;color:#bbb;margin-top:4px">Please reference PO number ${poData.po_number} on all correspondence and shipments.</p>
      </div>
    </body></html>`;

    const win = window.open("", "_blank", "width=850,height=600");
    if (!win) { toast.error("Pop-up blocked — allow pop-ups to print the PO"); return; }
    win.document.write(html);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 250);
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <Link to="/PurchaseOrders"><Button variant="outline" size="sm"><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button></Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900">{form.po_number}</h1>
          {isNew && fromAssistance && <p className="text-sm text-amber-800">Review quoted quantities against stock and existing POs. Check the supplier before saving.</p>}
        </div>
        <Badge className={`${STATUS_STYLES[form.status]} border-0 capitalize`}>{form.status}</Badge>
        <Button variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50" onClick={fillLowStockItems} disabled={!form.supplier_id}>
          <AlertTriangle className="w-4 h-4 mr-1" /> Order Low Stock
        </Button>
        <Button variant="outline" onClick={() => printPO(form, supplier, settings)}><Printer className="w-4 h-4 mr-1" /> Print</Button>
        <Button variant="outline" onClick={turn14SupplierSelected?handleTurn14Primary:sendPO} disabled={turn14SupplierSelected?(turn14QuoteBusy||!id||!!po?.[0]?.turn14_order_id||turn14ShippingUnavailable):(sending||!form.supplier_id||statusChangePending)}>
          <Send className="w-4 h-4 mr-1" />{turn14SupplierSelected?(turn14QuoteBusy?"Processing…":po?.[0]?.turn14_order_id?"Test Order Submitted":turn14HasQuote?"Submit Order to Turn 14":"Preparing Quote"):(sending?"Sending...":"Email to Supplier")}
        </Button>
        {id && ["sent","acknowledged","ready","partial"].includes(form.status) && (
          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={openReceiveMode}>
            <PackageCheck className="w-4 h-4 mr-1" /> Receive Items
          </Button>
        )}
        <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => saveMutation.mutate({ data: form, nextStatus: statusChangePending ? pendingStatus : "", expectedStatus: savedStatus })} disabled={saveMutation.isPending}>
          {saveMutation.isPending ? "Saving..." : "Save"}
        </Button>
      </div>

      {turn14SupplierSelected&&<div className="border rounded-lg p-4 mb-5 space-y-3">
        <h3 className="font-semibold">Turn 14 Purchasing</h3>
        <p className="text-xs text-slate-600">Supplier: Turn 14 · Delivery: 640 N 254 Rd, Mounds, OK 74047 · Testing environment only</p>
        {turn14HasQuote&&<div className="space-y-2">
          <p className="text-sm font-medium">Turn 14 test quote #{po?.[0]?.turn14_quote_id}</p>
          {turn14ShippingUnavailable&&<p className="text-sm text-amber-700 border border-amber-200 rounded p-3">Turn 14 returned no available shipping method for one or more shipments. The test order cannot be submitted until a valid shipping option is available. Out-of-stock items may require backorder or manufacturer-direct handling.</p>}
          {turn14Shipments.map((shipment,i)=><div key={i} className="rounded border p-3 text-sm"><p className="font-semibold">Shipment {i+1} · Warehouse {shipment.location||'Unknown'} · {shipment.type||''}</p>
            {(!shipment.shipping||!shipment.shipping.length)&&<p className="text-xs text-amber-700 mt-2">No shipping methods returned for this shipment.</p>}
            <select disabled={!shipment.shipping?.length} className="border rounded p-2 w-full mt-2" value={String(selectedTurn14Shipping(shipment,i)?.shipping_quote_id||"")} onChange={e=>setTurn14Shipping(v=>({...v,[i]:e.target.value}))}>
              <option value="">Choose a quoted shipping method</option>
              {(shipment.shipping||[]).map((option,j)=><option key={j} value={String(option.shipping_quote_id)}>{option.verbose_eta?.startsWith('Free Ship')?'Free Ship to Shop Ground':option.shipping_code===3?'UPS Ground':`Shipping code ${option.shipping_code}`} · ${Number(option.cost||0).toFixed(2)} · {option.days_in_transit??'—'} day(s)</option>)}
            </select>
          </div>)}
          <p className="text-sm font-medium">Quoted items: ${Number(savedTurn14Quote?.data?.attributes?.total||0).toFixed(2)} · Shipping: ${turn14Shipments.reduce((sum,shipment,i)=>sum+Number(selectedTurn14Shipping(shipment,i)?.cost||0),0).toFixed(2)} · Total: ${(Number(savedTurn14Quote?.data?.attributes?.total||0)+turn14Shipments.reduce((sum,shipment,i)=>sum+Number(selectedTurn14Shipping(shipment,i)?.cost||0),0)).toFixed(2)}</p>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={turn14Acknowledge} onCheckedChange={v=>setTurn14Acknowledge(!!v)}/> I reviewed the quote and any applicable EPA, CARB and Proposition 65 notices.</label>
          <p className="text-xs text-amber-700">The top button submits a TEST order after you select shipping and acknowledge applicable notices. It will not submit a live order.</p>
        </div>}
        {po?.[0]?.turn14_order_id&&<p className="text-green-700 text-sm">Turn 14 test order confirmed: {po[0].turn14_order_id}</p>}
        {turn14Quote?.error&&<p className="text-red-700 text-sm">{turn14Quote.error}</p>}
        {turn14Quote?.response&&<details><summary className="text-xs cursor-pointer">Turn 14 API response</summary><pre className="text-xs whitespace-pre-wrap max-h-64 overflow-auto">{JSON.stringify(turn14Quote.response,null,2)}</pre></details>}
      </div>}
      {form.turn14_order_id&&<div className="border rounded-lg p-4 mb-5 text-sm space-y-2"><div className="flex items-center justify-between gap-3"><strong>Turn 14 Supplier Tracking · Order #{form.turn14_order_id}</strong><Button size="sm" variant="outline" onClick={refreshTurn14Tracking} disabled={trackingRefreshBusy}>{trackingRefreshBusy?'Refreshing…':'Refresh tracking'}</Button></div><p>Supplier status: {form.supplier_shipping_status||"Awaiting update"}</p>{(form.supplier_tracking||[]).map((t,i)=><div key={i} className="border-t pt-2"><strong>{t.carrier||"Carrier"} · {t.tracking_number}</strong><p>Carrier status: {t.carrier_status||"Tracking issued"}</p>{t.tracking_url&&<a className="text-blue-700 underline" target="_blank" rel="noopener noreferrer" href={t.tracking_url}>View carrier tracking</a>}{(t.tracking_events||[]).slice(-4).map((e,j)=><p key={j} className="text-xs text-slate-500">{e.datetime||""} · {e.message||e.status}</p>)}</div>)}{form.supplier_tracking_error&&<p className="text-amber-700">Sync: {form.supplier_tracking_error}</p>}{form.supplier_tracking_last_checked&&<p className="text-xs text-slate-500">Last checked: {new Date(form.supplier_tracking_last_checked).toLocaleString()}</p>}</div>}
      {form.website_order_number&&<div className="border rounded-lg p-3 mb-5 text-sm bg-slate-50"><strong>Website order: {form.website_order_number}</strong> · {form.website_fulfillment_mode==="direct_to_customer"?"Direct-to-customer supplier shipment":"Supplier shipment to Elite shop"}<p className="text-xs text-slate-600">This PO is linked to a customer order. Review shipping and receiving carefully; customer-directed shipments must not be received into shop stock.</p></div>}
      <div className="grid grid-cols-2 gap-6 mb-6">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3"><CardTitle className="text-base">PO Details</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Supplier *</Label>
              <Select value={form.supplier_id} onValueChange={v => setForm(f=>({...f,supplier_id:v,shipping_address:isTurn14Supplier(suppliers.find(s=>s.id===v))&&f.website_fulfillment_mode!=="direct_to_customer"?TURN14_SHOP_ADDRESS:f.shipping_address}))}>
                <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                <SelectContent>
                  {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Order Date</Label><Input type="date" value={form.order_date} onChange={e => setForm({...form, order_date: e.target.value})} /></div>
              <div><Label>Expected Delivery</Label><Input type="date" value={form.expected_date} onChange={e => setForm({...form, expected_date: e.target.value})} /></div>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={statusChangePending ? pendingStatus : savedStatus} disabled={statusChoices.length <= 1 || saveMutation.isPending} onValueChange={setPendingStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {statusChoices.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                </SelectContent>
              </Select>
              {statusChangePending && <p className="mt-1 text-xs text-amber-700">Status change pending. Click Save to update Purchasing Reserve. No supplier email is sent.</p>}
              {poLineDetailsLocked(storedPO || form) && <p className="mt-1 text-xs text-slate-500">Receiving controls this status.</p>}
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3"><CardTitle className="text-base">Ship To</CardTitle></CardHeader>
          <CardContent>
            {isTurn14Supplier(suppliers.find(s=>s.id===form.supplier_id))&&form.website_fulfillment_mode!=="direct_to_customer"?<><Textarea value={TURN14_SHOP_ADDRESS} readOnly rows={3} className="bg-slate-50" /><p className="text-xs text-slate-500 mt-2">Default receiving address for Turn 14 inventory purchase orders. Website dropship orders use the customer address.</p></>:<Textarea value={form.shipping_address||""} onChange={e => setForm({...form, shipping_address: e.target.value})} rows={5} placeholder="Shipping address..." />}
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 shadow-sm mb-6">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base">Order Items</CardTitle>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setPickerOpen(true)}><Package className="w-4 h-4 mr-1" /> Add Part</Button>
            <Button size="sm" variant="outline" onClick={() => setKitPickerOpen(true)}><Boxes className="w-4 h-4 mr-1" /> Add Kit</Button>
            <Button size="sm" variant="outline" onClick={addLine}><Plus className="w-4 h-4 mr-1" /> Add Blank Item</Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="text-left py-2 font-medium text-slate-600">Part</th>
                <th className="text-left py-2 font-medium text-slate-600">Description</th>
                <th className="text-center py-2 font-medium text-slate-600 w-20">Qty</th>
                <th className="text-right py-2 font-medium text-slate-600 w-28">Unit Cost</th>
                <th className="text-right py-2 font-medium text-slate-600 w-28">Total</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {(form.line_items || []).map((line, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="py-2 pr-2 w-44">
                    <Select value={line.part_id || CUSTOM_PO_PART} onValueChange={v => updateLine(idx, "part_id", v)} disabled={poLineDetailsLocked(form)}>
                     <SelectTrigger aria-label={`Part type for line ${idx + 1}`} className="h-8 text-xs"><SelectValue placeholder="Select part" /></SelectTrigger>
                     <SelectContent>
                       <SelectItem value={CUSTOM_PO_PART}>Custom part</SelectItem>
                       {parts
                         .filter(p => !form.supplier_id || p.supplier_id === form.supplier_id || p.id === line.part_id)
                         .map(p => <SelectItem key={p.id} value={p.id}>{p.part_number} - {p.name}</SelectItem>)}
                     </SelectContent>
                    </Select>
                    {!line.part_id && <Input
                      aria-label={`Part number for line ${idx + 1}`}
                      className="h-8 mt-1 text-xs font-mono"
                      value={line.part_number ?? ""}
                      onChange={e => updateLine(idx, "part_number", e.target.value)}
                      placeholder="Part number"
                      readOnly={poLineDetailsLocked(form)}
                      title={poLineDetailsLocked(form) ? "Line items are locked after receiving" : undefined}
                    />}
                  </td>
                  <td className="py-2 pr-3">
                    <Input value={line.description} onChange={e => updateLine(idx, "description", e.target.value)} className="border-0 shadow-none px-0" placeholder="Description..." />
                  </td>
                  <td className="py-2 px-2">
                    <Input type="number" value={line.quantity} onChange={e => updateLine(idx, "quantity", Number(e.target.value))} className="text-center border-slate-200 h-8" min="0" />
                  </td>
                  <td className="py-2 px-2">
                    <Input type="number" value={line.unit_cost} onChange={e => updateLine(idx, "unit_cost", Number(e.target.value))} className="text-right border-slate-200 h-8" min="0" step="0.01" />
                  </td>
                  <td className="py-2 px-2 text-right font-medium">${Number(line.total || 0).toFixed(2)}</td>
                  <td className="py-2">
                    <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-600" onClick={() => removeLine(idx)}><Trash2 className="w-3.5 h-3.5" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end mt-4 pt-4 border-t border-slate-200">
            <div className="w-64 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="font-medium">${Number(form.subtotal || 0).toFixed(2)}</span></div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Shipping</span>
                <Input type="number" value={form.shipping_cost} onChange={e => { const sc = Number(e.target.value); recalc(form.line_items, sc, form.tax_amount); setForm(f => ({...f, shipping_cost: sc})); }} className="w-24 text-right h-7" min="0" step="0.01" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Tax ($)</span>
                <Input type="number" value={form.tax_amount} onChange={e => { const ta = Number(e.target.value); recalc(form.line_items, form.shipping_cost, ta); setForm(f => ({...f, tax_amount: ta})); }} className="w-24 text-right h-7" min="0" step="0.01" placeholder="0.00" />
              </div>
              <div className="flex justify-between text-base font-bold border-t border-slate-200 pt-2"><span>Total</span><span className="text-[#e20404]">${Number(form.total || 0).toFixed(2)}</span></div>
              {returnsTotal > 0 && (
                <>
                  <div className="flex justify-between text-emerald-700"><span>Returns / Credit</span><span>-${returnsTotal.toFixed(2)}</span></div>
                  <div className="flex justify-between text-base font-bold border-t border-slate-200 pt-2"><span>Net Cost</span><span>${(Number(form.total || 0) - returnsTotal).toFixed(2)}</span></div>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Returns / Credits */}
      <Card className="border-0 shadow-sm mb-6">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2 text-emerald-700"><Undo2 className="w-4 h-4" /> Returns / Credits</CardTitle>
          <Button size="sm" variant="outline" className="border-emerald-300 text-emerald-700" onClick={addReturn}><Plus className="w-4 h-4 mr-1" /> Add Return</Button>
        </CardHeader>
        <CardContent>
          {(form.returns || []).length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">No returns recorded. Add a return to credit the PO total when expensing.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left py-2 font-medium text-slate-600">Part</th>
                    <th className="text-left py-2 font-medium text-slate-600">Description</th>
                    <th className="text-center py-2 font-medium text-slate-600 w-20">Qty</th>
                    <th className="text-right py-2 font-medium text-slate-600 w-28">Unit Cost</th>
                    <th className="text-right py-2 font-medium text-slate-600 w-28">Credit</th>
                    <th className="text-left py-2 font-medium text-slate-600 w-32">Date</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {(form.returns || []).map((ret, idx) => (
                    <tr key={idx} className="border-b border-slate-100">
                      <td className="py-2 pr-2 w-44">
                        <Select value={ret.part_id || ""} onValueChange={v => updateReturn(idx, "part_id", v)}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select part" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={null}>Custom</SelectItem>
                            {parts.map(p => <SelectItem key={p.id} value={p.id}>{p.part_number} - {p.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-2 pr-3">
                        <Input value={ret.description} onChange={e => updateReturn(idx, "description", e.target.value)} className="border-0 shadow-none px-0" placeholder="Description..." />
                      </td>
                      <td className="py-2 px-2">
                        <Input type="number" value={ret.quantity} onChange={e => updateReturn(idx, "quantity", Number(e.target.value))} className="text-center border-slate-200 h-8" min="0" />
                      </td>
                      <td className="py-2 px-2">
                        <Input type="number" value={ret.unit_cost} onChange={e => updateReturn(idx, "unit_cost", Number(e.target.value))} className="text-right border-slate-200 h-8" min="0" step="0.01" />
                      </td>
                      <td className="py-2 px-2 text-right font-medium text-emerald-700">-${Number(ret.total || 0).toFixed(2)}</td>
                      <td className="py-2 px-2">
                        <Input type="date" value={ret.date || ""} onChange={e => updateReturn(idx, "date", e.target.value)} className="border-slate-200 h-8" />
                      </td>
                      <td className="py-2">
                        <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-600" onClick={() => removeReturn(idx)}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end mt-4 pt-4 border-t border-slate-200">
                <div className="w-64 space-y-2 text-sm">
                  <div className="flex justify-between text-emerald-700"><span>Total Credit</span><span>-${returnsTotal.toFixed(2)}</span></div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Receiving workspace */}
      <Dialog open={receiveMode} onOpenChange={open=>{if(!open&&!receiving){setReceiveMode(false);setReviewReceipt(false)}}}><DialogContent className="max-w-5xl w-[min(96vw,1100px)] max-h-[92vh] overflow-y-auto p-0 gap-0 bg-slate-50"><div>
        <div className="bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="flex gap-2 items-center text-xl font-bold"><PackageCheck className="w-5 h-5"/> Receive Purchase Order</h2><p className="text-slate-300 text-sm mt-2">Review delivered quantities, supplier pricing, and inventory updates before posting.</p></div><Button variant="outline" className="text-slate-900" onClick={()=>{setReceiveMode(false);setReviewReceipt(false);setSlipModalOpen(true)}}><FileText className="w-4 h-4 mr-2"/> Scan supplier invoice</Button></div>
        <div className="p-4 md:p-6 space-y-5 bg-slate-50">
          <div className="bg-white rounded-xl border p-4 grid md:grid-cols-2 gap-4"><label className="text-sm font-semibold">Supplier invoice number<Input value={supplierInvoiceNumber} maxLength={100} onChange={e=>setSupplierInvoiceNumber(e.target.value)} placeholder="Enter supplier invoice #" className="mt-2"/></label><div className="text-sm"><p className="font-semibold">Receipt summary</p><p className="text-slate-500 mt-2">{(form.line_items||[]).filter((l,i)=>Number(receiveQtys[i])>0).length} line items selected · {(form.line_items||[]).reduce((n,l,i)=>n+Math.max(0,Number(receiveQtys[i])||0),0)} units</p><p className="text-xs text-slate-500 mt-1">Each partial receipt can have its own supplier invoice number.</p></div></div>
          <div className="space-y-3">{(form.line_items||[]).map((line,idx)=>{const received=Number(line.received_qty)||0;const remaining=Math.max(0,(Number(line.quantity)||0)-received);const qty=Number(receiveQtys[idx])||0;const cost=Number(receiveCosts[idx]??line.unit_cost??0);const sell=Number(receiveSellPrices[idx]??0);const margin=sell>0?(sell-cost)/sell*100:null;return <div key={idx} className="bg-white border rounded-xl p-4 space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-mono text-xs text-slate-500">{line.part_number||'Unlinked item'}</p><h3 className="font-semibold text-base mt-1">{line.description}</h3></div><div className="text-right text-xs text-slate-500">Ordered {line.quantity} · Received {received}<p className="font-bold text-slate-800 mt-1">{remaining} outstanding</p></div></div><div className="grid grid-cols-2 md:grid-cols-4 gap-3"><label className="text-xs font-semibold text-slate-600">Receive now<Input type="number" min="0" max={remaining} step="1" value={receiveQtys[idx]??0} onChange={e=>{setReceiveQtys(v=>({...v,[idx]:e.target.value}));setReviewReceipt(false)}} className="mt-1" disabled={!remaining}/></label><label className="text-xs font-semibold text-slate-600">Unit cost ($)<Input type="number" min="0" step="0.01" value={receiveCosts[idx]??0} onChange={e=>{setReceiveCosts(v=>({...v,[idx]:e.target.value}));setReviewReceipt(false)}} className="mt-1"/></label><label className="text-xs font-semibold text-slate-600">Selling price ($)<Input type="number" min="0" step="0.01" value={receiveSellPrices[idx]??0} onChange={e=>{setReceiveSellPrices(v=>({...v,[idx]:e.target.value}));setReceiveUpdateSell(v=>({...v,[idx]:e.target.value!==''}));setReviewReceipt(false)}} className="mt-1"/></label><div className="rounded-lg bg-slate-50 border p-3"><p className="text-xs text-slate-500">Projected margin</p><p className={`font-bold text-xl mt-1 ${margin!==null&&margin<20?'text-amber-700':'text-slate-800'}`}>{margin===null?'—':margin.toFixed(1)+'%'}</p></div></div><div className="flex flex-wrap gap-5 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={receiveUpdateCost[idx]!==false} onChange={e=>{setReceiveUpdateCost(v=>({...v,[idx]:e.target.checked}));setReviewReceipt(false)}}/>Update inventory cost</label><span className={`text-xs font-medium ${receiveUpdateSell[idx]===true?'text-emerald-700':'text-slate-500'}`}>{receiveUpdateSell[idx]===true?'Manual selling price will be applied automatically':'Existing selling price / markup remains in effect unless edited'}</span></div>{qty>remaining&&<p className="text-red-600 text-xs">Quantity exceeds outstanding amount.</p>}</div>})}</div>
          {receiving&&<p role="status" aria-live="polite" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">Updating inventory and allocating outstanding job shortages. Keep this window open; do not submit the receipt again.</p>}{reviewReceipt&&<div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4"><h3 className="font-bold text-emerald-900">Review receipt before posting</h3><p className="text-sm mt-2">Supplier invoice: {supplierInvoiceNumber.trim()||'Not provided'} · {(form.line_items||[]).filter((l,i)=>Number(receiveQtys[i])>0).length} lines. Accepted quantities will be added to inventory. Updated costs and any manually entered selling prices will be applied immediately.</p></div>}
          <div className="flex flex-wrap justify-end gap-3 border-t pt-4"><Button variant="outline" onClick={()=>{setReceiveMode(false);setReviewReceipt(false)}}>Cancel</Button>{!reviewReceipt?<Button onClick={()=>{const values=Object.values(receiveQtys).map(Number);if(!values.some(v=>v>0)){toast.error('Enter a quantity to receive');return}if((form.line_items||[]).some((l,i)=>!Number.isFinite(Number(receiveQtys[i]))||Number(receiveQtys[i])<0||Number(receiveQtys[i])>Number(l.quantity||0)-Number(l.received_qty||0))){toast.error('Check receiving quantities');return}setReviewReceipt(true)}}>Review receipt</Button>:<Button className="bg-emerald-600 hover:bg-emerald-700" disabled={receiving} onClick={handleReceiveItems}>{receiving?`Posting safely… ${postingSeconds}s`:'Post receipt & update inventory'}</Button>}</div>
        </div>
      </div></DialogContent></Dialog>

      <div><Label>Notes</Label><Textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={4} placeholder="Special instructions, notes for supplier..." /></div>

      {id && (
        <div className="mt-6">
          <EmailsSection linkType="purchase_order" linkId={id} docNumber={form.po_number} title="Emails linked to this PO" />
        </div>
      )}

      <PoPartPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        parts={parts}
        suppliers={suppliers}
        currentSupplierId={form.supplier_id}
        currentSupplierName={supplier?.name}
        existingPartIds={(form.line_items || []).map(l => l.part_id).filter(Boolean)}
        onAdd={addPartFromPicker}
      />

      <PoKitPickerModal
        open={kitPickerOpen}
        onClose={() => setKitPickerOpen(false)}
        kits={kits}
        suppliers={suppliers}
        currentSupplierId={form.supplier_id}
        onAdd={addKitFromPicker}
      />

      <PackingSlipReceiveModal
        open={slipModalOpen}
        onClose={() => setSlipModalOpen(false)}
        po={form}
      />
    </div>
  );
}
