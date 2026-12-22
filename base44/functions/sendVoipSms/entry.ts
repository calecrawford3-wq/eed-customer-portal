import { createClientFromRequest } from "npm:@base44/sdk@0.8.40";
import { voipMsCall, VoipMsError } from "../../shared/voipMsApi.ts";
import { requiresMms, isLengthRejection, sendWithLengthFallback } from "../../shared/smsEncoding.js";
import { sendPushToAllSubscriptions } from "../../shared/sendPush.ts";

const MAX_MESSAGE_LENGTH = 2048;
const MAX_MEDIA_FILES = 3;
const MAX_MEDIA_BYTES = 1300 * 1024;

const ALLOWED_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/midi",
  "audio/x-midi",
  "video/mp4",
  "video/3gpp",
]);

const ALLOWED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "gif",
  "mp3",
  "wav",
  "mid",
  "midi",
  "mp4",
  "3gp",
]);

function normalizeNanpaNumber(value) {
  if (!value) return "";

  let digits = String(value).replace(/\D/g, "");

  if (digits.length === 10) {
    digits = `1${digits}`;
  }

  return digits;
}

function getFileExtension(value) {
  try {
    const parsed = new URL(value);
    const pathname = parsed.pathname || "";
    const fileName = pathname.split("/").pop() || "";

    if (!fileName.includes(".")) {
      return "";
    }

    return fileName
      .split(".")
      .pop()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  } catch {
    return "";
  }
}

function normalizeMediaInput(body) {
  const collected = [];

  const addMedia = (value) => {
    if (typeof value !== "string") return;

    const trimmed = value.trim();

    if (!trimmed) return;

    collected.push(trimmed);
  };

  if (Array.isArray(body?.media_urls)) {
    body.media_urls.forEach(addMedia);
  }

  if (Array.isArray(body?.media)) {
    body.media.forEach(addMedia);
  }

  addMedia(body?.media_url);
  addMedia(body?.media1);
  addMedia(body?.media2);
  addMedia(body?.media3);

  return [...new Set(collected)].slice(0, MAX_MEDIA_FILES);
}

function isDataUrl(value) {
  return /^data:[^;,]+;base64,/i.test(value);
}

function getDataUrlInfo(value) {
  const match = value.match(
    /^data:([^;,]+);base64,([a-z0-9+/=\s]+)$/i
  );

  if (!match) {
    return null;
  }

  const contentType = match[1].toLowerCase();
  const base64 = match[2].replace(/\s/g, "");

  /*
   * Estimate decoded byte size from Base64 length.
   */
  const padding = (base64.match(/=*$/) || [""])[0].length;
  const byteSize =
    Math.floor((base64.length * 3) / 4) - padding;

  return {
    contentType,
    base64,
    byteSize,
  };
}

async function validateRemoteMediaUrl(mediaUrl) {
  let parsed;

  try {
    parsed = new URL(mediaUrl);
  } catch {
    throw new Error("An attachment contains an invalid URL.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(
      "Attachment URLs must begin with http:// or https://."
    );
  }

  const extension = getFileExtension(mediaUrl);

  /*
   * Try checking the remote file. Some file hosts reject HEAD,
   * so failure to inspect does not automatically reject the URL.
   */
  try {
    const response = await fetch(mediaUrl, {
      method: "HEAD",
      redirect: "follow",
    });

    if (response.ok) {
      const contentType = String(
        response.headers.get("content-type") || ""
      )
        .split(";")[0]
        .trim()
        .toLowerCase();

      const contentLength = Number(
        response.headers.get("content-length") || 0
      );

      if (
        contentType &&
        !ALLOWED_MEDIA_TYPES.has(contentType) &&
        !ALLOWED_EXTENSIONS.has(extension)
      ) {
        throw new Error(
          `Unsupported attachment type: ${contentType}`
        );
      }

      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_MEDIA_BYTES
      ) {
        throw new Error(
          "Each attachment must be 1,300 KB or smaller."
        );
      }
    }
  } catch (error) {
    /*
     * Preserve validation errors we intentionally generated.
     * Ignore ordinary HEAD/network failures because VoIP.ms may
     * still be able to retrieve the public URL.
     */
    if (
      error?.message?.startsWith("Unsupported attachment") ||
      error?.message?.includes("1,300 KB")
    ) {
      throw error;
    }
  }

  if (
    extension &&
    !ALLOWED_EXTENSIONS.has(extension)
  ) {
    throw new Error(
      `Unsupported attachment extension: .${extension}`
    );
  }

  return mediaUrl;
}

async function validateMedia(mediaItems) {
  if (mediaItems.length > MAX_MEDIA_FILES) {
    throw new Error(
      `A maximum of ${MAX_MEDIA_FILES} attachments is allowed.`
    );
  }

  const validated = [];

  for (const item of mediaItems) {
    if (isDataUrl(item)) {
      const info = getDataUrlInfo(item);

      if (!info) {
        throw new Error(
          "One of the Base64 attachments is malformed."
        );
      }

      if (!ALLOWED_MEDIA_TYPES.has(info.contentType)) {
        throw new Error(
          `Unsupported attachment type: ${info.contentType}`
        );
      }

      if (info.byteSize > MAX_MEDIA_BYTES) {
        throw new Error(
          "Each attachment must be 1,300 KB or smaller."
        );
      }

      validated.push(item);
      continue;
    }

    validated.push(
      await validateRemoteMediaUrl(item)
    );
  }

  return validated;
}

import {hasSmsInboxAccess,smsStaffSender,smsRows,SMS_OWNER_ID} from '../../shared/smsInboxAccess.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    if (!await hasSmsInboxAccess(base44.asServiceRole,user)) {
      return Response.json({error:'Text inbox access is off'},{status:403});
    }
    const body = await req.json().catch(() => ({}));

    /*
     * Destination number:
     *
     * canonicalTo is stored in Base44 as 1 + 10 digits.
     * apiTo is sent to VoIP.ms as a 10-digit NANPA number.
     */
    const canonicalTo = normalizeNanpaNumber(body?.to);
    const messageIdToUpdate=body?.message_id_to_update || null;
    if(messageIdToUpdate){
      if(typeof messageIdToUpdate!=='string'||!/^[a-f0-9]{24}$/i.test(messageIdToUpdate))return Response.json({error:'Invalid resend selection'},{status:400});
      const matches=smsRows(await base44.asServiceRole.entities.Message.filter({id:messageIdToUpdate},'id',2));
      const previous=matches[0];
      if(matches.length!==1||previous.direction!=='outbound'||!['failed','unknown'].includes(previous.status)
        ||normalizeNanpaNumber(previous.to_number||previous.phone_number)!==canonicalTo)
        return Response.json({error:'That text is no longer eligible to resend'},{status:409});
    }

    if (!canonicalTo) {
      return Response.json(
        { error: "Missing destination number" },
        { status: 400 }
      );
    }

    if (
      canonicalTo.length !== 11 ||
      !canonicalTo.startsWith("1")
    ) {
      return Response.json(
        {
          error:
            "Destination must be a valid U.S. or Canadian phone number",
        },
        { status: 400 }
      );
    }

    const apiTo = canonicalTo.slice(1);

    /*
     * Read and validate attachments.
     */
    const rawMedia = normalizeMediaInput(body);

    if (rawMedia.length > MAX_MEDIA_FILES) {
      return Response.json(
        {
          error: `A maximum of ${MAX_MEDIA_FILES} attachments is allowed.`,
        },
        { status: 400 }
      );
    }

    let mediaUrls;

    try {
      mediaUrls = await validateMedia(rawMedia);
    } catch (error) {
      return Response.json(
        {
          error:
            error?.message ||
            "One or more attachments are invalid.",
        },
        { status: 400 }
      );
    }

    const enteredMessage = String(
      body?.message || ""
    ).trim();

    /*
     * VoIP.ms documents the MMS message field as required.
     * For a media-only message, use a small fallback caption.
     */
    const message =
      enteredMessage ||
      (mediaUrls.length > 0 ? "Photo" : "");

    if (!message && mediaUrls.length === 0) {
      return Response.json(
        {
          error:
            "Enter a message or attach at least one media file.",
        },
        { status: 400 }
      );
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return Response.json(
        {
          error:
            "Message too long. Maximum MMS text length is 2,048 characters.",
        },
        { status: 400 }
      );
    }

    /*
     * Sending number.
     */
    const canonicalFrom = normalizeNanpaNumber(
      Deno.env.get("VOIP_MS_FROM_NUMBER")
    );

    if (
      canonicalFrom.length !== 11 ||
      !canonicalFrom.startsWith("1")
    ) {
      return Response.json(
        {
          error:
            "VOIP_MS_FROM_NUMBER must be a valid U.S. or Canadian phone number",
        },
        { status: 500 }
      );
    }

    const apiFrom = canonicalFrom.slice(1);

    /*
     * Any media attachment forces MMS.
     * Text over 160 characters also forces MMS.
     */
    let isMms = requiresMms(message, mediaUrls.length);

    let method = isMms
      ? "sendMMS"
      : "sendSMS";

    /*
     * Build params for the VoIP.ms API call. Credentials (api_username /
     * api_password) are added by voipMsCall from Base44 secrets.
     */
    const voipParams = {
      did: apiFrom,
      dst: apiTo,
      message,
    };

    mediaUrls.forEach((mediaUrl, index) => {
      voipParams[`media${index + 1}`] = mediaUrl;
    });

    /*
     * Retry loop: up to 3 total attempts (1s, 2s backoff) on indeterminate
     * errors (timeout, 502, network). Hard errors (403/401/503) fail immediately.
     */
    const MAX_ATTEMPTS = 3;
    let data = null;
    let finalStatus = "sent";
    let confirmationId = "";
    let failReason = "";

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        const response = await sendWithLengthFallback(voipMsCall, method, voipParams);
        data = response.data;
        method = response.method;
        isMms = method === "sendMMS";

        if (data && data.status === "success") {
          // VoIP.ms sendSMS returns the ID in the "sms" field;
          // sendMMS may use "sms_id" or "message_id". Check all.
          confirmationId = String(
            data.sms || data.sms_id || data.message_id || data.id || ""
          );
          console.log(
            `[sendVoipSms] VoIP.ms success response:`,
            JSON.stringify({ status: data.status, sms: data.sms, sms_id: data.sms_id, message: data.message })
          );
          finalStatus = "sent";
          break;
        }

        /*
         * VoIP.ms returned a non-success response — definitive failure, no retry.
         */
        console.error(
          `[sendVoipSms] VoIP.ms non-success response:`,
          JSON.stringify(data)
        );
        finalStatus = "failed";
        failReason =
          data?.message ||
          `VoIP.ms ${method} returned status: ${data?.status || "unknown"}`;
        break;
      } catch (bridgeError) {
        if (bridgeError?.smsMethod) { method = bridgeError.smsMethod; isMms = method === "sendMMS"; }
        console.error(
        `${method} API call failed (attempt ${attempt + 1}/${MAX_ATTEMPTS})`,
        JSON.stringify({
          error: bridgeError?.message || String(bridgeError),
          httpStatus: bridgeError?.httpStatus,
          voipmsStatus: bridgeError?.voipmsStatus,
          destination: apiTo,
          characterCount: message.length,
          mediaCount: mediaUrls.length,
        })
        );

        const isHardError =
        bridgeError instanceof VoipMsError &&
        (bridgeError.permanent || isLengthRejection(bridgeError) ||
          bridgeError.voipmsStatus === "invalid_phonebook");

        if (isHardError) {
          finalStatus = "failed";
          failReason =
            bridgeError?.message || `VoIP.ms ${method} call failed`;
          break;
        }

        /*
         * Indeterminate error — retry if attempts remain.
         */
        if (attempt < MAX_ATTEMPTS - 1) {
          const delay = 1000 * Math.pow(2, attempt);
          await new Promise((resolve) =>
            setTimeout(resolve, delay)
          );
          continue;
        }

        finalStatus = "unknown";
        failReason =
          bridgeError?.message || "VoIP.ms API timeout";
      }
    }

    const now = new Date().toISOString();

    /*
     * Save (or update on resend) the outgoing message with the accurate status.
     */
    const messageRecord = {
      customer_id: body?.customer_id || null,
      customer_name: body?.customer_name || null,
      contact_name: body?.contact_name || null,
      phone_number: canonicalTo,
      direction: "outbound",
      staff_sender_name:smsStaffSender(user),
      from_number: canonicalFrom,
      to_number: canonicalTo,
      body: enteredMessage,
      media_urls: mediaUrls,
      channel: isMms ? "mms" : "sms",
      status: finalStatus,
      message_id: confirmationId || null,
      is_read: true,
      sent_at: now,
    };



    if (messageIdToUpdate) {
      await base44.asServiceRole.entities.Message.update(
        messageIdToUpdate,
        messageRecord
      );
    } else {
      await base44.asServiceRole.entities.Message.create(messageRecord);
    }

    /*
     * On failure or unconfirmed status, alert admins so they don't
     * assume the text reached the customer.
     */
    if (finalStatus === "failed" || finalStatus === "unknown") {
      const displayNumber = (() => {
        const d = canonicalTo.replace(/\D/g, "");
        if (d.length === 11 && d.startsWith("1")) {
          const ten = d.slice(1);
          return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
        }
        return canonicalTo;
      })();

      const label =
        finalStatus === "failed"
          ? "failed to send"
          : "was not confirmed";

      const preview = enteredMessage
        ? `"${enteredMessage.substring(0, 80)}${enteredMessage.length > 80 ? "…" : ""}"`
        : "";

      const notifMessage = `Text to ${displayNumber} ${label}.${preview ? ` ${preview}` : ""}`;

      try {
        await base44.asServiceRole.entities.Notification.create({
          title: "SMS failed to send",
          message: notifMessage,
          type: "other",
          link_url: `/Messaging?phone=${canonicalTo}`,
          is_read: false,
        });
      } catch (e) {
        console.error(
          "Failed to create SMS failure notification:",
          e?.message || e
        );
      }

      try {
        await sendPushToAllSubscriptions(base44, {
          title: "SMS failed to send",
          body: "Open your Elite text inbox to check delivery.",
          url: "/Messaging",
          recipientUserId: SMS_OWNER_ID,
        });
      } catch (e) {
        console.error(
          "Failed to send SMS failure push:",
          e?.message || e
        );
      }
    }

    return Response.json({
      success: finalStatus === "sent",
      status: finalStatus,

      to: canonicalTo,
      api_to: apiTo,

      message: enteredMessage,

      message_type: isMms ? "mms" : "sms",

      character_count: enteredMessage.length,

      media_count: mediaUrls.length,

      media_urls: mediaUrls,

      confirmation_id: confirmationId || undefined,

      fail_reason:
        finalStatus !== "sent" ? failReason : undefined,
    });
  } catch (error) {
    console.error(
      "sendVoipSms error:",
      error?.message || error
    );

    return Response.json(
      {
        error:
          error?.message ||
          "Internal error",
      },
      { status: 500 }
    );
  }
});