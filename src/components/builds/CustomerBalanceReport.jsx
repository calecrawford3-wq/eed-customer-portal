import React from "react";
import { balanceGram as grams, balanceRows } from "../../lib/engineBalanceLayout.js";

export const customerBalancePrintStyle = `
@page { size: letter portrait; margin: .55in; }
* { box-sizing: border-box; }
body { margin: 0; font: 11pt Arial, sans-serif; color: #191919; background: white; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.report { max-width: 7.4in; margin: 0 auto; padding: 12pt; }
.report-head { padding: 0 0 15pt; border-bottom: 3px solid #d91018; }
.report-logo { display: block; max-width: 175pt; max-height: 44pt; object-fit: contain; object-position: left center; margin-bottom: 10pt; }
.brand { margin: 0 0 3pt; font-weight: bold; color: #a31318; letter-spacing: .08em; text-transform: uppercase; font-size: 9pt; }
h1 { font-size: 25pt; margin: 0 0 5pt; }
h2 { font-size: 13pt; margin: 17pt 0 7pt; }
p { margin: 0; line-height: 1.45; }
.report-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 9pt 15pt; margin: 14pt 0 0; }
.report-meta dt { color: #454545; font-size: 9pt; }
.report-meta dd { margin: 2pt 0 0; font-weight: bold; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; margin-top: 8pt; font-variant-numeric: tabular-nums; }
td, th { border-bottom: 1px solid #c5c5c5; padding: 9pt 6pt; text-align: right; }
th:first-child { text-align: left; }
thead th, tfoot th, tfoot td { font-weight: bold; }
thead { background: #f3f4f6; }
tfoot th, tfoot td { border-top: 2px solid #343434; }
.note { margin-top: 12pt; font-size: 10pt; }
footer { border-top: 1px solid #bcbcbc; padding-top: 8pt; margin-top: 19pt; color: #454545; font-size: 9pt; }
tr, header, footer { break-inside: avoid; }
`;

export default function CustomerBalanceReport({ plan, logoUrl, reference, printed }) {
  const projected=plan.delta.some(n=>n>0);
  const linked=!!reference;
  const info=[
    ["Report type", linked?"Saved build layout":"Bench worksheet · not assigned to a build"],
    ["Printed",printed],
    ["Job",reference?.jobNumber],["Build",reference?.buildNumber],["EED engine ID",reference?.eedId],
    ["Engine",reference?.engine],["Engine serial",reference?.serial],
  ].filter(([,value])=>value);
  return <article className="report">
    <header className="report-head">
      {logoUrl&&<img className="report-logo" src={logoUrl} alt="Elite Engine Development logo"/>}
      <p className="brand">Elite Engine Development</p>
      <h1>Engine Balance Report</h1>
      <p>Four-cylinder component weight matching</p>
    </header>
    <dl className="report-meta">{info.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    <h2>{projected?"Projected cylinder weights":"Cylinder weights for this layout"}</h2>
    {projected&&<p>Reciprocating weights are projected after planned adjustments. They are not post-adjustment measurements.</p>}
    <table aria-label="Cylinder weights in grams"><thead><tr><th scope="col">Cylinder</th><th scope="col">Reciprocating (g)</th><th scope="col">Rotating (g)</th></tr></thead>
      <tbody>{balanceRows.map(i=><tr key={i}><th scope="row">{i+1}</th><td>{grams(plan.final[i])}</td><td>{grams(plan.rot[i])}</td></tr>)}</tbody>
      <tfoot><tr><th scope="row">Spread (heaviest − lightest)</th><td>{grams(plan.recSpread)}</td><td>{grams(plan.rotSpread)}</td></tr></tfoot>
    </table>
    {(plan.recExcess>0||plan.rotExcess>0)&&<p className="note">{plan.recExcess>0&&plan.rotExcess>0?"Both weight spreads are":plan.recExcess>0?"The reciprocating spread is":"The rotating spread is"} above the worksheet target.</p>}
    <p className="note">Reciprocating weight is the mass that moves up and down. Rotating weight is the portion assigned to the crank end of each rod assembly. This report documents component matching, not dynamic crankshaft balancing.</p>
    <footer>ELITE ENGINE DEVELOPMENT &nbsp; | &nbsp; eliteenginedevelopment.com</footer>
  </article>;
}
