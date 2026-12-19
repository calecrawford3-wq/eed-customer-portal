const fuel='/parts/micro-sprint-fuel-pumps.html';
const cooling='/parts/micro-sprint-cooling-systems.html';
const suzuki='/parts/suzuki-gsxr600-micro-sprint-parts.html';
const yamaha='/parts/yamaha-r6-micro-sprint-parts.html';

const priority={
 GSL392:{
  title:'Walbro GSL392 255 LPH Micro Sprint Fuel Pump | Elite',
  snippet:'Genuine Walbro GSL392 external inline gasoline pump for compatible 600cc micro sprint fuel systems. Rated 255 LPH at 40 psi. Check fittings and fuel.',
  sections:[
   ['Replacing a GSL392 in a 600cc micro sprint','Match the part number on the old pump first. The GSL392 is the external inline Walbro pump rated at 255 LPH at 40 psi, not the GSL396 or DW200. Before ordering, compare the inlet and outlet fittings and the pressure and flow your injection system needs.'],
   ['Fuel compatibility','TI Automotive lists this pump for gasoline. Do not assume methanol compatibility just because it is used in a race car. Check the specification for your fuel system before running any alternative fuel.']
  ],
  links:[['Compare micro sprint fuel pumps',fuel],['Micro sprint fuel pressure regulators','/parts/micro-sprint-fuel-pressure-regulators.html']]
 },
 'EED-GSXR600-BOLTON':{
  title:'Suzuki GSX-R600 Micro Sprint Engine Bolt-On Kit | Elite',
  snippet:'Customize a 2007+ Suzuki GSX-R600 micro sprint conversion kit. Choose the billet oil pan, cooling housings, JOES cradle, breather and case saver.',
  sections:[
   ['Suzuki GSX-R600 micro sprint conversion parts','Start with the Suzuki-specific bolt-ons and remove the pieces already on your car. Options include a Hyper billet oil pan and OEM pan gasket, cooling housings and fittings, a JOES cradle, a two-piece crankcase breather and a JOES 25883 case saver. The engine, exhaust and header gaskets are sold separately.'],
   ['Confirm the Suzuki engine and chassis before ordering','The kit is listed for 2007-and-newer GSX-R600 engines. If you select the JOES cradle, verify the lower chassis rails measure 11¾ inches outside to outside. The case saver requires sprocket-cover modification. Order only the parts that fit your engine and chassis.']
  ],
  links:[['Suzuki GSX-R600 micro sprint parts guide',suzuki],['Compare micro sprint cooling parts',cooling]]
 },
 'EED-R6-BOLTON':{
  title:'Yamaha R6 Micro Sprint Engine Bolt-On Kit | Elite',
  snippet:'Build a 2006+ Yamaha YZF-R6 micro sprint conversion kit with a billet oil pan, JOES cradle, cooling housings and valve-cover block-off plates.',
  sections:[
   ['Yamaha YZF-R6 micro sprint conversion parts','Select what your chassis and engine still need: a short Hyper billet oil pan and OEM gasket, water-pump, thermostat and front water housings, the JOES cradle and two valve-cover block-off plates. Remove anything you already have. The engine, exhaust and header gaskets are not included.'],
   ['Confirm chassis and cooling clearance','This package starts with 2006-and-newer YZF-R6 engines. If you select the cradle, check lower chassis rail spacing against the mount listing. Check pan clearance and cooling hose routing on the car before ordering.']
  ],
  links:[['Yamaha R6 micro sprint parts guide',yamaha],['Compare micro sprint cooling parts',cooling]]
 },
 'EED-FT550-FDM':{
  title:'FuelTech FT550 Flush Mount | 3D-Printed Dash Bezel | Elite',
  snippet:'Flush-mount a FuelTech FT550 in a micro sprint or custom race dash with Elite’s black 3D-printed bezel and Dzus-style side tabs. ECU not included.',
  sections:[
   ['Flush-mount a FuelTech FT550 in a race dash','The recessed bezel holds the FT550 ECU/display in a custom dash panel rather than sitting on top of it. The mount is black and 3D printed, with Dzus-style side tabs. This listing is for the mount only.'],
   ['Check your panel before cutting','Verify the device is an FT550, then measure the panel cutout, fastener spacing and space behind the dash for the connector and wiring. Compatibility with other FuelTech models is not specified.']
  ],
  links:[['Elite FDS and FuelTech engine management','/site/injection']]
 },
 MS100209:{
  title:'APR MS100209 Gray 4-Pin Ignition Coil | Elite',
  snippet:'Genuine APR MS100209 gray four-pin ignition coil, sold individually. Check connector, coil length and mounting on your custom micro sprint harness.',
  sections:[['APR MS100209 fitment for micro sprint ignition','Compare the exact part number, four-pin connector, coil length and mounting with the coil in your race car. This is a single gray APR coil, not a set or a confirmed OEM drop-in for the GSX-R600 or YZF-R6.']],
  links:[['Elite FDS ignition and wiring','/site/injection']]
 },
 'AG-1601':{
  title:'Antigravity AG-1601 12V Lithium Micro Sprint Race Battery | Elite',
  snippet:'Antigravity AG-1601 small-case 16-cell lithium race battery. 12V, 480 cranking amps and 11.2 Ah actual capacity. Check fitment and charging setup.',
  sections:[['Check battery fit and charging before ordering','Compare the case size, terminal position and tray clearance in your micro sprint. Confirm the regulator and charger are suitable for this lithium battery. The AG-1601 designation matters when replacing an existing battery.']],
  links:[['Micro sprint charging systems','/parts/micro-sprint-charging-systems.html']]
 },
 C8742:{
  title:'Cometic C8742 Suzuki GSX-R600 Engine Cover Gasket Kit | Elite',
  snippet:'Cometic C8742 AFM engine cover gasket set for compatible 2006-and-newer Suzuki GSX-R600 engines. Cover gaskets only; not a full rebuild kit.',
  sections:[['Cover gaskets, not a complete engine gasket kit','Choose C8742 for compatible Suzuki GSX-R600 engine covers. Match your model year and cover to the kit contents before ordering. If you need an oil pan, head or exhaust gasket, verify that item separately rather than assuming it is in this set.']],
  links:[['Suzuki GSX-R600 micro sprint parts',suzuki]]
 },
};

export const priorityPartSearch=p=>priority[String(p?.sku||'').trim().toUpperCase()]||null;
export const featuredPartSkus=['GSL392','EED-GSXR600-BOLTON','EED-R6-BOLTON','EED-FT550-FDM'];
