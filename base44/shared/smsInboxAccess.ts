export const SMS_OWNER_ID = '6ad7f47dbbde3f3008f81fa0';
export const smsRows = (x:any):any[] => Array.isArray(x) ? x : x?.items || [];
export const isSmsOwner = (user:any) => user?.role === 'admin' && user.id === SMS_OWNER_ID;
export const smsStaffSender = (user:any) => isSmsOwner(user) ? 'Cale' : (String(user?.full_name || '').trim().slice(0,80) || 'Elite admin');
export async function hasSmsInboxAccess(svc:any,user:any) {
  if (isSmsOwner(user)) return true;
  if (user?.role !== 'admin' || !user.id) return false;
  const grants = smsRows(await svc.entities.SmsInboxAccess.filter({user_id:user.id},'id',2));
  return grants.length === 1 && grants[0].enabled === true;
}
