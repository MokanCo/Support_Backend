import crypto from 'crypto';
import Announcement from '../models/Announcement.js';
import AnnouncementDelivery from '../models/AnnouncementDelivery.js';
import { FCM_MULTICAST_LIMIT } from '../constants/pushNotifications.js';
import { runInBackground } from '../utils/backgroundTasks.js';
import { findActiveDeviceTokens } from './deviceTokenService.js';
import { buildAnnouncementNotification, sendPush } from './pushNotificationService.js';

/** A run that has not reported progress for this long is treated as crashed. */
const LEASE_MS = 10 * 60 * 1000;
const INSERT_CHUNK = 1000;

/** Takes the delivery lease. Returns null when there is nothing to do or another run holds it. */
function acquireLease(announcementId, runId) {
  const now = new Date();
  return Announcement.findOneAndUpdate(
    {
      _id: announcementId,
      status: 'published',
      $or: [
        { deliveryStatus: 'pending' },
        { deliveryStatus: 'sending', deliveryHeartbeatAt: { $lt: new Date(now.getTime() - LEASE_MS) } },
      ],
    },
    { $set: { deliveryStatus: 'sending', deliveryRunId: runId, deliveryHeartbeatAt: now, deliveryError: '' } },
    { new: true },
  ).lean();
}

/** Extends the lease; false means another run took over and this one must stop. */
async function renewLease(announcementId, runId) {
  const res = await Announcement.updateOne(
    { _id: announcementId, deliveryRunId: runId },
    { $set: { deliveryHeartbeatAt: new Date() } },
  );
  return res.matchedCount === 1;
}

/** Writes one outbox row per device. Safe to repeat: existing rows are left alone. */
async function snapshotRecipients(announcementId) {
  const devices = await findActiveDeviceTokens();
  for (let i = 0; i < devices.length; i += INSERT_CHUNK) {
    // eslint-disable-next-line no-await-in-loop
    await AnnouncementDelivery.bulkWrite(
      devices.slice(i, i + INSERT_CHUNK).map((d) => ({
        updateOne: {
          filter: { announcementId, fcm_token: d.fcm_token },
          update: { $setOnInsert: { userId: d.userId, platform: d.platform, status: 'pending' } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
  await Announcement.updateOne({ _id: announcementId }, { $set: { recipientsSnapshotAt: new Date() } });
}

/**
 * Rows left in `sending` belong to a run that died mid-request. Firebase may have
 * delivered them, so they are closed as failed and never sent again.
 */
async function closeInterruptedRows(announcementId) {
  await AnnouncementDelivery.updateMany(
    { announcementId, status: 'sending' },
    {
      $set: {
        status: 'failed',
        retryable: false,
        failureCode: 'delivery-unknown',
        failureReason: 'The server stopped while sending; not retried to avoid a duplicate notification',
      },
    },
  );
}

/** Puts retryable failures back in the queue, dropping devices that are no longer registered. */
async function requeueFailedRows(announcementId) {
  const rows = await AnnouncementDelivery.find({ announcementId, status: 'failed', retryable: true })
    .select('fcm_token')
    .lean();
  const active = await findActiveDeviceTokens({ tokens: rows.map((r) => r.fcm_token) });
  const activeTokens = new Set(active.map((d) => d.fcm_token));
  const keep = rows.filter((r) => activeTokens.has(r.fcm_token)).map((r) => r._id);
  const drop = rows.filter((r) => !activeTokens.has(r.fcm_token)).map((r) => r._id);

  await AnnouncementDelivery.updateMany(
    { _id: { $in: drop }, status: 'failed' },
    {
      $set: {
        status: 'invalid_token',
        retryable: false,
        failureCode: 'token-removed',
        failureReason: 'The device is no longer registered',
      },
    },
  );
  await AnnouncementDelivery.updateMany(
    { _id: { $in: keep }, status: 'failed' },
    { $set: { status: 'pending', retryable: false, failureCode: '', failureReason: '' } },
  );
  await Announcement.updateOne({ _id: announcementId }, { $set: { retryRequested: false } });
}

/** Marks a batch as `sending` before calling Firebase, so no other run can pick the same rows. */
async function claimBatch(announcementId) {
  const candidates = await AnnouncementDelivery.find({ announcementId, status: 'pending' })
    .select('_id')
    .limit(FCM_MULTICAST_LIMIT)
    .lean();
  if (candidates.length === 0) return null;
  const claimId = crypto.randomUUID();
  await AnnouncementDelivery.updateMany(
    { _id: { $in: candidates.map((c) => c._id) }, status: 'pending' },
    { $set: { status: 'sending', claimId }, $inc: { attempts: 1 } },
  );
  const rows = await AnnouncementDelivery.find({ announcementId, claimId, status: 'sending' })
    .select('fcm_token')
    .lean();
  return { claimId, rows };
}

async function saveResults(announcementId, claimId, results) {
  if (results.length === 0) return;
  await AnnouncementDelivery.bulkWrite(
    results.map((r) => ({
      updateOne: {
        filter: { announcementId, fcm_token: r.token, claimId },
        update: {
          $set: {
            status: r.ok ? 'sent' : r.invalidToken ? 'invalid_token' : 'failed',
            retryable: r.retryable,
            failureCode: r.code,
            failureReason: r.reason,
          },
        },
      },
    })),
    { ordered: false },
  );
}

async function summarize(announcementId) {
  const groups = await AnnouncementDelivery.aggregate([
    { $match: { announcementId } },
    { $group: { _id: { status: '$status', retryable: '$retryable' }, count: { $sum: 1 } } },
  ]);
  const total = (match) => groups.filter((g) => match(g._id)).reduce((sum, g) => sum + g.count, 0);
  const sentCount = total((g) => g.status === 'sent');
  const failedCount = total((g) => g.status === 'failed');
  const invalidTokenCount = total((g) => g.status === 'invalid_token');
  const deviceCount = total(() => true);

  let deliveryStatus = 'sent';
  if (deviceCount === 0) deliveryStatus = 'no_recipients';
  else if (sentCount === 0) deliveryStatus = 'failed';
  else if (failedCount > 0) deliveryStatus = 'partial';

  let deliveryError = '';
  if (deliveryStatus === 'failed' || deliveryStatus === 'partial') {
    const example = await AnnouncementDelivery.findOne({
      announcementId,
      status: failedCount > 0 ? 'failed' : 'invalid_token',
    })
      .select('failureReason')
      .lean();
    deliveryError = example?.failureReason ?? '';
  }

  const recipients = await AnnouncementDelivery.aggregate([
    { $match: { announcementId } },
    { $group: { _id: '$userId' } },
    { $count: 'count' },
  ]);
  return {
    deliveryStatus,
    deliveryError,
    recipientCount: recipients[0]?.count ?? 0,
    deviceCount,
    sentCount,
    failedCount,
    invalidTokenCount,
    retryableCount: total((g) => g.status === 'failed' && g.retryable),
  };
}

/**
 * Delivers a published announcement to every device still waiting for it.
 * Safe to call repeatedly and from several processes.
 * @param {string|import('mongoose').Types.ObjectId} id
 */
export async function deliverAnnouncement(id) {
  const runId = crypto.randomUUID();
  const announcement = await acquireLease(id, runId);
  if (!announcement) return;
  const announcementId = announcement._id;

  try {
    await closeInterruptedRows(announcementId);
    if (!announcement.recipientsSnapshotAt) await snapshotRecipients(announcementId);
    if (announcement.retryRequested) await requeueFailedRows(announcementId);

    const notification = buildAnnouncementNotification({
      announcementId,
      title: announcement.title,
      message: announcement.message,
    });

    // eslint-disable-next-line no-constant-condition
    while (true) {
      // eslint-disable-next-line no-await-in-loop
      if (!(await renewLease(announcementId, runId))) return;
      // eslint-disable-next-line no-await-in-loop
      const batch = await claimBatch(announcementId);
      if (!batch) break;
      // eslint-disable-next-line no-await-in-loop
      const results = await sendPush(batch.rows.map((r) => r.fcm_token), notification);
      // eslint-disable-next-line no-await-in-loop
      await saveResults(announcementId, batch.claimId, results);
    }

    await Announcement.updateOne(
      { _id: announcementId, deliveryRunId: runId },
      { $set: { ...(await summarize(announcementId)), deliveryRunId: null } },
    );
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(`[push] announcement ${announcementId} delivery stopped`, e);
    // Leave the row in `sending` if even this fails: the lease expires and the resume job picks it up.
    await Announcement.updateOne(
      { _id: announcementId, deliveryRunId: runId },
      {
        $set: {
          deliveryStatus: 'failed',
          deliveryError: 'Delivery stopped because of a server error',
          deliveryRunId: null,
        },
        $max: { retryableCount: 1 },
      },
    );
  }
}

export function deliverAnnouncementInBackground(id) {
  runInBackground(`announcement-push:${id}`, () => deliverAnnouncement(id));
}

/** Picks up announcements whose delivery was cut off, for example by a restart. */
export async function resumeInterruptedDeliveries() {
  const waiting = await Announcement.find({
    status: 'published',
    $or: [
      { deliveryStatus: 'pending' },
      { deliveryStatus: 'sending', deliveryHeartbeatAt: { $lt: new Date(Date.now() - LEASE_MS) } },
    ],
  })
    .select('_id')
    .lean();
  for (const { _id } of waiting) {
    // eslint-disable-next-line no-await-in-loop
    await deliverAnnouncement(_id);
  }
  return waiting.length;
}
