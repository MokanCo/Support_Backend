import path from 'path';
import { fileURLToPath } from 'url';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, '..');

const port = process.env.PORT || 5000;
const serverUrl = process.env.API_PUBLIC_URL || `http://localhost:${port}`;

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Mokanco Support API',
    version: '1.0.0',
    description:
      'API documentation for the support ticket system. Authenticate via **POST /api/auth/login**, then send **Authorization: Bearer &lt;token&gt;** on protected routes.',
  },
  servers: [{ url: serverUrl, description: 'API server' }],
  tags: [
    { name: 'Auth', description: 'Login, logout, and current user' },
    { name: 'Locations', description: 'Locations (organizations)' },
    {
      name: 'Phone Numbers',
      description:
        'AI Receptionist phone configuration for existing branches. Does not change carrier routing.',
    },
    { name: 'AI Receptionist – Overview', description: 'Dashboard metrics from stored receptionist calls' },
    { name: 'AI Agent', description: 'Voice and conversation settings' },
    { name: 'Knowledge Base', description: 'Approved answers for the receptionist' },
    { name: 'Branches', description: 'Receptionist details joined to existing locations' },
    { name: 'Call History', description: 'Stored calls, transcripts, and resolution' },
    { name: 'Recordings & Transcripts', description: 'Private recordings and transcripts' },
    { name: 'Analytics', description: 'Metrics calculated from stored calls' },
    { name: 'Telephony', description: 'Call transfer callbacks. Does not change carrier routing.' },
    { name: 'System Settings', description: 'Non-secret receptionist settings and health' },
    { name: 'Webhooks', description: 'Bandwidth voice webhooks. HTTP Basic auth required. No portal JWT.' },
    {
      name: 'SMS',
      description:
        'Bandwidth inbound SMS. The webhook uses messaging callback credentials. Portal routes require an admin JWT.',
    },
    { name: 'Users', description: 'User management (admin only)' },
    { name: 'Tickets', description: 'Support tickets' },
    { name: 'Ticket internal notes', description: 'Staff-only notes on tickets (admin & support)' },
    { name: 'Messages', description: 'Ticket conversation messages' },
    { name: 'Device Tokens', description: 'FCM device registration for push notifications' },
    { name: 'Announcements', description: 'Announcements and their push delivery. Only admins can manage them.' },
    { name: 'Onboarding', description: 'Public location onboarding wizard and admin review' },
    { name: 'Documents', description: 'Document upload/list/delete (files stored in Cloudflare R2)' },
    { name: 'Marketing Assets', description: 'Marketing asset upload/list/delete (Cloudflare R2)' },
    { name: 'Assets', description: 'Shared assets API (documents + marketing_assets by category)' },
    { name: 'AR Dashboard', description: 'Accounts Receivable KPIs and charts' },
    { name: 'AR Settings', description: 'Global AR configuration' },
    { name: 'AR Products', description: 'Billable products and services' },
    { name: 'AR Billing Profiles', description: 'Partner billing profiles' },
    { name: 'AR Invoices', description: 'Invoice lifecycle' },
    { name: 'AR Payments', description: 'Manual payment recording' },
    { name: 'AR Credits', description: 'Credits and write-offs' },
    { name: 'AR Recurring', description: 'Recurring billing templates' },
    { name: 'AR Statements', description: 'Partner statements' },
    { name: 'AR Reports', description: 'AR reports and exports' },
    { name: 'AR Imports', description: 'CSV import wizard' },
    { name: 'AR Audit', description: 'AR audit logs and job runs' },
    { name: 'System', description: 'Operational endpoints' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT returned from POST /api/auth/login',
      },
    },
    schemas: {
      ErrorMessage: {
        type: 'object',
        required: ['success', 'message'],
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Error message' },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '507f1f77bcf86cd799439011' },
          name: { type: 'string', example: 'Jane Admin' },
          email: { type: 'string', format: 'email', example: 'admin@mokanco.example' },
          role: { type: 'string', enum: ['admin', 'support', 'partner'], example: 'admin' },
          locationId: { type: 'string', nullable: true, example: null },
          isDisabled: { type: 'boolean', example: false },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Location: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string', example: 'Mokanco HQ' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', example: '+1-555-0100' },
          address: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
          zip: { type: 'string' },
          isDisabled: { type: 'boolean', example: false },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Ticket: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'MongoDB _id' },
          ticketId: { type: 'string', example: 'MK-0001' },
          title: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string' },
          status: {
            type: 'string',
            enum: ['in_queue', 'in_progress', 'completed', 'cancelled'],
          },
          priority: { type: 'string', enum: ['p0', 'p1', 'p2', 'p3', 'p4'] },
          progress: { type: 'integer', minimum: 0, maximum: 100 },
          deadline: { type: 'string', format: 'date-time', nullable: true },
          overdue: { type: 'boolean', description: 'Computed from deadline' },
          locationId: { type: 'string' },
          createdBy: { type: 'string' },
          assignedTo: { type: 'string', nullable: true },
          resolution: { type: 'string', description: 'Latest resolution text when completed' },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
          resolutionBy: { type: 'string', nullable: true },
          resolutionByName: { type: 'string', nullable: true },
          resolutionHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                body: { type: 'string' },
                authorId: { type: 'string' },
                authorName: { type: 'string' },
                createdAt: { type: 'string', format: 'date-time' },
              },
            },
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      TicketInternalNote: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          ticketId: { type: 'string' },
          body: { type: 'string' },
          authorId: { type: 'string' },
          authorName: { type: 'string' },
          authorRole: { type: 'string', enum: ['admin', 'support', 'partner'] },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Message: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          ticketId: { type: 'string' },
          senderId: { type: 'string' },
          senderName: { type: 'string', example: 'User One' },
          text_message: { type: 'string', example: 'Hello' },
          text: { type: 'string', description: 'Same value as text_message; used by the web portal' },
          isSystem: { type: 'boolean', description: 'True for automated ticket created / closed lines' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          sender: {
            type: 'object',
            nullable: true,
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              email: { type: 'string' },
              role: { type: 'string' },
            },
          },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'admin@mokanco.example' },
          password: { type: 'string', format: 'password', example: 'ChangeMe123!' },
        },
      },
      LoginResponse: {
        type: 'object',
        properties: {
          user: { $ref: '#/components/schemas/User' },
          token: {
            type: 'string',
            example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          },
        },
      },
      MeResponse: {
        type: 'object',
        properties: {
          user: { $ref: '#/components/schemas/User' },
          location: {
            oneOf: [{ $ref: '#/components/schemas/Location' }, { type: 'null' }],
          },
        },
      },
      CreateLocationRequest: {
        type: 'object',
        required: ['name', 'email', 'phone', 'address'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          address: { type: 'string' },
        },
      },
      CreateUserRequest: {
        type: 'object',
        required: ['name', 'email', 'password', 'role'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
          role: { type: 'string', enum: ['admin', 'support', 'partner'] },
          locationId: { type: 'string', description: 'Required for role partner' },
        },
      },
      UpdateUserRequest: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
          role: { type: 'string', enum: ['admin', 'support', 'partner'] },
          locationId: { type: 'string', nullable: true },
          isDisabled: { type: 'boolean', description: 'Soft-disable login for this user' },
        },
      },
      CreateTicketRequest: {
        type: 'object',
        required: ['title', 'category', 'locationId'],
        properties: {
          title: { type: 'string', example: 'Printer not working' },
          description: { type: 'string', example: 'Office B, 3rd floor' },
          category: { type: 'string', example: 'Hardware' },
          status: {
            type: 'string',
            enum: ['in_queue', 'in_progress', 'completed', 'cancelled'],
          },
          priority: { type: 'string', enum: ['p0', 'p1', 'p2', 'p3', 'p4'] },
          progress: { type: 'integer', minimum: 0, maximum: 100 },
          deadline: { type: 'string', format: 'date-time' },
          locationId: { type: 'string' },
          assignedTo: { type: 'string', nullable: true },
        },
      },
      UpdateTicketRequest: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string' },
          status: {
            type: 'string',
            enum: ['in_queue', 'in_progress', 'completed', 'cancelled'],
          },
          priority: { type: 'string', enum: ['p0', 'p1', 'p2', 'p3', 'p4'] },
          progress: { type: 'integer', minimum: 0, maximum: 100 },
          deadline: { type: 'string', format: 'date-time', nullable: true },
          locationId: { type: 'string' },
          assignedTo: { type: 'string', nullable: true },
          resolution: {
            type: 'string',
            description: 'Required when setting status to completed (with progress 100%)',
            example: 'Replaced faulty switch; verified on site.',
          },
        },
      },
      BulkTicketIdsRequest: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string' },
            example: ['507f1f77bcf86cd799439011'],
          },
        },
      },
      BulkUpdateTicketsRequest: {
        type: 'object',
        required: ['ids', 'updates'],
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string' },
            example: ['507f1f77bcf86cd799439011'],
          },
          updates: {
            type: 'object',
            description: 'Fields to apply to each ticket (same shape as PATCH /api/tickets/{id})',
            additionalProperties: true,
          },
        },
      },
      StandardErrorResponse: {
        type: 'object',
        required: ['success', 'error', 'message'],
        properties: {
          success: { type: 'boolean', example: false },
          error: { type: 'string', example: 'Error message', description: 'Same value as message' },
          message: { type: 'string', example: 'Error message' },
        },
      },
      SendMessageRequest: {
        type: 'object',
        required: ['ticketId', 'text_message'],
        properties: {
          ticketId: { type: 'string', description: 'Ticket id (tickets._id)', example: '507f1f77bcf86cd799439011' },
          text_message: { type: 'string', maxLength: 10000, example: 'Hello' },
          text: {
            type: 'string',
            description: 'Older name for text_message, still accepted. Ignored when text_message is present.',
          },
        },
      },
      MessageResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { $ref: '#/components/schemas/Message' },
          message: {
            allOf: [{ $ref: '#/components/schemas/Message' }],
            description: 'Same object as data, kept for the web portal',
          },
        },
      },
      ChatMessagesResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { type: 'array', items: { $ref: '#/components/schemas/Message' } },
          messages: {
            type: 'array',
            items: { $ref: '#/components/schemas/Message' },
            description: 'Same list as data, kept for the web portal',
          },
        },
      },
      RegisterDeviceTokenRequest: {
        type: 'object',
        required: ['token', 'platform'],
        properties: {
          token: { type: 'string', maxLength: 4096, description: 'FCM registration token of this app install' },
          platform: { type: 'string', enum: ['ios', 'android'], example: 'ios' },
        },
      },
      DeviceToken: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          fcm_token: { type: 'string' },
          platform: { type: 'string', enum: ['ios', 'android'] },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      DeviceTokenResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { $ref: '#/components/schemas/DeviceToken' },
        },
      },
      AnnouncementPerson: {
        type: 'object',
        nullable: true,
        properties: { id: { type: 'string' }, name: { type: 'string', example: 'Jane Admin' } },
      },
      AnnouncementDelivery: {
        type: 'object',
        description: 'Push delivery summary',
        properties: {
          status: {
            type: 'string',
            enum: ['not_sent', 'pending', 'sending', 'sent', 'partial', 'failed', 'no_recipients'],
          },
          error: { type: 'string', nullable: true, description: 'Example failure reason' },
          recipientCount: { type: 'integer', description: 'Users targeted' },
          deviceCount: { type: 'integer', description: 'Devices targeted' },
          sentCount: { type: 'integer', description: 'Devices Firebase accepted the push for' },
          failedCount: { type: 'integer' },
          invalidTokenCount: { type: 'integer', description: 'Expired or unregistered devices, now removed' },
          retryableCount: { type: 'integer', description: 'Failed devices that a retry would attempt again' },
        },
      },
      Announcement: {
        type: 'object',
        description:
          'Admins receive every field. Other users only receive id, title, message, status and publishedAt.',
        properties: {
          id: { type: 'string', example: '507f1f77bcf86cd799439011' },
          title: { type: 'string', example: 'Important Update' },
          message: { type: 'string', example: 'We have an important update for all users.' },
          status: { type: 'string', enum: ['draft', 'published'] },
          publishedAt: { type: 'string', format: 'date-time', nullable: true },
          createdBy: { $ref: '#/components/schemas/AnnouncementPerson' },
          publishedBy: { $ref: '#/components/schemas/AnnouncementPerson' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          delivery: { $ref: '#/components/schemas/AnnouncementDelivery' },
        },
      },
      CreateAnnouncementRequest: {
        type: 'object',
        required: ['title', 'message'],
        properties: {
          title: { type: 'string', maxLength: 150, example: 'Important Update' },
          message: { type: 'string', maxLength: 5000, example: 'We have an important update for all users.' },
          status: { type: 'string', enum: ['draft'], default: 'draft' },
        },
      },
      UpdateAnnouncementRequest: {
        allOf: [{ $ref: '#/components/schemas/CreateAnnouncementRequest' }],
      },
      AnnouncementResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { $ref: '#/components/schemas/Announcement' },
        },
      },
      AnnouncementListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { type: 'array', items: { $ref: '#/components/schemas/Announcement' } },
          pagination: {
            type: 'object',
            properties: {
              page: { type: 'integer', example: 1 },
              pageSize: { type: 'integer', example: 10 },
              total: { type: 'integer', example: 1 },
              totalPages: { type: 'integer', example: 1 },
            },
          },
        },
      },
      PublishAnnouncementResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Announcement published' },
          data: { $ref: '#/components/schemas/Announcement' },
        },
      },
      SubmitOnboardingRequest: {
        type: 'object',
        required: ['personal', 'location', 'selectedServices'],
        properties: {
          personal: {
            type: 'object',
            required: ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'state', 'zip'],
            properties: {
              firstName: { type: 'string', example: 'Jane' },
              lastName: { type: 'string', example: 'Doe' },
              email: { type: 'string', format: 'email', example: 'jane@example.com' },
              phone: { type: 'string', example: '(555) 123-4567' },
              address: { type: 'string', example: '123 Main St' },
              city: { type: 'string', example: 'Austin' },
              state: { type: 'string', example: 'TX' },
              zip: { type: 'string', example: '78701' },
            },
          },
          location: {
            type: 'object',
            required: [
              'locationName',
              'locationEmail',
              'locationPhone',
              'openingDate',
              'address',
              'city',
              'state',
              'zip',
            ],
            properties: {
              locationName: { type: 'string', example: 'Moka Downtown' },
              locationEmail: { type: 'string', format: 'email', example: 'downtown@moka.example' },
              locationPhone: { type: 'string', example: '(555) 987-6543' },
              openingDate: { type: 'string', format: 'date', example: '2026-07-01' },
              address: { type: 'string', example: '456 Coffee Ave' },
              city: { type: 'string', example: 'Austin' },
              state: { type: 'string', example: 'TX' },
              zip: { type: 'string', example: '78702' },
            },
          },
          selectedServices: {
            type: 'array',
            items: { type: 'string' },
            example: ['google', 'yelp', 'facebook'],
          },
        },
      },
      CreateOnboardingServiceRequest: {
        type: 'object',
        required: ['slug', 'title', 'section'],
        properties: {
          slug: { type: 'string', example: 'google' },
          title: { type: 'string', example: 'Google' },
          section: { type: 'string', example: 'Business Listing' },
          iconKey: { type: 'string', example: 'globe' },
          iconClass: { type: 'string', example: 'bg-blue-100 text-blue-600' },
          sortOrder: { type: 'integer', example: 0 },
          isActive: { type: 'boolean', example: true },
        },
      },
      ReviewOnboardingRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['approved', 'rejected'] },
          reviewNotes: { type: 'string', example: 'Approved — welcome to the network.' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description: 'Returns service availability (no authentication).',
        security: [],
        responses: {
          200: {
            description: 'Service is up',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { ok: { type: 'boolean', example: true } },
                },
              },
            },
          },
        },
      },
    },
  },
};

const options = {
  definition: swaggerDefinition,
  apis: [path.join(srcDir, 'routes', '*.js'), path.join(srcDir, 'models', '*.js')],
};

export const swaggerSpec = swaggerJSDoc(options);

/**
 * @param {import('express').Express} app
 */
export function mountSwagger(app) {
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'Mokanco Support API',
      swaggerOptions: { persistAuthorization: true },
    }),
  );
  app.get('/api-docs.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.json(swaggerSpec);
  });
}
