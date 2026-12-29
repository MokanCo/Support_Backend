import express from 'express';
import path from 'path';
import cors from 'cors';
import authRoutes from './routes/authRoutes.js';
import locationRoutes from './routes/locationRoutes.js';
import userRoutes from './routes/userRoutes.js';
import ticketRoutes from './routes/ticketRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import boardApiRoutes from './routes/boardApiRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import deviceTokenRoutes from './routes/deviceTokenRoutes.js';
import announcementRoutes from './routes/announcementRoutes.js';
import onboardingRoutes from './routes/onboardingRoutes.js';
import assetRoutes from './routes/assetRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import marketingAssetRoutes from './routes/marketingAssetRoutes.js';
import arRoutes from './routes/arRoutes.js';
import arPublicRoutes from './routes/arPublicRoutes.js';
import { handleStripeWebhookEvent } from './services/ar/arStripeService.js';
import phoneNumberRoutes from './routes/phoneNumberRoutes.js';
import receptionistApiRoutes from './routes/receptionistApiRoutes.js';
import voiceRoutes from './routes/voiceRoutes.js';
import smsRoutes from './routes/smsRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { mountSwagger } from './config/swagger.js';
import { getMailConfigStatus, verifyMailConnection } from './services/mailSender.js';
import { asyncHandler } from './utils/asyncHandler.js';

const app = express();

const frontendOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: frontendOrigins.length === 1 ? frontendOrigins[0] : frontendOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Range',
      'Accept',
      'If-Range',
      'If-None-Match',
    ],
    exposedHeaders: [
      'Accept-Ranges',
      'Content-Range',
      'Content-Length',
      'Content-Type',
      'Content-Disposition',
      'ETag',
    ],
  }),
);

// Stripe requires the raw request body to verify its webhook signature, so
// this route is mounted ahead of express.json() and parses its own body.
app.post(
  '/api/public/stripe/webhook',
  express.raw({ type: 'application/json' }),
  asyncHandler(async (req, res) => {
    await handleStripeWebhookEvent(req.body, req.headers['stripe-signature']);
    res.json({ received: true });
  }),
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.get(
  '/health',
  asyncHandler(async (req, res) => {
    if (req.query.verify === '1' || req.query.verify === 'true') {
      const mail = await verifyMailConnection();
      res.json({ ok: mail.ok, mail });
      return;
    }
    res.json({ ok: true, mail: getMailConfigStatus() });
  }),
);

mountSwagger(app);

app.use('/api/auth', authRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/device-tokens', deviceTokenRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/marketing-assets', marketingAssetRoutes);
app.use('/api/ar', arRoutes);
app.use('/api/public', arPublicRoutes);
app.use('/api/ai-receptionist/phone-numbers', phoneNumberRoutes);
app.use('/api/ai-receptionist/voice', voiceRoutes);
app.use('/api/ai-receptionist/sms', smsRoutes);
app.use('/api/ai-receptionist', receptionistApiRoutes);
app.use('/api', boardApiRoutes);

app.use((_req, _res, next) => {
  next(Object.assign(new Error('Not Found'), { statusCode: 404 }));
});

app.use(errorHandler);

export default app;
