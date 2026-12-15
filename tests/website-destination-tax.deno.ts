import {assertEquals,assertMatch} from 'jsr:@std/assert';
import {lookupOkStreetTax,okTaxQuarter,resolveWebsiteDestinationTax,sameWebsiteTaxDecision} from '../base44/shared/websiteDestinationTax.ts';
import {settleWebsiteCart} from '../base44/shared/websiteCartPricing.ts';

Deno.test('exact OTC quarter rates, ZIP+4 ambiguity, address normalization, and tax separated from retail freight', async()=>{
 const base=new Date('2026-12-15T19:00:00Z');
 assertEquals(okTaxQuarter(base),'2026-q4');
 assertEquals(okTaxQuarter(new Date('2027-01-01T05:59:00Z')),'2026-q4');
 assertEquals(okTaxQuarter(new Date('2027-01-01T06:00:00Z')),'2027-q1');
 const oldFetch=globalThis.fetch;
 const requests:string[]=[];
 globalThis.fetch=async(input)=>{
  const url=new URL(String(input));
  requests.push(url.pathname);
  try{return new Response(await Deno.readTextFile('public'+url.pathname));}catch{return new Response(null,{status:404});}
 };
 try{
  const pickup={line1:'640 North 254 Road',city:'Hectorville',state:'OK',postal_code:'74047',country:'US'};
  const result=await resolveWebsiteDestinationTax({method:'ship',address:pickup,hasParts:true,now:base});
  const tax='tax' in result?result.tax:null;
  assertEquals(tax,{source:'ok-otc-quarterly',rateMilliPercent:6083,quarter:'2026-q4',countyCode:'5688',cityCode:undefined,method:'ship'});
  const settings={adaptiveTaxEnabled:true,taxRatePercent:8.5,flatShippingCents:1500,freeThresholdCents:25000};
  const cart={shipsOnly:true,lines:[{type:'part',totalCents:10495}]};
  const s=settleWebsiteCart(cart,'ship','OK',settings,null,2378,tax);
  assertEquals({tax:s.taxCents,total:s.totalCents,rate:s.taxRate},{tax:638,total:13511,rate:6.083});
  const same=await resolveWebsiteDestinationTax({method:'pickup',pickupAddress:pickup,hasParts:true,now:base});
  assertEquals('tax' in same?same.tax.rateMilliPercent:null,6083);
  assertEquals(requests.length,1);
  assertEquals(sameWebsiteTaxDecision(tax!,{method:'ship',rateMilliPercent:6083,source:'ok-otc-quarterly',countyCode:'5688',quarter:'2026-q4'}),true);
  const next=await resolveWebsiteDestinationTax({method:'ship',address:pickup,hasParts:true,now:new Date('2027-01-01T08:00:00Z')});
  assertEquals('tax' in next?next.tax.rateMilliPercent:null,6083);
  const missing=await resolveWebsiteDestinationTax({method:'ship',address:{...pickup,line1:'987654 Never Exists Drive'},hasParts:true,now:base});
  assertEquals('status' in missing?missing.status:null,409);
  assertEquals(settleWebsiteCart(cart,'ship','OK',settings,null,2378,null).taxLookupRequired,true);
  const outside=await resolveWebsiteDestinationTax({method:'ship',address:{line1:'200 North Spring Street',city:'Los Angeles',state:'CA',postal_code:'90012'},hasParts:true,now:base});
  assertEquals('tax' in outside?outside.tax.rateMilliPercent:null,0);
  const spoof=await resolveWebsiteDestinationTax({method:'ship',address:{...pickup,state:'TX'},hasParts:true,now:base});
  assertEquals('status' in spoof?spoof.status:null,409);
  const sl={v:1 as const,quarter:'2026-q4',data:{'74047':{'MAIN ST':[[1,99,'B' as const,6083,5688,10055,1000,1004],[1,99,'B' as const,10083,5688,1924,1005,1009]] as [number,number,'B',number,number,number,number,number][]}}};
  assertEquals(lookupOkStreetTax(sl,{line1:'50 Main Street',postal_code:'74047'}),null);
  assertEquals(lookupOkStreetTax(sl,{line1:'50 Main Street Apt 1',postal_code:'74047-1006'})?.rateMilliPercent,10083);
  assertMatch(requests[0],/7404\.txt$/);
 } finally{globalThis.fetch=oldFetch;}
});
