import DeviceToken from '../models/DeviceToken.js';
import Location from '../models/Location.js';
import User from '../models/User.js';

/**
 * Creates the token, or moves an existing one to the authenticated user.
 * @param {{ id: string }} actor
 * @param {{ token: string; platform: string }} input
 */
export async function registerDeviceToken(actor, input) {
  const upsert = () =>
    DeviceToken.findOneAndUpdate(
      { fcm_token: input.token },
      { $set: { userId: actor.id, platform: input.platform } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );

  let doc;
  try {
    doc = await upsert();
  } catch (e) {
    // Two first-time registrations of one token can race on the unique index; the row exists now.
    if (e?.code !== 11000) throw e;
    doc = await upsert();
  }
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    fcm_token: doc.fcm_token,
    platform: doc.platform,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Tokens of users who can still sign in (same rules as authMiddleware: the user
 * exists, is not disabled, and their location is not disabled).
 * @param {{ userIds?: unknown[]; tokens?: string[] }} [scope] omit to select every user
 * @returns {Promise<{ userId: import('mongoose').Types.ObjectId; fcm_token: string; platform: string }[]>}
 */
export async function findActiveDeviceTokens({ userIds, tokens } = {}) {
  const disabledLocations = await Location.find({ isDisabled: true }).distinct('_id');
  const activeUserIds = await User.find({
    ...(userIds ? { _id: { $in: userIds } } : {}),
    isDisabled: { $ne: true },
    locationId: { $nin: disabledLocations },
  }).distinct('_id');
  if (activeUserIds.length === 0) return [];
  return DeviceToken.find({
    userId: { $in: activeUserIds },
    ...(tokens ? { fcm_token: { $in: tokens } } : {}),
  })
    .select('userId fcm_token platform')
    .lean();
}

/** @param {string[]} tokens */
export async function removeDeviceTokens(tokens) {
  if (tokens.length === 0) return 0;
  const res = await DeviceToken.deleteMany({ fcm_token: { $in: tokens } });
  return res.deletedCount ?? 0;
}
