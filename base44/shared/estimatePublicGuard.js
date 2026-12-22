import { portalExpired } from './portalDocument.ts';
export const publicEstimateVisible = (doc) => !!doc && doc.archived !== true && !/^EST-EAF-\d{4}-\d+$/.test(doc.estimate_number || '') && ['sent','approved','declined','expired','paid','partial'].includes(doc.status);
export const estimateActionOpen = (doc) => publicEstimateVisible(doc) && doc.status === 'sent' && !portalExpired(doc.expiry_date);
// Guard against an admin edit or concurrent customer action between lookup and write.
export const estimateActionMatch = (doc) => ({
  id: doc.id, status: 'sent', archived: { $ne: true },
  ...(doc.updated_date ? { updated_date: doc.updated_date } : {}),
  ...(doc.expiry_date ? { expiry_date: doc.expiry_date } : {}),
});
