import {useQueryClient} from '@tanstack/react-query';
import React,{useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Download,ScanLine} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {buildLaserTagSvg,downloadLaserTagSvgContent,downloadLaserTagPngContent} from '@/lib/laserTagFile';
import {toast} from 'sonner';
export default function EngineTagFilesDialog({open,onClose,engine,head,caseComponent=null,platformName=''}){const [widthMm,setWidthMm]=useState(51),[heightMm,setHeightMm]=useState(19);const qc=useQueryClient();const busy=useRef(false);const [working,setWorking]=useState(false);
const download=async(kind,format='svg')=>{
 if(busy.current)return;
 const isHead=kind==='head',item=isHead?head:(caseComponent||engine);
 if(!item)return;
 busy.current=true;setWorking(true);
 try{
  const args={kind,displayId:isHead?item.component_code:engine?.eed_id||item.component_code,componentId:isHead?'':caseComponent?.component_code||'',serial:isHead?'':engine?.engine_serial_number||item.physical_serial_number||'',platform:platformName,widthMm,heightMm};
  let tagVersionId=(isHead?head?.current_tag_version_id:caseComponent?.current_tag_version_id)||'';
  if(!tagVersionId){
   if(!engine?.id)throw new Error('Link this engine before preparing its tag.');
   const initialized=await base44.functions.invoke('initializeEngineIdentity',{customer_engine_id:engine.id,tag_kind:kind,expected_component_id:(isHead?head:caseComponent)?.id||''});
   const fresh=initialized?.data||initialized;
   if(fresh?.error)throw new Error(fresh.error);
   const resolved=isHead?fresh?.head:fresh?.case_component;
   const expectedComponent=isHead?head:caseComponent;
   if(!resolved?.id||(expectedComponent&&resolved.id!==expectedComponent.id)||fresh?.engine?.id!==engine.id){
    throw new Error('The installed component changed. Reopen Laser Tag Files before downloading.');
   }
   tagVersionId=resolved.current_tag_version_id;
   if(!tagVersionId)throw new Error('The tag version could not be prepared.');
   for(const key of ['engine-components','engine-heads','customer-engines','customer-engines-identity','all-engines-for-eed'])qc.invalidateQueries({queryKey:[key]});
   if(!isHead){args.componentId=resolved.component_code||args.componentId;args.serial=resolved.physical_serial_number||args.serial;}
  }
  const res=await base44.functions.invoke('saveIdentityTagSnapshot',{tag_version_id:tagVersionId});
  const code=res?.data?.short_scan_code||res?.short_scan_code;
  if(!code)throw new Error('Short scan code unavailable');
  args.tagCode=code;args.barcodeInverted=true;
  const svg=buildLaserTagSvg(args);
  try{await base44.functions.invoke('saveIdentityTagSnapshot',{tag_version_id:tagVersionId,svg_snapshot:svg,width_mm:widthMm,height_mm:heightMm,template_version:'elite-landscape-simple-compact-border-v9'});}
  catch{toast.warning('Elite could not save a copy of this tag file.');}
  if(format==='png')await downloadLaserTagPngContent(svg,args);else downloadLaserTagSvgContent(svg,args);
 }catch(e){toast.error(e?.response?.data?.error||e.message||'Could not prepare the laser tag');}
 finally{busy.current=false;setWorking(false);}
};return <Dialog open={open} onOpenChange={next=>!next&&onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Laser Engraving Files</DialogTitle></DialogHeader><div className="space-y-4"><div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600"><p className="font-semibold text-slate-900">Elite QR identity tags · LaserGRBL PNG or SVG</p><p className="mt-1">The enlarged 15 mm QR uses a simple 21 × 21 grid and works with phone cameras and 2D barcode scanners. Both read the same permanent short scan code. The laser removes the red anodizing around QR modules, leaving red modules on silver for better contrast. Keep the four-module clear border around the QR and test on actual aluminum before a batch. Use a high-contrast matte finish. Landscape 51 × 19 mm artwork keeps clearance around both existing 3 mm end holes.</p></div><div className="grid grid-cols-2 gap-3"><div><Label>Tag width (mm)</Label><Input type="number" min="51" max="100" value={widthMm} onChange={e=>setWidthMm(Number(e.target.value)||60)}/></div><div><Label>Tag height (mm)</Label><Input type="number" min="19" max="60" value={heightMm} onChange={e=>setHeightMm(Number(e.target.value)||25)}/></div></div><div className="grid sm:grid-cols-2 gap-3"><div className="rounded-xl border p-4"><div className="flex items-center gap-2"><ScanLine className="h-4 w-4 text-[#e20404]"/><p className="font-semibold">Case / Bottom End</p></div><p className="mt-2 font-mono font-bold text-lg">{engine?.eed_id||caseComponent?.component_code||'—'}</p><p className="text-xs text-slate-500">SN {engine?.engine_serial_number||caseComponent?.physical_serial_number||'—'}</p><Button className="mt-3 w-full" variant="outline" disabled={working||!engine?.id} onClick={()=>download('case','svg')}><Download className="h-4 w-4 mr-1"/>Download Case SVG</Button><Button className="mt-2 w-full" disabled={working||!engine?.id} onClick={()=>download('case','png')}><Download className="h-4 w-4 mr-1"/>Download Case PNG</Button></div><div className="rounded-xl border p-4"><div className="flex items-center gap-2"><ScanLine className="h-4 w-4 text-[#e20404]"/><p className="font-semibold">Cylinder Head</p></div><p className="mt-2 font-mono font-bold text-lg">{head?.component_code||'—'}</p><p className="text-xs text-slate-500">{head?.id?'Permanent random head ID':'No cylinder head is linked'}</p><Button className="mt-3 w-full" variant="outline" disabled={working||!head?.id} onClick={()=>download('head','svg')}><Download className="h-4 w-4 mr-1"/>Download Head SVG</Button><Button className="mt-2 w-full" disabled={working||!head?.id} onClick={()=>download('head','png')}><Download className="h-4 w-4 mr-1"/>Download Head PNG</Button></div></div></div></DialogContent></Dialog>}
