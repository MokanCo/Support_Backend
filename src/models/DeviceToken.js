import mongoose from 'mongoose';
import { DEVICE_PLATFORMS } from '../constants/pushNotifications.js';

/**
 * One FCM registration token per installed app. A user can own many.
 * Collection: `device_tokens`
 */
const deviceTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fcm_token: { type: String, required: true, unique: true },
    platform: { type: String, enum: DEVICE_PLATFORMS, required: true },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export default mongoose.model('DeviceToken', deviceTokenSchema, 'device_tokens');
