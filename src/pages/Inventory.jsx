import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Search, AlertTriangle, Upload, Percent, Recycle, Printer, Package, Wrench, Cog, Boxes } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import PartCsvImportModal from "@/components/inventory/PartCsvImportModal";
import Turn14ImportModal from "@/components/inventory/Turn14ImportModal";
import Turn14FeedDiagnostics from "@/components/inventory/Turn14FeedDiagnostics";
import Turn14StoreAvailability from "@/components/inventory/Turn14StoreAvailability";
import QuickCreateSupplierModal from "@/components/QuickCreateSupplierModal";
import KitManager from "@/components/inventory/KitManager";
import CoreManager from "@/components/inventory/CoreManager";
import ComponentRepairManager from "@/components/inventory/ComponentRepairManager";
import MotosportBrowseButton from "@/components/MotosportBrowseButton";
import PrintLabelsModal from "@/components/inventory/PrintLabelsModal";
import PartsTable from "@/components/inventory/PartsTable";
import LaborTable from "@/components/inventory/LaborTable";
import MachiningTable from "@/components/inventory/MachiningTable";

const CATEGORIES = ["block","rotating_assembly","cylinder_head","valvetrain","timing","oiling","fasteners","gaskets","seals","electrical","other"];
const LABOR_CATEGORIES = ["assembly","machining","cleaning","diagnostic","dyno","misc"];
const MACHINING_CATEGORIES = ["block","head","rotating_assembly","valvetrain","other"];

const emptyPart = {
  part_number: "", name: "", description: "", category: "other",
  supplier_id: "", supplier_part_number: "", unit_cost: "", sell_price: "", shipping_cost: "",
  use_markup: false, markup_percentage: 0,
  quantity_on_hand: 0, reorder_point: 0, reorder_quantity: 0,
  location: "", notes: "", status: "active", platform_ids: []
};

const calcSellPrice = (cost, markup) => {
  const c = Number(cost) || 0;
  const m = Number(markup) || 0;
  return parseFloat((c * (1 + m / 100)).toFixed(2));
};

const emptyLabor = { name: "", description: "", price: 0, category: "misc", notes: "", status: "active" };
const emptyMachining = { name: "", description: "", price: 0, category: "other", cost_type: "unspecified", default_vendor: "", notes: "", status: "active" };

export default function Inventory() {
  const [search, setSearch] = useState("");
  const [laborSearch, setLaborSearch] = useState("");
  const [machiningSearch, setMachiningSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [showLowStock, setShowLowStock] = useState(false);
  const [partDialogOpen, setPartDialogOpen] = useState(false);
  const [laborDialogOpen, setLaborDialogOpen] = useState(false);
  const [machiningDialogOpen, setMachiningDialogOpen] = useState(false);
  const [editingPart, setEditingPart] = useState(null);
  const [editingLabor, setEditingLabor] = useState(null);
  const [editingMachining, setEditingMachining] = useState(null);
  const [partForm, setPartForm] = useState(/** @type {Record<string, any>} */ (emptyPart));
  const [laborForm, setLaborForm] = useState(emptyLabor);
  const [machiningForm, setMachiningForm] = useState(emptyMachining);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [turn14ImportOpen,setTurn14ImportOpen]=useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [printLabelsOpen, setPrintLabelsOpen] = useState(false);
  const [labelPreselectId, setLabelPreselectId] = useState(null);
  const [collapsedCategories, setCollapsedCategories] = useState({});
  const [collapsedLaborCats, setCollapsedLaborCats] = useState({});
  const [collapsedMachiningCats, setCollapsedMachiningCats] = useState({});
  const qc = useQueryClient();

  const { data: parts = [], isLoading: partsLoading } = useQuery({
    queryKey: ["parts"],
    queryFn: () => base44.entities.Part.list("-created_date", 500),
  });

  const { data: laborItems = [], isLoading: laborLoading } = useQuery({
    queryKey: ["laborItems"],
    queryFn: () => base44.entities.LaborItem.list("-created_date", 200),
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => base44.entities.Supplier.list("-created_date", 200),
  });

  const { data: enginePlatforms = [] } = useQuery({
    queryKey: ["enginePlatforms"],
    queryFn: () => base44.entities.EnginePlatform.list("-name", 200),
  });

  const { data: partKits = [] } = useQuery({
    queryKey: ["partKits"],
    queryFn: () => base44.entities.PartKit.list("-created_date", 200),
  });

  // Map part_id -> array of kit names that include this part as a component
  const partKitsMap = {};
  partKits.forEach(k => {
    (k.components || []).forEach(c => {
      if (c.part_id) {
        if (!partKitsMap[c.part_id]) partKitsMap[c.part_id] = [];
        partKitsMap[c.part_id].push(k.name);
      }
    });
  });

  const sortedPlatforms = [...enginePlatforms].sort((a, b) =>
    `${a.manufacturer} ${a.name}`.localeCompare(`${b.manufacturer} ${b.name}`)
  );

  const togglePlatform = (platformId) => {
    setPartForm((f) => {
      const current = Array.isArray(f.platform_ids) ? f.platform_ids : [];
      return {
        ...f,
        platform_ids: current.includes(platformId)
          ? current.filter((id) => id !== platformId)
          : [...current, platformId],
      };
    });
  };

  const { data: machiningItems = [], isLoading: machiningLoading } = useQuery({
    queryKey: ["machiningItems"],
    queryFn: () => base44.entities.MachiningItem.list("-created_date", 200),
  });

  const savePartMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editingPart
      ? base44.entities.Part.update(editingPart.id, data)
      : base44.entities.Part.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["parts"] });
      setPartDialogOpen(false);
      toast.success(editingPart ? "Part updated" : "Part created");
    },
  });

  const deletePartMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => base44.entities.Part.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["parts"] }); toast.success("Part deleted"); },
  });

  const saveLaborMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editingLabor
      ? base44.entities.LaborItem.update(editingLabor.id, data)
      : base44.entities.LaborItem.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["laborItems"] });
      setLaborDialogOpen(false);
      toast.success(editingLabor ? "Labor item updated" : "Labor item created");
    },
  });

  const deleteLaborMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => base44.entities.LaborItem.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["laborItems"] }); toast.success("Labor item deleted"); },
  });

  const saveMachiningMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editingMachining
      ? base44.entities.MachiningItem.update(editingMachining.id, data)
      : base44.entities.MachiningItem.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["machiningItems"] });
      setMachiningDialogOpen(false);
      toast.success(editingMachining ? "Machining item updated" : "Machining item created");
    },
  });

  const deleteMachiningMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => base44.entities.MachiningItem.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["machiningItems"] }); toast.success("Machining item deleted"); },
  });

  const openNewPart = () => { setEditingPart(null); setPartForm(emptyPart); setPartDialogOpen(true); };
  const openEditPart = (p) => { setEditingPart(p); setPartForm({ ...p }); setPartDialogOpen(true); };
  const openDuplicatePart = (p) => {
    setEditingPart(null);
    setPartForm({ ...p, part_number: "", name: `${p.name || ""} (Copy)`.trim() });
    setPartDialogOpen(true);
  };
  const pickPartFromCatalog = (part) => {
    setEditingPart(null);
    setPartForm(f => ({
      ...f,
      part_number: part.part_number || f.part_number,
      name: part.name || f.name,
      sell_price: part.price != null && part.price > 0 ? part.price : f.sell_price,
      category: CATEGORIES.includes(part.category_hint) ? part.category_hint : (f.category || "other"),
      description: part.description || f.description,
    }));
    setPartDialogOpen(true);
  };
  const openNewLabor = () => { setEditingLabor(null); setLaborForm(emptyLabor); setLaborDialogOpen(true); };
  const openEditLabor = (l) => { setEditingLabor(l); setLaborForm({ ...l }); setLaborDialogOpen(true); };
  const openNewMachining = () => { setEditingMachining(null); setMachiningForm(emptyMachining); setMachiningDialogOpen(true); };
  const openEditMachining = (m) => { setEditingMachining(m); setMachiningForm({ ...m }); setMachiningDialogOpen(true); };

  const lowStockCount = parts.filter(p => p.quantity_on_hand <= p.reorder_point && p.reorder_point > 0).length;

  const filteredParts = parts.filter(p => {
    const matchSearch = `${p.part_number} ${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCategory === "all" || p.category === filterCategory;
    const matchLow = !showLowStock || (p.quantity_on_hand <= p.reorder_point && p.reorder_point > 0);
    return matchSearch && matchCat && matchLow;
  });

  const filteredLabor = laborItems.filter(l =>
    !laborSearch || `${l.name} ${l.description} ${l.category}`.toLowerCase().includes(laborSearch.toLowerCase())
  );

  const filteredMachining = machiningItems.filter(m =>
    !machiningSearch || `${m.name} ${m.description} ${m.category}`.toLowerCase().includes(machiningSearch.toLowerCase())
  );

  return (
    <div className="p-4 md:p-8">
      <div className="flex items-center justify-between mb-6 md:mb-8 gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Inventory</h1>
          <a href="/ShopEngineBuilds" className="inline-block mt-2 text-sm font-semibold text-red-600 underline">Elite-Owned Engine Builds →</a>
          <p className="text-slate-500 mt-1">{parts.length} parts · {laborItems.length} labor items · {machiningItems.length} machining items</p>
        </div>
      </div>

      <Tabs defaultValue="parts">
        <TabsList className="mb-6 flex overflow-x-auto">
          <TabsTrigger value="parts" className="flex items-center gap-2">
            <Package className="w-4 h-4" /> Parts ({parts.length})
          </TabsTrigger>
          <TabsTrigger value="labor" className="flex items-center gap-2">
            <Wrench className="w-4 h-4" /> Labor Items ({laborItems.length})
          </TabsTrigger>
          <TabsTrigger value="machining" className="flex items-center gap-2">
            <Cog className="w-4 h-4" /> Machining ({machiningItems.length})
          </TabsTrigger>
          <TabsTrigger value="kits" className="flex items-center gap-2">
            <Boxes className="w-4 h-4" /> Kits
          </TabsTrigger>
          <TabsTrigger value="cores" className="flex items-center gap-2">
            <Recycle className="w-4 h-4" /> Cores
          </TabsTrigger>
          <TabsTrigger value="repairs" className="flex items-center gap-2">
            <Wrench className="w-4 h-4" /> Core Repairs
          </TabsTrigger>
        </TabsList>

        {/* ─── Parts Tab ─── */}
        <TabsContent value="parts">
          <Turn14StoreAvailability />
          <Turn14FeedDiagnostics />
          <div className="flex gap-3 mb-4 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input className="pl-10" placeholder="Search parts..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className="w-48"><SelectValue placeholder="All Categories" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
              </SelectContent>
            </Select>
            {lowStockCount > 0 && (
              <Button variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50" onClick={() => setShowLowStock(!showLowStock)}>
                <AlertTriangle className="w-4 h-4 mr-2" /> {lowStockCount} Low Stock
              </Button>
            )}
            <Button variant="outline" onClick={() => setCsvImportOpen(true)}>
              <Upload className="w-4 h-4 mr-2" /> Import CSV
            </Button>
            <Button variant="outline" onClick={()=>setTurn14ImportOpen(true)}>Import Turn 14</Button>
            <MotosportBrowseButton label="Browse MotoSport" onPick={pickPartFromCatalog} />
            <Button variant="outline" onClick={() => setPrintLabelsOpen(true)}>
              <Printer className="w-4 h-4 mr-2" /> Print Labels
            </Button>
            <Button onClick={openNewPart} className="bg-[#e20404] hover:bg-[#c00303] text-white">
              <Plus className="w-4 h-4 mr-2" /> Add Part
            </Button>
          </div>

          <PartsTable
            isLoading={partsLoading}
            parts={filteredParts}
            enginePlatforms={enginePlatforms}
            partKitsMap={partKitsMap}
            collapsedCategories={collapsedCategories}
            setCollapsedCategories={setCollapsedCategories}
            onEdit={openEditPart}
            onDelete={(id) => deletePartMutation.mutate(id)}
            onPrintLabel={(id) => { setLabelPreselectId(id); setPrintLabelsOpen(true); }}
            onDuplicate={openDuplicatePart}
          />
        </TabsContent>

        {/* ─── Labor Tab ─── */}
        <TabsContent value="labor">
          <div className="flex gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input className="pl-10" placeholder="Search labor items..." value={laborSearch} onChange={e => setLaborSearch(e.target.value)} />
            </div>
            <Button onClick={openNewLabor} className="bg-[#e20404] hover:bg-[#c00303] text-white">
              <Plus className="w-4 h-4 mr-2" /> Add Labor Item
            </Button>
          </div>

          <LaborTable
            isLoading={laborLoading}
            items={filteredLabor}
            collapsedCats={collapsedLaborCats}
            setCollapsedCats={setCollapsedLaborCats}
            onEdit={openEditLabor}
            onDelete={(id) => deleteLaborMutation.mutate(id)}
          />
        </TabsContent>

        {/* ─── Machining Tab ─── */}
        <TabsContent value="machining">
          <div className="flex gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input className="pl-10" placeholder="Search machining items..." value={machiningSearch} onChange={e => setMachiningSearch(e.target.value)} />
            </div>
            <Button onClick={openNewMachining} className="bg-[#e20404] hover:bg-[#c00303] text-white">
              <Plus className="w-4 h-4 mr-2" /> Add Machining Item
            </Button>
          </div>

          <MachiningTable
            isLoading={machiningLoading}
            items={filteredMachining}
            collapsedCats={collapsedMachiningCats}
            setCollapsedCats={setCollapsedMachiningCats}
            onEdit={openEditMachining}
            onDelete={(id) => deleteMachiningMutation.mutate(id)}
          />
        </TabsContent>

        {/* ─── Kits Tab ─── */}
        <TabsContent value="kits">
          <KitManager />
        </TabsContent>

        {/* ─── Cores Tab ─── */}
        <TabsContent value="cores">
          <CoreManager />
        </TabsContent>

        <TabsContent value="repairs">
          <ComponentRepairManager />
        </TabsContent>
      </Tabs>
      <Dialog open={machiningDialogOpen} onOpenChange={setMachiningDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingMachining ? "Edit Machining Item" : "New Machining Item"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="col-span-2"><Label>Name *</Label><Input value={machiningForm.name} onChange={e => setMachiningForm({...machiningForm, name: e.target.value})} placeholder="e.g. Bore & Hone, Head Surface" /></div>
            <div>
              <Label>Category</Label>
              <Select value={machiningForm.category} onValueChange={v => setMachiningForm({...machiningForm, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{MACHINING_CATEGORIES.map(c => <SelectItem key={c} value={c} className="capitalize">{c.replace("_"," ")}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Price ($) *</Label><Input type="number" value={machiningForm.price} onChange={e => setMachiningForm({...machiningForm, price: Number(e.target.value)})} min="0" step="0.01" /></div>
            <div>
              <Label>Cost Type</Label>
              <Select value={machiningForm.cost_type || "unspecified"} onValueChange={v => setMachiningForm({...machiningForm, cost_type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unspecified">Unspecified</SelectItem>
                  <SelectItem value="in_house">In-house</SelectItem>
                  <SelectItem value="outsourced">Outsourced</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={machiningForm.status} onValueChange={v => setMachiningForm({...machiningForm, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {machiningForm.cost_type === "outsourced" && (
              <div className="col-span-2"><Label>Default Vendor</Label><Input value={machiningForm.default_vendor || ""} onChange={e => setMachiningForm({...machiningForm, default_vendor: e.target.value})} placeholder="e.g. A1 Machine Shop" /></div>
            )}
            <div className="col-span-2"><Label>Description</Label><Textarea value={machiningForm.description} onChange={e => setMachiningForm({...machiningForm, description: e.target.value})} rows={2} placeholder="Describe what this machining operation covers..." /></div>
            <div className="col-span-2"><Label>Notes</Label><Textarea value={machiningForm.notes} onChange={e => setMachiningForm({...machiningForm, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMachiningDialogOpen(false)}>Cancel</Button>
            <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => saveMachiningMutation.mutate(machiningForm)} disabled={saveMachiningMutation.isPending}>
              {saveMachiningMutation.isPending ? "Saving..." : editingMachining ? "Save Changes" : "Create Machining Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Part Dialog */}
      <Dialog open={partDialogOpen} onOpenChange={setPartDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2">
              <DialogTitle>{editingPart ? "Edit Part" : "New Part"}</DialogTitle>
              <Button variant="outline" onClick={()=>setTurn14ImportOpen(true)}>Import Turn 14</Button>
            <MotosportBrowseButton label="Browse MotoSport" onPick={pickPartFromCatalog} />
            </div>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="col-span-2 border rounded-lg p-3 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div><strong className="text-sm">Turn 14 Dropshipping</strong><p className="text-xs text-slate-600">Direct-to-customer fulfillment for eligible paid website orders.</p></div>
                <Switch aria-label="Enable Turn 14 dropshipping" disabled={!partForm.turn14_item_id} checked={!!partForm.turn14_item_id&&!!partForm.turn14_dropship_enabled} onCheckedChange={v=>setPartForm(f=>({...f,turn14_dropship_enabled:v}))}/>
              </div>
              {partForm.turn14_item_id?<p className="text-xs text-green-700">Linked to Turn 14 item {partForm.turn14_item_id}. Enable and save to allow dropship review requests.</p>:<p className="text-xs text-amber-700">Not linked to Turn 14. Import and link this item first. The supplier part number alone is not a verified API link.</p>}
              <p className="text-xs text-slate-500">Supplier-backed website checkout and supplier order submission are not yet enabled.</p>
            </div>
            <div><Label>Elite Part Number *</Label><Input value={partForm.part_number} onChange={e => setPartForm({...partForm, part_number: e.target.value})} /></div>
            <div><Label>Elite Product Name *</Label><Input value={partForm.name} onChange={e => setPartForm({...partForm, name: e.target.value})} /></div>
            <div>
              <Label>Category</Label>
              <Select value={partForm.category} onValueChange={v => setPartForm({...partForm, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c.replace("_"," ")}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label>Supplier</Label>
                <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs text-[#e20404] hover:text-[#c00303]" onClick={() => setSupplierModalOpen(true)}>
                  <Plus className="w-3 h-3 mr-1" /> New Supplier
                </Button>
              </div>
              <Select value={partForm.supplier_id || ""} onValueChange={v => setPartForm({...partForm, supplier_id: v})}>
                <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>None</SelectItem>
                  {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Supplier Part # (Turn 14 SKU)</Label><Input value={partForm.turn14_item_id?(partForm.turn14_supplier_sku||partForm.supplier_part_number||""):(partForm.supplier_part_number??"")} disabled={!!partForm.turn14_item_id} onChange={e => setPartForm({...partForm, supplier_part_number: e.target.value})} /></div>
            <div><Label>Supplier Product Name</Label><Input value={partForm.supplier_product_name??""} onChange={e=>setPartForm(f=>({...f,supplier_product_name:e.target.value}))}/></div>
            <div><Label>Manufacturer Part Number</Label><Input value={partForm.manufacturer_part_number??""} onChange={e=>setPartForm(f=>({...f,manufacturer_part_number:e.target.value}))}/></div>
            <div><Label>Storage Location</Label><Input value={partForm.location} onChange={e => setPartForm({...partForm, location: e.target.value})} placeholder="e.g. Shelf A3" /></div>
            <div>
              <Label>Purchase Cost per Item ($)</Label>
              <Input
                type="number"
                value={partForm.unit_cost}
                onChange={e => {
                  const cost = e.target.value;
                  const updates = { unit_cost: cost };
                  if (partForm.use_markup) updates.sell_price = calcSellPrice((Number(cost) || 0) + (Number(partForm.shipping_cost) || 0), partForm.markup_percentage);
                  setPartForm(f => ({...f, ...updates}));
                }}
              />
            </div>
            <div>
              <Label>Shipping / Landed Cost per Item ($)</Label>
              <Input
                type="number"
                value={partForm.shipping_cost}
                onChange={e => {
                  const ship = e.target.value;
                  const updates = { shipping_cost: ship };
                  if (partForm.use_markup) updates.sell_price = calcSellPrice((Number(partForm.unit_cost) || 0) + (Number(ship) || 0), partForm.markup_percentage);
                  setPartForm(f => ({...f, ...updates}));
                }}
                min="0"
                step="0.01"
                placeholder="0"
              />
            </div>
            <div>
              <Label>Total Landed Cost ($)</Label>
              <Input
                value={((Number(partForm.unit_cost) || 0) + (Number(partForm.shipping_cost) || 0)).toFixed(2)}
                disabled
                className="bg-slate-50 text-slate-500"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label>Base Sell Price ($)</Label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">% Markup</span>
                  <Switch
                    checked={!!partForm.use_markup}
                    onCheckedChange={v => {
                      const updates = { use_markup: v };
                      if (v) updates.sell_price = calcSellPrice((Number(partForm.unit_cost) || 0) + (Number(partForm.shipping_cost) || 0), partForm.markup_percentage);
                      setPartForm(f => ({...f, ...updates}));
                    }}
                  />
                </div>
              </div>
              {partForm.use_markup ? (
                <div className="flex gap-2 items-center">
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      value={partForm.markup_percentage}
                      onChange={e => {
                        const pct = e.target.value;
                        setPartForm(f => ({
                          ...f,
                          markup_percentage: pct,
                          sell_price: calcSellPrice((Number(f.unit_cost) || 0) + (Number(f.shipping_cost) || 0), pct),
                        }));
                      }}
                      min="0"
                      step="1"
                      placeholder="50"
                    />
                    <Percent className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <span className="text-sm text-slate-500 whitespace-nowrap">
                    = ${calcSellPrice((Number(partForm.unit_cost) || 0) + (Number(partForm.shipping_cost) || 0), partForm.markup_percentage).toFixed(2)}
                  </span>
                </div>
              ) : (
                <Input
                  type="number"
                  value={partForm.sell_price}
                  onChange={e => setPartForm({...partForm, sell_price: e.target.value})}
                />
              )}
            </div>
            <div className="col-span-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm space-y-1"><div className="font-semibold text-slate-800">Price breakdown</div>{(()=>{const cost=(Number(partForm.unit_cost)||0)+(Number(partForm.shipping_cost)||0);const sell=Number(partForm.sell_price)||0;const profit=sell-cost;return <><div className="flex justify-between"><span>Total landed cost</span><strong>${cost.toFixed(2)}</strong></div><div className="flex justify-between"><span>Base selling price</span><strong>${sell.toFixed(2)}</strong></div><div className="flex justify-between"><span>Gross profit / markup</span><strong>${profit.toFixed(2)} / ${cost>0?(profit/cost*100).toFixed(1):"—"}%</strong></div><div className="flex justify-between border-t pt-1"><span>On a new estimate/invoice (+5%)</span><strong>${(sell*1.05).toFixed(2)}</strong></div></>})()}<p className="text-xs text-slate-600">Catalog price stays at the base selling price. The 5% allowance is added once on new estimates/invoices, not to inventory cost or existing documents.</p></div>
            <div><Label>Quantity On Hand</Label><Input type="number" value={partForm.quantity_on_hand} onChange={e => setPartForm({...partForm, quantity_on_hand: Number(e.target.value)})} /></div>
            <div><Label>Reorder Point</Label><Input type="number" value={partForm.reorder_point} onChange={e => setPartForm({...partForm, reorder_point: Number(e.target.value)})} /></div>
            <div><Label>Max Stock</Label><Input type="number" value={partForm.reorder_quantity} onChange={e => setPartForm({...partForm, reorder_quantity: Number(e.target.value)})} /></div>
            <div>
              <Label>Status</Label>
              <Select value={partForm.status} onValueChange={v => setPartForm({...partForm, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="discontinued">Discontinued</SelectItem>
                  <SelectItem value="special_order">Special Order</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Compatible Engine Platforms</Label>
              <p className="text-xs text-slate-400 mb-2">Tag this part as compatible with one or more engine platforms (year/make/model).</p>
              <div className="max-h-36 overflow-y-auto grid grid-cols-2 gap-1.5 p-2 border rounded-lg bg-slate-50">
                {sortedPlatforms.length === 0 && (
                  <p className="text-xs text-slate-400 col-span-2 py-2 text-center">No engine platforms configured.</p>
                )}
                {sortedPlatforms.map(p => {
                  const checked = (partForm.platform_ids || []).includes(p.id);
                  const years = p.year_range_start || p.year_range_end
                    ? `${p.year_range_start ?? ""}${p.year_range_end ? `–${p.year_range_end}` : ""}`
                    : "";
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-md border cursor-pointer text-xs ${checked ? "border-[#e20404] bg-[#e20404]/5" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => togglePlatform(p.id)} />
                      <span className="font-medium text-slate-700">{p.manufacturer}</span>
                      <span className="text-slate-500">{p.name}</span>
                      {years && <span className="text-slate-400">{years}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="col-span-2"><Label>Description</Label><Textarea value={partForm.description} onChange={e => setPartForm({...partForm, description: e.target.value})} rows={2} /></div>
            <div className="col-span-2 rounded-lg border p-4 space-y-3">
              <div className="flex items-center justify-between"><div><strong>Website Store</strong><p className="text-xs text-slate-500">Manage this product's customer-facing website listing.</p></div><label className="flex gap-2 items-center text-sm"><Switch checked={!!partForm.website_published} onCheckedChange={v=>setPartForm(f=>({...f,website_published:v}))}/> Publish</label></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><Label>Website Product Name</Label><Input value={partForm.website_store_name??""} placeholder={partForm.name||"Product name"} onChange={e=>setPartForm(f=>({...f,website_store_name:e.target.value}))}/></div>
                <div><Label>Brand</Label><Input value={partForm.website_brand??""} onChange={e=>setPartForm(f=>({...f,website_brand:e.target.value}))}/></div>
                <div><Label>Website Selling Price ($)</Label><Input type="number" min="0" step="0.01" value={partForm.sell_price??""} onChange={e=>setPartForm(f=>({...f,sell_price:e.target.value,use_markup:false}))}/></div>
                <div><Label>Stock Policy</Label><Select value={partForm.website_inventory_policy||"tracked"} onValueChange={v=>setPartForm(f=>({...f,website_inventory_policy:v}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="tracked">Track shop stock</SelectItem><SelectItem value="unlimited">Made to order / unlimited</SelectItem></SelectContent></Select></div>
                <div className="sm:col-span-2"><Label>Primary Image URL</Label><Input value={partForm.website_image_url??""} onChange={e=>setPartForm(f=>({...f,website_image_url:e.target.value}))}/></div>
                <div className="sm:col-span-2"><Label>Additional Image URLs (one per line)</Label><Textarea rows={2} value={(partForm.website_images||[]).join("\n")} onChange={e=>setPartForm(f=>({...f,website_images:e.target.value.split("\n").map(s=>s.trim()).filter(Boolean)}))}/></div>
                <div className="sm:col-span-2"><Label>Website Description</Label><Textarea rows={3} value={partForm.website_description??""} onChange={e=>setPartForm(f=>({...f,website_description:e.target.value}))}/></div>
              </div>
              {partForm.turn14_item_id&&<p className="text-xs text-slate-600">Turn 14 supplier stock: {Number(partForm.turn14_available_quantity)||0} · Physical shop stock: {Number(partForm.quantity_on_hand)||0} · MAP: ${Number(partForm.turn14_map_price||0).toFixed(2)}</p>}
              <p className="text-xs text-slate-500">Supplier stock is not added to physical shop inventory. Made-to-order does not automatically enable Turn 14 checkout fulfillment.</p>
            </div>
            <div className="col-span-2"><Label>Notes</Label><Textarea value={partForm.notes} onChange={e => setPartForm({...partForm, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPartDialogOpen(false)}>Cancel</Button>
            <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => savePartMutation.mutate(partForm)} disabled={savePartMutation.isPending||(!!partForm.website_published&&(!Number(partForm.sell_price)||Number(partForm.sell_price)<Number(partForm.turn14_map_price||0)))}>
              {savePartMutation.isPending ? "Saving..." : editingPart ? "Save Changes" : "Create Part"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Labor Dialog */}
      <Dialog open={laborDialogOpen} onOpenChange={setLaborDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingLabor ? "Edit Labor Item" : "New Labor Item"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="col-span-2"><Label>Name *</Label><Input value={laborForm.name} onChange={e => setLaborForm({...laborForm, name: e.target.value})} placeholder="e.g. Engine Assembly & Dyno" /></div>
            <div>
              <Label>Category</Label>
              <Select value={laborForm.category} onValueChange={v => setLaborForm({...laborForm, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{LABOR_CATEGORIES.map(c => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Price ($) *</Label><Input type="number" value={laborForm.price} onChange={e => setLaborForm({...laborForm, price: Number(e.target.value)})} min="0" step="0.01" /></div>
            <div>
              <Label>Status</Label>
              <Select value={laborForm.status} onValueChange={v => setLaborForm({...laborForm, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2"><Label>Description</Label><Textarea value={laborForm.description} onChange={e => setLaborForm({...laborForm, description: e.target.value})} rows={2} placeholder="Describe what this labor covers..." /></div>
            <div className="col-span-2"><Label>Notes</Label><Textarea value={laborForm.notes} onChange={e => setLaborForm({...laborForm, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLaborDialogOpen(false)}>Cancel</Button>
            <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => saveLaborMutation.mutate(laborForm)} disabled={saveLaborMutation.isPending}>
              {saveLaborMutation.isPending ? "Saving..." : editingLabor ? "Save Changes" : "Create Labor Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickCreateSupplierModal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        onCreated={(s) => setPartForm(f => ({ ...f, supplier_id: s.id }))}
      />
      <Turn14ImportModal open={turn14ImportOpen} onClose={()=>setTurn14ImportOpen(false)} onImported={()=>qc.invalidateQueries({queryKey:['parts']})}/>
      <PartCsvImportModal open={csvImportOpen} onClose={() => setCsvImportOpen(false)} />
      <PrintLabelsModal
        open={printLabelsOpen}
        onClose={() => { setPrintLabelsOpen(false); setLabelPreselectId(null); }}
        title="Print Part Labels"
        preselectId={labelPreselectId}
        items={filteredParts.map(p => ({
          id: p.id,
          code: p.part_number,
          name: p.name,
          location: p.location,
          platforms: (p.platform_ids || []).map(pid => {
            const pl = enginePlatforms.find(x => x.id === pid);
            if (!pl) return null;
            const years = pl.year_range_start || pl.year_range_end
              ? `${pl.year_range_start ?? ""}${pl.year_range_end ? `–${pl.year_range_end}` : ""}`
              : "";
            return `${pl.manufacturer} ${pl.name}${years ? ` ${years}` : ""}`;
          }).filter(Boolean).join(", "),
        }))}
      />
    </div>
  );
}