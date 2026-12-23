import React from "react";
import { Link } from "react-router-dom";
export default function SiteFinancingNotice() {
  return <main className="mx-auto max-w-3xl px-5 py-16 text-zinc-200">
    <Link to="/site/resources" className="text-sm text-red-400 underline">Resource Center</Link>
    <h1 className="mt-6 text-3xl font-bold text-white">An update on the Affordable Engine Fund</h1>
    <p className="mt-2 text-sm text-zinc-400">December 23, 2026</p>
    <div className="mt-6 space-y-5 leading-relaxed">
      <p>After careful consideration, Elite Engine Development has discontinued the Affordable Engine Fund, also known as the Engine Assistance Fund. Participation was lower than anticipated, and the expense and administrative upkeep required to sustain the program made it impractical to continue.</p>
      <p>Our commitment to the racing community has not changed. Elite remains devoted to helping racers in any way we can. Going forward, we will not offer new in-house financing and will work exclusively with trusted third-party financing partners.</p>
      <h2 className="text-xl font-semibold text-white">Financing options</h2>
      <ul className="list-disc space-y-1 pl-6"><li>Affirm</li><li>Klarna</li><li>Sunbit</li><li>Acorn Finance</li></ul>
      <p>Financing availability, approval, rates and terms depend on the purchase and the respective provider. Existing assistance awards and financing agreements remain subject to their agreed terms. New applications are closed.</p>
      <p><Link to="/site/inquiry" className="text-red-400 underline">Contact Elite</Link> to discuss the options available for your build.</p>
    </div>
  </main>;
}
