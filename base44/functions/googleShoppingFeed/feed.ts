const site = 'https://eliteenginedevelopment.com';
const pilot = new Map([
  ['6b217893b379f08e0c64ace0', '3737'],
  ['6b217045e6660ac02be25fd2', '14-99-300'],
  ['6afbb543592063a567c0ea15', '14-203H'],
  ['6afdd92965504079a1de1149', '14-418'],
]);
export const candidateIds = [...pilot.keys()];
const lower48 = 'AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const clean = (x: unknown, max: number) => String(x ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').trim().slice(0,max);
const xmlEscape = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const tag = (key: string, value: string) => '<g:'+key+'>'+xmlEscape(value)+'</g:'+key+'>';
const pos = (x: unknown, max:number) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= max;

export function shoppingXml(rows: any[], purchasable: (part:any)=>boolean) {
  const offers: string[] = [];
  for (const [id, sku] of pilot) {
    const part = rows.find(p => p.id === id);
    if (!part || part.website_published !== true || part.status === 'discontinued' ||
      part.part_number !== sku || part.manufacturer_part_number !== sku ||
      part.website_supplier_checkout_reviewed !== true ||
      !Array.isArray(part.website_supplier_allowed_states) || !lower48.every(state => part.website_supplier_allowed_states.includes(state))) continue;
    const price = Number(part.sell_price);
    const name = clean(part.website_store_name || part.name, 150);
    const description = clean(part.website_description || part.description, 5000);
    const brand = clean(part.website_brand, 70);
    const image = [part.website_image_url, ...(Array.isArray(part.website_images) ? part.website_images : [])]
      .find(u => typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u));
    const [w,l,b,h] = ['weight_oz','length_in','width_in','height_in'].map(k=>part['website_shipping_'+k]);
    if (!name || !description || !brand || !image || !Number.isFinite(price) || price <= 0 ||
        !pos(w,2400) || ![l,b,h].every(x=>pos(x,108))) continue;
    const fields = {
      id:sku, title:name, description, link:site+'/site/store/product/'+id+'/index.html', image_link:image,
      availability:purchasable(part) ? 'in_stock' : 'out_of_stock', price:price.toFixed(2)+' USD',
      brand, mpn:sku, condition:'new',
      ...(sku === '3737' ? {gtin:'856428037377'} : {}),
      shipping_label:'supplier_ground', shipping_weight:w+' oz', shipping_length:l+' in', shipping_width:b+' in', shipping_height:h+' in',
      excluded_destination:'Shopping_ads',
    };
    offers.push('<item>'+Object.entries(fields).map(([k,v])=>tag(k,v)).join('')+'</item>');
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Elite Engine Development</title><link>'+site+'</link><description>U.S. parts catalog</description>'+offers.join('\n')+'</channel></rss>';
}
