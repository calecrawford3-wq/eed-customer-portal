// Public supplier-only inquiries are opt-in. This does not change cart inventory.
export function websiteQuoteOnly(part:any):boolean {
 return part?.website_published===true && part.website_quote_only===true
  && part.status!=='discontinued' && /^[0-9]+$/.test(String(part.turn14_item_id??'').trim())
  && part.website_inventory_policy!=='unlimited' && !part.website_variants?.length
  && Number.isFinite(Number(part.quantity_on_hand??0)) && Number(part.quantity_on_hand??0)<=0;
}
