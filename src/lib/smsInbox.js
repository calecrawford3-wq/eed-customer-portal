import {base44} from '@/api/base44Client';
export async function smsInbox(action,args={}) {
 const result=await base44.functions.invoke('smsInbox',{action,...args});
 return result.data;
}
export async function smsUnreadCount() {
 try {return (await smsInbox('count')).count||0;} catch {return 0;}
}
