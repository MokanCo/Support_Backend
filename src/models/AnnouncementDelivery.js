import mongoose from 'mongoose';
import { DEVICE_PLATFORMS } from '../constants/pushNotifications.js';

/**
 * Outbox: one row per announcement and device. The unique index is what
 * guarantees a device is never queued twice for the same announcement.
 * Collection: `announcement_deliveries`
 */
const announcementDeliverySchema = new mongoose.Schema(
  {
    announcementId: { type: mongoose.Schema.Types.ObjectId, ref: 'Announcement', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fcm_token: { type: String, required: true },
    platform: { type: String, enum: DEVICE_PLATFORMS, required: true },
    status: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed', 'invalid_token'],
      default: 'pending',
      required: true,
    },
    failureCode: { type: String, default: '' },
    failureReason: { type: String, default: '' },
    retryable: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    claimId: { type: String, default: null },
  },
  { timestamps: true },
);

announcementDeliverySchema.index({ announcementId: 1, fcm_token: 1 }, { unique: true });
announcementDeliverySchema.index({ announcementId: 1, status: 1 });

export default mongoose.model('AnnouncementDelivery', announcementDeliverySchema, 'announcement_deliveries');
