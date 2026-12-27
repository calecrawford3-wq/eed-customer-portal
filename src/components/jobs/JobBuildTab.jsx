import BuildBalanceTab from "@/components/builds/BuildBalanceTab";
import { resolveJobBuildInvoice } from "@/lib/jobBuildInvoice";
import { syncBuildEngineToJob } from "@/lib/syncBuildEngineToJob";
import React, { useState, useRef } from "react";
import { useShopRecordAutosave } from "@/hooks/useShopRecordAutosave";
import { BUILD_AUTOSAVE_FIELDS, BUILD_SAVE_FIELDS } from "@/lib/shopRecordAutosave";
import ShopAutosaveStatus from "@/components/builds/ShopAutosaveStatus";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Wrench, Save, Printer, Tag } from "lucide-react";
import { toast } from "sonner";
import ReprintLabelModal from "@/components/engines/ReprintLabelModal";
import PrintableBuildSheet from "@/components/PrintableBuildSheet";
import PrintBuildBalanceButton from "@/components/builds/PrintBuildBalanceButton";
import {printCustomerDocument} from "@/lib/printCustomerDocument";
import BuildDetailsTab from "@/components/builds/BuildDetailsTab";
import BuildCamTab from "@/components/builds/BuildCamTab";
import BuildValveLashTab from "@/components/builds/BuildValveLashTab";
import BuildInternalTab from "@/components/builds/BuildInternalTab";
import BuildSpecsTab from "@/components/builds/BuildSpecsTab";
import BuildTimeline from "@/components/engines/BuildTimeline";
import BuildDynoSheets from "@/components/engines/BuildDynoSheets";
import LinkBuildDialog from "@/components/jobs/LinkBuildDialog";
import { Link2 } from "lucide-react";

const SPEC_TYPES = [
  { value: "stock", label: "Stock" },
  { value: "stage_1", label: "Stage 1" },
  { value: "stage_2", label: "Stage 2" },
  { value: "stage_3", label: "Stage 3" },
  { value: "contract", label: "Contract" },
  { value: "custom", label: "Custom" },
];

// Consolidated build editor — embeds the full build sheet (details, cam, valve
// lash, internal measurements, specs, timeline, dyno) with shared
// autosave and printing, so the user never leaves the Job Card.
export default function JobBuildTab(props) {
  const linked = props.job?.build_id && props.build?.id === props.job.build_id ? props.build : null;
  return <JobBuildEditor key={`${props.job?.id}:${linked?.id || ""}`} {...props} build={linked} />;
}

function JobBuildEditor({ job, build, platform, customer, customers, platforms, invoices = [], estimate }) {
  const qc = useQueryClient();
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [showLinkBuild, setShowLinkBuild] = useState(false);
  const [creatingBuild, setCreatingBuild] = useState(false);
  const printRef = useRef(null);

  const estimateInvoiceId = estimate?.id === job?.estimate_id ? estimate?.invoice_id : "";
  const { data: directlyLinkedInvoices = [] } = useQuery({
    queryKey: ["job-build-direct-invoices", build?.id, job?.customer_id, estimateInvoiceId],
    queryFn: async () => {
      const refs = [{ build_id: build.id }, ...(estimateInvoiceId ? [{ id: estimateInvoiceId }] : [])];
      const rows = await base44.entities.Invoice.filter(
        { customer_id: job.customer_id, $or: refs },
        { sort: "-issue_date", limit: 20, fields: ["id", "invoice_number", "customer_id", "build_id", "estimate_id", "status", "archived", "combined_parent_id", "is_combined"] },
      );
      return Array.isArray(rows) ? rows : rows?.items || [];
    },
    enabled: !!build?.id && !!job?.customer_id,
  });
  const linkedInvoice = resolveJobBuildInvoice({ job, build, estimate, invoices: [...directlyLinkedInvoices, ...invoices] });

  const { data: specSheets = [] } = useQuery({
    queryKey: ["specSheets"],
    queryFn: () => base44.entities.SpecSheet.list("-created_date", 100),
  });

  // Prior build of the same engine for historical measurement reference
  const { data: priorBuildData } = useQuery({
    queryKey: ["prior-build", build?.customer_engine_id, build?.engine_serial_number, build?.id],
    queryFn: async () => {
      const filter = build?.customer_engine_id
        ? { customer_engine_id: build.customer_engine_id, id: { $ne: build.id } }
        : { engine_serial_number: build?.engine_serial_number, id: { $ne: build.id } };
      const res = await base44.entities.EngineBuild.filter(filter, "-completion_date", 1);
      return res?.[0] || null;
    },
    enabled: !!build && (!!build.customer_engine_id || !!build.engine_serial_number),
  });
  const priorBuild = priorBuildData || null;

  const { data: currentEngineData } = useQuery({
    queryKey: ["build-component-engine", build?.customer_engine_id],
    queryFn: async () => (await base44.entities.CustomerEngine.filter({ id: build.customer_engine_id }))?.[0] || null,
    enabled: !!build?.customer_engine_id,
  });
  const { data: currentHeadSpecData } = useQuery({
    queryKey: ["build-current-head-spec", currentEngineData?.current_head_component_id],
    queryFn: async () => (await base44.entities.EngineComponentSpecSheet.filter({ component_id: currentEngineData.current_head_component_id }))?.[0] || null,
    enabled: !!currentEngineData?.current_head_component_id,
  });
  const priorLashSource = currentHeadSpecData ? {
    valve_lash_intake: currentHeadSpecData.last_valve_lash_intake || {},
    valve_lash_exhaust: currentHeadSpecData.last_valve_lash_exhaust || {},
  } : priorBuild;

  const createBuildSheet=async()=>{
    setCreatingBuild(true);
    try{
      const response=await base44.functions.invoke('ensureJobBuild',{job_id:job.id});
      const result=response?.data||response;
      if(!result?.ok)throw Error(result?.error||'Could not prepare build sheet');
      await qc.invalidateQueries({queryKey:['job',job.id]});
      await qc.invalidateQueries({queryKey:['job-linked','EngineBuild']});
      toast.success(result.created?'Build sheet created and linked':'Existing build sheet restored');
    }catch(error){toast.error(error?.response?.data?.error||error?.message||'Unable to prepare build sheet');}
    finally{setCreatingBuild(false);}
  };

  const editor = useShopRecordAutosave({
    entity: base44.entities.EngineBuild, record: build, kind: "job-build",
    autoFields: BUILD_AUTOSAVE_FIELDS, allowedFields: BUILD_SAVE_FIELDS,
    authorize: async () => {
      const linked = await base44.entities.Job.get(job.id);
      if (linked?.id !== job.id || linked.build_id !== build?.id) {
        throw new Error("This job's linked build changed. Reopen the build sheet before saving.");
      }
    },
    onCommitted: (saved, manual, submitted) => {
      qc.setQueryData(["job-linked", "EngineBuild", build.id], saved);
      qc.setQueryData(["build", build.id], [saved]);
      qc.invalidateQueries({ queryKey: ["job-linked", "EngineBuild", build.id] });
      qc.invalidateQueries({ queryKey: ["build", build.id] });
      if (submitted.customer_engine_id && saved.customer_engine_id) {
        syncBuildEngineToJob(base44.entities, saved, job.id)
          .then(jobId => {
            if (!jobId) return;
            qc.invalidateQueries({ queryKey: ["job", jobId] });
            qc.invalidateQueries({ queryKey: ["jobs"] });
          })
          .catch(error => toast.warning("Build saved, but the job's engine did not change: " + error.message));
      }
      if (manual) base44.functions.invoke("syncBuildComponentSpecs", { build_id: build.id, job_id: job.id })
        .then(() => qc.invalidateQueries({ queryKey: ["component-spec-sheets"] }))
        .catch(() => toast.warning("Build saved. Component history sync needs a retry."));
    },
  });

  if (!build) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-slate-400">
            This job has no linked build sheet. An approved estimate allows you to prepare the build sheet now; the engine must be linked or checked in first. This does not mark a deposit as received or activate the job.
          </p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <Button size="sm" onClick={createBuildSheet} disabled={creatingBuild||!job?.estimate_id}>{creatingBuild?'Preparing…':'Create / Restore Build Sheet'}</Button>
            <Button size="sm" variant="outline" onClick={() => setShowLinkBuild(true)}>
              <Link2 className="w-3.5 h-3.5 mr-1" /> Link Existing Build
            </Button>
          </div>
          <LinkBuildDialog open={showLinkBuild} onClose={() => setShowLinkBuild(false)} job={job} currentBuildId={null} />
        </CardContent>
      </Card>
    );
  }

  const specSheet = specSheets.find(s => s.id === editor.value("spec_sheet_id"));
  const handleChange = editor.setField;
  const getValue = editor.value;
  const lashField = (type, valve) => `valve_lash_${type}.${valve}`;
  const handleValveLashChange = (type, valve, value) => editor.setField(lashField(type, valve), value);
  const getValveLash = (type, valve) => editor.value(lashField(type, valve));
  const handleInternalChange = (field, value) => editor.setField(`internal_measurements.${field}`, value);
  const getInternalValue = field => editor.value(`internal_measurements.${field}`);
  const handleCamChange = (field, value) => editor.setField(`cam_info.${field}`, value);
  const getCamValue = field => editor.value(`cam_info.${field}`);

  // Centerline calculations
  const stockIntakeCenterline = specSheet?.specs?.camshaft?.intake_centerline ?? null;
  const stockExhaustCenterline = specSheet?.specs?.camshaft?.exhaust_centerline ?? null;

  const calculateEffectiveCenterline = (stockCenterline, direction, degrees) => {
    if (stockCenterline === null || stockCenterline === undefined || stockCenterline === "") return null;
    const stock = parseFloat(stockCenterline);
    const deg = parseFloat(degrees) || 0;
    if (isNaN(stock)) return null;
    if (direction === "advanced") return stock - deg;
    if (direction === "retarded") return stock + deg;
    return stock;
  };

  const calculateCenterlineSeparation = () => {
    const ei = calculateEffectiveCenterline(stockIntakeCenterline, getCamValue("intake_direction"), getCamValue("intake_degrees"));
    const ee = calculateEffectiveCenterline(stockExhaustCenterline, getCamValue("exhaust_direction"), getCamValue("exhaust_degrees"));
    if (ei === null || ee === null) return null;
    return Math.abs(ei - ee).toFixed(1);
  };

  const calculateLSA = () => {
    const ei = calculateEffectiveCenterline(stockIntakeCenterline, getCamValue("intake_direction"), getCamValue("intake_degrees"));
    const ee = calculateEffectiveCenterline(stockExhaustCenterline, getCamValue("exhaust_direction"), getCamValue("exhaust_degrees"));
    if (ei === null || ee === null) return null;
    return ((ei + ee) / 2).toFixed(1);
  };

  const availableSpecsForEdit = specSheets.filter(s => s.platform_id === getValue("platform_id") && s.is_current);
  const getSpecTypeLabel = (type) => SPEC_TYPES.find(t => t.value === type)?.label || type;

  const doPrint = () => {
    if(!printCustomerDocument(printRef.current,"Elite Engine Development - Engine Build Sheet"))toast.error("Allow pop-ups to print the build sheet.");
  };

  return (
    <div className="space-y-4">
      {/* Build header with actions */}
      <Card className="border-0 shadow-sm">
        <CardContent className="py-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#e20404]" />
              <span className="font-mono text-sm font-semibold text-[#e20404]">{build.eed_id || build.engine_serial_number}</span>
              <Badge variant="outline" className="capitalize">{(build.status || "").replace("_", " ")}</Badge>
              {build.picked_up && <Badge className="bg-slate-100 text-slate-600 border-0">Picked Up</Badge>}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {editor.hasChanges && (
                <Button size="sm" className="bg-[#e20404] hover:bg-[#c00303]" disabled={editor.isSaving} onClick={() => editor.save(true)}>
                  <Save className="w-3.5 h-3.5 mr-1" /> Save Changes
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setShowLinkBuild(true)} disabled={editor.hasChanges || editor.isSaving}>
                <Link2 className="w-3.5 h-3.5 mr-1" /> Change Build
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowTagModal(true)}>
                <Tag className="w-3.5 h-3.5 mr-1" /> Engine Tag
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowPrintDialog(true)}>
                <Printer className="w-3.5 h-3.5 mr-1" /> Print Build Sheet
              </Button>
              <PrintBuildBalanceButton size="sm" serialized={build.balance_layout_json} pending={editor.value("balance_layout_json")!==build.balance_layout_json} reference={{customerName:customer ? `${customer.first_name} ${customer.last_name}`.trim() : build.customer_name,jobNumber:job?.job_number,buildNumber:build.build_number,eedId:build.eed_id,serial:build.engine_serial_number,engine:[platform?.manufacturer,platform?.name].filter(Boolean).join(" ")}}/>
            </div>
          </div>
        </CardContent>
      </Card>

      <ShopAutosaveStatus editor={editor} />

      {/* Sub-tabs — full build editor */}
      <Tabs defaultValue="details">
        <TabsList className="flex flex-wrap h-auto overflow-x-auto">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="cam">Cam Info</TabsTrigger>
          <TabsTrigger value="valve_lash">Valve Lash</TabsTrigger>
          <TabsTrigger value="internal">Internal</TabsTrigger>
          <TabsTrigger value="balance">Engine Balance</TabsTrigger>
          <TabsTrigger value="specs">Specs</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="dyno">Dyno Sheet</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="mt-4">
          <BuildDetailsTab
            build={build}
            getValue={getValue}
            handleChange={handleChange}
            customers={customers}
            platforms={platforms}
            availableSpecsForEdit={availableSpecsForEdit}
            getSpecTypeLabel={getSpecTypeLabel}
            specSheet={specSheet}
            platform={platform}
            linkedCustomer={customer}
            linkedEstimates={[]}
            linkedInvoiceNumber={linkedInvoice?.invoice_number || ""}
          />
        </TabsContent>
        <TabsContent value="cam" className="mt-4">
          <BuildCamTab
            buildId={build?.id}
            specSheet={specSheet}
            stockIntakeCenterline={stockIntakeCenterline}
            stockExhaustCenterline={stockExhaustCenterline}
            getCamValue={getCamValue}
            handleCamChange={handleCamChange}
            calculateEffectiveCenterline={calculateEffectiveCenterline}
            calculateLSA={calculateLSA}
            calculateCenterlineSeparation={calculateCenterlineSeparation}
            priorBuild={priorBuild}
          />
        </TabsContent>
        <TabsContent value="valve_lash" className="mt-4">
          <BuildValveLashTab
            getValveLash={getValveLash}
            handleValveLashChange={handleValveLashChange}
            priorBuild={priorLashSource}
          />
        </TabsContent>
        <TabsContent value="internal" className="mt-4">
          <BuildInternalTab
            getInternalValue={getInternalValue}
            handleInternalChange={handleInternalChange}
            priorBuild={priorBuild}
          />
        </TabsContent>
        <TabsContent value="balance" className="mt-4"><BuildBalanceTab editor={editor} confirmedLayout={build.balance_layout_json} reportReference={{customerName:customer ? `${customer.first_name} ${customer.last_name}`.trim() : build.customer_name,jobNumber:job?.job_number,buildNumber:build.build_number,eedId:build.eed_id,serial:build.engine_serial_number,engine:[platform?.manufacturer,platform?.name].filter(Boolean).join(" ")}}/></TabsContent>
        <TabsContent value="specs" className="mt-4">
          <BuildSpecsTab specSheet={specSheet} getSpecTypeLabel={getSpecTypeLabel} />
        </TabsContent>
        <TabsContent value="timeline" className="mt-4">
          <BuildTimeline buildId={build.id} />
        </TabsContent>
        <TabsContent value="dyno" className="mt-4">
          <BuildDynoSheets buildId={build.id} />
        </TabsContent>
      </Tabs>

      {/* Print dialog */}
      <Dialog open={showPrintDialog} onOpenChange={setShowPrintDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Print Build Sheet</DialogTitle></DialogHeader>
          <div ref={printRef}>
            <PrintableBuildSheet
              build={{
                ...editor.preview,
                invoice_number: editor.value("invoice_number")?.trim() || linkedInvoice?.invoice_number || "",
                customer_name: customer ? `${customer.first_name} ${customer.last_name}`.trim() : build.customer_name,
              }}
              platform={platform}
              specSheet={specSheet}
            />
          </div>
          <div className="flex justify-end gap-3 mt-4">
            <Button variant="outline" onClick={() => setShowPrintDialog(false)}>Cancel</Button>
            <Button onClick={doPrint} className="bg-[#e20404] hover:bg-[#c00303]">
              <Printer className="w-4 h-4 mr-2" /> Print
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Engine tag reprint */}
      <ReprintLabelModal
        open={showTagModal}
        onClose={() => setShowTagModal(false)}
        engineInfo={{
          serial: build.engine_serial_number,
          eedId: build.eed_id,
          customerName: customer ? `${customer.first_name} ${customer.last_name}` : build.customer_name || "",
          platformName: platform ? `${platform.manufacturer} ${platform.name}` : "",
          storageLocation: build.storage_location,
        }}
        statusLabel={(build.status || "").replace("_", " ").toUpperCase()}
      />

      {/* Link / change / unlink build */}
      <LinkBuildDialog open={showLinkBuild} onClose={() => setShowLinkBuild(false)} job={job} currentBuildId={build.id} />
    </div>
  );
}