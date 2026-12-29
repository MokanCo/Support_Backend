import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createLocation, createUser, resetState, settle, startTestApp } from '../test-support/pushTestApp.js';
import { setMessagingClient } from '../src/config/firebase.js';
import Announcement from '../src/models/Announcement.js';
import AnnouncementDelivery from '../src/models/AnnouncementDelivery.js';
import DeviceToken from '../src/models/DeviceToken.js';
import { resumeInterruptedDeliveries } from '../src/services/announcementDeliveryService.js';

const CONTENT = { title: 'Important Update', message: 'We have an important update for all users.' };

let t;
let fcm;
let admin;
let support;
let partner;

before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

beforeEach(async () => {
  fcm = await resetState();
  const location = await createLocation();
  admin = await createUser('admin', { name: 'Jane Admin' });
  support = await createUser('support');
  partner = await createUser('partner', { locationId: location._id });
});

const device = (user, fcm_token, platform = 'ios') => DeviceToken.create({ userId: user._id, fcm_token, platform });
const draft = async (body = CONTENT) => (await t.api(admin, 'POST', '/api/announcements', body)).body.data;
const read = async (id) => (await t.api(admin, 'GET', `/api/announcements/${id}`)).body.data;
const act = async (id, action, user = admin) => {
  const res = await t.api(user, 'POST', `/api/announcements/${id}/${action}`);
  await settle();
  return res;
};

describe('announcement drafts', () => {
  it('saves a draft with the JWT user as author and sends nothing', async () => {
    await device(partner, 'p1');
    const res = await t.api(admin, 'POST', '/api/announcements', {
      ...CONTENT,
      status: 'draft',
      createdBy: String(partner._id),
    });
    await settle();
    assert.equal(res.status, 201);
    assert.equal(res.body.data.status, 'draft');
    assert.deepEqual(res.body.data.createdBy, { id: String(admin._id), name: 'Jane Admin' });
    assert.equal(res.body.data.publishedAt, null);
    assert.equal(res.body.data.delivery.status, 'not_sent');
    assert.equal(fcm.calls.length, 0);
  });

  it('validates title, message and status', async () => {
    const post = async (body) => (await t.api(admin, 'POST', '/api/announcements', body)).status;
    assert.equal(await post({ ...CONTENT, title: '  ' }), 400);
    assert.equal(await post({ ...CONTENT, message: '' }), 400);
    assert.equal(await post({ title: 'only' }), 400);
    assert.equal(await post({ ...CONTENT, title: 'x'.repeat(151) }), 400);
    assert.equal(await post({ ...CONTENT, message: 'x'.repeat(5001) }), 400);
    assert.equal(await post({ ...CONTENT, status: 'published' }), 400);
    assert.equal(await Announcement.countDocuments(), 0);
  });

  it('updates and deletes drafts only', async () => {
    const a = await draft();
    const put = (body) => t.api(admin, 'PUT', `/api/announcements/${a.id}`, body);
    const updated = await put({ title: 'New', message: 'Text' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.title, 'New');
    assert.equal((await put({ title: '', message: 'Text' })).status, 400);

    await act(a.id, 'publish');
    assert.equal((await put({ title: 'Later', message: 'Text' })).status, 409);
    assert.equal((await t.api(admin, 'DELETE', `/api/announcements/${a.id}`)).status, 409);
    assert.equal((await read(a.id)).title, 'New');

    const b = await draft();
    assert.equal((await t.api(admin, 'DELETE', `/api/announcements/${b.id}`)).status, 200);
    assert.equal((await t.api(admin, 'GET', `/api/announcements/${b.id}`)).status, 404);
  });

  it('answers 404 for unknown ids and 400 for malformed ones', async () => {
    const missing = '/api/announcements/507f1f77bcf86cd799439011';
    assert.equal((await t.api(admin, 'GET', missing)).status, 404);
    assert.equal((await t.api(admin, 'PUT', missing, CONTENT)).status, 404);
    assert.equal((await t.api(admin, 'DELETE', missing)).status, 404);
    assert.equal((await t.api(admin, 'POST', `${missing}/publish`)).status, 404);
    assert.equal((await t.api(admin, 'POST', `${missing}/retry-delivery`)).status, 404);
    assert.equal((await t.api(admin, 'GET', '/api/announcements/A123')).status, 400);
  });
});

describe('announcement permissions', () => {
  it('only lets admins manage announcements', async () => {
    const a = await draft();
    const path = `/api/announcements/${a.id}`;
    for (const user of [support, partner]) {
      assert.equal((await t.api(user, 'POST', '/api/announcements', { ...CONTENT, role: 'admin' })).status, 403);
      assert.equal((await t.api(user, 'PUT', path, CONTENT)).status, 403);
      assert.equal((await t.api(user, 'DELETE', path)).status, 403);
      assert.equal((await t.api(user, 'POST', `${path}/publish`)).status, 403);
      assert.equal((await t.api(user, 'POST', `${path}/retry-delivery`)).status, 403);
    }
    assert.equal((await t.api(null, 'GET', '/api/announcements')).status, 401);
    assert.equal((await read(a.id)).status, 'draft');
    assert.equal(fcm.calls.length, 0);
  });

  it('shows other users published announcements only, without admin data', async () => {
    const hidden = await draft({ title: 'Secret draft', message: 'x' });
    const visible = await draft();
    await act(visible.id, 'publish');

    const list = await t.api(partner, 'GET', '/api/announcements?status=draft');
    assert.deepEqual(list.body.data.map((a) => a.id), [visible.id]);
    assert.deepEqual(Object.keys(list.body.data[0]).sort(), ['id', 'message', 'publishedAt', 'status', 'title']);
    assert.equal((await t.api(partner, 'GET', `/api/announcements/${hidden.id}`)).status, 404);
    const detail = await t.api(partner, 'GET', `/api/announcements/${visible.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.delivery, undefined);
  });
});

describe('announcement list', () => {
  it('paginates, searches literally and filters by status', async () => {
    for (let i = 1; i <= 3; i += 1) await draft({ title: `Notice ${i}`, message: 'body' });
    const special = await draft({ title: 'Prices (new)', message: 'body' });
    await act(special.id, 'publish');

    const list = async (qs) => (await t.api(admin, 'GET', `/api/announcements?${qs}`)).body;
    const page2 = await list('page=2&pageSize=3');
    assert.deepEqual(page2.pagination, { page: 2, pageSize: 3, total: 4, totalPages: 2 });
    assert.deepEqual(page2.data.map((a) => a.title), ['Notice 1']);
    assert.equal((await list('search=(new)')).pagination.total, 1);
    assert.equal((await list('status=draft')).pagination.total, 3);
    assert.equal((await list('status=published')).data[0].title, 'Prices (new)');
    assert.equal((await t.api(admin, 'GET', '/api/announcements?status=other')).status, 400);
  });
});

describe('publishing', () => {
  it('sends the documented payload to all iOS and Android devices and tracks delivery', async () => {
    await device(partner, 'p-ios', 'ios');
    await device(partner, 'p-android', 'android');
    await device(support, 's-android', 'android');
    await device(admin, 'a-ios', 'ios');
    const a = await draft();
    const res = await act(a.id, 'publish');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'published');
    assert.ok(res.body.data.publishedAt);
    assert.deepEqual(fcm.tokens, ['a-ios', 'p-android', 'p-ios', 's-android']);
    assert.deepEqual(fcm.calls[0].notification, { title: CONTENT.title, body: CONTENT.message });
    assert.deepEqual(fcm.calls[0].data, { type: 'announcement', announcementId: a.id });
    assert.deepEqual((await read(a.id)).delivery, {
      status: 'sent',
      error: null,
      recipientCount: 3,
      deviceCount: 4,
      sentCount: 4,
      failedCount: 0,
      invalidTokenCount: 0,
      retryableCount: 0,
    });
  });

  it('sends once when publish is requested many times at once and again later', async () => {
    await device(partner, 'p1');
    const a = await draft();
    const results = await Promise.all(Array.from({ length: 6 }, () => act(a.id, 'publish')));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409, 409, 409]);
    assert.equal((await act(a.id, 'publish')).status, 409);
    await resumeInterruptedDeliveries();
    assert.deepEqual(fcm.tokens, ['p1']);
  });

  it('splits more than 500 devices into batches without losing or repeating any', async () => {
    const rows = Array.from({ length: 1201 }, (_, i) => ({ userId: partner._id, fcm_token: `t${i}`, platform: 'ios' }));
    await DeviceToken.insertMany(rows);
    const a = await draft();
    await act(a.id, 'publish');
    assert.deepEqual(fcm.calls.map((c) => c.tokens.length), [500, 500, 201]);
    assert.equal(new Set(fcm.tokens).size, 1201);
    assert.equal((await read(a.id)).delivery.sentCount, 1201);
  });

  it('skips disabled users, disabled locations and deleted users', async () => {
    const closed = await createLocation({ isDisabled: true });
    const gone = await createUser('support');
    await device(gone, 'gone');
    await gone.deleteOne();
    await device(await createUser('support', { isDisabled: true }), 'disabled');
    await device(await createUser('partner', { locationId: closed._id }), 'closed');
    await device(partner, 'ok');
    await act((await draft()).id, 'publish');
    assert.deepEqual(fcm.tokens, ['ok']);
  });

  it('reports when nobody has a device', async () => {
    const a = await draft();
    await act(a.id, 'publish');
    assert.equal((await read(a.id)).delivery.status, 'no_recipients');
    assert.equal((await act(a.id, 'retry-delivery')).status, 409);
  });
});

describe('delivery failures and retry', () => {
  it('stays published, records each result and retries only temporary failures', async () => {
    await device(partner, 'good');
    await device(partner, 'dead');
    await device(support, 'busy');
    fcm.failToken('dead', 'messaging/registration-token-not-registered');
    fcm.failToken('busy', 'messaging/server-unavailable', 'try later');
    const a = await draft();
    await act(a.id, 'publish');

    let view = await read(a.id);
    assert.equal(view.status, 'published');
    assert.equal(view.delivery.status, 'partial');
    assert.equal(view.delivery.error, 'try later');
    assert.equal(view.delivery.sentCount, 1);
    assert.equal(view.delivery.failedCount, 1);
    assert.equal(view.delivery.invalidTokenCount, 1);
    assert.equal(view.delivery.retryableCount, 1);
    assert.equal(await DeviceToken.exists({ fcm_token: 'dead' }), null);

    fcm.errors.clear();
    fcm.calls.length = 0;
    const retries = await Promise.all([act(a.id, 'retry-delivery'), act(a.id, 'retry-delivery')]);
    assert.deepEqual(retries.map((r) => r.status).sort(), [200, 409]);
    assert.deepEqual(fcm.tokens, ['busy']);
    view = await read(a.id);
    assert.equal(view.delivery.status, 'sent');
    assert.equal(view.delivery.sentCount, 2);
    assert.equal((await act(a.id, 'retry-delivery')).status, 409);
  });

  it('can be delivered later when Firebase was not configured at publish time', async () => {
    await device(partner, 'p1');
    setMessagingClient(null);
    const a = await draft();
    assert.equal((await act(a.id, 'publish')).status, 200);
    let view = await read(a.id);
    assert.equal(view.status, 'published');
    assert.equal(view.delivery.status, 'failed');
    assert.match(view.delivery.error, /not configured/);

    setMessagingClient(fcm);
    await act(a.id, 'retry-delivery');
    view = await read(a.id);
    assert.equal(view.delivery.status, 'sent');
    assert.deepEqual(fcm.tokens, ['p1']);
  });

  it('does not retry a device that was unregistered in the meantime', async () => {
    await device(partner, 'p1');
    fcm.crash = new Error('network down');
    const a = await draft();
    await act(a.id, 'publish');
    await DeviceToken.deleteMany({});
    fcm.crash = null;
    fcm.calls.length = 0;
    await act(a.id, 'retry-delivery');
    assert.equal(fcm.calls.length, 0);
    assert.equal((await read(a.id)).delivery.invalidTokenCount, 1);
  });

  it('resumes after a crash without resending devices that may already have received it', async () => {
    const a = await draft();
    const stale = new Date(Date.now() - 60 * 60 * 1000);
    await Announcement.updateOne(
      { _id: a.id },
      {
        status: 'published',
        publishedAt: stale,
        deliveryStatus: 'sending',
        deliveryRunId: 'dead-run',
        deliveryHeartbeatAt: stale,
        recipientsSnapshotAt: stale,
      },
    );
    const row = (fcm_token, status) => ({ announcementId: a.id, userId: partner._id, platform: 'ios', fcm_token, status });
    await AnnouncementDelivery.create([row('done', 'sent'), row('in-flight', 'sending'), row('waiting', 'pending')]);

    assert.equal(await resumeInterruptedDeliveries(), 1);
    assert.deepEqual(fcm.tokens, ['waiting']);
    const { delivery } = await read(a.id);
    assert.equal(delivery.status, 'partial');
    assert.equal(delivery.sentCount, 2);
    assert.equal(delivery.failedCount, 1);
    assert.equal(delivery.retryableCount, 0);
  });

  it('leaves a delivery alone while another process is working on it', async () => {
    const a = await draft();
    await Announcement.updateOne(
      { _id: a.id },
      { status: 'published', deliveryStatus: 'sending', deliveryRunId: 'live', deliveryHeartbeatAt: new Date() },
    );
    assert.equal(await resumeInterruptedDeliveries(), 0);
  });
});
