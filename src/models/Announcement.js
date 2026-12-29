import mongoose from 'mongoose';
import {
  ANNOUNCEMENT_DELIVERY_STATUSES,
  ANNOUNCEMENT_MESSAGE_MAX,
  ANNOUNCEMENT_STATUSES,
  ANNOUNCEMENT_TITLE_MAX,
} from '../constants/pushNotifications.js';

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: ANNOUNCEMENT_TITLE_MAX },
    message: { type: String, required: true, trim: true, maxlength: ANNOUNCEMENT_MESSAGE_MAX },
    status: { type: String, enum: ANNOUNCEMENT_STATUSES, default: 'draft', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },

    /** Push delivery summary; per-device results live in `announcement_deliveries`. */
    deliveryStatus: { type: String, enum: ANNOUNCEMENT_DELIVERY_STATUSES, default: 'not_sent', index: true },
    deliveryError: { type: String, default: '' },
    recipientCount: { type: Number, default: 0 },
    deviceCount: { type: Number, default: 0 },
    sentCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    invalidTokenCount: { type: Number, default: 0 },
    retryableCount: { type: Number, default: 0 },

    /** Set once every recipient has a delivery row, so a resumed run does not add recipients. */
    recipientsSnapshotAt: { type: Date, default: null },
    /** Lease that keeps two processes from delivering the same announcement. */
    deliveryRunId: { type: String, default: null },
    deliveryHeartbeatAt: { type: Date, default: null },
    retryRequested: { type: Boolean, default: false },
  },
  { timestamps: true },
);

announcementSchema.index({ status: 1, createdAt: -1 });
announcementSchema.index({ status: 1, publishedAt: -1 });
announcementSchema.index({ createdAt: -1 });

export default mongoose.model('Announcement', announcementSchema);
