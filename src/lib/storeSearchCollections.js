const page=(slug)=>'/parts/'+slug+'.html';
export const partsGuideHref=page('micro-sprint-parts');
export const collections=[
 {"slug":"micro-sprint-cooling-systems","label":"Cooling system parts","title":"Micro Sprint Cooling Parts for GSX-R600 & Yamaha R6","heading":"Micro Sprint Cooling Parts for GSX-R600 & Yamaha R6","description":"Find -12AN Hyper Racing water pump covers and thermostat housings, plus JOES front coolant housings and fittings for compatible Suzuki and Yamaha micro sprint builds.","intro":"Find -12AN Hyper Racing water pump covers and thermostat housings, plus JOES front coolant housings and fittings for compatible Suzuki and Yamaha micro sprint builds.","groups":[{"label":"Water pump covers","skus":["816-1123","816-1121"],"note":"Select by engine; these are covers, not complete water pumps."},{"label":"Thermostat housings","skus":["816-1113","816-1110"],"note":"Match the engine and −12AN cooling line."},{"label":"Front water housings and fittings","skus":["36010","36011","42735"],"note":"Match the ports and threads before ordering; Suzuki and Yamaha parts differ."}],"guide":[["Check the coolant ports","Match the engine, hose size and radiator layout. A -12AN pump cover does not make the other ports on the engine -12AN."]],"links":[["Shop all parts","/site/store"]]},
 {"slug":"micro-sprint-exhaust-engine-mounts","label":"ERC exhausts and engine mounts","title":"ERC Micro Sprint Exhausts & JOES Engine Mounts","heading":"ERC Micro Sprint Exhausts & JOES Engine Mounts","description":"Compare ERC down-swept and up-swept stainless exhausts, Yamaha R6 port adapters, and JOES chassis mounts for Suzuki GSX-R600 and Yamaha R6 micro sprints.","intro":"Compare ERC down-swept and up-swept stainless exhausts, Yamaha R6 port adapters, and JOES chassis mounts for Suzuki GSX-R600 and Yamaha R6 micro sprints.","groups":[{"label":"ERC stainless exhaust systems","skus":["600-5010","600-5011"],"note":"Both include four Yamaha port adapters. Neither is the Yamaha R6 Outlaw system."},{"label":"ERC exhaust adapters and reducer","skus":["600-5751","600-5755"],"note":"Yamaha port adapters are a set of four. The reducer is a separate part."},{"label":"JOES engine cradles","skus":["25890","25880-V2"],"note":"Select by engine and confirm chassis rail spacing."},{"label":"Breather and valve cover parts","skus":["636-600","816-088","557-600"],"note":"The Suzuki lower mount and upper -6AN vent cover are sold separately. The Yamaha valve cover plate is a different part."}],"guide":[["Choose by chassis and class","Check the exhaust routing, chassis clearance and class rules. Match the part number before replacing an existing system."]],"links":[["Shop all parts","/site/store"]]},
 {slug:'micro-sprint-fuel-pumps',label:'Fuel pumps',title:'Micro Sprint Fuel Pumps | Walbro GSL392 & DeatschWerks',heading:'Micro Sprint Fuel Pumps',description:'Compare the Walbro GSL392 and DeatschWerks 9-250 inline fuel pumps for a 600cc micro sprint. Check fuel compatibility, pressure and fittings before ordering.',
  intro:'Replacing an external fuel pump on a Suzuki GSX-R600 or Yamaha R6 micro sprint? Start with the fuel, operating pressure and plumbing your car already runs. These universal 12-volt inline pumps are options for custom systems; neither is a stock motorcycle tank-pump replacement.',
  groups:[
   {label:'Walbro GSL392 inline fuel pump',skus:['GSL392'],note:'Choose the exact GSL392 when matching an existing Walbro installation or a build sheet that calls for this pump. Check the inlet and outlet hardware on your car.'},
   {label:'DeatschWerks 9-250 inline fuel pump',skus:['9-250'],note:'The 9-250 is the pump, not the mounting bracket. Check the current fuel compatibility and fittings against your build before swapping.'}
  ],
  guide:[
   ['Compare at the pressure you run','Compare pump flow at the fuel pressure and supply voltage your setup actually uses, not just the headline LPH rating. Check the manufacturer’s flow sheet; the two pumps are not automatically interchangeable.'],
   ['Gasoline, ethanol blends, or methanol?','Check the pump manufacturer’s approval for your fuel. A listing that says gasoline or E85 does not establish methanol compatibility. If your car runs methanol, start with the Elite FDS overview or ask the builder who set up your system.'],
   ['What to check before ordering','Check the fittings, filter and regulator requirements, mounting space, electrical supply, and your class rules. The product page shows the exact SKU and current ordering options.']
  ],links:[['Fuel injectors',page('micro-sprint-fuel-injectors')],['Fuel pressure regulators',page('micro-sprint-fuel-pressure-regulators')],['Elite FDS fuel delivery','/site/injection']]},
 {slug:'micro-sprint-fuel-injectors',label:'Fuel injectors',title:'Micro Sprint Fuel Injectors | GSX-R600 & Yamaha R6 Race Setups',heading:'Micro Sprint Fuel Injectors',
  description:'Compare DeatschWerks 60 lb short EV1 and tall USCAR injectors and 48 mm DW550 options for compatible custom GSX-R600 and Yamaha R6 micro sprint systems.',
  intro:'Start with the fuel rail, connector and calibration on the car. A Yamaha R6 or Suzuki GSX-R600 race build can use a different rail or harness from the OEM bike. Match the exact injector your builder or tuner specifies.',
  groups:[
   {label:'DeatschWerks short EV1 60 lb injectors',skus:['FI114962-60S-4','FI114962-60S-8'],note:'Short-body EV1 family for compatible custom setups. Pick the set count that matches your rail layout; do not assume OEM fitment.'},
   {label:'DeatschWerks tall USCAR 60 lb injectors',skus:['FI114961-60T-4','FI114961-60T-6','FI114961-60T-8'],note:'Tall USCAR family with separate four-, six-, and eight-injector sets. A tall USCAR injector is not a substitute for a short EV1 injector just because the advertised flow is the same.'},
   {label:'DeatschWerks DW550 48 mm universal injector',skus:['DW550-48-14-14-1'],note:'A separate universal single injector. Confirm connector, length, seals and calibration before choosing it.'}
  ],
  guide:[
   ['Match the physical injector','Check the connector, installed O-ring-to-O-ring length, rail and manifold fit, and the number of injectors required. Choose the exact set on the product page.'],
   ['Confirm the tune before changing injector families','The advertised flow rate alone will not tell your ECU how the injector behaves. Use the characterization for the exact part and have the tune checked for your fuel and pressure.']
  ],links:[['Inline fuel pumps',page('micro-sprint-fuel-pumps')],['Elite FDS fuel delivery','/site/injection']]},
 {slug:'micro-sprint-fuel-pressure-regulators',label:'Fuel pressure regulators',title:'Micro Sprint Fuel Pressure Regulators | AEM 25-302BK',heading:'Micro Sprint Fuel Pressure Regulators',
  description:'Find the AEM 25-302BK adjustable bypass fuel pressure regulator for compatible return-style micro sprint fuel systems and check the ports and fuel before ordering.',
  intro:'For a return-style 600cc micro sprint EFI system, match the regulator to the plumbing, fuel and pressure your builder specified. Check the actual part number before replacing an existing regulator.',
  groups:[{label:'AEM 25-302BK adjustable bypass regulator',skus:['25-302BK'],note:'Black adjustable bypass regulator. Check the pressure range and line connections on the product page and confirm the intended fuel with the manufacturer.'}],
  guide:[['Bypass and deadhead are different setups','A bypass regulator uses a return path. Check whether a return line is part of your build instead of assuming a regulator is interchangeable because the fittings look similar.'],['Set pressure using your build specification','The correct pressure depends on the EFI system and injector data. If the car runs a custom rail, methanol, or a nonstandard pump, verify the combination with your tuner. Shipping restrictions can apply.']],
  links:[['Inline fuel pumps',page('micro-sprint-fuel-pumps')],['Fuel injectors',page('micro-sprint-fuel-injectors')],['Elite FDS fuel delivery','/site/injection']]},
 {slug:'micro-sprint-wideband-o2-sensors',label:'Wideband O₂ sensors',title:'Micro Sprint Wideband O₂ Sensors | Innovate 3737 Bosch LSU 4.2',heading:'Micro Sprint Wideband O₂ Sensors',
  description:'Find the Innovate 3737 Bosch LSU 4.2 wideband sensor and check the controller and sensor type before replacing a micro sprint wideband.',
  intro:'When replacing a wideband on a micro sprint, start with the controller model and the sensor type it is designed for. An O₂ sensor is not a complete wideband system, and similar-looking plugs do not establish compatibility.',
  groups:[{label:'Innovate 3737 Bosch LSU 4.2 sensor',skus:['3737'],note:'Replacement LSU 4.2 sensor only. Verify the controller documentation and exact sensor number before ordering.'}],
  guide:[['LSU 4.2 is not LSU 4.9','The 3737 listing is for the LSU 4.2 type. Verify what your controller supports rather than selecting by appearance or treating a newer sensor number as interchangeable.'],['Check the installation before replacing parts','Follow the controller maker’s wiring and installation guidance. If a new sensor is being considered because readings became unstable, check the controller and wiring as well.']],
  links:[['Fuel injection and FDS','/site/injection'],['Fuel injectors',page('micro-sprint-fuel-injectors')]]},
 {slug:'micro-sprint-charging-systems',label:'Stators, rectifiers & batteries',title:'Micro Sprint Stators, Rectifiers & Charging Kits | GSX-R600 & R6',heading:'Micro Sprint Stators, Rectifiers & Charging Kits',
  description:'Compare Rick’s stators, rectifier regulators, lithium and lead-acid charging kits, and Antigravity batteries for compatible micro sprint builds.',
  intro:'Match the engine generation, charging-system connectors and battery chemistry before ordering. A Suzuki GSX-R600 charging setup and a Yamaha R6 setup do not necessarily take the same regulator or stator.',
  groups:[
   {label:'Suzuki GSX-R600 / 750 charging kits and stator',skus:['14-99-300','99-300','21-328'],note:'Choose the lithium or lead-acid kit for the battery actually installed, or the stator on its own if that is all you need. Check the exact model years on each listing.'},
   {label:'Individual Suzuki and Yamaha rectifiers',skus:['14-203H','14-418'],note:'These are different fitments. In particular, do not assume Yamaha 14-418 fits every R6 or an R6 race conversion.'},
   {label:'Antigravity AG-1601 battery',skus:['AG-1601'],note:'Small-case 12-volt lithium motorsport battery. Check the case, terminals and charging-system compatibility; shipping restrictions may apply.'}],
  guide:[['Lithium or lead-acid?','Use the regulator or kit specified for your battery chemistry. “Lithium compatible” does not mean a stock charging system is safe for every lithium battery.'],['Check fitment by part number and model year','Confirm the connector and model-year list on the product page. For a converted race harness, verify the hardware that is on the car now.']],
  links:[['Micro sprint service parts',page('micro-sprint-service-parts')],['600cc engine builds','/site/engines']]},
 {slug:'micro-sprint-engine-oil',label:'Engine oil & maintenance',title:'Micro Sprint Engine Oil | Maxima Pro Plus+ & 10W-30 Break-In Oil',heading:'Micro Sprint Engine Oil & Maintenance',
  description:'Compare Maxima Pro Plus+ synthetic oil weights, 10W-30 break-in oil, FAB-1 foam filter oil and SC1. See exact case and pail quantities.',
  intro:'Choose oil by your engine builder’s recommendation first, then the viscosity and package you need. These are the manufacturer’s case or pail quantities. The store does not split these packs into singles.',
  groups:[
   {label:'Maxima Pro Plus+ synthetic 4T oil',skus:['T14-30-23901','T14-30-01901','T14-30-019128','T14-30-01505','30-02901','T14-30-029128','T14-30-02505','T14-30-19901','T14-30-199128','T14-30-19505','T14-30-03901','T14-30-039128','T14-30-03505'],note:'Choose the weight first, then the case or pail. Not every package is offered in every viscosity.'},
   {label:'Maxima Performance Break-In Oil 10W-30',skus:['T14-39-10901','T14-39-109128'],note:'Separate break-in oil for fresh builds when specified by the engine builder. Choose quart bottles or gallon jugs by the case.'},
   {label:'Filter oil and SC1',skus:['T14-61920','T14-78904','T14-78920'],note:'FAB-1 foam filter oil and SC1 high-gloss coating are different maintenance products. Both are sold in the specified case size.'}],
  guide:[['Break-in oil is a separate choice','Do not pick a break-in oil solely because its viscosity matches your regular race oil. Follow the instructions for your fresh or rebuilt engine.'],['Read the case count before buying','The package label names both the container size and the number in the case. A case with four gallon jugs is not a one-gallon listing.']],
  links:[['Micro sprint service parts',page('micro-sprint-service-parts')],['Elite technical resources','/site/resources']]},
 {slug:'micro-sprint-service-parts',label:'Service parts & Elite gear',title:'Micro Sprint Service Parts & Elite Gear | Engine Cover Gaskets & Service Parts',heading:'Micro Sprint Service Parts & Elite Gear',
  description:'Find Elite micro sprint shop and service items, including Cometic cover gaskets, Hiflofiltro HF204 oil filters, NGK CR10EK spark plugs, and OEM exhaust gaskets.',
  intro:'Shop the small parts and accessories that help finish a build, prepare for the track, or cover parts between events. Start with the exact OEM part number and the listed options.',
  groups:[
   {label:'Cometic engine cover gasket kits',skus:['C8742','C8720'],note:'Match the engine first: C8742 for Suzuki GSX-R600 and C8720 for 2006–2020 Yamaha YZF-R6. These are cover gaskets, not full rebuild kits.'},
   {label:'Oil filters and spark plugs',skus:['HF138','HF204','2360'],note:'Choose HF138 for compatible Suzuki GSX-R600 engines or HF204 for compatible Yamaha YZF-R6 engines. Match the NGK CR10EK plug and heat range to your engine specification. Both are sold individually.'},
   {label:'Exhaust gasket and intake boot cover',skus:['14181-46E10','4FM-14613-00-00','EED-1101'],note:'Choose the Suzuki or Yamaha exhaust header gasket by exact OEM part number. Check your intake boot dimensions and personalization options on the cover listing.'},
   {label:'Micro sprint ignition coils',skus:[' MS100209'],note:'APR MS100209 gray four-pin pencil coil, sold individually. Check the connector and mounting for your custom race harness.'},
   {label:'FuelTech FT550 flush dash mount',skus:['EED-FT550-FDM'],note:'Black 3D-printed Elite bezel for installing an FT550 ECU/display in a custom race dash. Confirm panel and wiring clearance.'},
   {label:'Powered By Elite apparel',skus:['EED-PBE-SLT'],note:'Choose the fit, size or other available options on the item page.'}],
  guide:[['Choose by part number, not engine size alone','Two 600cc engines may use different gaskets or intake parts. Confirm the exact number, dimensions, or your engine generation before ordering.']],
  links:[['Maxima engine oil and maintenance',page('micro-sprint-engine-oil')],['Elite machining services','/site/machining'],['Engine builds','/site/engines']]}
].map(x=>({...x,href:page(x.slug)}));
export const collectionForSku=sku=>collections.find(c=>c.groups.some(g=>g.skus.includes(sku)));
export const productSearchTitle=(p, fallback)=>({
 'GSL392':'Walbro GSL392 Micro Sprint Fuel Pump | Elite Engine Development',
 '9-250':'DeatschWerks 9-250 Micro Sprint Fuel Pump | Elite',
 '25-302BK':'AEM 25-302BK Micro Sprint Fuel Pressure Regulator | Elite',
 '3737':'Innovate 3737 Bosch LSU 4.2 Wideband O₂ Sensor | Elite',
 '14181-46E10':'Suzuki OEM Exhaust Gasket 14181-46E10 | Elite',
 'EED-1101':'Micro Sprint Intake Boot Cover | Elite Engine Development',
 'EED-PBE-SLT':'Powered By Elite Racing T-Shirt | Elite Engine Development',
}[String(p?.sku||'')]||fallback);
