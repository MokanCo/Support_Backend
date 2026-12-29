import { getMessagingClient } from '../config/firebase.js';
import { FCM_MULTICAST_LIMIT, PUSH_TYPE } from '../constants/pushNotifications.js';
import { findActiveDeviceTokens, removeDeviceTokens } from './deviceTokenService.js';

/** FCM and APNs reject payloads over 4 KB, so long text is shortened in the push only. */
const MAX_BODY_BYTES = 3000;

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** Failures caused by the request or credentials pairing; sending again cannot help. */
const PERMANENT_CODES = new Set(['messaging/invalid-argument', 'messaging/invalid-payload']);

export function truncateToBytes(text, maxBytes = MAX_BODY_BYTES) {
  const value = String(text ?? '');
  if (Buffer.byteLength(value) <= maxBytes) return value;
  const limit = maxBytes - Buffer.byteLength('…');
  let out = '';
  let used = 0;
  for (const char of value) {
    const size = Buffer.byteLength(char);
    if (used + size > limit) break;
    out += char;
    used += size;
  }
  return `${out}…`;
}

/**
 * @typedef {{ title: string; body: string; data: Record<string, string>; collapseId: string }} PushNotification
 * @typedef {{ token: string; ok: boolean; invalidToken: boolean; retryable: boolean; code: string; reason: string }} PushResult
 */

/** @returns {PushNotification} */
export function buildMessageNotification({ ticketCode, ticketId, messageId, text }) {
  return {
    title: String(ticketCode),
    body: text,
    data: { type: PUSH_TYPE.MESSAGE, ticketId: String(ticketId), messageId: String(messageId) },
    collapseId: `message-${messageId}`,
  };
}

/** @returns {PushNotification} */
export function buildAnnouncementNotification({ announcementId, title, message }) {
  return {
    title,
    body: message,
    data: { type: PUSH_TYPE.ANNOUNCEMENT, announcementId: String(announcementId) },
    collapseId: `announcement-${announcementId}`,
  };
}

function toResult(token, error) {
  if (!error) {
    return { token, ok: true, invalidToken: false, retryable: false, code: '', reason: '' };
  }
  const code = String(error.code ?? 'messaging/unknown-error');
  const reason = String(error.message ?? 'Unknown error').slice(0, 500);
  // A malformed token is reported as a generic invalid-argument, distinguishable only by its message.
  const invalidToken =
    INVALID_TOKEN_CODES.has(code) ||
    (code === 'messaging/invalid-argument' && /registration token/i.test(reason));
  return {
    token,
    ok: false,
    invalidToken,
    retryable: !invalidToken && !PERMANENT_CODES.has(code),
    code,
    reason,
  };
}

/**
 * Sends one notification to many devices. Never throws: every token gets a
 * result, and tokens Firebase reports as dead are removed from `device_tokens`.
 * @param {string[]} tokens
 * @param {PushNotification} notification
 * @returns {Promise<PushResult[]>}
 */
export async function sendPush(tokens, notification) {
  const unique = [...new Set(tokens)];
  if (unique.length === 0) return [];

  const client = getMessagingClient();
  if (!client) {
    const error = { code: 'messaging/not-configured', message: 'Firebase is not configured on the server' };
    return unique.map((token) => toResult(token, error));
  }

  const payload = {
    notification: { title: notification.title, body: truncateToBytes(notification.body) },
    data: notification.data,
    // The tag / collapse id makes a repeated delivery replace the first one on the device.
    android: { priority: 'high', notification: { tag: notification.collapseId } },
    apns: {
      headers: { 'apns-collapse-id': notification.collapseId },
      payload: { aps: { sound: 'default' } },
    },
  };

  /** @type {PushResult[]} */
  const results = [];
  for (let i = 0; i < unique.length; i += FCM_MULTICAST_LIMIT) {
    const batch = unique.slice(i, i + FCM_MULTICAST_LIMIT);
    try {
      // eslint-disable-next-line no-await-in-loop
      const { responses } = await client.sendEachForMulticast({ ...payload, tokens: batch });
      batch.forEach((token, index) => {
        const response = responses[index];
        results.push(
          toResult(token, response?.success ? null : (response?.error ?? { message: 'No response from Firebase' })),
        );
      });
    } catch (e) {
      batch.forEach((token) => results.push(toResult(token, e)));
    }
  }

  const failures = results.filter((r) => !r.ok);
  if (failures.length > 0) {
    const byCode = {};
    for (const f of failures) byCode[f.code] = (byCode[f.code] ?? 0) + 1;
    // eslint-disable-next-line no-console
    console.error(
      `[push] ${notification.collapseId}: ${failures.length} of ${results.length} deliveries failed`,
      byCode,
      failures[0].reason,
    );
  }

  const dead = results.filter((r) => r.invalidToken).map((r) => r.token);
  try {
    await removeDeviceTokens(dead);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[push] could not remove invalid device tokens', e);
  }
  return results;
}

/**
 * Who hears about a chat message. Between the creator and the assignee it is
 * always the other one. When an admin or another support user replies on a
 * ticket they are not part of, both participants are notified.
 */
export function messageRecipientIds(ticket, senderId) {
  const participants = [ticket.createdBy, ticket.assignedTo].filter(Boolean).map(String);
  return [...new Set(participants)].filter((id) => id !== String(senderId));
}

/**
 * @param {{ _id: unknown; ticketId: string; createdBy: unknown; assignedTo?: unknown }} ticket
 * @param {{ id: string; senderId: string; text: string }} message
 */
export async function notifyTicketMessage(ticket, message) {
  const recipientIds = messageRecipientIds(ticket, message.senderId);
  if (recipientIds.length === 0) return [];
  const devices = await findActiveDeviceTokens({ userIds: recipientIds });
  return sendPush(
    devices.map((d) => d.fcm_token),
    buildMessageNotification({
      ticketCode: ticket.ticketId,
      ticketId: ticket._id,
      messageId: message.id,
      text: message.text,
    }),
  );
}
