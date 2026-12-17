
const pack = { L: '12 × 1-liter bottles', G: '4 × 1-gallon jugs', P: '1 × 5-gallon pail' };
const proPlus = [
 ['5W-40','30-23901'],
 ['10W-30','30-01901','30-019128','30-01505'],
 ['10W-40','30-02901','30-029128','30-02505'],
 ['10W-50','30-19901','30-199128','30-19505'],
 ['20W-50','30-03901','30-039128','30-03505'],
].flatMap(([weight,...skus]) => skus.map((sku,i) => [sku,weight,Object.values(pack)[i]]));

const families = [
 ["hyper-billet-oil-pans","Hyper Racing Billet Micro Sprint Oil Pan","Select the pan for your engine. Check chassis clearance.",["Engine"],[["556-0076","Suzuki GSX-R600"],["556-0104","Yamaha YZF-R6"]]],
 ["erc-stainless-exhaust","ERC Stainless Micro Sprint Exhaust","Choose downward or up-swept routing. Both include four Yamaha R6 A-Class exhaust adapters.",["Sweep"],[["600-5010","Downward"],["600-5011","Up-swept"]]],
 ["hyper-pump-covers","Hyper Racing -12AN Micro Sprint Water Pump Cover","Match the water pump cover to your engine.",["Engine"],[["816-1123","Suzuki GSX-R600"],["816-1121","Yamaha YZF-R6"]]],
 ["hyper-thermostat-housings","Hyper Racing -12AN Micro Sprint Thermostat Housing","Match the thermostat housing to your engine.",["Engine"],[["816-1113","Suzuki GSX-R600"],["816-1110","Yamaha YZF-R6"]]],
 ['oem-exhaust-gaskets','OEM Exhaust Header Gaskets','Choose the genuine exhaust header gasket for your Suzuki GSX-R600 or Yamaha YZF-R6. Sold individually.',['Engine'],[['14181-46E10','Suzuki GSX-R600'],['4FM-14613-00-00','Yamaha YZF-R6']]],
 ['pro-plus','Maxima Pro Plus+ Synthetic 4T Oil','Choose your oil weight and case or pail size.',['Oil weight','Package size'],proPlus],
 ['break-in','Maxima Performance Break-In 10W-30 Oil','Choose a case of quart bottles or gallon jugs.',['Package size'],[['39-10901','12 × 1-quart bottles'],['39-109128',pack.G]]],
 ['sc1','Maxima SC1 High-Gloss Coating','Choose a can size. Sold by the case.',['Package size'],[['78904','24 × 4-oz cans'],['78920','12 × 13.2-oz cans']]],
 ['dw-ev1','DeatschWerks 60 lb Short EV1 Injectors','Short EV1 injectors for compatible custom setups.',['Set size'],[['FI114962-60S-4','4 injectors'],['FI114962-60S-8','8 injectors']]],
 ['dw-uscar','DeatschWerks 60 lb Tall USCAR Injectors','Tall USCAR injectors for compatible custom setups.',['Set size'],[['FI114961-60T-4','4 injectors'],['FI114961-60T-6','6 injectors'],['FI114961-60T-8','8 injectors']]],
 ['ricks-suzuki-kit','Rick’s Suzuki GSX-R600 / 750 Charging Kit','Choose the kit that matches your battery type.',['Battery type'],[['14-99-300','Lithium'],['99-300','Lead-acid']]],
].map(([key,name,description,axes,entries])=>({key,name,description,axes,entries}));

export const storePartHref = product => '/site/store/product/'+encodeURIComponent(product.id)+'/index.html';
const tokens=s=>String(s||'').toLowerCase().trim().split(/\s+/).filter(Boolean);
const matches=(fields,query)=>{
 const haystack=fields.join(' ').toLowerCase();
 return tokens(query).every(token=>haystack.includes(token));
};
const fields=p=>[p.name,p.sku,p.manufacturerPartNumber,p.description];
const partNumber=p=>String(p.manufacturerPartNumber||p.sku||'').trim().toUpperCase();
const inCategory=(p,category)=>category==='All'||(p.storeCategories||[]).includes(category);

export function resolveStoreFamilies(products) {
 const byMpn=new Map(), duplicate=new Set();
 for(const p of products){
  const mpn=partNumber(p);
  if(byMpn.has(mpn)) duplicate.add(mpn);
  byMpn.set(mpn,p);
 }
 return families.map(family=>({...family,options:family.entries.flatMap(([sku,...values])=>{
  const product=byMpn.get(sku);
  return product&&!duplicate.has(sku)?[{product,values}]:[];
 })})).filter(f=>f.options.length>1);
}

export function selectFamilyOption(family, activeId, axis, value) {
 const current=family.options.find(o=>String(o.product.id)===String(activeId));
 if(!current||!family.axes[axis])return null;
 const options=family.options.filter(o=>o.values[axis]===value&&(axis===0||o.values[0]===current.values[0]));
 return options.find(o=>o.values.every((v,i)=>i===axis||v===current.values[i]))||options[0]||null;
}

export function storeCatalogCards(products,category='All',query='') {
 const groups=resolveStoreFamilies(products);
 const familyByPart=new Map(groups.flatMap(f=>f.options.map(o=>[o.product.id,f])));
 const usedGroups=new Set();
 const items=[];
 for(const p of products){
  const family=familyByPart.get(p.id);
  if(!family){
   if(inCategory(p,category)&&matches(fields(p),query)) items.push(p);
   continue;
  }
  if(usedGroups.has(family.key))continue;
  usedGroups.add(family.key);
  const options=family.options.filter(o=>inCategory(o.product,category)&&matches([...fields(o.product),family.name,...o.values],query));
  if(!options.length)continue;
  const exact=options.find(o=>[o.product.sku,o.product.manufacturerPartNumber].some(s=>s&&String(s).toLowerCase()===String(query).trim().toLowerCase()));
  const best=(exact||options[0]).product;
  const availablePrices=family.options.map(o=>o.product.price).filter(p=>Number.isFinite(p)&&p>0);
  items.push({...best,family,name:family.name,description:family.description,priceFrom:availablePrices.length?Math.min(...availablePrices):null});
 }
 return items;
}

