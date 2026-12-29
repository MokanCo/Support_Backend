import Announcement from '../models/Announcement.js';
import { AppError } from '../utils/AppError.js';
import { deliverAnnouncementInBackground } from './announcementDeliveryService.js';

const DEFAULT_PAGE_SIZE = 10;

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function person(ref) {
  if (!ref) return null;
  return ref._id ? { id: String(ref._id), name: ref.name ?? '' } : { id: String(ref), name: '' };
}

/** What every signed-in user may see about a published announcement. */
function toPublicView(a) {
  return {
    id: String(a._id),
    title: a.title,
    message: a.message,
    status: a.status,
    publishedAt: a.publishedAt,
  };
}

function toAdminView(a) {
  return {
    ...toPublicView(a),
    createdBy: person(a.createdBy),
    publishedBy: person(a.publishedBy),
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    delivery: {
      status: a.deliveryStatus,
      error: a.deliveryError || null,
      recipientCount: a.recipientCount,
      deviceCount: a.deviceCount,
      sentCount: a.sentCount,
      failedCount: a.failedCount,
      invalidTokenCount: a.invalidTokenCount,
      retryableCount: a.retryableCount,
    },
  };
}

function withPeople(query) {
  return query.populate('createdBy', 'name').populate('publishedBy', 'name').lean();
}

async function loadAdminView(id) {
  const doc = await withPeople(Announcement.findById(id));
  if (!doc) throw new AppError('Announcement not found', 404);
  return toAdminView(doc);
}

/** Explains why a "drafts only" write matched nothing. */
async function throwNotDraft(id, action) {
  if (await Announcement.exists({ _id: id })) {
    throw new AppError(`Announcement is already published and cannot be ${action}`, 409);
  }
  throw new AppError('Announcement not found', 404);
}

export async function createAnnouncement(actor, input) {
  const doc = await Announcement.create({
    title: input.title,
    message: input.message,
    status: 'draft',
    createdBy: actor.id,
  });
  return loadAdminView(doc._id);
}

/** Admins see everything; other users see published announcements without admin data. */
export async function listAnnouncements(actor, query) {
  const isAdmin = actor.role === 'admin';
  const page = Number(query.page) || 1;
  const pageSize = Number(query.pageSize) || DEFAULT_PAGE_SIZE;

  const filter = {};
  if (!isAdmin) filter.status = 'published';
  else if (query.status) filter.status = query.status;
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: rx }, { message: rx }];
  }

  const sort = isAdmin ? { createdAt: -1, _id: -1 } : { publishedAt: -1, _id: -1 };
  const [rows, total] = await Promise.all([
    withPeople(
      Announcement.find(filter)
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize),
    ),
    Announcement.countDocuments(filter),
  ]);
  return {
    data: rows.map(isAdmin ? toAdminView : toPublicView),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

export async function getAnnouncement(actor, id) {
  if (actor.role === 'admin') return loadAdminView(id);
  const doc = await Announcement.findOne({ _id: id, status: 'published' }).lean();
  if (!doc) throw new AppError('Announcement not found', 404);
  return toPublicView(doc);
}

export async function updateAnnouncement(id, input) {
  const doc = await Announcement.findOneAndUpdate(
    { _id: id, status: 'draft' },
    { $set: { title: input.title, message: input.message } },
    { new: true, runValidators: true },
  );
  if (!doc) await throwNotDraft(id, 'edited');
  return loadAdminView(id);
}

/** The draft to published switch is atomic, so only one of several simultaneous requests can send. */
export async function publishAnnouncement(actor, id) {
  const doc = await Announcement.findOneAndUpdate(
    { _id: id, status: 'draft' },
    {
      $set: {
        status: 'published',
        publishedAt: new Date(),
        publishedBy: actor.id,
        deliveryStatus: 'pending',
      },
    },
    { new: true },
  );
  if (!doc) await throwNotDraft(id, 'published again');
  const view = await loadAdminView(id);
  deliverAnnouncementInBackground(id);
  return view;
}

/** Sends again only to devices whose previous attempt failed for a temporary reason. */
export async function retryAnnouncementDelivery(id) {
  const doc = await Announcement.findOneAndUpdate(
    {
      _id: id,
      status: 'published',
      deliveryStatus: { $in: ['failed', 'partial'] },
      retryableCount: { $gt: 0 },
    },
    { $set: { deliveryStatus: 'pending', retryRequested: true } },
    { new: true },
  );
  if (!doc) {
    if (!(await Announcement.exists({ _id: id }))) throw new AppError('Announcement not found', 404);
    throw new AppError('There are no failed deliveries to retry', 409);
  }
  const view = await loadAdminView(id);
  deliverAnnouncementInBackground(id);
  return view;
}

export async function deleteAnnouncement(id) {
  const doc = await Announcement.findOneAndDelete({ _id: id, status: 'draft' });
  if (!doc) await throwNotDraft(id, 'deleted');
}
