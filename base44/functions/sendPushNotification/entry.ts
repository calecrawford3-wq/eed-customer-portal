import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendPushToAllSubscriptions } from '../../shared/sendPush.ts';

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') return Response.json({error:'Method not allowed'}, {status:405});
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({error:'Unauthorized'}, {status:401});
    if (user.role !== 'admin') return Response.json({error:'Forbidden'}, {status:403});
    const {endpoint} = await req.json().catch(() => ({}));
    if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 4096) {
      return Response.json({error:'Current device subscription required'}, {status:400});
    }
    const result = await sendPushToAllSubscriptions(base44, {
      title: 'Elite message alert test',
      body: 'Message previews are ready. Tap to open the shop inbox.',
      url: '/Messaging',
      recipientUserId: user.id,
      recipientEndpoint: endpoint,
      urgent: true,
    });
    return Response.json({success: result.sent > 0, ...result});
  } catch (_) {
    console.error('Push test failed');
    return Response.json({error:'Could not send test notification'}, {status:500});
  }
});
