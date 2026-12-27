import React from "react";
import {usePublicCompanyLogo} from "@/hooks/useCompanyLogo";

const SPEC_TYPES = {stock:"Stock",stage_1:"Stage 1",stage_2:"Stage 2",stage_3:"Stage 3",contract:"Contract",custom:"Custom"};
const red="#a31318", ink="#191919", muted="#454545", border="#d1d5db";
const sectionStyle={marginTop:"17pt",breakInside:"avoid"};
const sectionTitle={fontSize:"12pt",fontWeight:700,color:red,letterSpacing:".045em",textTransform:"uppercase",margin:"0 0 7pt",borderBottom:"1px solid "+border,paddingBottom:"5pt"};
const grid=(columns)=>({display:"grid",gridTemplateColumns:"repeat("+columns+",minmax(0,1fr))",gap:"8pt 14pt"});
const cell={padding:"6pt 5pt",borderBottom:"1px solid "+border,textAlign:"center",fontSize:"10pt",fontVariantNumeric:"tabular-nums"};
const display=value=>value===null||value===undefined||value===""?"—":value;
function Field({label,value}) {
  return <div style={{minWidth:0}}><div style={{color:muted,fontSize:"9pt",marginBottom:"2pt"}}>{label}</div><div style={{fontWeight:700,overflowWrap:"anywhere",fontSize:"11pt"}}>{display(value)}</div></div>;
}
function Section({title,children}) {
  return <section style={sectionStyle}><h2 style={sectionTitle}>{title}</h2>{children}</section>;
}
export default function PrintableBuildSheet({build,platform,specSheet}) {
  const {logoUrl}=usePublicCompanyLogo();
  const engine=[platform?.manufacturer,platform?.name,platform?.displacement_cc?platform.displacement_cc+" cc":null].filter(Boolean).join(" · ");
  const spec=specSheet?.spec_type;
  const specType=SPEC_TYPES[spec]||spec;
  const withUnit=(value,unit)=>display(value)==="—"?"—":value+" "+unit;
  return <article className="elite-build-sheet" style={{maxWidth:"7.4in",width:"100%",margin:"0 auto",padding:"12pt",boxSizing:"border-box",background:"white",color:ink,font:"11pt Arial, sans-serif",lineHeight:1.35}}>
    <div style={{paddingBottom:"15pt",borderBottom:"3px solid #d91018",breakInside:"avoid"}}>
      {logoUrl&&<img src={logoUrl} alt="Elite Engine Development logo" style={{display:"block",maxWidth:"175pt",maxHeight:"44pt",objectFit:"contain",objectPosition:"left center",marginBottom:"10pt"}}/>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",gap:"12pt"}}>
        <div style={{minWidth:0}}>
          <div style={{fontSize:"9pt",fontWeight:700,color:red,letterSpacing:".08em",textTransform:"uppercase"}}>Elite Engine Development</div>
          <h1 style={{fontSize:"25pt",margin:"0 0 5pt",fontWeight:700,lineHeight:1.15}}>Engine Build Sheet</h1>
          <div style={{color:muted}}>{engine||"Engine specifications & service record"}</div>
        </div>
        {specType&&<div style={{border:"1px solid "+red,color:red,padding:"6pt 9pt",fontWeight:700,fontSize:"10pt",textAlign:"center",maxWidth:"32%",overflowWrap:"anywhere"}}>{specType}</div>}
      </div>
    </div>
    <Section title="Engine identification">
      <div style={grid(2)}>
        <Field label="Customer" value={build.customer_name}/><Field label="Engine serial number" value={build.engine_serial_number}/>
        <Field label="EED engine ID" value={build.eed_id}/><Field label="Build number" value={build.build_number}/>
        <Field label="Invoice number" value={build.invoice_number}/><Field label="Build date" value={build.start_date||build.completion_date||build.created_date?.slice(0,10)}/>
        {build.transmission_type&&<Field label="Transmission" value={build.transmission_type}/>}
        {build.application&&<Field label="Application" value={build.application}/>}
      </div>
    </Section>
    <Section title="Engine specifications">
      <div style={grid(3)}>
        <Field label="Bore" value={withUnit(specSheet?.specs?.block?.bore_diameter_mm,"mm")}/>
        <Field label="Stroke" value={withUnit(specSheet?.specs?.rotating_assembly?.stroke_mm,"mm")}/>
        <Field label="Maximum RPM" value={build.max_rpm?.toLocaleString("en-US")}/>
      </div>
    </Section>
    <Section title="Maintenance & service">
      <div style={grid(2)}>
        <Field label="Refresh interval" value={build.refresh_interval}/><Field label="Oil change interval" value={build.oil_change_interval}/>
        <Field label="Recommended oil" value={build.oil_recommendation}/><Field label="Spark plug" value={build.spark_plug_recommendation}/>
      </div>
    </Section>
    <Section title="Recorded valve lash">
      <table aria-label="Recorded valve lash" style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed"}}>
        <thead><tr style={{background:"#f3f4f6"}}><th scope="col" style={{...cell,textAlign:"left",width:"17%"}}>Valve</th>{Array.from({length:8},(_,i)=><th key={i} scope="col" style={cell}>{i+1}</th>)}</tr></thead>
        <tbody>{[["Intake",build.valve_lash_intake],["Exhaust",build.valve_lash_exhaust]].map(([label,values])=><tr key={label}><th scope="row" style={{...cell,textAlign:"left",fontWeight:700}}>{label}</th>{Array.from({length:8},(_,i)=><td key={i} style={cell}>{display(values?.["valve_"+(i+1)])}</td>)}</tr>)}</tbody>
      </table>
      <div style={{fontSize:"9pt",marginTop:"5pt",color:muted}}>A dash indicates a value that has not been recorded.</div>
    </Section>
    <div style={{borderTop:"1px solid "+border,paddingTop:"8pt",marginTop:"19pt",color:muted,fontSize:"9pt",display:"flex",flexWrap:"wrap",justifyContent:"space-between",gap:"6pt",breakInside:"avoid"}}>
      <span>ELITE ENGINE DEVELOPMENT &nbsp; | &nbsp; eliteenginedevelopment.com</span><span>Printed: {new Date().toLocaleDateString("en-US")}</span>
    </div>
  </article>;
}
