export const engineStoreOptions=[['all','All parts'],['suzuki','Suzuki GSX-R600'],['yamaha','Yamaha YZF-R6'],['universal','Universal & other']];
const suzuki=new Set(['C8742','HF138','14181-46E10','14-203H','14-99-300','21-328','99-300','816-1113','816-1123','816-088','636-600','36010','25883','25890','42735','556-0076','11489-01H01','EED-GSXR600-BOLTON']);
const yamaha=new Set(['C8720','HF204','4FM-14613-00-00','816-1110','816-1121','557-600','36011','25880-V2','600-5751','556-0104','2C0-13414-01-00','EED-R6-BOLTON']);
const shared=new Set(['600-5010','600-5011']);
export const normalizeStoreEngine=value=>engineStoreOptions.some(([key])=>key===value)?value:'all';
export function matchesStoreEngine(part,engine){
 const mpn=String(part?.manufacturerPartNumber||part?.sku||'').trim().toUpperCase();
 if(engine==='suzuki')return suzuki.has(mpn)||shared.has(mpn);
 if(engine==='yamaha')return yamaha.has(mpn)||shared.has(mpn);
 if(engine==='universal')return !suzuki.has(mpn)&&!yamaha.has(mpn)&&!shared.has(mpn);
 return true;
}
