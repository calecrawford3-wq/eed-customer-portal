import webpush from 'npm:web-push@3.6.7';

/**
 * Shared push notification helper — sends a web push to every subscribed device.
 * Used by sendAdminNotification (all major events), receiveVoipSms (inbound SMS),
 * and sendPushNotification (direct frontend test calls).
 *
 * @param base44  — a Base44 client with asServiceRole access
 * @param title   — notification title
 * @param body    — notification body text
 * @param url     — in-app route to open when the notification is tapped
 */
export async function sendPushToAllSubscriptions(base44, { title, body, url = '/Messaging', recipientUserId = '', recipientEndpoint = '', urgent = false }) {
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!vapidPublicKey || !vapidPrivateKey) {
    console.error('[push] VAPID keys not configured — skipping push');
    return { sent: 0, failed: 0, cleaned: 0, configured: false };
  }

  webpush.setVapidDetails(
    'mailto:admin@enginedevelopment.com',
    vapidPublicKey,
    vapidPrivateKey
  );

  const records = base44.asServiceRole.entities.PushSubscription;
  const subscriptions = recipientUserId
    ? (await records.filter({user_id:recipientUserId, ...(recipientEndpoint ? {endpoint:recipientEndpoint} : {})},'-created_date',500))
    : (await records.list('-created_date',500));
  if (!subscriptions || subscriptions.length === 0) {
    return { sent: 0, failed: 0, cleaned: 0, configured: true };
  }

  const payload = JSON.stringify({ title, body, url });
  let sent = 0;
  let failed = 0;
  const staleIds = [];

  for (const sub of subscriptions) {
    if (recipientUserId && sub.user_id !== recipientUserId) continue;
    if (recipientEndpoint && sub.endpoint !== recipientEndpoint) continue;
    const pushSub = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh_key, auth: sub.auth_key },
    };
    try {
      await webpush.sendNotification(pushSub, payload, urgent ? { urgency: 'high', TTL: 86400 } : {});
      sent++;
    } catch (err) {
      failed++;
      const statusCode = err?.statusCode || err?.status || 0;
      if (statusCode === 404 || statusCode === 410) {
        staleIds.push(sub.id);
      } else {
        console.error('[push] delivery failed', { statusCode });
      }
    }
  }

  for (const id of staleIds) {
    try { await base44.asServiceRole.entities.PushSubscription.delete(id); } catch (_) { /* ignore */ }
  }

  console.log(`[push] sent=${sent}, failed=${failed}, cleaned=${staleIds.length}`);
  return { sent, failed, cleaned: staleIds.length, configured: true };
}