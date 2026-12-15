import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {collections,partsGuideHref,collectionForSku,productSearchTitle} from '../src/lib/storeSearchCollections.js';
const root='https://eliteenginedevelopment.com';
const safe=(v)=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const url=(p)=>root+p;
const store='/site/store';
const detail=(id)=>store+'/product/'+id+'/index.html';
const schema=(v)=>JSON.stringify(v).replace(/</g,'\\u003c');
const isImage=(v)=>typeof v==='string'&&/^https:\/\//.test(v);
const nav=(links)=>links.map(([label,href])=>'<a href="'+safe(href)+'">'+safe(label)+'</a>').join('');
const copy={title:'Micro Sprint Parts for 600cc Race Engines | Elite Engine Development',heading:'Micro Sprint Parts for 600cc Race Engines',description:'Shop Elite’s micro sprint parts by system: external fuel pumps, EFI injectors, fuel pressure regulators, charging parts, engine oil and service items for compatible 600cc race builds.'};
const head=(title,desc,link,image)=>'<meta name="description" content="'+safe(desc)+'"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="'+safe(url(link))+'"><meta property="og:site_name" content="Elite Engine Development"><meta property="og:type" content="website"><meta property="og:title" content="'+safe(title)+'"><meta property="og:description" content="'+safe(desc)+'"><meta property="og:url" content="'+safe(url(link))+'">'+(isImage(image)?'<meta property="og:image" content="'+safe(image)+'">':'')+'<title>'+safe(title)+'</title>';
const style='/parts/store-search.css';
const layout=(title,desc,link,image,body,ld)=>`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head(title,desc,link,image)}<link rel="stylesheet" href="${style}"><script type="application/ld+json">${schema(ld)}</script></head>
<body><header><div class="wrap top"><a class="brand" href="/site">ELITE <span>ENGINE DEVELOPMENT</span></a><nav aria-label="Main navigation">${nav([['Parts Store',store],['Engine Builds','/site/engines'],['Elite FDS','/site/injection']])}</nav></div></header><main class="wrap">${body}</main><footer><div class="wrap top"><p>Elite Engine Development · Oklahoma</p><nav aria-label="Footer links">${nav([['Parts guides',partsGuideHref],['Full store',store],['Technical resources','/site/resources'],['Shipping & returns','/parts/shipping-returns.html'],['Contact Elite','/site/contact']])}</nav></div></footer></body></html>`;
function productLabel(p,collection){
  if(collection.slug==='micro-sprint-engine-oil')return p.name.replace(/^Maxima Pro Plus\+ /,'').replace(' Synthetic 4T Oil','');
  if(collection.slug==='micro-sprint-fuel-injectors')return p.name.replace(/^DeatschWerks 60 lb (Short EV1|Tall USCAR) Injectors, /,'');
  return p.name;
}
function validate(list){
 const ids=new Set(),skus=new Set();
 for(const p of list){if(!/^[a-zA-Z0-9_-]{1,100}$/.test(p.id)||!p.sku||!p.name||ids.has(p.id)||skus.has(p.sku))throw Error('Invalid or duplicate product record');ids.add(p.id);skus.add(p.sku);}
 const seen=new Set();
 for(const c of collections){for(const g of c.groups){for(const s of g.skus){if(!skus.has(s)||seen.has(s))throw Error('Missing or duplicate collection member: '+s);seen.add(s);}}}
 if(seen.size!==skus.size)throw Error('A published product has no collection: '+[...skus].filter(s=>!seen.has(s)).join(', '));
}
export function writeCollectionPages(list,outDir){
 validate(list);
 const bySku=new Map(list.map(p=>[p.sku,p]));
 const breadcrumb=(name,href)=>({'@type':'BreadcrumbList',itemListElement:[['Elite Engine Development','/'],['Micro sprint parts',partsGuideHref],...(href===partsGuideHref?[]:[[name,href]])].map(([n,h],i)=>({'@type':'ListItem',position:i+1,name:n,item:url(h)}))});
 const ld=(name,desc,href,itemList)=>({'@context':'https://schema.org','@graph':[{'@type':'CollectionPage','@id':url(href),name,description:desc,mainEntity:{'@type':'ItemList',itemListElement:itemList.map(([n,h],i)=>({'@type':'ListItem',position:i+1,name:n,url:url(h)}))}},breadcrumb(name,href)]});
 const write=(href,value)=>{const dest=resolve(outDir,href.slice(1));mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,value);};
 const overview=`<p class="eyebrow">Elite Racing Parts</p><h1>${safe(copy.heading)}</h1><p class="lede">${safe(copy.description)}</p><div class="call-row"><a class="action" href="${store}">Browse the full store</a><a href="/site/injection">See Elite FDS fuel systems</a></div><section aria-labelledby="categories"><h2 id="categories">Shop by system</h2><div class="grid">${collections.map(c=>`<article><h3><a href="${c.href}">${safe(c.label)}</a></h3><p>${safe(c.description)}</p><a href="${c.href}">Compare ${safe(c.label.toLowerCase())}</a></article>`).join('')}</div></section><section><h2>Ordering for a race build</h2><p>A 600cc micro sprint can run a custom rail, wiring harness, or charging setup. Confirm the exact engine year and part number if you are replacing anything. Product pages show the current price, stock status, and options.</p></section>`;
 write(partsGuideHref,layout(copy.title,copy.description,partsGuideHref,null,overview,ld(copy.heading,copy.description,partsGuideHref,collections.map(c=>[c.heading,c.href]))));
 for(const c of collections){
  const cards=c.groups.map(g=>{
    const first=bySku.get(g.skus[0]);const image=isImage(first.imageUrl)?`<a href="${detail(first.id)}"><img src="${safe(first.imageUrl)}" alt="${safe(first.name)}" loading="lazy" width="420" height="260"></a>`:'';
    return `<article>${image}<h3>${safe(g.label)}</h3><p>${safe(g.note)}</p><ul>${g.skus.map(s=>{const p=bySku.get(s);return `<li><a href="${detail(p.id)}">${safe(productLabel(p,c))}</a> <small>${p.manufacturerPartNumber?safe(p.manufacturerPartNumber):''}</small></li>`;}).join('')}</ul></article>`;
  }).join('');
  const body=`<nav aria-label="Breadcrumb" class="trail">${nav([['Micro sprint parts',partsGuideHref],['Full parts store',store]])}</nav><p class="eyebrow">Elite Racing Parts</p><h1>${safe(c.heading)}</h1><p class="lede">${safe(c.intro)}</p><section aria-labelledby="products"><h2 id="products">Compare parts</h2><div class="grid">${cards}</div></section><section><h2>How to choose</h2>${c.guide.map(([title,info])=>`<div class="guide"><h3>${safe(title)}</h3><p>${safe(info)}</p></div>`).join('')}</section><section><h2>Related parts and guides</h2><nav class="related" aria-label="Related parts">${nav(c.links)}</nav></section>`;
  const memberList=c.groups.flatMap(g=>g.skus.map(s=>[bySku.get(s).name,detail(bySku.get(s).id)]));
  write(c.href,layout(c.title,c.description,c.href,bySku.get(c.groups[0].skus[0]).imageUrl,body,ld(c.heading,c.description,c.href,memberList)));
 }
 write('/sitemap-parts.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[partsGuideHref,...collections.map(c=>c.href)].map(p=>'<url><loc>'+url(p)+'</loc></url>').join('')+'</urlset>\n');
}

export function writeStoreBootstrapPages(outDir,list){
 validate(list);
 const template=readFileSync(resolve(outDir,'index.html'),'utf8');
 function stamp(path,title,desc,body){
   // Keep the Vite SPA scripts, CSP-compatible startup code and hashed assets.
   // This server-rendered lead-in is replaced by the same interactive React route on load.
   const before=template.replace(/<title>[^<]*<\/title>/i,'').replace(/<meta\s+(?:name="description"|property="og:(?:type|site_name|title|description|url)")\s+content="[^"]*"\s*\/?>/gi,'').replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,'');
   if(!before.includes('<div id="root"></div>'))throw Error('Missing app bootstrap root');
   const html=before.replace('</head>',head(title,desc,path,null)+'<style>.eed-crawl-preview{max-width:71rem;margin:auto;padding:3rem 1.5rem;color:#fff;font:1rem/1.6 system-ui,sans-serif}.eed-crawl-preview h1{font-size:clamp(2rem,5vw,4rem);line-height:1.1}.eed-crawl-preview a{color:#ff8c87;text-decoration:underline;margin-right:.8rem}.eed-crawl-preview img{object-fit:contain;max-width:100%;height:auto}</style></head>').replace('<div id="root"></div>','<div id="root"><main class="eed-crawl-preview">'+body+'</main></div>');
   const file=path.endsWith('/index.html')?resolve(outDir,path.slice(1)):resolve(outDir,path.slice(1),'index.html');
   mkdirSync(dirname(file),{recursive:true});writeFileSync(file,html);
 }
 stamp(store,copy.title,copy.description,`<p class="eyebrow">Elite Racing Parts</p><h1>${copy.heading}</h1><p class="lede">${copy.description}</p><nav class="related" aria-label="Shop by system">${nav([['All parts guides',partsGuideHref],...collections.map(c=>[c.heading,c.href])])}</nav><section><h2>Part listings</h2><ul>${list.map(p=>'<li><a href="'+detail(p.id)+'">'+safe(p.name)+'</a></li>').join('')}</ul></section>`);
 for(const p of list){
   const c=collectionForSku(p.sku);
   const title=productSearchTitle(p,p.seoTitle||p.name+' | Elite Engine Development');
   const desc=p.seoDescription||p.description||('View '+p.name+' at Elite Engine Development.');
   stamp(detail(p.id),title,desc,`<nav class="trail" aria-label="Parts categories">${nav([['Parts Store',store],[c.heading,c.href]])}</nav><h1>${safe(p.name)}</h1>${p.manufacturerPartNumber?'<p>Manufacturer part number: '+safe(p.manufacturerPartNumber)+'</p>':''}<p class="lede">${safe(p.description||desc)}</p>${isImage(p.imageUrl)?'<img class="part-preview" src="'+safe(p.imageUrl)+'" width="420" height="260" alt="'+safe(p.name)+'">':''}<h2>Compatible setups and related parts</h2><p><a href="${c.href}">${safe(c.heading)}</a></p>`);
 }
}

if(process.argv[1]&&process.argv[1].endsWith('generate-store-search-pages.mjs')){
 const input=process.argv[2];if(!input)throw Error('Provide a saved response from the public catalog endpoint.');
 const list=JSON.parse(readFileSync(input,'utf8')).products.map(p=>Object.fromEntries(['id','sku','name','brand','description','manufacturerPartNumber','seoTitle','seoDescription','imageUrl'].map(k=>[k,p[k]||''])));
 validate(list);writeFileSync('scripts/store-search-catalog.json',JSON.stringify(list,null,2)+'\n');writeCollectionPages(list,'public');
}
