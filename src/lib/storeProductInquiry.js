const cleanPartText=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,120);
export function storeProductInquiryHref(product){
 const item=new URLSearchParams();
 const sku=cleanPartText(product?.sku);
 const name=cleanPartText(product?.name);
 if(sku)item.set('part',sku);
 if(name)item.set('product',name);
 const query=item.toString();
 return query?'/site/inquiry?'+query:'/site/inquiry';
}
export function storeProductInquiryPrefill(params){
 const sku=cleanPartText(params?.get('part'));
 const name=cleanPartText(params?.get('product'));
 if(!sku&&!name)return null;
 const item=name&&sku&&name.toUpperCase()!==sku.toUpperCase()?name+' ('+sku+')':name||sku;
 return {category:'Other',message:'Please confirm availability, price, and lead time for '+item+'.'};
}
