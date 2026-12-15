type Review={quoteId:unknown;state:unknown;acknowledged:unknown;reviewedQuoteId:unknown};
export function turn14RegulatoryFields({quoteId,state,acknowledged,reviewedQuoteId}:Review){
 const california=/^(CA|CALIFORNIA)$/i.test(String(state??'').trim());
 if(acknowledged!==true)throw Error(california
  ?'Review and acknowledge CARB, EPA and Proposition 65 for this California quote before submitting.'
  :'Review and acknowledge the applicable regulatory notices before submitting.');
 if(california&&(!String(quoteId??'')||String(reviewedQuoteId??'')!==String(quoteId)))
  throw Error('California requires a new CARB, EPA and Proposition 65 acknowledgment for this exact quote.');
 // Keep the existing acknowledgment behavior for explicitly reviewed non-CA orders.
 return {acknowledge_prop_65:true,acknowledge_epa:true,acknowledge_carb:true} as const;
}
