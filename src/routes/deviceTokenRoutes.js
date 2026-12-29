import { Router } from 'express';
import * as deviceTokenController from '../controllers/deviceTokenController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { registerDeviceTokenValidators } from '../utils/pushValidators.js';

const router = Router();

router.use(authMiddleware);

/**
 * @swagger
 * /api/device-tokens:
 *   post:
 *     tags: [Device Tokens]
 *     summary: Register an FCM device token
 *     description: >
 *       Links the device to the user in the JWT; any userId in the body is ignored. Call it after sign-in and
 *       whenever Firebase rotates the token. Registering a known token updates its record, and a token that
 *       belonged to another user is moved to the current one. A user can have several devices.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterDeviceTokenRequest'
 *     responses:
 *       200:
 *         description: Token registered
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DeviceTokenResponse'
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       401:
 *         description: Missing or invalid bearer token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       403:
 *         description: The account or its location is disabled
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 */
router.post('/', registerDeviceTokenValidators, validateRequest, deviceTokenController.registerDeviceToken);

export default router;
