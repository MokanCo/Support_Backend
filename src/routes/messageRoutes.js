import { Router } from 'express';
import * as messageController from '../controllers/messageController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import {
  contactFormValidators,
  createMessageValidators,
  listMessagesValidators,
  markThreadReadValidators,
} from '../utils/validators.js';

const router = Router();

router.post('/contact', contactFormValidators, validateRequest, messageController.submitContactForm);

router.use(authMiddleware);

/**
 * @swagger
 * /api/messages:
 *   post:
 *     tags: [Messages]
 *     summary: Send message on ticket
 *     description: >
 *       Saves the message, then sends a push notification to every registered device of the other participant.
 *       Creator to assignee and assignee to creator. The sender is taken from the JWT and is never notified.
 *       When an admin or another support user replies, both participants are notified.
 *       The push has title = ticket number (MK-0001), body = the message and
 *       data = { type "message", ticketId, messageId }. It is sent in the background, so a Firebase failure
 *       does not affect the saved message. Nothing is sent when the recipient has no registered device.
 *       Partners can only write on tickets they created.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SendMessageRequest'
 *           example:
 *             ticketId: "507f1f77bcf86cd799439011"
 *             text_message: Hello
 *     responses:
 *       201:
 *         description: Message created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MessageResponse'
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       403:
 *         description: The user has no access to this ticket
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Ticket not found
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
 *     tags: [Messages]
 *     summary: List messages for ticket
 *     description: Returns every message of the ticket with sender names, oldest first. Partners can only read tickets they created.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *         description: Ticket id (tickets._id)
 *     responses:
 *       200:
 *         description: Messages (oldest first)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ChatMessagesResponse'
 *       400:
 *         description: Missing or invalid ticketId
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       403:
 *         description: The user has no access to this ticket
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardErrorResponse'
 *       404:
 *         description: Ticket not found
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
router.post('/', createMessageValidators, validateRequest, messageController.createMessage);
router.get('/summary', listMessagesValidators, validateRequest, messageController.getMessageSummary);
router.post('/mark-read', markThreadReadValidators, validateRequest, messageController.markThreadRead);
router.get('/', listMessagesValidators, validateRequest, messageController.listMessages);

export default router;
