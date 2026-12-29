import { asyncHandler } from '../utils/asyncHandler.js';
import * as deviceTokenService from '../services/deviceTokenService.js';

export const registerDeviceToken = asyncHandler(async (req, res) => {
  const data = await deviceTokenService.registerDeviceToken(req.user, req.body);
  res.status(200).json({ success: true, data });
});
