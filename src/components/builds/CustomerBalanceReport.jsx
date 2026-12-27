import React from "react";
import { balanceGram as grams, balanceRows, inline4Residual } from "../../lib/engineBalanceLayout.js";

export const customerBalancePrintStyle = `
@page { size: letter portrait; margin: .45in; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10pt Arial, sans-serif; color: #191919; background: white; }
.report { max-width: 7.6in; margin: 0 auto; padding: 4pt 8pt; }
.report-head { padding: 0 0 10pt; border-bottom: 3px solid #d91018; }
.report-logo { display: block; max-width: 150pt; max-height: 38pt; object-fit: contain; object-position: left center; margin-bottom: 6pt; }
.brand { margin: 0 0 3pt; font-weight: bold; color: #a31318; letter-spacing: .08em; text-transform: uppercase; font-size: 8.5pt; }
h1 { font-size: 23pt; margin: 0 0 3pt; }
h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: .035em; color: #a31318; margin: 12pt 0 4pt; }
p { margin: 0; line-height: 1.35; }
.report-meta { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5pt 12pt; margin: 9pt 0 0; }
.report-meta dt { color: #454545; font-size: 8pt; }
.report-meta dd { margin: 1pt 0 0; font-weight: bold; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; margin-top: 4pt; font-variant-numeric: tabular-nums; font-size: 9pt; }
td, th { border-bottom: 1px solid #d6d9de; padding: 3pt 5pt; text-align: right; }
th:first-child { text-align: left; }
thead th, tfoot th, tfoot td { font-weight: bold; }
thead { background: #eef0f3; }
tfoot th, tfoot td { border-top: 1.5px solid #343434; }
.group th { background: #f4f5f6; text-transform: uppercase; font-size: 8pt; letter-spacing: .035em; text-align: left; padding: 4pt 5pt; }
.component th { font-weight: normal; }
.total { background: #eef0f3; font-weight: bold; }
.total th, .total td { border-top: 1px solid #8c9299; }
.status { font-weight: bold; white-space: nowrap; }
.met { color: #185c3b; }
.missed { color: #a31318; }
.note { margin-top: 6pt; font-size: 8.5pt; color: #393939; }
.callout { padding: 5pt 7pt; border-left: 3px solid #a31318; background: #f7f7f7; margin-top: 6pt; font-size: 9pt; }
footer { border-top: 1px solid #bcbcbc; padding-top: 6pt; margin-top: 7pt; color: #454545; font-size: 8pt; }
tr, header, footer, .summary { break-inside: avoid; }
thead { display: table-header-group; }
`;

const fmt=n=>Number.isFinite(n)?grams(n):"—";
const sum=values=>values.reduce((a,b)=>a+b,0);
const avg=values=>Math.round(sum(values)/values.length);

// Translate the selected layout into customer-visible, cylinder-indexed masses.
// Do not reveal shop part labels, machining permissions, or internal notes.
// Mirrors the calculator's version-specific assignment conventions.
export function customerBalanceComponents(data,plan) {
  if(!data||!plan)return null;
  try {
    const rows=balanceRows.map(k=>{
      const piston=data.pistons[plan.p[k]], rod=data.rods[plan.r[k]];
      const hardware=data.hardware?.[(data.locks?data.pairRings:data.pairedPistonParts)?plan.p[k]:k]||piston;
      const pins=data.pins[plan.i[k]].mass;
      const locks=data.locks?data.locks[plan.l[k]].mass:hardware.locks;
      const shells=data.locks?data.bearings[plan.b[k]].mass:data.bearings[k];
      const bolts=data.bolts?data.bolts[plan.t[k]].mass:null;
      const barePiston=piston.mass;
      const adjustedPiston=barePiston-plan.delta[k];
      const row={barePiston,adjustedPiston,pins,rings:hardware.rings,locks,smallEnd:rod.small,bigEnd:rod.big,shells,bolts};
      // Never show a breakdown that disagrees with the selected saved plan.
      const rec=[adjustedPiston,pins,row.rings,locks,rod.small];
      const rot=[rod.big,shells,...(bolts===null?[]:[bolts])];
      if(![barePiston,...rec,...rot].every(Number.isFinite)||sum(rec)!==plan.final[k]||sum(rot)!==plan.rot[k])throw Error("inconsistent component totals");
      return row;
    });
    return rows;
  } catch {return null;}
}

function TargetRow({label,values,spread,target}){
  const set=Number.isFinite(target),met=set&&spread<=target;
  return <tr><th scope="row">{label}</th><td>{fmt(Math.min(...values))} – {fmt(Math.max(...values))}</td><td>{fmt(avg(values))}</td><td><strong>{fmt(spread)}</strong></td><td>{set?fmt(target):"Not set"}</td><td className={"status "+(set?(met?"met":"missed"):"")}>{set?(met?"Within target":"Above target"):"Not evaluated"}</td></tr>;
}
function MassRow({label,values,total=false}){
  return <tr className={total?"total":"component"}><th scope="row">{label}</th>{values.map((n,i)=><td key={i}>{fmt(n)}</td>)}</tr>;
}

export default function CustomerBalanceReport({ plan, data, logoUrl, reference, printed }) {
  const projected=plan.delta.some(n=>n>0);
  const linked=!!reference;
  const components=customerBalanceComponents(data,plan);
  const info=[
    ["Report type", linked?"Saved build layout":"Bench worksheet · not assigned to a build"],
    ["Printed",printed],
    ["Customer",reference?.customerName],
    ["Job",reference?.jobNumber],["Build",reference?.buildNumber],["EED engine ID",reference?.eedId],
    ["Engine",reference?.engine],["Engine serial",reference?.serial],
  ].filter(([,value])=>value);
  const massValues=key=>components.map(row=>row[key]);
  const residual=data?.phaseMode==="inline180"?[inline4Residual(plan.final).pairGap,inline4Residual(plan.rot).pairGap]:null;
  return <article className="report">
    <header className="report-head">
      {logoUrl&&<img className="report-logo" src={logoUrl} alt="Elite Engine Development logo"/>}
      <p className="brand">Elite Engine Development</p>
      <h1>Engine Balance Report</h1>
      <p>Precision component weight matching · four-cylinder engine · all measurements in grams</p>
    </header>
    <dl className="report-meta">{info.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {projected&&<p className="callout"><strong>Projected layout:</strong> Reciprocating weights are projected after planned adjustments. They are not post-adjustment measurements.</p>}
    <div className="summary">
      <h2>Matching summary {projected?"· projected":""}</h2>
      <table aria-label="Matching summary and targets"><thead><tr><th scope="col">Assembly</th><th scope="col">Range (g)</th><th scope="col">Mean</th><th scope="col">Spread</th><th scope="col">Target ≤</th><th scope="col">Result</th></tr></thead><tbody>
        <TargetRow label="Reciprocating" values={plan.final} spread={plan.recSpread} target={data?.recTarget}/>
        <TargetRow label="Rotating" values={plan.rot} spread={plan.rotSpread} target={data?.rotTarget}/>
      </tbody></table>
      <p className="note">Spread (heaviest − lightest). Targets are shop worksheet tolerances, not OEM specifications.</p>
      {(plan.recExcess>0||plan.rotExcess>0)&&<p className="note">{plan.recExcess>0&&plan.rotExcess>0?"Both weight spreads are":plan.recExcess>0?"The reciprocating spread is":"The rotating spread is"} above the worksheet target.</p>}
    </div>
    <h2>{projected?"Projected cylinder weights":"Cylinder weights for this layout"}</h2>
    <table aria-label="Cylinder weights in grams">
      <thead><tr><th scope="col">Component / assembly (g)</th>{balanceRows.map(i=><th key={i} scope="col">Cylinder {i+1}</th>)}</tr></thead>
      <tbody>
        {components&&<>
          <tr className="group"><th colSpan={5}>Reciprocating component weights</th></tr>
          <MassRow label={projected?"Piston (recorded)":"Piston"} values={massValues("barePiston")}/>
          {projected&&<MassRow label="Piston (projected)" values={massValues("adjustedPiston")}/>}
          <MassRow label="Wrist pin" values={massValues("pins")}/>
          <MassRow label="Ring pack" values={massValues("rings")}/>
          <MassRow label="Pin locks / buttons" values={massValues("locks")}/>
          <MassRow label={data.rodWeightMode==="derived"?"Rod small end (calculated)":"Rod small end"} values={massValues("smallEnd")}/>
        </>}
        <MassRow label={projected?"Reciprocating total (projected)":"Reciprocating total"} values={plan.final} total/>
        <MassRow label="Difference from lightest" values={plan.final.map(n=>n-Math.min(...plan.final))}/>
        {components&&<>
          <tr className="group"><th colSpan={5}>Rotating component weights</th></tr>
          <MassRow label="Rod big end" values={massValues("bigEnd")}/>
          <MassRow label="Bearing shell pair" values={massValues("shells")}/>
          {data.bolts&&<MassRow label="Rod bolt set" values={massValues("bolts")}/>}
        </>}
        <MassRow label="Rotating total" values={plan.rot} total/>
        <MassRow label="Difference from lightest" values={plan.rot.map(n=>n-Math.min(...plan.rot))}/>
      </tbody>
    </table>
    {data?.rodWeightMode==="derived"&&<p className="note">Rod small-end mass is calculated from measured total rod weight minus measured big-end weight.</p>}
    {data?.rodBoltsIncluded&&<p className="note">Rod bolts were included in the measured rod weights; no separate bolt weight was added.</p>}
    {data&&!data.bolts&&!data.rodBoltsIncluded&&<p className="note">Separate bolt weights were not recorded for this worksheet.</p>}
    {residual&&<p className="note"><strong>Opposing-cylinder pair difference (1 + 4 vs. 2 + 3):</strong> {fmt(residual[0])} g reciprocating · {fmt(residual[1])} g rotating, for the recorded 180° crank layout.</p>}
    <p className="note">Reciprocating weight is the mass that moves up and down. Rotating weight is the portion assigned to the crank end of each rod assembly. This report documents component matching, not dynamic crankshaft balancing or a certification of installed condition.</p>
    <footer>ELITE ENGINE DEVELOPMENT &nbsp; | &nbsp; eliteenginedevelopment.com</footer>
  </article>;
}
