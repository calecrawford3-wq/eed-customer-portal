// Copy only quote scope/pricing. Never carry operational links or capabilities.
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row?.[k]!==undefined).map(k=>[k,structuredClone(row[k])]));
const partFields=["part_id","part_number","item_name","description","quantity","unit_cost","shipping_cost","unit_price","total","is_kit","kit_id","kit_components","core_id","is_core_credit","core_details","pricing_allowance_embedded","allowance_base_price","tax_class"];
const laborFields=["name","description","price","labor_item_id","tax_class"];
const machiningFields=["name","description","price","quantity","cost_type","vendor","machining_item_id","tax_class"];
const lines=(rows,fields)=>(rows||[]).map(row=>pick(row,fields));
export function duplicateEstimateDraft(source,number,now=new Date(),expiryDays=30){
 if(!source?.customer_id||!number)throw Error("A saved estimate with a customer is required.");
 const issue=new Date(now),expiry=new Date(now);
 expiry.setUTCDate(expiry.getUTCDate()+Math.max(1,Math.min(365,Number(expiryDays)||30)));
 const draft={
 ...pick(source,["customer_id","is_engine_build","contains_illegal_parts","spec_sheet_id","canned_job_id","canned_job_version","canned_job_snapshot","pricing_allowance_rate","pricing_allowance_amount","subtotal","tax_rate","tax_amount","total","discount_type","discount_value","discount_amount","shipping_cost","notes","internal_notes","deposit_required","deposit_type","deposit_percent","deposit_amount"]),
 estimate_number:number,status:"draft",archived:false,issue_date:issue.toISOString().slice(0,10),expiry_date:expiry.toISOString().slice(0,10),
 customer_engine_id:"",build_id:"",invoice_id:"",contains_contract_engine:false,
 initial_findings:[],payments:[],applied_credits:0,amount_paid:0,deposit_paid:false,view_count:0,
 line_items:lines(source.line_items,partFields),labor_items:lines(source.labor_items,laborFields),
 machining_items:lines(source.machining_items,machiningFields),
 addons:(source.addons||[]).map(a=>({...pick(a,["uid","addon_id","name","description","category_id","category_name","price"]),selection_state:a.selection_state==="customer_selected"?"preselected":a.selection_state||"optional",line_items:lines(a.line_items,partFields),labor_items:lines(a.labor_items,laborFields),machining_items:lines(a.machining_items,machiningFields)})),
 amount_due:Math.max(0,Number(source.total)||0),
 balance_due:Math.max(0,Number(source.total)||0),
 };
 if(!draft.deposit_required){draft.deposit_amount=0;draft.deposit_percent=0;}
 else if(draft.deposit_type==="percent")draft.deposit_amount=Math.round((Number(draft.total)||0)*(Number(draft.deposit_percent)||0))/100;
 return draft;
}
