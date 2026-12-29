import { body, param, query } from 'express-validator';
import {
  ANNOUNCEMENT_MESSAGE_MAX,
  ANNOUNCEMENT_STATUSES,
  ANNOUNCEMENT_TITLE_MAX,
  DEVICE_PLATFORMS,
} from '../constants/pushNotifications.js';
import { MAX_TICKET_LIST_PAGE_SIZE } from '../constants/pagination.js';

export const registerDeviceTokenValidators = [
  body('token')
    .isString()
    .withMessage('token is required')
    .bail()
    .trim()
    .matches(/^\S{1,4096}$/)
    .withMessage('token must be a non-empty FCM registration token without spaces'),
  body('platform')
    .isIn(DEVICE_PLATFORMS)
    .withMessage(`platform must be one of: ${DEVICE_PLATFORMS.join(', ')}`),
];

function textField(name, max) {
  return body(name)
    .isString()
    .withMessage(`${name} is required`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${name} is required`)
    .isLength({ max })
    .withMessage(`${name} must be at most ${max} characters`);
}

const contentValidators = [
  textField('title', ANNOUNCEMENT_TITLE_MAX),
  textField('message', ANNOUNCEMENT_MESSAGE_MAX),
  body('status')
    .optional()
    .equals('draft')
    .withMessage('status can only be draft here; use POST /api/announcements/{id}/publish to publish'),
];

export const announcementIdValidators = [param('id').isMongoId().withMessage('Invalid announcement id')];

export const createAnnouncementValidators = contentValidators;

export const updateAnnouncementValidators = [...announcementIdValidators, ...contentValidators];

export const listAnnouncementsValidators = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('pageSize')
    .optional()
    .isInt({ min: 1, max: MAX_TICKET_LIST_PAGE_SIZE })
    .withMessage(`pageSize must be between 1 and ${MAX_TICKET_LIST_PAGE_SIZE}`),
  query('status')
    .optional()
    .isIn(ANNOUNCEMENT_STATUSES)
    .withMessage(`status must be one of: ${ANNOUNCEMENT_STATUSES.join(', ')}`),
  query('search').optional().isString().isLength({ max: 200 }).withMessage('search is too long'),
];
