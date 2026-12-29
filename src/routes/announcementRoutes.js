import { Router } from 'express';
import * as announcementController from '../controllers/announcementController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { roleMiddleware } from '../middleware/roleMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import {
  announcementIdValidators,
  createAnnouncementValidators,
  listAnnouncementsValidators,
  updateAnnouncementValidators,
} from '../utils/pushValidators.js';

const router = Router();
const adminOnly = roleMiddleware(['admin']);

router.use(authMiddleware);

/**
 * @swagger
 * /api/announcements:
 *   post:
 *     tags: [Announcements]
 *     summary: Create an announcement draft
 *     description: >
 *       Admin only. Always saves a draft and never sends a notification. createdBy comes from the JWT.
 *       To publish, call POST /api/announcements/{id}/publish afterwards.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateAnnouncementRequest'
 *     responses:
 *       201:
 *         description: Draft created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AnnouncementResponse'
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
 *         description: Authenticated user is not an admin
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
 *   get:
 *     tags: [Announcements]
 *     summary: List announcements
 *     description: >
 *       Admins see drafts and published announcements, newest first, with author and delivery details.
 *       Other users only see published announcements, without those details; the status filter is ignored for them.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, minimum: 1, maximum: 200, default: 10 }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [draft, published] }
 *       - in: query
 *         name: search
 *         schema: { type: string, maxLength: 200 }
 *         description: Matches title and message
 *     responses:
 *       200:
 *         description: Page of announcements
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AnnouncementListResponse'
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
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 */
router.post('/', adminOnly, createAnnouncementValidators, validateRequest, announcementController.createAnnouncement);
router.get('/', listAnnouncementsValidators, validateRequest, announcementController.listAnnouncements);

/**
 * @swagger
 * /api/announcements/{id}:
 *   get:
 *     tags: [Announcements]
 *     summary: Get one announcement
 *     description: Admins can open any announcement. For other users a draft returns 404.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Announcement id
 *     responses:
 *       200:
 *         description: Announcement
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AnnouncementResponse'
 *       400:
 *         description: Invalid id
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
 *       404:
 *         description: Announcement not found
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
 *   put:
 *     tags: [Announcements]
 *     summary: Update a draft
 *     description: Admin only. Published announcements cannot be edited. Never sends a notification.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Announcement id
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateAnnouncementRequest'
 *     responses:
 *       200:
 *         description: Draft updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AnnouncementResponse'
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
 *         description: Authenticated user is not an admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Announcement not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       409:
 *         description: Announcement is already published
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
 *   delete:
 *     tags: [Announcements]
 *     summary: Delete a draft
 *     description: Admin only. Published announcements are kept.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Announcement id
 *     responses:
 *       200:
 *         description: Draft deleted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: Announcement deleted }
 *       400:
 *         description: Invalid id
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
 *         description: Authenticated user is not an admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Announcement not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       409:
 *         description: Announcement is already published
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
router.get('/:id', announcementIdValidators, validateRequest, announcementController.getAnnouncement);
router.put('/:id', adminOnly, updateAnnouncementValidators, validateRequest, announcementController.updateAnnouncement);
router.delete('/:id', adminOnly, announcementIdValidators, validateRequest, announcementController.deleteAnnouncement);

/**
 * @swagger
 * /api/announcements/{id}/publish:
 *   post:
 *     tags: [Announcements]
 *     summary: Publish a draft and notify all users
 *     description: >
 *       Admin only. Publishes the draft and sends a push to every registered iOS and Android device of all active
 *       users. The push has the announcement title and message (long messages are shortened) and
 *       data = { type "announcement", announcementId }. Delivery runs in the background, so the response normally
 *       shows delivery.status "pending"; read the announcement again for the result. A Firebase failure never
 *       reverts the announcement. Publishing twice returns 409 and sends nothing.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Announcement id
 *     responses:
 *       200:
 *         description: Announcement published
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PublishAnnouncementResponse'
 *       400:
 *         description: Invalid id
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
 *         description: Authenticated user is not an admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Announcement not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       409:
 *         description: Announcement is already published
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
router.post('/:id/publish', adminOnly, announcementIdValidators, validateRequest, announcementController.publishAnnouncement);

/**
 * @swagger
 * /api/announcements/{id}/retry-delivery:
 *   post:
 *     tags: [Announcements]
 *     summary: Retry failed push deliveries
 *     description: >
 *       Admin only. Sends again only to devices that failed for a temporary reason. Devices that already received
 *       the announcement are never sent to again.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Announcement id
 *     responses:
 *       200:
 *         description: Retry started
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PublishAnnouncementResponse'
 *       400:
 *         description: Invalid id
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
 *         description: Authenticated user is not an admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Announcement not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       409:
 *         description: Nothing to retry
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
router.post('/:id/retry-delivery', adminOnly, announcementIdValidators, validateRequest, announcementController.retryDelivery);

export default router;
