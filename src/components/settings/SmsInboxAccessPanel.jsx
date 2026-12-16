import React from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {smsInbox} from '@/lib/smsInbox';
import {toast} from 'sonner';

export default function SmsInboxAccessPanel(){
 const qc=useQueryClient();
 const access=useQuery({queryKey:['sms-inbox-access'],queryFn:()=>smsInbox('access')});
 const ownersView=access.data?.owner===true;
 const roster=useQuery({queryKey:['sms-inbox-admins'],queryFn:()=>smsInbox('listAdmins'),enabled:ownersView});
 const change=useMutation({mutationFn:({userId,enabled})=>smsInbox('setAccess',{userId,enabled}),onSuccess:()=>qc.invalidateQueries({queryKey:['sms-inbox-admins']}),onError:()=>toast.error('Text inbox access wasn’t changed. Try again.')});
 if(!ownersView)return null;
 return <section className="rounded-lg border bg-white p-4 space-y-3" aria-labelledby="sms-admin-title">
  <h3 id="sms-admin-title" className="font-semibold">Text inbox access</h3>
  <p className="text-sm text-slate-600">You can always see all shop texts. Turn on access for an admin only if they should see all past and future conversations. Enabled admins can read, send, and reply from the shared shop number. Only you can grant access or delete history.</p>
  {roster.isPending?<p>Loading admins…</p>:roster.isError?<p>Could not load admins. Reload to try again.</p>:
   roster.data?.admins?.length?roster.data.admins.map(admin=><label key={admin.id} className="flex min-h-11 cursor-pointer items-center gap-3">
    <input type="checkbox" checked={admin.enabled} disabled={change.isPending}
     onChange={e=>{const enabled=e.target.checked;if(!enabled||window.confirm(`Let ${admin.name} see all shop texts and send replies from the shop number?`))change.mutate({userId:admin.id,enabled});}}/>
    <span>{admin.name}{admin.email&&admin.name!==admin.email?<small className="block text-slate-500">{admin.email}</small>:null}</span>
   </label>):<p>No other admins.</p>}
 </section>;
}
