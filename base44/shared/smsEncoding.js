// A single SMS is limited by its encoded size, not JavaScript string length.
// Check GSM-7 basic and extension characters, Unicode units, and the provider's
// conservative UTF-8 byte boundary. Preserve the exact message when routing MMS.
const gsmBasic = new Set(Array.from("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"));
const gsmExtended = new Set(Array.from("\f^{}\\[~]|€"));
export function requiresMms(value, mediaCount = 0) {
  const message = String(value ?? '').trim();
  if (mediaCount > 0 || new TextEncoder().encode(message).length > 160) return true;
  let septets = 0;
  for (const char of message) {
    if (gsmBasic.has(char)) septets++;
    else if (gsmExtended.has(char)) septets += 2;
    else return message.length > 70;
  }
  return septets > 160;
}
export function isLengthRejection(error) {
  return ['sms_toolong','mms_toolong'].includes(String(error?.voipmsStatus || '').toLowerCase());
}
// Only a definitive provider length rejection permits switching transports.
// A timeout or other uncertain failure never triggers the fallback.
export async function sendWithLengthFallback(call, method, params) {
  try {
    return { data: await call(method, params), method };
  } catch (error) {
    if (method === 'sendSMS' && String(error?.voipmsStatus || '').toLowerCase() === 'sms_toolong') {
      try { return { data: await call('sendMMS', params), method: 'sendMMS' }; }
      catch (fallbackError) { fallbackError.smsMethod = 'sendMMS'; throw fallbackError; }
    }
    error.smsMethod = method;
    throw error;
  }
}
