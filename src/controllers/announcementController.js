import { asyncHandler } from '../utils/asyncHandler.js';
import * as announcementService from '../services/announcementService.js';

export const createAnnouncement = asyncHandler(async (req, res) => {
  const data = await announcementService.createAnnouncement(req.user, req.body);
  res.status(201).json({ success: true, data });
});

export const listAnnouncements = asyncHandler(async (req, res) => {
  const result = await announcementService.listAnnouncements(req.user, req.query);
  res.status(200).json({ success: true, ...result });
});

export const getAnnouncement = asyncHandler(async (req, res) => {
  const data = await announcementService.getAnnouncement(req.user, req.params.id);
  res.status(200).json({ success: true, data });
});

export const updateAnnouncement = asyncHandler(async (req, res) => {
  const data = await announcementService.updateAnnouncement(req.params.id, req.body);
  res.status(200).json({ success: true, data });
});

export const publishAnnouncement = asyncHandler(async (req, res) => {
  const data = await announcementService.publishAnnouncement(req.user, req.params.id);
  res.status(200).json({ success: true, message: 'Announcement published', data });
});

export const retryDelivery = asyncHandler(async (req, res) => {
  const data = await announcementService.retryAnnouncementDelivery(req.params.id);
  res.status(200).json({ success: true, message: 'Delivery retry started', data });
});

export const deleteAnnouncement = asyncHandler(async (req, res) => {
  await announcementService.deleteAnnouncement(req.params.id);
  res.status(200).json({ success: true, message: 'Announcement deleted' });
});
