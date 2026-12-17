// Keep job reservations out of retail availability for reviewed local parts.
const protectedPartIds = new Set(['6a4964537d3929a2d8827075','6a962e5853cce6430074b269']);
export function protectsShopReservations(id: unknown) {
 return typeof id === 'string' && protectedPartIds.has(id);
}
export async function websiteShopHolds(svc: any, ids: Iterable<string>) {
 const scoped = [...new Set(ids)].filter(protectsShopReservations);
 const held = new Map<string, number>();
 if (!scoped.length) return held;
 const result = await svc.entities.PartReservation.filter(
  {part_id: {$in: scoped}, status: {$in: ['reserved','partially_consumed']}}, 'id', 1000
 );
 const rows = Array.isArray(result) ? result : result?.items;
 if (!Array.isArray(rows) || rows.length >= 1000) throw new Error('Could not verify available shop inventory');
 for (const row of rows) {
  if (!scoped.includes(row.part_id) || !['reserved','partially_consumed'].includes(row.status)) continue;
  // Active reservations already store the remaining held quantity.
  const reserved = Number(row.quantity_reserved ?? 0);
  if (!Number.isSafeInteger(reserved)||reserved<0) throw new Error('Could not verify available shop inventory');
  held.set(row.part_id,(held.get(row.part_id)||0)+reserved);
 }
 return held;
}
export function websiteShopAvailable(part: any, held: Map<string, number>) {
 const onHand = Number(part.quantity_on_hand || 0);
 return Math.max(0,(Number.isFinite(onHand)?onHand:0)-(held.get(String(part.id))||0));
}
