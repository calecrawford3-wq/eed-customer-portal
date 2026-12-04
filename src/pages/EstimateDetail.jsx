import React, { useState, useEffect, useRef } from "react";
import { useDocumentDraft } from "@/hooks/useDocumentDraft";
import DocumentDraftStatus from "@/components/DocumentDraftStatus";
import { useLocation } from "react-router-dom";
import GuestPaymentShare from "@/components/portal/GuestPaymentShare";
import InitialFindingsEditor from '@/components/estimates/InitialFindingsEditor';
import { base44 } from "@/api/base44Client";
import { syncCustomerEngineStage } from "@/lib/syncCustomerEngineStage";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Plus, Trash2, Send, Package, Wrench, Search,
  Wrench as WrenchIcon, Receipt, Recycle, Sparkles, Clock
} from "lucide-react";
import { openSmsDraft } from "@/lib/shareDocText";
import { useNavigate } from "react-router-dom";
import { useCustomerNotification } from "@/hooks/useCustomerNotification";
import { toast } from "sonner";
import PartPickerModal from "@/components/estimates/PartPickerModal";
import CoreCreditModal from "@/components/estimates/CoreCreditModal";
import QuickCreateCoreModal from "@/components/estimates/QuickCreateCoreModal";
import DocumentPartPlan from "@/components/estimates/DocumentPartPlan";
import { useDocumentPartCoverage } from "@/hooks/useDocumentPartCoverage";
import { documentPartRows } from "@/lib/documentPartPlan";
import GeneratePOModal from "@/components/estimates/GeneratePOModal";
import CustomerSearchSelect from "@/components/CustomerSearchSelect";
import PaymentModal from "@/components/PaymentModal";
import QuickCreateCustomerModal from "@/components/QuickCreateCustomerModal";
import CannedJobPicker from "@/components/estimates/CannedJobPicker";
import LaborMachiningPickerModal from "@/components/estimates/LaborMachiningPickerModal";
import PrintableEstimate from "@/components/PrintableEstimate";
import EngineSelector from "@/components/EngineSelector";
import IllegalPartsModal from "@/components/legal/IllegalPartsModal";
import IllegalPartsViewModal from "@/components/legal/IllegalPartsViewModal";
import ContractEngineModal from "@/components/legal/ContractEngineModal";
import { AlertTriangle as AlertTriangleIcon, ShieldAlert, FileText } from "lucide-react";
import HistoryModal from "@/components/HistoryModal";
import EmailsSection from "@/components/emails/EmailsSection";
import ConfirmDialog from "@/components/ConfirmDialog";
import EstimateTotals from "@/components/estimates/EstimateTotals";
import EstimateDepositSection from "@/components/estimates/EstimateDepositSection";
import { duplicateEstimateDraft } from "@/lib/duplicateEstimate";
import EstimateHeader from "@/components/estimates/EstimateHeader";
import SimpleItemsTable from "@/components/estimates/SimpleItemsTable";
import MobilePartsSection from "@/components/mobile/MobilePartsSection";
import MobileLaborMachiningSection from "@/components/mobile/MobileLaborMachiningSection";
import MobileSaveBar from "@/components/mobile/MobileSaveBar";
import { useIsMobile } from "@/hooks/use-mobile";
import MultiPartPickerModal from "@/components/estimates/MultiPartPickerModal";
import StageComparisonSection from "@/components/estimates/StageComparisonSection";
import AddonPickerModal from "@/components/addons/AddonPickerModal";
import EstimateAddonsSection from "@/components/estimates/EstimateAddonsSection";
import NextStepBanner from "@/components/NextStepBanner";
import LoadingState from "@/components/LoadingState";
import { buildComparisonEmailHtml, comparisonEmailSubject } from "@/lib/comparisonEmail";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import NavigationGuardDialog from "@/components/NavigationGuardDialog";
import { normalizePart, normalizeKit, normalizeCoreSale, normalizeCoreCredit } from "@/lib/normalizeLineItem";
import {resolveCompanyLogo} from "@/lib/companyLogo";

const COMPARISON_VIEWER_BASE = "https://portal.eedpower.com/comparison";

const emptyPart = { part_id: "", part_number: "", item_name: "", quantity: 1, unit_cost: 0, unit_price: 0, total: 0 };
const emptyLabor = { name: "", description: "", price: 0 };
const emptyMachining = { name: "", description: "", price: 0, quantity: 1, cost_type: "unspecified", actual_cost: null, vendor: "" };

export default function EstimateDetail() {
  const { search } = useLocation();
  return <EstimateEditor key={search} search={search} />;
}

function EstimateEditor({ search }) {
  const params = new URLSearchParams(search);
  const id = params.get("id");
  const isNew = params.get("new") === "1";
  const prefillCustomerId = params.get("customer_id");
  const prefillInquiryId = params.get("website_inquiry_id");
  const prefillBuildId = params.get("build_id");
  const prefillEngineId = params.get("customer_engine_id");
  const prefillJobId = params.get("job_id");
  const prefillMachiningJob = params.get("job_type") === "machining";
  const isStandaloneEstimate = params.get("standalone") === "1";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const [duplicatingEstimate,setDuplicatingEstimate]=useState(false);
  const duplicateInFlight=useRef(false);
  const [confirmState, setConfirmState] = useState(/** @type {Record<string, any>} */ ({ open: false }));

  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({
    estimate_number: `EST-${Date.now().toString().slice(-6)}`,
    customer_id: "", customer_engine_id: "", status: "draft",
    issue_date: new Date().toISOString().split("T")[0],
    expiry_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    deposit_required: false,
    deposit_type: "amount",
    deposit_percent: 0,
    deposit_amount: 0,
    deposit_paid: false,
    is_engine_build: prefillJobId ? !prefillMachiningJob : !isStandaloneEstimate,
    contains_illegal_parts: false,
    payments: [],
    line_items: [{ ...emptyPart }],
    labor_items: [],
    machining_items: [],
    discount_type: "none", discount_value: 0, discount_amount: 0,
    shipping_cost: 0,
    pricing_allowance_rate: 5, pricing_allowance_amount: 0,
    tax_rate: 0, notes: "", internal_notes: "", initial_findings: []
  }));

  // --- Navigation guard: detect unsaved edits and prompt before leaving ---
  // form state is declared above so formRef can read it without a TDZ crash.
  const formRef = useRef(form);
  formRef.current = form;
  const baselineRef = useRef(""); // JSON snapshot of the form when it matches the server
  const editorDraftRef = useRef(false); // true when a mobile item editor has an unapplied draft
  const [docVersion, setDocVersion] = useState(0); // bumps on document load/switch to reset save-state
  // submittedSnapshotRef holds the JSON of the exact data sent to the server
  // during a Save & Leave. After the await, we compare it with the current form
  // to detect edits made during the request — if newer edits exist, we stay on
  // the document and preserve them rather than navigating away.
  const submittedSnapshotRef = useRef("");
  const isDirty = () => (editorDraftRef.current) || (baselineRef.current !== "" && JSON.stringify(formRef.current) !== baselineRef.current);
  const hasEditorDraft = () => editorDraftRef.current;
  const draft = useDocumentDraft({
    kind: "estimate", id,
    context: JSON.stringify([...params.entries()].sort(([a], [b]) => a.localeCompare(b))),
    form, formRef, baselineRef, setForm,
  });
  const { blocker, bypass } = useNavigationGuard(() => hasEditorDraft() || (isDirty() && !draft.canLeave()), async () => {
    // Capture the exact submitted snapshot BEFORE the await so we can compare
    // it with the current form after the request completes.
    const snapshot = JSON.stringify(formRef.current);
    submittedSnapshotRef.current = snapshot;
    try {
      await saveMutation.mutateAsync(formRef.current);
      // Mark the submitted snapshot as the saved baseline. If the form changed
      // during the request, isDirty() will be true again (form !== baseline).
      baselineRef.current = snapshot;
      const newerEdits = JSON.stringify(formRef.current) !== snapshot;
      return { ok: true, savedSnapshot: snapshot, proceed: !newerEdits };
    } catch {
      return { ok: false };
    }
  }, hasEditorDraft);
  const [sending, setSending] = useState(false);
  const [partPickerOpen, setPartPickerOpen] = useState(false);
  const [pickingIdx, setPickingIdx] = useState(null);
  const [poModalOpen, setPoModalOpen] = useState(false);
  const partCoverage = useDocumentPartCoverage("estimate", id);
  const purchasingLines = documentPartRows(form.line_items, form.addons);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [convertingToBuild, setConvertingToBuild] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [cannedJobOpen, setCannedJobOpen] = useState(false);
  const [selectedSpec, setSelectedSpec] = useState(null);
  const [printMode, setPrintMode] = useState(false);
  const [laborPickerOpen, setLaborPickerOpen] = useState(false);
  const [laborPickingIdx, setLaborPickingIdx] = useState(null);
  const [machiningPickerOpen, setMachiningPickerOpen] = useState(false);
  const [machiningPickingIdx, setMachiningPickingIdx] = useState(null);
  const [coreCreditOpen, setCoreCreditOpen] = useState(false);
  const [coreCreateOpen, setCoreCreateOpen] = useState(false);
  const [editingCore, setEditingCore] = useState(null);
  const [pickerInitialTab, setPickerInitialTab] = useState("parts");
  const [illegalPartsOpen, setIllegalPartsOpen] = useState(false);
  const [illegalPartsViewOpen, setIllegalPartsViewOpen] = useState(false);
  const [contractEngineOpen, setContractEngineOpen] = useState(false);
  const [contractEngineViewOpen, setContractEngineViewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [multiPartPickerOpen, setMultiPartPickerOpen] = useState(false);
  const [addonPickerOpen, setAddonPickerOpen] = useState(false);

  const { data: estimate, isLoading: estimateLoading } = useQuery({
    queryKey: ["estimate", id],
    queryFn: () => base44.entities.Estimate.filter({ id }),
    enabled: !!id,
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers"],
    queryFn: () => base44.entities.Customer.list("-created_date", 200),
  });

  const { data: parts = [] } = useQuery({
    queryKey: ["parts"],
    queryFn: () => base44.entities.Part.list("-created_date", 500),
  });

  const { data: partKits = [] } = useQuery({
    queryKey: ["partKits"],
    queryFn: () => base44.entities.PartKit.list("-created_date", 200),
  });

  const { data: engineCores = [] } = useQuery({
    queryKey: ["engineCores"],
    queryFn: () => base44.entities.EngineCore.list("-created_date", 200),
  });

  const { data: customerCredits = [] } = useQuery({
    queryKey: ["accountCredits", form.customer_id],
    queryFn: () => base44.entities.AccountCredit.filter({ customer_id: form.customer_id }),
    enabled: !!form.customer_id,
  });

  const existingCreditRedemption = customerCredits.find(c => c.linked_estimate_id === id && c.type === "redemption");
  const availableCreditBalance = customerCredits.filter(c => c.status === "active").reduce((s, c) => s + (Number(c.amount) || 0), 0) - (existingCreditRedemption ? Number(existingCreditRedemption.amount) || 0 : 0);

  useEffect(() => {
    if (form.customer_id && isNew && availableCreditBalance > 0) {
      const cap = Math.min(availableCreditBalance, Number(form.total || 0));
      setForm(f => Math.abs((Number(f.applied_credits) || 0) - cap) < 0.01 ? f : { ...f, applied_credits: cap });
    }
  }, [form.customer_id, availableCreditBalance, form.total, isNew]);

  const { data: settingsData } = useQuery({
    queryKey: ["app-settings"],
    queryFn: () => base44.entities.AppSettings.filter({ key: "global" }),
  });

  const { data: platforms = [] } = useQuery({
    queryKey: ["platforms"],
    queryFn: () => base44.entities.EnginePlatform.list("-created_date", 100),
  });

  const { data: customerEngines = [] } = useQuery({
    queryKey: ["customerEngines", form.customer_id],
    queryFn: async () => {
      const engines = await base44.entities.CustomerEngine.filter({ customer_id: form.customer_id });
      // Sync stage for all engines in this list
      engines?.forEach(eng => syncCustomerEngineStage(eng.id).catch(() => {}));
      return engines;
    },
    enabled: !!form.customer_id,
  });

  const { data: allSpecSheets = [] } = useQuery({
    queryKey: ["allSpecSheets"],
    queryFn: () => base44.entities.SpecSheet.list("-created_date", 200),
  });

  const { data: allEstimates = [] } = useQuery({
    queryKey: ["estimates"],
    queryFn: () => base44.entities.Estimate.list("-created_date", 200),
  });

  // Fetch builds for the selected engine to find the most recent spec sheet used
  const { data: engineBuilds = [] } = useQuery({
    queryKey: ["engineBuildsForEngine", form.customer_engine_id],
    queryFn: () => base44.entities.EngineBuild.filter({ customer_engine_id: form.customer_engine_id }),
    enabled: !!form.customer_engine_id,
  });

  const { data: laborCatalog = [] } = useQuery({
    queryKey: ["laborItems"],
    queryFn: () => base44.entities.LaborItem.list("-created_date", 200),
  });

  const { data: machiningCatalog = [] } = useQuery({
    queryKey: ["machiningItems"],
    queryFn: () => base44.entities.MachiningItem.list("-created_date", 200),
  });

  // Track the document id we last loaded so a slow response from a previously
  // opened document cannot populate the current document (race guard).
  const loadedIdRef = useRef(null);
  useEffect(() => {
    if (estimate && estimate[0]) {
      const incomingId = estimate[0].id;
      // Race guard: ignore stale responses from a previously opened document.
      if (id && incomingId && incomingId !== id) return;
      // Refresh guard: if the user has unsaved edits or an unapplied item
      // draft, do NOT overwrite the form with newer server data. The user's
      // edits take precedence; a background refresh or save-triggered
      // invalidation must not silently discard them.
      const hasUnsavedEdits = baselineRef.current !== "" && JSON.stringify(formRef.current) !== baselineRef.current;
      if (loadedIdRef.current === incomingId && (hasUnsavedEdits || editorDraftRef.current)) {
        // Same document, newer server data, but local edits exist — preserve them.
        // The server data is still cached by react-query for the next clean load.
        return;
      }
      loadedIdRef.current = incomingId;
      setForm({ labor_items: [], machining_items: [], payments: [], ...estimate[0], ...(prefillMachiningJob ? {is_engine_build:false} : {}) });
      setDocVersion(v => v + 1);
      // Sync engine stage when estimate loads
      if (estimate[0].customer_engine_id) {
        syncCustomerEngineStage(estimate[0].customer_engine_id).catch(e => 
          console.warn("Failed to sync stage on load:", e)
        );
      }
    }
  }, [estimate, id]);

  // Capture the "clean" baseline once the form is populated from server data
  // and initial derived effects (deposit auto-calc, tax defaults, prefill)
  // have settled. Depends on docVersion (which only increments when the
  // refresh guard actually populates the form), NOT on `estimate` — so a
  // background refetch that the refresh guard preserves (unsaved edits)
  // does NOT re-capture the baseline and silently mark those edits clean.
  useEffect(() => {
    if (id && (estimateLoading || formRef.current.id !== id)) return;
    const t = setTimeout(() => {
      const clean = formRef.current;
      baselineRef.current = JSON.stringify(clean);
      draft.activate(clean);
    }, 0);
    return () => clearTimeout(t);
  }, [docVersion, id, estimateLoading]);


  useEffect(() => {
    if (isNew && settingsData?.[0] && !draft.restored.current) {
      const settings=settingsData[0];
      const days=Math.max(1,Math.min(365,Number(settings.default_estimate_expiry_days)||30));
      const pct=Math.max(0,Math.min(100,Number(settings.default_estimate_deposit_percent)||0));
      const expiry=new Date(); expiry.setDate(expiry.getDate()+days);
      setForm(f=>({...f,tax_rate:settings.default_tax_rate??f.tax_rate,expiry_date:expiry.toISOString().split('T')[0],deposit_required:pct>0,deposit_type:pct>0?'percent':f.deposit_type,deposit_percent:pct}));
    }
  }, [settingsData, isNew]);

  useEffect(() => {
    if (isNew && (prefillCustomerId || prefillEngineId)) {
      setForm(f => ({
        ...f,
        ...(prefillCustomerId ? { customer_id: prefillCustomerId } : {}),
        build_id: prefillBuildId || "",
        customer_engine_id: prefillEngineId || "",
      }));
    }
  }, [isNew, prefillCustomerId, prefillBuildId, prefillEngineId]);

  // Carry website inquiry details into an internal draft, never into priced line items.
  useEffect(() => {
    if (!isNew || !prefillInquiryId || !prefillCustomerId) return;
    let active = true;
    base44.entities.WebsiteInquiry.filter({id:prefillInquiryId}).then(result => {
      const inquiry = (Array.isArray(result)?result:result?.items||[])[0];
      if (!active || !inquiry || inquiry.customer_id !== prefillCustomerId) return;
      const context = `Website inquiry ${inquiry.reference||''}\nCategory: ${inquiry.category||''}\nPlatform: ${inquiry.platform||'Not specified'}\nCustomer request:\n${inquiry.message||''}`;
      setForm(f => ({...f,internal_notes:f.internal_notes?.includes(inquiry.reference)?f.internal_notes:[f.internal_notes,context].filter(Boolean).join('\n\n')}));
    }).catch(() => {});
    return () => {active=false};
  }, [isNew,prefillInquiryId,prefillCustomerId]);

  // Auto-calculate deposit amount when in percent mode
  useEffect(() => {
    if (form.deposit_required && form.deposit_type === "percent") {
      const calculated = (Number(form.total || 0) * (Number(form.deposit_percent || 0) / 100));
      setForm(f => Math.abs((Number(f.deposit_amount) || 0) - calculated) < 0.01 ? f : { ...f, deposit_amount: calculated });
    }
  }, [form.deposit_required, form.deposit_type, form.deposit_percent, form.total]);

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ async (data) => {
      const payload = prefillJobId ? { ...data, is_engine_build: !prefillMachiningJob } : data;
      const result = id
        ? await base44.entities.Estimate.update(id, payload)
        : await base44.entities.Estimate.create(payload);
      const estimateId = id || result.id;
      if (isNew && prefillJobId && estimateId) {
        await base44.entities.Job.update(prefillJobId, { estimate_id: estimateId, is_engine_build: !prefillMachiningJob });
      }
      // Standalone quotes stay off the job board: only engine-build estimates
      // (or one saved into an existing job) get a Job reconciled on save.
      if (estimateId && (prefillJobId || data.is_engine_build)) {
        await base44.functions.invoke("ensureJobForEstimate", { estimate_id: estimateId, activate: true });
      }
      // Credits are redeemed only when the estimate is approved (see redeemCreditsOnApproval),
      // so the same credits can be soft-held on multiple estimates without locking the balance.
      // Checkout is created on demand from the current portal balance.
      return result;
    },
    onSuccess: (result, variables) => {
      qc.invalidateQueries({ queryKey: ["estimates"] });
      qc.invalidateQueries({ queryKey: ["accountCredits"] });
      toast.success("Estimate saved");
      // The submitted snapshot (variables) is now the saved baseline. If the
      // form changed during the request, isDirty() stays true and the save bar
      // shows "Unsaved Changes" — we do NOT overwrite the baseline with the
      // current (newer) form, which would silently mark unconfirmed edits clean.
      baselineRef.current = JSON.stringify(variables);
      draft.finalize(variables, result);
      // Auto-sync to public viewer if this estimate has already been sent
      if (variables?.public_access_token) {
        const estimateId = id || result?.id;
        base44.functions.invoke("syncEstimateSnapshot", {
          estimateId,
          publicAccessToken: variables.public_access_token,
        }).then(() => toast.success("Customer view updated — no need to resend"))
          .catch((e) => console.warn("Auto-sync to viewer failed:", e));
      }
      if (isNew && prefillJobId) {
        qc.invalidateQueries({ queryKey: ["jobs"] });
        qc.invalidateQueries({ queryKey: ["job", prefillJobId] });
      }
      if (isNew) {
        bypass();
        navigate(prefillJobId ? `/JobCard?id=${prefillJobId}&tab=billing&billing=estimate` : `/EstimateDetail?id=${result.id}`);
      }
    },
  });

  const duplicateEstimate=async()=>{
    if(!id||duplicateInFlight.current||saveMutation.isPending)return;
    if(isDirty()){toast.error("Save your estimate changes before duplicating.");return;}
    if(!window.confirm("Create a separate draft from this saved estimate? Customer, scope and pricing will be copied. Payments, approvals and existing job links will not."))return;
    duplicateInFlight.current=true;setDuplicatingEstimate(true);
    try{
      const saved=await base44.entities.Estimate.filter({id});
      const source=(Array.isArray(saved)?saved:saved?.items||[])[0];
      if(!source)throw Error("Original estimate could not be loaded.");
      let number="";
      for(let attempt=0;attempt<10;attempt++){
        const candidate="EST-"+String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
        const matches=await base44.entities.Estimate.filter({estimate_number:candidate});
        if(!(Array.isArray(matches)?matches:matches?.items||[]).length){number=candidate;break;}
      }
      if(!number)throw Error("Could not allocate a new estimate number. Retry.");
      const draft=duplicateEstimateDraft(source,number,new Date(),settingsData?.[0]?.default_estimate_expiry_days);
      const created=await base44.entities.Estimate.create(draft);
      if(!created?.id)throw Error("New draft was not confirmed. Check Estimates before retrying.");
      qc.invalidateQueries({queryKey:["estimates"]});
      toast.success("Estimate duplicated as "+number);
      if(!isDirty()){bypass();navigate("/EstimateDetail?id="+encodeURIComponent(created.id));}
      else toast.info("New draft saved. Your original has unsaved changes; open the copy from Estimates.");
    }catch(error){toast.error(error?.message||"Unable to duplicate estimate.");}
    finally{duplicateInFlight.current=false;setDuplicatingEstimate(false);}
  };

  const recalc = (lineItems, laborItems, machiningItems, taxRate, discountType = "none", discountValue = 0, shippingCost, addons = form.addons || []) => {
    const partTotal = lineItems.reduce((s, l) => s + (l.total || 0), 0);
    const laborTotal = laborItems.reduce((s, l) => s + (Number(l.price) || 0), 0);
    const machiningTotal = machiningItems.reduce((s, m) => s + (Number(m.price) || 0) * (Number(m.quantity) || 1), 0);
    const selectedAddonTotal = (addons || []).filter(a => a.selection_state === 'preselected' || a.selection_state === 'customer_selected').reduce((s, a) => s + (Number(a.price) || 0), 0);
    const baseSubtotal = partTotal + laborTotal + machiningTotal + selectedAddonTotal;
    const hasEmbeddedAllowance = lineItems.some(l => l.pricing_allowance_embedded === true);
    const pricing_allowance_amount = hasEmbeddedAllowance
      ? Math.round(lineItems.reduce((sum,l) => sum + (l.pricing_allowance_embedded ? Math.max(0, (Number(l.unit_price)||0) - (Number(l.allowance_base_price)||0)) * (Number(l.quantity)||0) : 0), 0) * 100) / 100
      : Math.round(Math.max(0, baseSubtotal) * (Number(form.pricing_allowance_rate) || 0)) / 100;
    const subtotal = baseSubtotal + (hasEmbeddedAllowance ? 0 : pricing_allowance_amount);
    const tax_amount = partTotal * (hasEmbeddedAllowance ? 1 : 1 + (Number(form.pricing_allowance_rate) || 0) / 100) * (Number(taxRate) / 100);
    let discount_amount = 0;
    if (discountType === "amount") {
      discount_amount = Math.min(Number(discountValue) || 0, subtotal);
    } else if (discountType === "percentage") {
      discount_amount = subtotal * ((Number(discountValue) || 0) / 100);
    }
    const shipping = shippingCost !== undefined ? (Number(shippingCost) || 0) : (Number(form.shipping_cost) || 0);
    return { subtotal, pricing_allowance_amount, tax_amount, discount_amount, total: subtotal + tax_amount - discount_amount + shipping };
  };

  const handleCustomerChange = (v) => {
    const cust = customers.find(c => c.id === v);
    const isTaxExempt = !!cust?.tax_exempt;
    const override = cust?.parts_markup_override;
    const useOverride = override !== null && override !== undefined && override !== "";
    let newLines = form.line_items;
    if (useOverride && form.line_items.some(l => l.part_id)) {
      newLines = form.line_items.map(l => {
        if (!l.part_id) return l;
        const price = (Number(l.unit_cost) || 0) * (1 + Number(override) / 100);
        const adjusted = Math.round(price*(1+(Number(form.pricing_allowance_rate)||0)/100)*100)/100;
        return { ...l, unit_price: adjusted, total: (Number(l.quantity)||0)*adjusted, pricing_allowance_embedded: true, allowance_base_price: price };
      });
    }
    const newTaxRate = isTaxExempt ? 0 : form.tax_rate;
    const totals = recalc(newLines, form.labor_items || [], form.machining_items || [], newTaxRate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, customer_id: v, line_items: newLines, tax_rate: newTaxRate, ...totals });
    if (isTaxExempt && useOverride) toast.info(`Tax-exempt • ${override}% markup applied to parts`);
    else if (isTaxExempt) toast.info("Customer is tax-exempt — tax set to 0%");
    else if (useOverride) toast.info(`Applied ${override}% markup override to parts`);
  };

  const updateLine = (idx, field, value) => {
    const lines = [...form.line_items];
    lines[idx] = { ...lines[idx], [field]: value };
    if(field === 'unit_price' && lines[idx].pricing_allowance_embedded) lines[idx].allowance_base_price = (Number(value)||0)/(1+(Number(form.pricing_allowance_rate)||0)/100);
    if (field === "quantity" || field === "unit_price") {
      lines[idx].total = (Number(lines[idx].quantity) || 0) * (Number(lines[idx].unit_price) || 0);
    }
    const totals = recalc(lines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: lines, ...totals });
  };

  const selectPart = (part) => {
    const override = customer?.parts_markup_override;
    const useOverride = override !== null && override !== undefined && override !== "";
    const price = useOverride ? (Number(part.unit_cost) || 0) * (1 + Number(override) / 100) : (Number(part.sell_price) || 0);
    const lines = [...form.line_items];
    // normalizePart clears kit/core flags+references from the previous line so
    // replacing a kit or core credit with a regular part does not retain
    // incompatible fields (is_kit, kit_id, kit_components, is_core_credit,
    // core_id, core_details) that would misclassify or misprocess the new item.
    const adjustedPrice = Math.round(price * (1 + (Number(form.pricing_allowance_rate)||0)/100) * 100)/100;
    lines[pickingIdx] = { ...normalizePart(lines[pickingIdx] || {}, part, adjustedPrice), pricing_allowance_embedded: true, allowance_base_price: price }; 
    const totals = recalc(lines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: lines, ...totals });
  };

  const selectKit = (kit, mode) => {
    const override = customer?.parts_markup_override;
    const useOverride = override !== null && override !== undefined && override !== "";
    const lines = [...form.line_items];
    const kitLabor = (kit.labor_items || []).map(l => ({ name: l.name || "", description: l.description || "", price: Number(l.price) || 0 }));

    if (mode === "whole") {
      const partsCost = (kit.components || []).reduce((s, c) => s + (Number(c.unit_cost) || 0) * (Number(c.quantity) || 1), 0);
      const hasCostOv = kit.kit_cost_override !== null && kit.kit_cost_override !== undefined && !isNaN(Number(kit.kit_cost_override));
      const hasPriceOv = kit.kit_price_override !== null && kit.kit_price_override !== undefined && !isNaN(Number(kit.kit_price_override));
      const partsPrice = (kit.components || []).reduce((s, c) => s + (Number(c.unit_price) || 0) * (Number(c.quantity) || 1), 0);
      const laborPrice = kitLabor.reduce((s, l) => s + (Number(l.price) || 0), 0);
      const kitCost = hasCostOv ? Number(kit.kit_cost_override) : partsCost;
      const kitPrice = hasPriceOv ? Number(kit.kit_price_override) : (partsPrice + laborPrice);
      const idx = (pickingIdx === null || pickingIdx === undefined || pickingIdx >= lines.length) ? lines.length : pickingIdx;
      // normalizeKit clears core flags/references from the previous line so
      // replacing a core credit with a kit does not leave is_core_credit/core_id.
      const prev = idx === lines.length ? {} : (lines[idx] || {});
      const kitLine = normalizeKit(prev, kit, kitCost, kitPrice);
      const newLines = idx === lines.length ? [...lines, kitLine] : [...lines.slice(0, idx), kitLine, ...lines.slice(idx + 1)];
      const totals = recalc(newLines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
      setForm({ ...form, line_items: newLines, ...totals });
      toast.success(`Added kit "${kit.name}" as a single item`);
      return;
    }

    const expanded = (kit.components || []).map(c => {
      const qty = Number(c.quantity) || 1;
      const price = useOverride ? (Number(c.unit_cost) || 0) * (1 + Number(override) / 100) : (Number(c.unit_price) || 0);
      return {
        part_id: c.part_id || "",
        part_number: c.part_number || "",
        item_name: c.name || "",
        quantity: qty,
        unit_cost: Number(c.unit_cost) || 0,
        unit_price: price,
        total: qty * price,
      };
    });
    const newLines = [
      ...lines.slice(0, pickingIdx),
      ...expanded,
      ...lines.slice(pickingIdx + 1),
    ];
    const newLabor = [...(form.labor_items || []), ...kitLabor];
    const totals = recalc(newLines, newLabor, form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: newLines, labor_items: newLabor, ...totals });
    toast.success(`Added kit "${kit.name}" — ${expanded.length} part${expanded.length === 1 ? "" : "s"}${kitLabor.length > 0 ? ` + ${kitLabor.length} labor` : ""}`);
  };

  const selectCore = (core, mode) => {
    const lines = [...form.line_items];
    const idx = (pickingIdx === null || pickingIdx === undefined || pickingIdx >= lines.length) ? lines.length : pickingIdx;
    const prev = idx === lines.length ? {} : (lines[idx] || {});
    // normalizeCoreSale / normalizeCoreCredit clear kit flags/references from
    // the previous line so replacing a kit with a core does not leave
    // is_kit/kit_id/kit_components on the new core line.
    let line;
    if (mode === "credit") {
      line = normalizeCoreCredit(prev, core);
      const credit = Number(core.core_credit) || 0;
      toast.success(`Added core credit for "${core.name}" (−$${credit.toFixed(2)})`);
    } else {
      line = normalizeCoreSale(prev, core);
      const price = Number(core.sell_price) || 0;
      toast.success(`Added core "${core.name}" for sale ($${price.toFixed(2)})`);
    }
    if (idx === lines.length) lines.push(line); else lines[idx] = line;
    const totals = recalc(lines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: lines, ...totals });
  };

  const addLine = () => setForm(f => ({ ...f, line_items: [...f.line_items, { ...emptyPart }] }));

  const addMultipleParts = (partsToAdd) => {
    const override = customer?.parts_markup_override;
    const useOverride = override !== null && override !== undefined && override !== "";
    const newLines = partsToAdd.map(part => {
      const price = useOverride ? (Number(part.unit_cost) || 0) * (1 + Number(override) / 100) : (Number(part.sell_price) || 0);
      return {
        part_id: part.id, part_number: part.part_number, item_name: part.name,
        quantity: 1, unit_cost: part.unit_cost || 0, shipping_cost: Number(part.shipping_cost) || 0,
        unit_price: Math.round(price*(1+(Number(form.pricing_allowance_rate)||0)/100)*100)/100, total: Math.round(price*(1+(Number(form.pricing_allowance_rate)||0)/100)*100)/100,
        pricing_allowance_embedded: true, allowance_base_price: price,
      };
    });
    const allLines = [...form.line_items, ...newLines];
    const totals = recalc(allLines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: allLines, ...totals });
    toast.success(`Added ${partsToAdd.length} part${partsToAdd.length === 1 ? "" : "s"}`);
  };

  const handleCoreCredit = (coreDetails) => {
    const credit = Number(coreDetails.core_credit) || 0;
    const lines = [...form.line_items, {
      part_id: "",
      part_number: coreDetails.core_number || "CORE-CREDIT",
      item_name: `Core Credit: ${coreDetails.name}`,
      quantity: 1,
      unit_cost: Number(coreDetails.unit_cost) || 0,
      unit_price: -credit,
      total: -credit,
      is_core_credit: true,
      core_details: { ...coreDetails },
    }];
    const totals = recalc(lines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: lines, ...totals });
    toast.success("Core credit added — core will be added to inventory when invoice is complete");
  };
  const removeLine = (idx) => {
    const lines = form.line_items.filter((_, i) => i !== idx);
    const totals = recalc(lines, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, line_items: lines, ...totals });
  };

  const selectLaborFromCatalog = (item) => {
    const items = [...(form.labor_items || [])];
    items[laborPickingIdx] = { name: item.name, description: item.description || "", price: item.price || 0 };
    const totals = recalc(form.line_items, items, form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, labor_items: items, ...totals });
  };

  const selectMachiningFromCatalog = (item) => {
    const items = [...(form.machining_items || [])];
    items[machiningPickingIdx] = {
      ...items[machiningPickingIdx],
      name: item.name,
      description: item.description || "",
      price: item.price || 0,
      cost_type: item.cost_type || "unspecified",
      vendor: item.cost_type === "outsourced" ? (item.default_vendor || items[machiningPickingIdx].vendor || "") : (items[machiningPickingIdx].vendor || ""),
    };
    const totals = recalc(form.line_items, form.labor_items || [], items, form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, machining_items: items, ...totals });
  };

  const addLabor = () => setForm(f => ({ ...f, labor_items: [...(f.labor_items || []), { ...emptyLabor }] }));
  const updateLabor = (idx, field, value) => {
    const items = [...(form.labor_items || [])];
    items[idx] = { ...items[idx], [field]: value };
    const totals = recalc(form.line_items, items, form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, labor_items: items, ...totals });
  };
  const removeLabor = (idx) => {
    const items = (form.labor_items || []).filter((_, i) => i !== idx);
    const totals = recalc(form.line_items, items, form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, labor_items: items, ...totals });
  };

  const addMachining = () => setForm(f => ({ ...f, machining_items: [...(f.machining_items || []), { ...emptyMachining }] }));
  const updateMachining = (idx, field, value) => {
    const items = [...(form.machining_items || [])];
    items[idx] = { ...items[idx], [field]: value };
    const totals = recalc(form.line_items, form.labor_items || [], items, form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, machining_items: items, ...totals });
  };
  const removeMachining = (idx) => {
    const items = (form.machining_items || []).filter((_, i) => i !== idx);
    const totals = recalc(form.line_items, form.labor_items || [], items, form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, machining_items: items, ...totals });
  };

  // Kit-separate from the mobile editor: expands a kit into multiple line items
  // directly on the document (can't fit a single editor draft). The editor shows
  // a confirmation dialog before calling this — it is never silently committed.
  const commitKitSeparate = (kit) => {
    const override = customer?.parts_markup_override;
    const useOverride = override !== null && override !== undefined && override !== "";
    const expanded = (kit.components || []).map(c => {
      const qty = Number(c.quantity) || 1;
      const price = useOverride ? (Number(c.unit_cost) || 0) * (1 + Number(override) / 100) : (Number(c.unit_price) || 0);
      return { part_id: c.part_id || "", part_number: c.part_number || "", item_name: c.name || "", quantity: qty, unit_cost: Number(c.unit_cost) || 0, unit_price: price, total: qty * price };
    });
    const kitLabor = (kit.labor_items || []).map(l => ({ name: l.name || "", description: l.description || "", price: Number(l.price) || 0 }));
    setForm(f => {
      const newLines = [...(f.line_items || []), ...expanded];
      const newLabor = [...(f.labor_items || []), ...kitLabor];
      const totals = recalc(newLines, newLabor, f.machining_items || [], f.tax_rate, f.discount_type || "none", f.discount_value || 0, f.shipping_cost, f.addons || []);
      return { ...f, line_items: newLines, labor_items: newLabor, ...totals };
    });
    toast.success(`Added kit "${kit.name}" — ${expanded.length} part${expanded.length === 1 ? "" : "s"}${kitLabor.length > 0 ? ` + ${kitLabor.length} labor` : ""}`);
  };

  // Mobile: replace an entire item at once (single setForm, same recalc)
  const replaceLine = (idx, newItem) => {
    setForm(f => {
      const lines = [...f.line_items];
      lines[idx] = { ...newItem, total: (Number(newItem.quantity) || 0) * (Number(newItem.unit_price) || 0) };
      const totals = recalc(lines, f.labor_items || [], f.machining_items || [], f.tax_rate, f.discount_type || "none", f.discount_value || 0);
      return { ...f, line_items: lines, ...totals };
    });
  };
  const replaceLabor = (idx, newItem) => {
    setForm(f => {
      const items = [...(f.labor_items || [])];
      items[idx] = newItem;
      const totals = recalc(f.line_items, items, f.machining_items || [], f.tax_rate, f.discount_type || "none", f.discount_value || 0);
      return { ...f, labor_items: items, ...totals };
    });
  };
  const replaceMachining = (idx, newItem) => {
    setForm(f => {
      const items = [...(f.machining_items || [])];
      items[idx] = newItem;
      const totals = recalc(f.line_items, f.labor_items || [], items, f.tax_rate, f.discount_type || "none", f.discount_value || 0);
      return { ...f, machining_items: items, ...totals };
    });
  };

  const addAddon = (addonEntry) => {
    const addons = [...(form.addons || []), addonEntry];
    const totals = recalc(form.line_items, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0, form.shipping_cost, addons);
    setForm(f => ({ ...f, addons, ...totals }));
  };
  const toggleAddonPreselected = (uid, preselected) => {
    const addons = (form.addons || []).map(a => a.uid === uid ? { ...a, selection_state: preselected ? "preselected" : "optional" } : a);
    const totals = recalc(form.line_items, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0, form.shipping_cost, addons);
    setForm(f => ({ ...f, addons, ...totals }));
  };
  const removeAddon = (uid) => {
    const addons = (form.addons || []).filter(a => a.uid !== uid);
    const totals = recalc(form.line_items, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0, form.shipping_cost, addons);
    setForm(f => ({ ...f, addons, ...totals }));
  };
  const expandSelectedAddonLines = (addons) => {
    const selected = (addons || []).filter(a => a.selection_state === 'preselected' || a.selection_state === 'customer_selected');
    return {
      lineItems: selected.flatMap(a => (a.line_items || []).map(li => ({ part_id: li.part_id, part_number: li.part_number, item_name: `${a.name}: ${li.item_name}`, quantity: li.quantity, unit_cost: 0, unit_price: li.unit_price, total: li.total }))),
      laborItems: selected.flatMap(a => (a.labor_items || []).map(li => ({ name: `${a.name}: ${li.name}`, description: li.description || "", price: li.price }))),
      machiningItems: selected.flatMap(a => (a.machining_items || []).map(mi => ({ name: `${a.name}: ${mi.name}`, description: mi.description || "", price: mi.price }))),
    };
  };

  const updateTaxRate = (rate) => {
    const totals = recalc(form.line_items, form.labor_items || [], form.machining_items || [], rate, form.discount_type || "none", form.discount_value || 0);
    setForm({ ...form, tax_rate: rate, ...totals });
  };

  const updateDiscount = (field, value) => {
    const updated = { ...form, [`discount_${field}`]: value };
    if (field === "type" && value === "none") updated.discount_value = 0;
    const totals = recalc(updated.line_items, updated.labor_items || [], updated.machining_items || [], updated.tax_rate, updated.discount_type || "none", updated.discount_value || 0);
    setForm({ ...updated, ...totals });
  };

  const updateShipping = (val) => {
    const shipping = Number(val) || 0;
    const totals = recalc(form.line_items, form.labor_items || [], form.machining_items || [], form.tax_rate, form.discount_type || "none", form.discount_value || 0, shipping);
    setForm(f => ({ ...f, shipping_cost: shipping, ...totals }));
  };

  const handleCannedJobSelect = async (cannedJob) => {
    setSelectedSpec(cannedJob);

    // Fetch current inventory prices at the moment the canned job is loaded
    const [allParts, allLaborItems, allMachiningItems] = await Promise.all([
      base44.entities.Part.list("-created_date", 500),
      base44.entities.LaborItem.list("-created_date", 200),
      base44.entities.MachiningItem.list("-created_date", 200),
    ]);

    const partsMap = Object.fromEntries(allParts.map(p => [p.id, p]));
    const laborMap = Object.fromEntries(allLaborItems.map(l => [l.id, l]));
    const machiningMap = Object.fromEntries(allMachiningItems.map(m => [m.id, m]));

    // Build line items with current sell prices from inventory (only actual canned items)
    const cannedLineItems = (cannedJob.line_items || []).map(item => {
         const inventoryPart = item.part_id ? partsMap[item.part_id] : null;
         const unitPrice = inventoryPart ? (Number(inventoryPart.sell_price) || 0) : 0;
         const unitCost = inventoryPart ? (Number(inventoryPart.unit_cost) || 0) : 0;
         const qty = Number(item.quantity) || 1;
         return {
           part_id: item.part_id || "",
           part_number: item.part_number || "",
           item_name: item.item_name || "",
           quantity: qty,
           unit_cost: unitCost,
           unit_price: unitPrice,
           total: qty * unitPrice,
         };
    });

    // Build labor items with current prices from labor catalog (only actual canned items)
    const cannedLaborItems = (cannedJob.labor_items || []).map(item => {
         let inventoryLabor = item.labor_item_id ? laborMap[item.labor_item_id] : null;
         if (!inventoryLabor && item.name) {
           inventoryLabor = allLaborItems.find(l => l.name && l.name.toLowerCase() === item.name.toLowerCase());
         }
         return {
           name: item.name || "",
           description: item.description || "",
           price: inventoryLabor ? (Number(inventoryLabor.price) || 0) : 0,
         };
    });
    // If the canned job has no labor items, keep a default assembly line so the job is billable
    if (cannedLaborItems.length === 0) {
      cannedLaborItems.push({ name: "Engine Assembly & Dyno", description: `${cannedJob.name} build`, price: 0 });
    }

    // Build machining items with current prices from machining catalog (only actual canned items)
    const cannedMachiningItems = (cannedJob.machining_items || []).map(item => {
         let inventoryMachining = item.machining_item_id ? machiningMap[item.machining_item_id] : null;
         if (!inventoryMachining && item.name) {
           inventoryMachining = allMachiningItems.find(m => m.name && m.name.toLowerCase() === item.name.toLowerCase());
         }
         return {
           name: item.name || "",
           description: item.description || "",
           price: inventoryMachining ? (Number(inventoryMachining.price) || 0) : 0,
           cost_type: inventoryMachining ? (inventoryMachining.cost_type || "unspecified") : "unspecified",
           vendor: inventoryMachining && inventoryMachining.cost_type === "outsourced" ? (inventoryMachining.default_vendor || "") : "",
         };
    });

    const updatedNotes = (form.notes ? form.notes + "\n\n" : "") +
      `Canned Job: ${cannedJob.name}\n` +
      (cannedJob.description ? `Description: ${cannedJob.description}` : "");

    // Snapshot the canned job version so later package updates do not silently change this estimate
    const cannedJobSnapshot = JSON.stringify({
      id: cannedJob.id,
      name: cannedJob.name,
      version: cannedJob.version || 1,
      version_group_id: cannedJob.version_group_id || "",
      line_items: cannedJob.line_items || [],
      labor_items: cannedJob.labor_items || [],
      machining_items: cannedJob.machining_items || [],
    });

    // Append canned items to existing items instead of replacing them.
    // Drop a lone empty placeholder part row so we don't leave a blank line above the canned items.
    const existingLineItems = (form.line_items || []).filter(l => l.item_name || l.part_number || l.part_id);
    const mergedLineItems = [...existingLineItems, ...cannedLineItems];
    const mergedLaborItems = [...(form.labor_items || []), ...cannedLaborItems];
    const mergedMachiningItems = [...(form.machining_items || []), ...cannedMachiningItems];

    const totals = recalc(mergedLineItems, mergedLaborItems, mergedMachiningItems, form.tax_rate, form.discount_type || "none", form.discount_value || 0);
    setForm(f => ({
      ...f,
      line_items: mergedLineItems,
      labor_items: mergedLaborItems,
      machining_items: mergedMachiningItems,
      notes: updatedNotes,
      canned_job_id: cannedJob.id,
      canned_job_version: cannedJob.version || 1,
      canned_job_snapshot: cannedJobSnapshot,
      ...totals,
    }));
    toast.success(`Canned job added (v${cannedJob.version || 1}) with current inventory prices`);
  };

  const totalDeposit = (form.payments || []).reduce((s, p) => s + (p.amount || 0), 0);
  const depositMet = !form.deposit_required || totalDeposit >= Number(form.deposit_amount || 0);

  // Redeem account credits against this estimate at approval time.
  // Credits are only deducted from the customer's balance once the estimate is approved,
  // so multiple estimates can soft-hold the same credits and the first approval claims them.
  // Returns the actual amount redeemed (capped to the real available balance).
  const redeemCreditsOnApproval = async (estimateId, customerId, estimateNumber, requestedApplied) => {
    const applied = Number(requestedApplied) || 0;
    const freshCredits = await base44.entities.AccountCredit.filter({ customer_id: customerId });
    const existing = (freshCredits || []).find(c => c.linked_estimate_id === estimateId && c.type === "redemption");
    if (applied <= 0) {
      if (existing) await base44.entities.AccountCredit.delete(existing.id);
      return 0;
    }
    const realBalance = (freshCredits || []).reduce((s, c) => s + (Number(c.amount) || 0), 0)
      - (existing ? Number(existing.amount) || 0 : 0);
    const actualApplied = Math.min(applied, Math.max(0, realBalance));
    if (actualApplied < applied) {
      toast.warning(`Only $${actualApplied.toFixed(2)} in credits available — applied credits reduced (another approved estimate may have claimed them).`);
    }
    if (actualApplied > 0) {
      const redemptionData = {
        customer_id: customerId,
        amount: -actualApplied,
        type: "redemption",
        subtype: "Estimate Credit Application",
        description: `Credits applied to estimate ${estimateNumber}`,
        date: new Date().toISOString().split("T")[0],
        linked_estimate_id: estimateId,
        status: "active",
      };
      if (existing) {
        await base44.entities.AccountCredit.update(existing.id, redemptionData);
      } else {
        await base44.entities.AccountCredit.create(redemptionData);
      }
    } else if (existing) {
      await base44.entities.AccountCredit.delete(existing.id);
    }
    return actualApplied;
  };

  const handleRecordPayment = async (payment) => {
    const updatedPayments = [...(form.payments || []), payment];
    const newTotalDeposit = updatedPayments.reduce((s, p) => s + (p.amount || 0), 0);
    const newDepositPaid = newTotalDeposit >= Number(form.deposit_amount || 0);

    // Redeem credits at approval — recording a payment approves the estimate
    let actualApplied = Number(form.applied_credits) || 0;
    if (id) {
      actualApplied = await redeemCreditsOnApproval(id, form.customer_id, form.estimate_number, form.applied_credits);
    }
    // Always convert to invoice — payment goes on the invoice, not the estimate
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;
    const invoice = await base44.entities.Invoice.create({
      invoice_number: invoiceNumber,
      estimate_id: id,
      customer_id: form.customer_id,
      customer_engine_id: form.customer_engine_id || "",
      build_id: form.build_id || "",
      status: newTotalDeposit >= (form.total || 0) ? "paid" : "partial",
      issue_date: new Date().toISOString().split("T")[0],
      line_items: [...form.line_items, ...expandSelectedAddonLines(form.addons).lineItems],
      labor_items: [...(form.labor_items || []), ...expandSelectedAddonLines(form.addons).laborItems],
      machining_items: [...(form.machining_items || []), ...expandSelectedAddonLines(form.addons).machiningItems],
      subtotal: form.subtotal,
      pricing_allowance_rate: Number(form.pricing_allowance_rate)||0,
      pricing_allowance_amount: Number(form.pricing_allowance_amount)||0,
      tax_rate: form.tax_rate,
      tax_amount: form.tax_amount,
      total: form.total,
      discount_type: form.discount_type || "none",
      discount_value: form.discount_value || 0,
      discount_amount: form.discount_amount || 0,
      shipping_cost: Number(form.shipping_cost) || 0,
      applied_credits: Number(actualApplied) || 0,
      amount_paid: newTotalDeposit,
      balance_due: Math.max(0, (form.total || 0) - (Number(actualApplied) || 0) - newTotalDeposit),
      public_access_token: Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15),
      contains_illegal_parts: form.contains_illegal_parts || false,
      notes: form.notes || "",
      payments: updatedPayments,
    });
    await base44.entities.Estimate.update(id, {
      invoice_id: invoice.id,
      status: "approved",
      deposit_paid: newDepositPaid,
      payments: [],
      amount_paid: 0,
    });
    setForm(f => ({ ...f, invoice_id: invoice.id, status: "approved", deposit_paid: newDepositPaid, payments: [], amount_paid: 0 }));
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["estimates"] });

    // For engine builds with deposit met: also create the build
    if (form.is_engine_build && newDepositPaid && !form.build_id) {
      try {
        const cust = customers.find(c => c.id === form.customer_id);
        let prevBuildData = {};
        let buildCreated = false;
        
        if (form.customer_engine_id) {
          const engineRec = await base44.entities.CustomerEngine.filter({ id: form.customer_engine_id });
          const eng = engineRec[0];
          if (eng) {
             const prevBuilds = await base44.entities.EngineBuild.filter({ engine_serial_number: eng.engine_serial_number });
             const lastBuild = prevBuilds.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime())[0];
             if (lastBuild) {
               prevBuildData = {
                 max_rpm: lastBuild.max_rpm,
                 oil_recommendation: lastBuild.oil_recommendation,
                 oil_change_interval: lastBuild.oil_change_interval,
                 spark_plug_recommendation: lastBuild.spark_plug_recommendation,
                 refresh_interval: lastBuild.refresh_interval,
                 application: lastBuild.application,
                 transmission_type: lastBuild.transmission_type,
                 spec_sheet_id: lastBuild.spec_sheet_id,
               };
             }
             const allBuilds = await base44.entities.EngineBuild.list("queue_position", 500);
             const queuedBuilds = allBuilds.filter(b => ["queued", "in_progress", "assembly", "testing"].includes(b.status));
             const maxPos = queuedBuilds.length > 0 ? Math.max(...queuedBuilds.map(b => b.queue_position || 0)) : 0;

             const build = await base44.entities.EngineBuild.create({
               engine_serial_number: eng.engine_serial_number,
               eed_id: eng.eed_id,
               customer_engine_id: eng.id,
               platform_id: eng.platform_id,
               build_number: form.estimate_number,
               customer_id: form.customer_id,
               customer_name: cust ? `${cust.first_name} ${cust.last_name}` : "",
               queue_position: maxPos + 1,
               status: "queued",
               work_tag: "none",
               assembly_notes: form.notes || "",
               ...prevBuildData,
             });
             try {
              await base44.entities.CustomerEngine.update(eng.id, { check_in_status: "in_build" });
              qc.invalidateQueries({ queryKey: ["checked-in-engines"] });
             } catch (e) { console.warn("Failed to update engine check-in status:", e); }
             await base44.entities.Estimate.update(id, { build_id: build.id, customer_engine_id: eng.id });
             setForm(f => ({ ...f, build_id: build.id, customer_engine_id: eng.id }));
             try {
               await base44.functions.invoke("linkReservationsToBuild", { estimate_id: id, build_id: build.id });
             } catch (e) { console.warn("Failed to link reservations to build:", e); }
             qc.invalidateQueries({ queryKey: ["builds"] });
             toast.success("Deposit received — engine build created and queued!");
             buildCreated = true;
            }
            }

            if (!buildCreated) {
            // Fallback: no engine selected
            const allBuilds = await base44.entities.EngineBuild.list("queue_position", 500);
            const queuedBuilds = allBuilds.filter(b => ["queued", "in_progress", "assembly", "testing"].includes(b.status));
            const maxPos = queuedBuilds.length > 0 ? Math.max(...queuedBuilds.map(b => b.queue_position || 0)) : 0;

            const build = await base44.entities.EngineBuild.create({
            engine_serial_number: `ESN-${Date.now().toString().slice(-6)}`,
            eed_id: `EED-${Date.now().toString().slice(-6)}`,
            build_number: form.estimate_number,
            platform_id: form.customer_engine_id ? selectedEngine?.platform_id : "",
            customer_id: form.customer_id,
            customer_name: cust ? `${cust.first_name} ${cust.last_name}` : "",
            queue_position: maxPos + 1,
            status: "queued",
            work_tag: "none",
            assembly_notes: form.notes || "",
            });
            await base44.entities.Estimate.update(id, { build_id: build.id, ...(form.customer_engine_id ? { customer_engine_id: form.customer_engine_id } : {}) });
            setForm(f => ({ ...f, build_id: build.id }));
            try {
              await base44.functions.invoke("linkReservationsToBuild", { estimate_id: id, build_id: build.id });
            } catch (e) { console.warn("Failed to link reservations to build:", e); }
            qc.invalidateQueries({ queryKey: ["builds"] });
            toast.success("Deposit received — engine build created and queued!");
            }
            } catch (e) {
         console.error("Failed to auto-create build on payment:", e);
         toast.error("Invoice created but failed to create build");
        }
        }
        toast.success("Payment recorded — invoice created!");
        bypass(); navigate(prefillJobId ? `/JobCard?id=${prefillJobId}&tab=billing&billing=invoice` : `/InvoiceDetail?id=${invoice.id}`);
        };

  const handleApprove = async () => {
    if (form.deposit_required && !depositMet) {
      toast.error("Deposit must be received before approving this estimate");
      return;
    }
    // Redeem credits at approval — first approved estimate claims the available balance
    let actualApplied = Number(form.applied_credits) || 0;
    if (id) {
      actualApplied = await redeemCreditsOnApproval(id, form.customer_id, form.estimate_number, form.applied_credits);
    }
    const updated = { ...form, status: "approved", applied_credits: actualApplied };
    setForm(updated);
    await saveMutation.mutateAsync(updated);

    if (form.is_engine_build && !prefillMachiningJob) {
      // Auto-create engine build + invoice, prefilling from previous build for this engine
      setConvertingToBuild(true);
      const cust = customers.find(c => c.id === form.customer_id);

      // 1) Gather previous-build data (safe to fail — wrapped in try/catch)
      let prevBuildData = {};
      let eng = null;
      if (form.customer_engine_id) {
        try {
          const engineRec = await base44.entities.CustomerEngine.filter({ id: form.customer_engine_id });
          eng = engineRec?.[0] || null;
          if (eng) {
            const prevBuilds = await base44.entities.EngineBuild.filter({ engine_serial_number: eng.engine_serial_number });
            const lastBuild = prevBuilds.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime())[0];
            if (lastBuild) {
              prevBuildData = {
                max_rpm: lastBuild.max_rpm,
                oil_recommendation: lastBuild.oil_recommendation,
                oil_change_interval: lastBuild.oil_change_interval,
                spark_plug_recommendation: lastBuild.spark_plug_recommendation,
                refresh_interval: lastBuild.refresh_interval,
                application: lastBuild.application,
                transmission_type: lastBuild.transmission_type,
                spec_sheet_id: lastBuild.spec_sheet_id,
              };
              if (lastBuild.spec_sheet_id) {
                try {
                  const specs = await base44.entities.SpecSheet.filter({ id: lastBuild.spec_sheet_id });
                  if (specs?.[0]?.spec_type) {
                    await base44.entities.CustomerEngine.update(eng.id, { current_stage: specs[0].spec_type });
                  }
                } catch (e) {
                  console.warn("Failed to update stage from build spec sheet:", e);
                }
              }
            }
          }
        } catch (e) {
          console.error("Error prefilling from previous build", e);
        }
      }

      // 2) Create the engine build (NOT inside the try/catch above)
      let buildData;
      if (eng) {
        buildData = {
          engine_serial_number: eng.engine_serial_number,
          eed_id: eng.eed_id,
          customer_engine_id: eng.id,
          platform_id: eng.platform_id,
          build_number: form.estimate_number,
          customer_id: form.customer_id,
          customer_name: cust ? `${cust.first_name} ${cust.last_name}` : "",
          status: "queued",
          work_tag: "none",
          assembly_notes: form.notes || "",
          ...prevBuildData,
        };
      } else {
        buildData = {
          engine_serial_number: `ESN-${Date.now().toString().slice(-6)}`,
          eed_id: `EED-${Date.now().toString().slice(-6)}`,
          build_number: form.estimate_number,
          platform_id: form.customer_engine_id ? selectedEngine?.platform_id : "",
          customer_id: form.customer_id,
          customer_name: cust ? `${cust.first_name} ${cust.last_name}` : "",
          status: "queued",
          work_tag: "none",
          assembly_notes: form.notes || "",
        };
      }

      try {
        const build = await base44.entities.EngineBuild.create(buildData);
        if (eng) {
          try {
            await base44.entities.CustomerEngine.update(eng.id, { check_in_status: "in_build" });
            qc.invalidateQueries({ queryKey: ["checked-in-engines"] });
          } catch (e) { console.warn("Failed to update engine check-in status:", e); }
        }
        // 3) Create the invoice simultaneously — errors surface to the user now
        const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;
        const invoice = await base44.entities.Invoice.create({
          invoice_number: invoiceNumber,
          estimate_id: id,
          customer_id: form.customer_id,
          customer_engine_id: form.customer_engine_id || "",
          build_id: build.id,
          status: "sent",
          issue_date: new Date().toISOString().split("T")[0],
          line_items: [...form.line_items, ...expandSelectedAddonLines(form.addons).lineItems],
          labor_items: [...(form.labor_items || []), ...expandSelectedAddonLines(form.addons).laborItems],
          machining_items: [...(form.machining_items || []), ...expandSelectedAddonLines(form.addons).machiningItems],
          subtotal: form.subtotal,
          pricing_allowance_rate: Number(form.pricing_allowance_rate)||0,
          pricing_allowance_amount: Number(form.pricing_allowance_amount)||0,
          tax_rate: form.tax_rate,
          tax_amount: form.tax_amount,
          total: form.total,
          discount_type: form.discount_type || "none",
          discount_value: form.discount_value || 0,
          discount_amount: form.discount_amount || 0,
          shipping_cost: Number(form.shipping_cost) || 0,
          applied_credits: Number(actualApplied) || 0,
          amount_paid: totalDeposit > 0 ? totalDeposit : 0,
          balance_due: Math.max(0, (form.total || 0) - (Number(actualApplied) || 0) - totalDeposit),
          contains_illegal_parts: form.contains_illegal_parts || false,
          notes: form.notes || "",
          payments: form.payments || [],
        });
        await base44.entities.EngineBuild.update(build.id, { invoice_number: invoice.invoice_number });
        await base44.entities.Estimate.update(id, { build_id: build.id, invoice_id: invoice.id, ...(form.customer_engine_id ? { customer_engine_id: form.customer_engine_id } : {}) });
        // Link this estimate's part reservations to the new build
        try {
          await base44.functions.invoke("linkReservationsToBuild", { estimate_id: id, build_id: build.id });
        } catch (e) { console.warn("Failed to link reservations to build:", e); }
        // Link the legal document (if any) to the new invoice and engine
        if (form.contains_illegal_parts) {
          try {
            const docs = await base44.entities.LegalDocument.filter({ estimate_id: id, document_type: "illegal_parts" });
            const activeDoc = (docs || []).find(d => d.status !== "void");
            if (activeDoc) {
              await base44.entities.LegalDocument.update(activeDoc.id, {
                invoice_id: invoice.id,
                customer_engine_id: form.customer_engine_id || activeDoc.customer_engine_id || null,
                build_id: build.id,
              });
            }
          } catch (e) { console.warn("Failed to link legal doc to invoice:", e); }
        }
        setForm(f => ({ ...f, build_id: build.id, invoice_id: invoice.id }));
        qc.invalidateQueries({ queryKey: ["builds"] });
        qc.invalidateQueries({ queryKey: ["invoices"] });
        // Create/activate the unified Job for this estimate
        try {
          await base44.functions.invoke("ensureJobForEstimate", { estimate_id: id, activate: true });
          qc.invalidateQueries({ queryKey: ["jobs"] });
        } catch (e) { console.warn("Failed to create/activate job:", e); }
        setConvertingToBuild(false);
        toast.success("Estimate approved — engine build & invoice created!");
        bypass(); navigate(prefillJobId ? `/JobCard?id=${prefillJobId}&tab=work&work=workflow` : `/BuildDetail?id=${build.id}`);
      } catch (e) {
        console.error("Failed to create build/invoice on approval:", e);
        setConvertingToBuild(false);
        toast.error(`Failed to create build/invoice: ${e.message || e}`);
      }
      return;
    } else {
      // Auto-create invoice
      const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;
      const invoice = await base44.entities.Invoice.create({
        invoice_number: invoiceNumber,
        estimate_id: id,
        customer_id: form.customer_id,
        customer_engine_id: form.customer_engine_id || "",
        status: "sent",
        issue_date: new Date().toISOString().split("T")[0],
        line_items: [...form.line_items, ...expandSelectedAddonLines(form.addons).lineItems],
        labor_items: [...(form.labor_items || []), ...expandSelectedAddonLines(form.addons).laborItems],
        machining_items: [...(form.machining_items || []), ...expandSelectedAddonLines(form.addons).machiningItems],
        subtotal: form.subtotal,
        pricing_allowance_rate: Number(form.pricing_allowance_rate)||0,
        pricing_allowance_amount: Number(form.pricing_allowance_amount)||0,
        tax_rate: form.tax_rate,
        tax_amount: form.tax_amount,
        total: form.total,
        discount_type: form.discount_type || "none",
        discount_value: form.discount_value || 0,
        discount_amount: form.discount_amount || 0,
        shipping_cost: Number(form.shipping_cost) || 0,
        applied_credits: Number(actualApplied) || 0,
        amount_paid: totalDeposit > 0 ? totalDeposit : 0,
        balance_due: Math.max(0, (form.total || 0) - (Number(actualApplied) || 0) - totalDeposit),
        contains_illegal_parts: form.contains_illegal_parts || false,
        notes: form.notes || "",
        payments: form.payments || [],
      });
      await base44.entities.Estimate.update(id, { invoice_id: invoice.id });
      // Link the legal document (if any) to the new invoice and engine
      if (form.contains_illegal_parts) {
        try {
          const docs = await base44.entities.LegalDocument.filter({ estimate_id: id, document_type: "illegal_parts" });
          const activeDoc = (docs || []).find(d => d.status !== "void");
          if (activeDoc) {
            await base44.entities.LegalDocument.update(activeDoc.id, {
              invoice_id: invoice.id,
              customer_engine_id: form.customer_engine_id || activeDoc.customer_engine_id || null,
            });
          }
        } catch (e) { console.warn("Failed to link legal doc to invoice:", e); }
      }
      setForm(f => ({ ...f, invoice_id: invoice.id }));
      qc.invalidateQueries({ queryKey: ["invoices"] });
      // Create/activate the unified Job for this estimate
      try {
        await base44.functions.invoke("ensureJobForEstimate", { estimate_id: id, activate: true });
        qc.invalidateQueries({ queryKey: ["jobs"] });
      } catch (e) { console.warn("Failed to create/activate job:", e); }
      toast.success("Estimate approved — invoice created!");
      bypass(); navigate(prefillJobId ? `/JobCard?id=${prefillJobId}&tab=billing&billing=invoice` : `/InvoiceDetail?id=${invoice.id}`);
    }
  };

  const handleConvertToBuild = async () => {
    if (form.status !== "approved") {
      toast.error("Estimate must be approved first");
      return;
    }
    setConvertingToBuild(true);
    const customer = customers.find(c => c.id === form.customer_id);
    try {
      // Use the real registered engine data when available — avoid placeholder serials
      let eng = null;
      let prevBuildData = {};
      if (form.customer_engine_id) {
        try {
          const engineRec = await base44.entities.CustomerEngine.filter({ id: form.customer_engine_id });
          eng = engineRec?.[0] || null;
          if (eng) {
            const prevBuilds = await base44.entities.EngineBuild.filter({ engine_serial_number: eng.engine_serial_number });
            const lastBuild = prevBuilds.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime())[0];
            if (lastBuild) {
              prevBuildData = {
                max_rpm: lastBuild.max_rpm,
                oil_recommendation: lastBuild.oil_recommendation,
                oil_change_interval: lastBuild.oil_change_interval,
                spark_plug_recommendation: lastBuild.spark_plug_recommendation,
                refresh_interval: lastBuild.refresh_interval,
                application: lastBuild.application,
                transmission_type: lastBuild.transmission_type,
                spec_sheet_id: lastBuild.spec_sheet_id,
              };
            }
          }
        } catch (e) { console.warn("Failed to prefill from previous build:", e); }
      }

      const allBuilds = await base44.entities.EngineBuild.list("queue_position", 500);
      const queuedBuilds = allBuilds.filter(b => ["queued", "in_progress", "assembly", "testing"].includes(b.status));
      const maxPos = queuedBuilds.length > 0 ? Math.max(...queuedBuilds.map(b => b.queue_position || 0)) : 0;

      const buildData = eng ? {
        engine_serial_number: eng.engine_serial_number,
        eed_id: eng.eed_id,
        customer_engine_id: eng.id,
        platform_id: eng.platform_id,
        build_number: form.estimate_number,
        customer_id: form.customer_id,
        customer_name: customer ? `${customer.first_name} ${customer.last_name}` : "",
        queue_position: maxPos + 1,
        status: "queued",
        work_tag: "none",
        assembly_notes: form.notes || "",
        ...prevBuildData,
      } : {
        engine_serial_number: `ESN-${Date.now().toString().slice(-6)}`,
        eed_id: `EED-${Date.now().toString().slice(-6)}`,
        build_number: form.estimate_number,
        platform_id: form.customer_engine_id ? selectedEngine?.platform_id : "",
        customer_id: form.customer_id,
        customer_name: customer ? `${customer.first_name} ${customer.last_name}` : "",
        queue_position: maxPos + 1,
        status: "queued",
        work_tag: "none",
        assembly_notes: form.notes || "",
      };

      const build = await base44.entities.EngineBuild.create(buildData);
      if (eng) {
        try {
          await base44.entities.CustomerEngine.update(eng.id, { check_in_status: "in_build" });
          qc.invalidateQueries({ queryKey: ["checked-in-engines"] });
        } catch (e) { console.warn("Failed to update engine check-in status:", e); }
      }
      // Link estimate to build
      const updated = { ...form, build_id: build.id };
      setForm(updated);
      await base44.entities.Estimate.update(id, { build_id: build.id, ...(form.customer_engine_id ? { customer_engine_id: form.customer_engine_id } : {}) });
      // Link this estimate's part reservations to the new build
      try {
        await base44.functions.invoke("linkReservationsToBuild", { estimate_id: id, build_id: build.id });
      } catch (e) { console.warn("Failed to link reservations to build:", e); }
      // Reconcile the unified Job (activate now that a build exists)
      try {
        await base44.functions.invoke("ensureJobForEstimate", { estimate_id: id, activate: true });
        qc.invalidateQueries({ queryKey: ["jobs"] });
      } catch (e) { console.warn("Failed to reconcile job:", e); }
      qc.invalidateQueries({ queryKey: ["builds"] });
      toast.success("Engine build created! Redirecting...");
      bypass(); navigate(prefillJobId ? `/JobCard?id=${prefillJobId}&tab=work&work=workflow` : `/BuildDetail?id=${build.id}`);
    } catch {
      toast.error("Failed to create build");
    } finally {
      setConvertingToBuild(false);
    }
  };

  const sendEstimate = async () => {
    const customer = customers.find(c => c.id === form.customer_id);
    if (!customer?.email) { toast.error("Customer has no email address"); return; }
    setSending(true);

    // If this estimate is part of a stage comparison group, send the comparison
    // email with the comparison link instead of the single-estimate email.
    if (form.comparison_group_id && form.comparison_public_token) {
      try {
        const groupEstimates = (allEstimates || []).filter(e => e.comparison_group_id === form.comparison_group_id);
        const sortedGroup = groupEstimates.sort((a, b) => (a.comparison_sort_order || 0) - (b.comparison_sort_order || 0));
        const url = `${COMPARISON_VIEWER_BASE}/${form.comparison_public_token}`;
        const settings = settingsData?.[0] || {};
        const html = buildComparisonEmailHtml({ stages: sortedGroup, customer, settings, url });
        const res = await base44.functions.invoke("sendSmtpEmail", {
          to: customer.email,
          subject: comparisonEmailSubject(sortedGroup),
          html,
          usePOSmtp: false,
        });
        if (res?.data?.error) { toast.error("Failed to send email"); setSending(false); return; }
        qc.invalidateQueries({ queryKey: ["estimates"] });
        toast.success(`Comparison sent to ${customer.email}`);
      } catch (err) {
        toast.error("Failed to send comparison email");
        console.error(err);
      } finally {
        setSending(false);
      }
      return;
    }

    try {
      console.log(`[sendEstimate] Starting send for estimate ${form.estimate_number}`);
      await saveMutation.mutateAsync(form);
      
      // Generate public access token
      const publicAccessToken = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      console.log(`[sendEstimate] Generated public_access_token: ${publicAccessToken}`);
      
      // Payment sessions are now created on demand inside the portal after
      // approval. Do not create or store legacy checkout links when sending.
      await base44.entities.Estimate.update(id || "", {
        public_access_token: publicAccessToken,
        stripe_checkout_url: null,
        status: "sent"
      });

      // Sync snapshot to public app (non-blocking for testing)
      console.log(`[sendEstimate] Syncing estimate snapshot to public app...`);
      let snapshotError = null;
      try {
        const syncRes = await base44.functions.invoke("syncEstimateSnapshot", {
          estimateId: id,
          publicAccessToken,
        });

        if (syncRes?.data?.error) {
          snapshotError = syncRes.data.error;
          console.error("Snapshot sync failed full response:", syncRes.data);
          console.error(`[sendEstimate] Snapshot sync error details:`, {
            error: syncRes.data.error,
            details: syncRes.data.details,
            response_data: syncRes?.data,
            response_status: syncRes?.status,
          });
          toast.error(`Snapshot sync failed: ${snapshotError} - Continuing with email anyway...`);
        } else {
          console.log(`[sendEstimate] Snapshot sync successful`);
        }
      } catch (syncError) {
        console.error("Snapshot sync failed full response:", syncError.response?.data || syncError);
        console.error(`[sendEstimate] Snapshot sync caught error:`, {
          message: syncError.message,
          response_data: syncError.response?.data,
          response_status: syncError.response?.status,
          full_error: syncError,
        });
        snapshotError = syncError.message;
        toast.error(`Snapshot sync error: ${syncError.message} - Continuing with email anyway...`);
      }

      const viewUrl = `https://portal.eedpower.com/estimate/${publicAccessToken}`;
      console.log(`[sendEstimate] Public viewer URL: ${viewUrl}`);
      
      const settings = settingsData?.[0] || {};
      const subject = `Your Estimate is Ready — ${form.estimate_number}`;
      console.log(`[sendEstimate] Building email - To: ${customer.email}, Subject: ${subject}, ViewUrl: ${viewUrl}`);
      const depositText = form.deposit_required 
        ? `<p style="color: #e20404; font-weight: 600; margin: 0;">Deposit Required: $${Number(form.deposit_amount || 0).toFixed(2)}</p>`
        : '';
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background: #f8f9fa; }
              .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
              .header { background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%); padding: 40px 32px; text-align: center; border-bottom: 4px solid #e20404; }
              .logo { height: 40px; margin-bottom: 20px; display: inline-block; }
              .header-text { color: #ffffff; margin: 0; }
              .header-title { font-size: 32px; font-weight: 700; margin: 12px 0 4px 0; color: #ffffff; }
              .header-subtitle { font-size: 14px; color: #e20404; font-weight: 600; letter-spacing: 1px; margin: 0; }
              .content { padding: 40px 32px; }
              .greeting { font-size: 18px; font-weight: 600; color: #1a1a1a; margin: 0 0 16px 0; }
              .description { font-size: 15px; color: #4a5568; line-height: 1.6; margin: 0 0 24px 0; }
              .amount-box { background: #f8f9fa; border-left: 4px solid #e20404; padding: 20px; margin: 32px 0; border-radius: 4px; }
              .amount-label { font-size: 12px; color: #718096; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 6px 0; }
              .amount-value { font-size: 32px; color: #1a1a1a; font-weight: 700; margin: 0; }
              .deposit-info { color: #e20404; font-weight: 600; margin-top: 12px; font-size: 14px; }
              .cta-button { display: inline-block; background: #e20404; color: #ffffff; text-decoration: none; padding: 16px 48px; border-radius: 6px; font-weight: 600; font-size: 16px; margin: 32px 0; transition: background 0.2s; }
              .cta-button:hover { background: #c00303; }
              .cta-wrapper { text-align: center; }
              .footer { background: #f8f9fa; padding: 32px; border-top: 1px solid #e2e8f0; text-align: center; color: #718096; font-size: 13px; line-height: 1.6; }
              .company-info { color: #1a1a1a; font-weight: 600; margin-bottom: 12px; }
              .divider { border-top: 1px solid #e2e8f0; margin: 24px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <img src="${resolveCompanyLogo(settings,'dark')}" alt="${settings.company_name}" class="logo" />
                <h1 class="header-title">Estimate Ready</h1>
                <p class="header-subtitle">${form.estimate_number}</p>
              </div>
              
              <div class="content">
                <p class="greeting">Hi ${customer.first_name},</p>
                <p class="description">Thank you for choosing us. We've prepared a detailed estimate for your project. Please review it and let us know if you have any questions.</p>
                
                <div class="amount-box">
                  <p class="amount-label">Total Estimate</p>
                  <p class="amount-value">$${Number(form.total || 0).toFixed(2)}</p>
                  ${depositText}
                </div>
                
                <p class="description">This estimate is valid for 30 days. Once approved, we'll begin work on your project right away.</p>
                
                <div class="cta-wrapper">
                  <a href="${viewUrl}" class="cta-button">Review Estimate & Approve</a>
                </div>
                
                <p style="font-size: 13px; color: #718096; text-align: center; margin: 24px 0 0 0;">Can't click? Copy and paste this link: <br/><span style="color: #4a5568; word-break: break-all;">${viewUrl}</span></p>
              </div>
              
              <div class="footer">
                <p class="company-info">${settings.company_name || "Elite Engine Development"}</p>
                ${settings.company_phone ? `<p>${settings.company_phone}</p>` : ''}
                ${settings.company_email ? `<p>${settings.company_email}</p>` : ''}
                <div class="divider"></div>
                <p>${settings.email_signature || "Thank you for your business!"}</p>
              </div>
            </div>
          </body>
        </html>
      `;
      
      console.log(`[sendEstimate] Sending SMTP email to ${customer.email}...`);
      const result = await base44.functions.invoke("sendSmtpEmail", { to: customer.email, subject, html, usePOSmtp: false });
      if (result?.data?.error) { 
        console.error(`[sendEstimate] SMTP send failed:`, result.data.error);
        toast.error("Failed to send email"); 
        setSending(false); 
        return; 
      }
      console.log(`[sendEstimate] Email sent successfully to ${customer.email}`);
      
      qc.invalidateQueries({ queryKey: ["estimates"] });
      setForm(f => ({ ...f, status: "sent", public_access_token: publicAccessToken, stripe_checkout_url: null }));
      toast.success(`Estimate sent to ${customer.email}`);
    } catch (err) {
      toast.error("Failed to send estimate");
      console.error(err);
    } finally {
      setSending(false);
    }
  };

  const sendEstimateByText = async () => {
    const customer = customers.find(c => c.id === form.customer_id);
    if (!customer?.phone) { toast.error("Customer has no phone number"); return; }
    if (!id) { toast.error("Save the estimate first"); return; }
    setSending(true);
    try {
      let publicAccessToken = form.public_access_token;
      if (!publicAccessToken) {
        publicAccessToken = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      }
      // No checkout session is generated until the customer chooses to pay.
      const status = form.status === "draft" ? "sent" : form.status;
      await base44.entities.Estimate.update(id, {
        public_access_token: publicAccessToken,
        stripe_checkout_url: null,
        status,
      });
      setForm(f => ({ ...f, public_access_token: publicAccessToken, stripe_checkout_url: null, status }));
      try {
        await base44.functions.invoke("syncEstimateSnapshot", { estimateId: id, publicAccessToken });
      } catch { /* link still usable */ }
      const viewUrl = `https://portal.eedpower.com/estimate/${publicAccessToken}`;
      const body = `Hi ${customer.first_name}, your estimate ${form.estimate_number} from Elite Engine Development is ready. Total: $${Number(form.total || 0).toFixed(2)}. Review & approve here: ${viewUrl}`;
      if (openSmsDraft(customer.phone, body)) {
        toast.success("Opening text message with estimate link…");
      } else {
        toast.error("Could not open messages — check the customer phone number");
      }
    } catch (e) {
      toast.error("Failed to prepare text: " + (e?.message || "error"));
    } finally {
      setSending(false);
    }
  };

  const { triggerNotify, notifyDialog } = useCustomerNotification();

  // Prepare a unified email + SMS notification for this estimate.
  // Ensures a public access token exists so the secure link works, then
  // triggers the notification via the shared hook (respects per-event preference).
  const handleNotifyCustomer = async () => {
    if (!form.customer_id) { toast.error("Select a customer first"); return; }
    if (!id) { toast.error("Save the estimate first"); return; }
    const customer = customers.find(c => c.id === form.customer_id);
    if (!customer) { toast.error("Customer not found"); return; }

    let publicAccessToken = form.public_access_token;
    if (!publicAccessToken) {
      publicAccessToken = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      try {
        await base44.entities.Estimate.update(id, { public_access_token: publicAccessToken });
        setForm(f => ({ ...f, public_access_token: publicAccessToken }));
      } catch {
        toast.error("Failed to generate secure link");
        return;
      }
    }

    // Sync the snapshot so the public viewer is up to date
    try {
      await base44.functions.invoke("syncEstimateSnapshot", { estimateId: id, publicAccessToken });
    } catch { /* link still usable */ }

    const viewUrl = `https://portal.eedpower.com/estimate/${publicAccessToken}`;

    await triggerNotify({
      eventType: "estimate_ready",
      customerId: customer.id,
      entityId: id,
      entityLabel: form.estimate_number,
      prepare: ({ customer: cust, settings }) => {
        const total = Number(form.total || 0).toFixed(2);
        const firstName = cust?.first_name || "there";
        const companyName = settings?.company_name || "Elite Engine Development";
        return {
          subject: `${companyName} — Estimate ${form.estimate_number} Ready`,
          emailBody: `<p>Hi ${firstName},</p><p>Your estimate <strong>${form.estimate_number}</strong> from ${companyName} is ready for review.</p><p><strong>Total: $${total}</strong></p><p>You can review and approve it online:</p><p><a href="${viewUrl}" style="display:inline-block;background:#e20404;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;">Review & Approve Estimate</a></p><p style="font-size:12px;color:#888;">Or copy this link: ${viewUrl}</p>`,
          smsBody: `Hi ${firstName}, your estimate ${form.estimate_number} from ${companyName} is ready. Total: $${total}. Review & approve here: ${viewUrl}`,
          linkUrl: viewUrl,
        };
      },
      onSent: () => {
        // Mark as sent if still draft
        if (form.status === "draft") {
          base44.entities.Estimate.update(id, { status: "sent" }).then(() => {
            setForm(f => ({ ...f, status: "sent" }));
            qc.invalidateQueries({ queryKey: ["estimate", id] });
          }).catch(() => {});
        }
      },
    });
  };

  const customer = customers.find(c => c.id === form.customer_id);
  const selectedEngine = customerEngines.find(e => e.id === form.customer_engine_id);
  const selectedEnginePlatform = platforms.find(p => p.id === selectedEngine?.platform_id);
  const STAGE_LABELS_EST = { stock: "Stock", stage_1: "Stage 1", stage_2: "Stage 2", stage_3: "Stage 3", contract: "Contract", custom: "Custom" };

  // Resolve spec sheet: prefer explicitly set spec_sheet_id on estimate,
  // then most recent build's spec_sheet_id, then fall back to engine's current_stage match
  const selectedSpecSheetForEngine = (() => {
    if (form.spec_sheet_id) return allSpecSheets.find(s => s.id === form.spec_sheet_id) || null;
    if (engineBuilds.length > 0) {
      const mostRecentBuild = [...engineBuilds].sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime())[0];
      if (mostRecentBuild?.spec_sheet_id) {
        const found = allSpecSheets.find(s => s.id === mostRecentBuild.spec_sheet_id);
        if (found) return found;
      }
    }
    if (selectedEngine?.current_stage && selectedEngine?.platform_id) {
      return allSpecSheets.find(s =>
        s.platform_id === selectedEngine.platform_id &&
        s.spec_type === selectedEngine.current_stage &&
        s.is_current
      ) || null;
    }
    return null;
  })();

  const voidContractEngine = async () => {
    if (!id) return;
    const docs = await base44.entities.LegalDocument.filter({ estimate_id: id, document_type: "contract_engine" });
    for (const d of (docs || [])) {
      if (d.status !== "void") await base44.entities.LegalDocument.update(d.id, { status: "void" });
    }
    await base44.entities.Estimate.update(id, { contains_contract_engine: false });
    setForm(f => ({ ...f, contains_contract_engine: false }));
    qc.invalidateQueries({ queryKey: ["estimate", id] });
    toast.success("Contract Engine agreement voided");
  };

  const voidIllegalParts = async () => {
    if (!id) return;
    try {
      const docs = await base44.entities.LegalDocument.filter({ estimate_id: id, document_type: "illegal_parts" });
      for (const d of (docs || [])) {
        if (d.status !== "void") await base44.entities.LegalDocument.update(d.id, { status: "void" });
      }
      await base44.entities.Estimate.update(id, { contains_illegal_parts: false });
      setForm(f => ({ ...f, contains_illegal_parts: false }));
      if (form.public_access_token) {
        await base44.functions.invoke("syncEstimateSnapshot", { estimateId: id, publicAccessToken: form.public_access_token });
      }
      qc.invalidateQueries({ queryKey: ["estimate", id] });
      toast.success("Illegal Parts agreement deleted");
    } catch (e) {
      toast.error("Failed to delete: " + e.message);
    }
  };

  if (id && estimateLoading) {
    return <LoadingState />;
  }

  const shopEstimate = estimate?.[0];
  if (id && /^EST-EAF-\d{4}-\d+$/.test(shopEstimate?.estimate_number || "")) {
    return <div className="mx-auto max-w-5xl p-4 md:p-8">
      <p className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Internal Engine Assistance shop estimate. Use the original assistance offer for customer approval and payment.
      </p>
      <DocumentPartPlan key={partCoverage.key} document={shopEstimate} lines={documentPartRows(shopEstimate.line_items, shopEstimate.addons)} coverage={partCoverage} />
      <PrintableEstimate estimate={shopEstimate} customer={customer || { first_name: "", last_name: "" }} settings={settingsData?.[0]} customerEngine={selectedEngine} platform={selectedEnginePlatform} />
    </div>;
  }

  if (printMode) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 mb-4 print:hidden">
          <button onClick={() => setPrintMode(false)} className="px-4 py-2 bg-slate-200 rounded hover:bg-slate-300">← Back to Edit</button>
          <button onClick={() => { document.title = `Estimate ${form.estimate_number}`; window.print(); }} className="px-4 py-2 bg-[#e20404] text-white rounded hover:bg-[#c00303] font-semibold">🖨 Print Estimate</button>
        </div>
        <PrintableEstimate estimate={form} customer={customer || { first_name: "", last_name: "" }} settings={settingsData?.[0]} customerEngine={selectedEngine} platform={selectedEnginePlatform} specSheet={selectedSpecSheetForEngine} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto">
      <LaborMachiningPickerModal
        open={laborPickerOpen}
        onClose={() => setLaborPickerOpen(false)}
        items={laborCatalog}
        type="labor"
        onSelect={(item) => selectLaborFromCatalog(item)}
      />
      <LaborMachiningPickerModal
        open={machiningPickerOpen}
        onClose={() => setMachiningPickerOpen(false)}
        items={machiningCatalog}
        type="machining"
        onSelect={(item) => selectMachiningFromCatalog(item)}
      />
      <CannedJobPicker
        open={cannedJobOpen}
        onClose={() => setCannedJobOpen(false)}
        onSelect={handleCannedJobSelect}
      />
      <QuickCreateCustomerModal
        open={quickCustomerOpen}
        onClose={() => setQuickCustomerOpen(false)}
        onCreated={(c) => setForm(f => ({ ...f, customer_id: c.id }))}
      />
      <PartPickerModal
        open={partPickerOpen}
        onClose={() => setPartPickerOpen(false)}
        parts={parts}
        kits={partKits}
        cores={engineCores}
        initialTab={pickerInitialTab}
        onSelect={(part) => { selectPart(part); setPartPickerOpen(false); }}
        onSelectKit={selectKit}
        onSelectCore={selectCore}
        onNewCore={() => { setEditingCore(null); setCoreCreateOpen(true); }}
        onEditCore={(c) => { setEditingCore(c); setCoreCreateOpen(true); }}
      />
      <MultiPartPickerModal
        open={multiPartPickerOpen}
        onClose={() => setMultiPartPickerOpen(false)}
        parts={parts}
        onAddSelected={addMultipleParts}
      />
      <AddonPickerModal
        open={addonPickerOpen}
        onClose={() => setAddonPickerOpen(false)}
        onAdd={addAddon}
      />
      <CoreCreditModal
        open={coreCreditOpen}
        onClose={() => setCoreCreditOpen(false)}
        onAdd={handleCoreCredit}
      />
      <QuickCreateCoreModal
        open={coreCreateOpen}
        onClose={() => setCoreCreateOpen(false)}
        editingCore={editingCore}
      />
      <GeneratePOModal
        open={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        lineItems={purchasingLines}
        coverage={partCoverage}
        sourceNumber={form.estimate_number}
      />
      <PaymentModal
        customerId={form.customer_id}
        customerEmail={customer?.email}
        customerName={`${customer?.first_name || ""} ${customer?.last_name || ""}`.trim()}
        documentType="estimate"
        documentId={id}
        cardBalanceDue={Math.max(0,Number(form.balance_due ?? (Number(form.total||0)-Number(form.amount_paid||0)-Number(form.applied_credits||0))))}
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        balanceDue={form.deposit_required ? Math.max(0, Number(form.deposit_amount || 0) - totalDeposit) : undefined}
        totalPaid={totalDeposit}
        onRecord={handleRecordPayment}
        title={form.deposit_required ? "Record Deposit Payment" : "Record Payment"}
      />
      <IllegalPartsViewModal
        open={illegalPartsViewOpen}
        onClose={() => setIllegalPartsViewOpen(false)}
        estimateId={id}
        documentType="illegal_parts"
      />
      <IllegalPartsViewModal
        open={contractEngineViewOpen}
        onClose={() => setContractEngineViewOpen(false)}
        estimateId={id}
        customerEngineId={form.customer_engine_id}
        documentType="contract_engine"
      />
      <ContractEngineModal
        open={contractEngineOpen}
        onClose={() => setContractEngineOpen(false)}
        estimateId={id}
        customerId={form.customer_id}
        buildId={form.build_id}
        customerEngineId={form.customer_engine_id}
        engineSerialNumber={selectedEngine?.engine_serial_number}
        customerName={customer ? `${customer.first_name} ${customer.last_name}` : ""}
        onCreated={async (legalDoc) => {
          if (id && legalDoc?.public_access_token) {
            try {
              setForm(f => ({ ...f, contains_contract_engine: true }));
              await base44.entities.Estimate.update(id, { contains_contract_engine: true });
              await base44.functions.invoke("syncLegalDocument", { legalDocumentId: legalDoc.id });
              qc.invalidateQueries({ queryKey: ["estimate", id] });
              toast.success("Contract Engine agreement created");
            } catch (e) {
              console.error("Failed to sync contract engine doc:", e);
            }
          }
        }}
      />
      <IllegalPartsModal
        open={illegalPartsOpen}
        onClose={() => setIllegalPartsOpen(false)}
        onSigned={async (legalDoc) => {
          // Save the legal document token on the estimate and re-sync to viewer app
          if (id && legalDoc?.public_access_token) {
            try {
              setForm(f => ({ ...f, contains_illegal_parts: true }));
              await base44.entities.Estimate.update(id, {
                contains_illegal_parts: true,
              });
              await base44.functions.invoke("syncLegalDocument", { legalDocumentId: legalDoc.id });
              if (form.public_access_token) {
                await base44.functions.invoke("syncEstimateSnapshot", { estimateId: id, publicAccessToken: form.public_access_token });
              }
              qc.invalidateQueries({ queryKey: ["estimate", id] });
              toast.success("Illegal Parts document created and synced to portal");
            } catch (e) {
              console.error("Failed to sync legal document after signing:", e);
              toast.error("Document created but sync to portal failed — try re-syncing");
            }
          }
        }}
        estimateId={id}
        customerId={form.customer_id}
        buildId={form.build_id}
        customerEngineId={form.customer_engine_id}
      />

      <HistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        context={{ type: "estimate", id, number: form.estimate_number, buildId: form.build_id }}
      />

      {notifyDialog}

      <EstimateHeader
        form={form}
        id={id}
        depositMet={depositMet}
        sending={sending}
        convertingToBuild={convertingToBuild}
        saveMutation={saveMutation}
        sendEstimate={sendEstimate}
        sendEstimateByText={sendEstimateByText}
        handleApprove={handleApprove}
        handleConvertToBuild={handleConvertToBuild}
        setPoModalOpen={setPoModalOpen}
        setPrintMode={setPrintMode}
        setHistoryOpen={setHistoryOpen}
        onDuplicate={duplicateEstimate}
        duplicating={duplicatingEstimate}
        backTo={prefillJobId ? `/JobCard?id=${prefillJobId}&tab=billing&billing=estimate` : "/Estimates"}
        backLabel={prefillJobId ? "Back to Job" : "Back"}
        contextLabel={prefillJobId ? "Job Estimate" : "Standalone Estimate"}
      />

      {id && form.customer_id && ["sent","approved","partial"].includes(form.status) && <div className="mb-4"><GuestPaymentShare type="estimate" id={id} /></div>}

      <DocumentDraftStatus draft={draft} />

      {/* Next Step guidance banner */}
      {id && form.status === "draft" && (
        <NextStepBanner
          icon={Send}
          message="This estimate is ready to be sent to the customer for approval."
          actionLabel="Send Estimate"
          onAction={sendEstimate}
          disabled={sending || !form.customer_id}
        />
      )}
      {id && form.customer_id && (form.status === "draft" || form.status === "sent") && (
        <div className="mb-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={handleNotifyCustomer} disabled={sending}>
            <Send className="w-4 h-4 mr-1" /> Notify Customer
          </Button>
        </div>
      )}
      {id && form.status === "sent" && (
        <NextStepBanner
          icon={Clock}
          message="Waiting for the customer to approve this estimate. You can also approve on their behalf."
          actionLabel="Approve Now"
          onAction={handleApprove}
          disabled={form.deposit_required && !depositMet}
          disabledReason={form.deposit_required && !depositMet ? "Deposit must be received first" : ""}
        />
      )}
      {id && form.status === "approved" && form.is_engine_build && !form.build_id && (
        <NextStepBanner
          icon={Wrench}
          message="This estimate is approved — convert it to a build to start the engine workflow."
          actionLabel={convertingToBuild ? "Creating..." : "Convert to Build"}
          onAction={handleConvertToBuild}
          disabled={convertingToBuild}
        />
      )}
      {id && form.status === "approved" && form.is_engine_build && form.build_id && (
        <NextStepBanner
          icon={Wrench}
          message="Build created — open it to assign a workflow and start tracking tasks."
          actionLabel="Go to Build"
          to={prefillJobId ? `/JobCard?id=${prefillJobId}&tab=work&work=workflow` : `/BuildDetail?id=${form.build_id}`}
        />
      )}
      {id && form.status === "approved" && !form.is_engine_build && !form.invoice_id && (
        <NextStepBanner
          icon={Receipt}
          message="This estimate is approved — convert it to an invoice."
          actionLabel="Convert to Invoice"
          onAction={handleApprove}
        />
      )}
      {id && form.status === "approved" && !form.is_engine_build && form.invoice_id && (
        <NextStepBanner
          icon={Receipt}
          message="Invoice created — record payment when received."
          actionLabel="Go to Invoice"
          to={prefillJobId ? `/JobCard?id=${prefillJobId}&tab=billing&billing=invoice` : `/InvoiceDetail?id=${form.invoice_id}`}
        />
      )}

      {/* Details + Bill To */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3"><CardTitle className="text-base">Estimate Details</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Customer *</Label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <CustomerSearchSelect
                    customers={customers}
                    value={form.customer_id}
                    onValueChange={handleCustomerChange}
                  />
                </div>
                <Button type="button" variant="outline" size="sm" className="shrink-0 mt-0" onClick={() => setQuickCustomerOpen(true)}>
                  + New
                </Button>
              </div>
              {(customer?.tax_exempt || (customer?.parts_markup_override !== null && customer?.parts_markup_override !== undefined && customer?.parts_markup_override !== "")) && (
                <div className="flex gap-2 flex-wrap">
                  {customer?.tax_exempt && <Badge className="bg-emerald-100 text-emerald-700 border-0">Tax Exempt</Badge>}
                  {customer?.parts_markup_override !== null && customer?.parts_markup_override !== undefined && customer?.parts_markup_override !== "" && <Badge className="bg-blue-100 text-blue-700 border-0">Custom Markup: {customer.parts_markup_override}%</Badge>}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Issue Date</Label><Input type="date" value={form.issue_date} onChange={e => setForm({...form, issue_date: e.target.value})} /></div>
              <div><Label>Expiry Date</Label><Input type="date" value={form.expiry_date} onChange={e => setForm({...form, expiry_date: e.target.value})} /></div>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={v => setForm({...form, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["draft","sent","approved","declined","expired"].map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.customer_id && (
              <EngineSelector
                customerId={form.customer_id}
                value={form.customer_engine_id || ""}
                onChange={(v) => setForm({...form, customer_engine_id: v})}
                platforms={platforms}
              />
            )}
            <div className="border border-slate-200 rounded-lg px-3 py-2 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-700">Engine Build</p>
                  <p className="text-xs text-slate-400">{prefillJobId ? "This estimate follows the selected Job type" : "Enable only if this standalone quote should become an engine-build job"}</p>
                </div>
                <Switch
                  checked={prefillJobId ? !prefillMachiningJob : !!form.is_engine_build}
                  disabled={!!prefillJobId}
                  onCheckedChange={v => setForm({...form, is_engine_build: v})}
                />
              </div>
              {form.is_engine_build && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  {selectedSpec ? (
                    <span className="text-xs text-purple-700 font-medium">
                      {selectedSpec.name}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">No canned job selected</span>
                  )}
                  <Button size="sm" variant="outline" className="border-purple-300 text-purple-700 text-xs h-7" onClick={() => setCannedJobOpen(true)}>
                    <WrenchIcon className="w-3 h-3 mr-1" /> {selectedSpec ? "Change Canned Job" : "Load Canned Job"}
                  </Button>
                </div>
              )}
            </div>
            <div className="border border-blue-200 rounded-lg px-3 py-2 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" /> Contract Engine
                  </p>
                  <p className="text-xs text-slate-400">Generates IP & seal agreement — you sign first, then customer</p>
                </div>
                <Switch
                  checked={!!form.contains_contract_engine}
                  onCheckedChange={v => {
                    if (v) {
                      if (!id) { toast.error("Save the estimate first"); return; }
                      setContractEngineOpen(true);
                    } else {
                      setForm({...form, contains_contract_engine: false});
                    }
                  }}
                />
              </div>
              {form.contains_contract_engine && (
                <div className="flex items-center justify-between border-t border-blue-100 pt-2">
                  <span className="text-xs text-blue-700 font-medium flex items-center gap-1">
                    <FileText className="w-3 h-3" /> Contract pending customer signature
                  </span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" className="border-blue-300 text-blue-700 text-xs h-7" onClick={() => setContractEngineOpen(true)} disabled={!id}>
                      New
                    </Button>
                    <Button size="sm" variant="outline" className="border-blue-300 text-blue-700 text-xs h-7" onClick={() => setContractEngineViewOpen(true)} disabled={!id}>
                      View
                    </Button>
                    <Button size="sm" variant="outline" className="border-red-300 text-red-600 text-xs h-7" onClick={() => setConfirmState({ open: true, title: "Void Contract Engine", message: "Void the Contract Engine agreement?", confirmLabel: "Void", onConfirm: voidContractEngine })} disabled={!id}>
                      Void
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <div className="border border-amber-200 rounded-lg px-3 py-2 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600" /> Contains Illegal Parts
                  </p>
                  <p className="text-xs text-slate-400">Customer must sign an acknowledgment after approving</p>
                </div>
                <Switch
                  checked={!!form.contains_illegal_parts}
                  onCheckedChange={v => {
                    if (v) {
                      if (!id) {
                        toast.error("Save the estimate first before flagging illegal parts");
                        return;
                      }
                      setIllegalPartsOpen(true);
                    } else {
                      setForm({...form, contains_illegal_parts: false});
                    }
                  }}
                />
              </div>
              {form.contains_illegal_parts && (
                <div className="flex items-center justify-between border-t border-amber-100 pt-2">
                  <span className="text-xs text-amber-700 font-medium flex items-center gap-1">
                    <AlertTriangleIcon className="w-3 h-3" /> {id ? "Signed after approval" : "Save estimate first"}
                  </span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" className="border-amber-300 text-amber-700 text-xs h-7" onClick={() => setIllegalPartsOpen(true)} disabled={!id}>
                      Create
                    </Button>
                    <Button size="sm" variant="outline" className="border-amber-300 text-amber-700 text-xs h-7" onClick={() => setIllegalPartsViewOpen(true)} disabled={!id}>
                      View
                    </Button>
                    <Button size="sm" variant="outline" className="border-red-300 text-red-600 text-xs h-7" onClick={() => setConfirmState({ open: true, title: "Delete Illegal Parts Acknowledgment", message: "Delete the Illegal Parts acknowledgment? This will void the signed document and remove the flag from this estimate.", confirmLabel: "Delete", onConfirm: voidIllegalParts })} disabled={!id}>
                      Delete
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {customer && (
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Bill To</CardTitle></CardHeader>
            <CardContent>
              <p className="font-semibold">{customer.first_name} {customer.last_name}</p>
              {customer.company_name && <p className="text-slate-600">{customer.company_name}</p>}
              {customer.address_line1 && <p className="text-slate-600">{customer.address_line1}</p>}
              {customer.city && <p className="text-slate-600">{customer.city}, {customer.state} {customer.zip}</p>}
              {customer.email && <p className="text-slate-600">{customer.email}</p>}
              {customer.phone && <p className="text-slate-600">{customer.phone}</p>}
              {selectedEngine && (
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-4 text-sm">
                  {selectedEngine.eed_id && <div><p className="text-xs text-slate-400 uppercase">EED ID</p><p className="font-mono font-bold text-[#e20404]">{selectedEngine.eed_id}</p></div>}
                  {selectedEngine.engine_serial_number && <div><p className="text-xs text-slate-400 uppercase">Serial #</p><p className="font-semibold">{selectedEngine.engine_serial_number}</p></div>}
                  {selectedEnginePlatform && <div><p className="text-xs text-slate-400 uppercase">Platform</p><p className="font-semibold">{selectedEnginePlatform.manufacturer} {selectedEnginePlatform.name}{selectedEnginePlatform.year_range_start ? ` (${selectedEnginePlatform.year_range_start}${selectedEnginePlatform.year_range_end ? `–${selectedEnginePlatform.year_range_end}` : "+"})` : ""}</p></div>}
                  {selectedEngine.current_stage && <div><p className="text-xs text-slate-400 uppercase">Stage</p><p className="font-semibold">{STAGE_LABELS_EST[selectedEngine.current_stage] || selectedEngine.current_stage}</p></div>}
                  {selectedSpecSheetForEngine && <div><p className="text-xs text-slate-400 uppercase">Spec Sheet</p><p className="font-semibold text-purple-700">{selectedSpecSheetForEngine.custom_name || STAGE_LABELS_EST[selectedSpecSheetForEngine.spec_type] || selectedSpecSheetForEngine.spec_type} <span className="text-slate-400 text-xs">v{selectedSpecSheetForEngine.version}</span></p></div>}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>



      {id && (
        <StageComparisonSection
          estimate={form}
          estimates={allEstimates}
          customer={customer}
          onNavigateToEstimate={(estId) => navigate(`/EstimateDetail?id=${estId}`)}
        />
      )}

      <EstimateDepositSection
        form={form}
        setForm={setForm}
        id={id}
        totalDeposit={totalDeposit}
        depositMet={depositMet}
        setPaymentModalOpen={setPaymentModalOpen}
      />

      {/* Parts */}
      {isMobile ? (
        <MobilePartsSection
          items={form.line_items}
          isCombined={false}
          onReplaceItem={replaceLine}
          onRemove={removeLine}
          onAddCoreCredit={() => setCoreCreditOpen(true)}
          onAddCore={() => { setPickingIdx(null); setPickerInitialTab("cores"); setPartPickerOpen(true); }}
          parts={parts}
          kits={partKits}
          cores={engineCores}
          customer={customer}
          onCommitKitSeparate={commitKitSeparate}
          onNewCore={() => { setEditingCore(null); setCoreCreateOpen(true); }}
          onEditCore={(c) => { setEditingCore(c); setCoreCreateOpen(true); }}
          onDirtyChange={(d) => { editorDraftRef.current = d; }}
        />
      ) : (
        <Card className="border-0 shadow-sm mb-6">
          <CardHeader className="pb-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2"><Package className="w-4 h-4" /> Parts</CardTitle>
            <div className="flex gap-2 flex-wrap">
              <Button size="sm" variant="outline" onClick={() => setCoreCreditOpen(true)} className="border-emerald-400 text-emerald-700 hover:bg-emerald-50"><Recycle className="w-4 h-4 mr-1" /> Add Core Credit</Button>
              <Button size="sm" variant="outline" onClick={() => { setPickingIdx(null); setPickerInitialTab("cores"); setPartPickerOpen(true); }} className="border-purple-300 text-purple-700 hover:bg-purple-50"><Recycle className="w-4 h-4 mr-1" /> Add Core</Button>
              <Button size="sm" className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => setMultiPartPickerOpen(true)}><Plus className="w-4 h-4 mr-1" /> Add Part</Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left py-2 font-medium text-slate-600 w-28">Part #</th>
                    <th className="text-left py-2 font-medium text-slate-600">Item Name</th>
                    <th className="text-center py-2 font-medium text-slate-600 w-16">Qty</th>
                    <th className="text-right py-2 font-medium text-slate-600 w-24">Unit Cost</th>
                    <th className="text-right py-2 font-medium text-slate-600 w-24">Unit Price</th>
                    <th className="text-right py-2 font-medium text-slate-600 w-24">Total</th>
                    <th className="w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {(form.line_items || []).map((line, idx) => (
                    <tr key={idx} className="border-b border-slate-100 [&>td]:align-top">
                      <td className="py-2 pr-2">
                        <Input value={line.part_number} onChange={e => updateLine(idx, "part_number", e.target.value)} placeholder="Part #" className="border-slate-200 text-xs font-mono" />
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex gap-1">
                          <Input value={line.item_name} onChange={e => updateLine(idx, "item_name", e.target.value)} placeholder="Item name..." className="border-slate-200" />
                          <Button size="sm" variant="ghost" className="text-slate-400 hover:text-[#e20404] px-2 shrink-0" onClick={() => { setPickingIdx(idx); setPickerInitialTab("parts"); setPartPickerOpen(true); }}>
                            <Search className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                        {line.is_kit && (
                          <div className="flex items-center gap-1 mt-1">
                            <Badge className="bg-purple-100 text-purple-700 border-0 text-[10px]">Kit</Badge>
                            <span className="text-[10px] text-slate-400">{(line.kit_components || []).length} part{(line.kit_components || []).length === 1 ? "" : "s"} · PO expands</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1">
                        <Input type="number" value={line.quantity} onChange={e => updateLine(idx, "quantity", Number(e.target.value))} className="text-center border-slate-200" min="0" />
                      </td>
                      <td className="py-2 px-1">
                        <Input type="number" value={line.unit_cost} onChange={e => updateLine(idx, "unit_cost", Number(e.target.value))} className="text-right border-slate-200 text-slate-400" min="0" step="0.01" />
                        {Number(line.shipping_cost) > 0 && (
                          <div className="text-[10px] text-slate-400 text-right mt-0.5">w/ ship ${((Number(line.unit_cost) || 0) + (Number(line.shipping_cost) || 0)).toFixed(2)}</div>
                        )}
                      </td>
                      <td className="py-2 px-1">
                        <Input type="number" value={line.unit_price} onChange={e => updateLine(idx, "unit_price", Number(e.target.value))} className="text-right border-slate-200" min="0" step="0.01" />
                      </td>
                      <td className="py-2 px-1 text-right font-medium">${Number(line.total || 0).toFixed(2)}</td>
                      <td className="py-2">
                        <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-600" onClick={() => removeLine(idx)}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button variant="ghost" size="sm" className="text-slate-500 hover:text-[#e20404] mt-2" onClick={addLine}>
              <Plus className="w-4 h-4 mr-1" /> Add Manual Part
            </Button>
          </CardContent>
        </Card>
      )}

      {isMobile ? (
        <>
          <MobileLaborMachiningSection
            type="labor"
            items={form.labor_items}
            isCombined={false}
            onReplaceItem={replaceLabor}
            onRemove={removeLabor}
            catalogItems={laborCatalog}
            onDirtyChange={(d) => { editorDraftRef.current = d; }}
          />
          <MobileLaborMachiningSection
            type="machining"
            items={form.machining_items}
            isCombined={false}
            onReplaceItem={replaceMachining}
            onRemove={removeMachining}
            catalogItems={machiningCatalog}
            onDirtyChange={(d) => { editorDraftRef.current = d; }}
          />
        </>
      ) : (
        <>
          <SimpleItemsTable
            type="labor"
            items={form.labor_items}
            onUpdate={updateLabor}
            onRemove={removeLabor}
            onAdd={addLabor}
            onPick={(idx) => { setLaborPickingIdx(idx); setLaborPickerOpen(true); }}
          />
          <SimpleItemsTable
            type="machining"
            items={form.machining_items}
            onUpdate={updateMachining}
            onRemove={removeMachining}
            onAdd={addMachining}
            onPick={(idx) => { setMachiningPickingIdx(idx); setMachiningPickerOpen(true); }}
          />
        </>
      )}

      <div className="mb-6">
        <Button variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50 mb-3" onClick={() => setAddonPickerOpen(true)}>
          <Sparkles className="w-4 h-4 mr-1" /> Add Addons
        </Button>
        <EstimateAddonsSection
          addons={form.addons || []}
          onTogglePreselected={toggleAddonPreselected}
          onRemove={removeAddon}
        />
      </div>

      <DocumentPartPlan key={partCoverage.key} document={form} lines={purchasingLines} coverage={partCoverage} />
      <EstimateTotals
        form={form}
        customer={customer}
        setForm={setForm}
        updateTaxRate={updateTaxRate}
        updateDiscount={updateDiscount}
        updateShipping={updateShipping}
        availableCreditBalance={availableCreditBalance}
      />

      <InitialFindingsEditor findings={form.initial_findings || []} onChange={initial_findings=>setForm(f=>({...f,initial_findings}))}/>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div><Label>Customer Notes</Label><Textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={4} placeholder="Notes visible to customer..." /></div>
        <div><Label>Internal Notes</Label><Textarea value={form.internal_notes} onChange={e => setForm({...form, internal_notes: e.target.value})} rows={4} placeholder="Internal only..." /></div>
      </div>

      {id && (
        <div className="mt-6">
          <EmailsSection linkType="estimate" linkId={id} docNumber={form.estimate_number} title="Emails linked to this estimate" />
        </div>
      )}

      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState({})}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
      />

      <MobileSaveBar
        dirty={isDirty()}
        isSaving={saveMutation.isPending}
        isError={saveMutation.isError}
        onSave={() => saveMutation.mutate(form)}
        docVersion={docVersion}
        recoveryStatus={draft.status}
      />

      <NavigationGuardDialog
        blocker={blocker}
        hasEditorDraft={hasEditorDraft}
        onDiscard={draft.discard}
        onSave={async () => {
          // Capture the exact submitted snapshot before the await. After success,
          // compare with the current form: if unchanged, proceed; if newer edits
          // exist, stay and preserve them. On failure, stay and retain all edits.
          const snapshot = JSON.stringify(formRef.current);
          try {
            await saveMutation.mutateAsync(formRef.current);
            baselineRef.current = snapshot;
            const newerEdits = JSON.stringify(formRef.current) !== snapshot;
            return { ok: true, savedSnapshot: snapshot, proceed: !newerEdits };
          } catch {
            return { ok: false };
          }
        }}
      />
    </div>
  );
}