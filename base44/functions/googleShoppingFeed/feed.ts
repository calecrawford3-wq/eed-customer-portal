const site = 'https://eliteenginedevelopment.com';
type FeedItem = { sku:string; mpn:string; caseSize?:4|12; gtin?:string };
const offersById = new Map<string,FeedItem>([
  ['6b217893b379f08e0c64ace0', {sku:'3737', mpn:'3737', gtin:'856428037377'}],
  ['6b217045e6660ac02be25fd2', {sku:'14-99-300', mpn:'14-99-300'}],
  ['6afbb543592063a567c0ea15', {sku:'14-203H', mpn:'14-203H'}],
  ['6afdd92965504079a1de1149', {sku:'14-418', mpn:'14-418'}],
  // Exact manufacturer cases from the distributor's item feed, not individual bottle UPCs.
  ['6b217045e6660ac02be25fd0', {sku:'T14-39-10901', mpn:'39-10901', caseSize:12, gtin:'051027998986'}],
  ['6b217045e6660ac02be25fd1', {sku:'T14-39-109128', mpn:'39-109128', caseSize:4, gtin:'051027998979'}],
  ['6b217045e6660ac02be25fc4', {sku:'T14-30-01901', mpn:'30-01901', caseSize:12, gtin:'051027999747'}],
  ['6afb2b82d42ca0640498f1b9', {sku:'30-02901', mpn:'30-02901', caseSize:12, gtin:'051027999723'}],
  ['6b217045e6660ac02be25fcc', {sku:'T14-30-029128', mpn:'30-029128', caseSize:4, gtin:'051027999716'}],
  ['6b217045e6660ac02be25fc5', {sku:'T14-30-19901', mpn:'30-19901', caseSize:12, gtin:'051027999518'}],
  ['6b217045e6660ac02be25fc8', {sku:'T14-30-039128', mpn:'30-039128', caseSize:4, gtin:'051027999693'}],
  ['6b217045e6660ac02be25fc1', {sku:'T14-30-23901', mpn:'30-23901', caseSize:12}],
]);
export const candidateIds = [...offersById.keys()];
const lower48 = 'AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const clean = (x: unknown, max: number) => String(x ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').trim().slice(0,max);
const xmlEscape = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const tag = (key: string, value: string) => '<g:'+key+'>'+xmlEscape(value)+'</g:'+key+'>';
const pos = (x: unknown, max:number) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= max;

export function shoppingXml(rows: any[], purchasable: (part:any)=>boolean) {
  const offers: string[] = [];
  for (const [id, {sku, mpn, caseSize, gtin}] of offersById) {
    const part = rows.find(p => p.id === id);
    if (!part || part.website_published !== true || part.status === 'discontinued' ||
      part.part_number !== sku || part.manufacturer_part_number !== mpn ||
      part.website_supplier_checkout_reviewed !== true ||
      !Array.isArray(part.website_supplier_allowed_states) || !lower48.every(state => part.website_supplier_allowed_states.includes(state))) continue;
    const price = Number(part.sell_price);
    const name = clean(part.website_store_name || part.name, 150);
    const description = clean(part.website_description || part.description, 5000);
    const brand = clean(part.website_brand, 70);
    const image = [part.website_image_url, ...(Array.isArray(part.website_images) ? part.website_images : [])]
      .find(u => typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u));
    const [w,l,b,h] = ['weight_oz','length_in','width_in','height_in'].map(k=>part['website_shipping_'+k]);
    if (caseSize && (brand !== 'Maxima Racing Oils' || !name.includes('Case of '+caseSize+' ('))) continue;
    if (!name || !description || !brand || !image || !Number.isFinite(price) || price <= 0 ||
        !pos(w,2400) || ![l,b,h].every(x=>pos(x,108))) continue;
    const fields = {
      id:sku, title:name, description, link:site+'/site/store/product/'+id+'/index.html', image_link:image,
      availability:purchasable(part) ? 'in_stock' : 'out_of_stock', price:price.toFixed(2)+' USD',
      brand, mpn, condition:'new',
      ...(gtin ? {gtin} : {}),
      shipping_label:'supplier_ground', shipping_weight:w+' oz', shipping_length:l+' in', shipping_width:b+' in', shipping_height:h+' in',
      excluded_destination:'Shopping_ads',
    };
    offers.push('<item>'+Object.entries(fields).map(([k,v])=>tag(k,v)).join('')+'</item>');
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Elite Engine Development</title><link>'+site+'</link><description>U.S. parts catalog</description>'+offers.join('\n')+'</channel></rss>';
}
