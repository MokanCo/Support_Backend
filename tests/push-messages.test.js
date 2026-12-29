import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  createLocation,
  createTicket,
  createUser,
  resetState,
  settle,
  startTestApp,
} from '../test-support/pushTestApp.js';
import { setMessagingClient } from '../src/config/firebase.js';
import DeviceToken from '../src/models/DeviceToken.js';
import Message from '../src/models/Message.js';

let t;
let fcm;
let partner;
let support;
let admin;
let ticket;
let location;

before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

beforeEach(async () => {
  fcm = await resetState();
  location = await createLocation();
  partner = await createUser('partner', { name: 'User One', locationId: location._id });
  support = await createUser('support', { name: 'User Two' });
  admin = await createUser('admin');
  ticket = await createTicket(location, partner, support);
});

const register = (user, token, platform = 'ios', extra = {}) =>
  t.api(user, 'POST', '/api/device-tokens', { token, platform, ...extra });

const send = async (user, body) => {
  const res = await t.api(user, 'POST', '/api/messages', { ticketId: String(ticket._id), ...body });
  await settle();
  return res;
};

describe('POST /api/device-tokens', () => {
  it('registers several devices for the JWT user and ignores a userId in the body', async () => {
    const android = await register(partner, 'tok-android', 'android', { userId: String(admin._id) });
    const ios = await register(partner, 'tok-ios', 'ios');
    assert.equal(android.status, 200);
    assert.equal(android.body.success, true);
    assert.equal(android.body.data.userId, String(partner._id));
    assert.equal(ios.body.data.platform, 'ios');
    assert.equal(await DeviceToken.countDocuments({ userId: partner._id }), 2);
  });

  it('updates a known token instead of duplicating it, and moves it to the current user', async () => {
    const first = await register(partner, 'tok', 'ios');
    const again = await register(partner, 'tok', 'android');
    const moved = await register(support, 'tok', 'android');
    assert.equal(again.body.data.id, first.body.data.id);
    assert.equal(moved.body.data.id, first.body.data.id);
    const rows = await DeviceToken.find().lean();
    assert.equal(rows.length, 1);
    assert.equal(String(rows[0].userId), String(support._id));
    assert.equal(rows[0].platform, 'android');
  });

  it('survives simultaneous registrations of the same token', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => register(partner, 'tok-race')));
    assert.deepEqual(new Set(results.map((r) => r.status)), new Set([200]));
    assert.equal(await DeviceToken.countDocuments(), 1);
  });

  it('rejects bad input and missing auth', async () => {
    assert.equal((await register(partner, 'tok', 'windows')).status, 400);
    assert.equal((await register(partner, '   ')).status, 400);
    assert.equal((await register(partner, undefined)).status, 400);
    assert.equal((await register(partner, { $ne: null })).status, 400);
    assert.equal((await register(null, 'tok')).status, 401);
  });
});

describe('POST /api/messages', () => {
  it('notifies every device of the other participant with the documented payload', async () => {
    await register(partner, 'partner-phone');
    await register(support, 'support-ios', 'ios');
    await register(support, 'support-android', 'android');
    await register(admin, 'admin-phone');

    const res = await send(partner, { text_message: 'Hello' });
    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.text_message, 'Hello');
    assert.equal(res.body.data.senderId, String(partner._id));
    assert.equal(res.body.data.senderName, 'User One');
    assert.deepEqual(fcm.tokens, ['support-android', 'support-ios']);
    assert.deepEqual(fcm.calls[0].notification, { title: ticket.ticketId, body: 'Hello' });
    assert.deepEqual(fcm.calls[0].data, {
      type: 'message',
      ticketId: String(ticket._id),
      messageId: res.body.data.id,
    });

    fcm.calls.length = 0;
    await send(support, { text_message: 'Hi back' });
    assert.deepEqual(fcm.tokens, ['partner-phone']);
  });

  it('keeps the request and response format of the web portal working', async () => {
    const res = await send(partner, { text: 'from the portal' });
    assert.equal(res.status, 201);
    assert.equal(res.body.message.text, 'from the portal');
    const list = await t.api(partner, 'GET', `/api/messages?ticketId=${ticket._id}`);
    assert.equal(list.body.messages[0].text, 'from the portal');
  });

  it('lets an admin reply on any ticket and notifies both participants', async () => {
    await register(partner, 'partner-phone');
    await register(support, 'support-phone');
    await register(admin, 'admin-phone');
    assert.equal((await send(admin, { text_message: 'Admin here' })).status, 201);
    assert.deepEqual(fcm.tokens, ['partner-phone', 'support-phone']);
  });

  it('refuses a partner who does not own the ticket, on send and on read', async () => {
    const stranger = await createUser('partner', { locationId: location._id });
    assert.equal((await send(stranger, { text_message: 'let me in' })).status, 403);
    assert.equal((await t.api(stranger, 'GET', `/api/messages?ticketId=${ticket._id}`)).status, 403);
    assert.equal(await Message.countDocuments(), 0);
    assert.equal(fcm.calls.length, 0);
  });

  it('validates the content and the ticket', async () => {
    assert.equal((await send(partner, { text_message: '   ' })).status, 400);
    assert.equal((await send(partner, {})).status, 400);
    assert.equal((await send(partner, { text_message: 'x'.repeat(10001) })).status, 400);
    assert.equal((await send(partner, { text_message: { a: 1 } })).status, 400);
    assert.equal((await send(partner, { text_message: 'x', ticketId: 'T1' })).status, 400);
    assert.equal((await send(partner, { text_message: 'x', ticketId: '507f1f77bcf86cd799439011' })).status, 404);
    assert.equal((await t.api(null, 'POST', '/api/messages', {})).status, 401);
  });

  it('saves without sending when nobody can be notified', async () => {
    assert.equal((await send(partner, { text_message: 'no tokens' })).status, 201);
    ticket = await createTicket(location, partner);
    await register(partner, 'partner-phone');
    assert.equal((await send(partner, { text_message: 'unassigned' })).status, 201);
    assert.equal(fcm.calls.length, 0);
  });

  it('does not notify a disabled user', async () => {
    await register(support, 'support-phone');
    await support.updateOne({ isDisabled: true });
    await send(partner, { text_message: 'Hello' });
    assert.equal(fcm.calls.length, 0);
  });

  it('removes expired tokens only, and still reaches the other devices', async () => {
    await register(support, 'dead');
    await register(support, 'malformed');
    await register(support, 'busy');
    await register(support, 'good');
    fcm.failToken('dead', 'messaging/registration-token-not-registered');
    fcm.failToken('malformed', 'messaging/invalid-argument', 'The registration token is not a valid FCM registration token');
    fcm.failToken('busy', 'messaging/server-unavailable');
    assert.equal((await send(partner, { text_message: 'Hello' })).status, 201);
    assert.deepEqual(fcm.tokens, ['busy', 'dead', 'good', 'malformed']);
    assert.deepEqual((await DeviceToken.distinct('fcm_token')).sort(), ['busy', 'good']);
  });

  it('keeps the message when Firebase crashes or is not configured', async () => {
    await register(support, 'support-phone');
    fcm.crash = new Error('network down');
    assert.equal((await send(partner, { text_message: 'one' })).status, 201);
    setMessagingClient(null);
    assert.equal((await send(partner, { text_message: 'two' })).status, 201);
    assert.equal(await Message.countDocuments(), 2);
    assert.equal(await DeviceToken.countDocuments(), 1);
  });

  it('shortens long text in the push only', async () => {
    await register(support, 'support-phone');
    const long = '😀'.repeat(4000);
    const res = await send(partner, { text_message: long });
    assert.equal(res.body.data.text_message, long);
    const { body } = fcm.calls[0].notification;
    assert.ok(Buffer.byteLength(body) <= 3000);
    assert.ok(body.endsWith('😀…'));
  });
});

describe('GET /api/messages', () => {
  it('returns messages oldest first with sender names', async () => {
    await send(partner, { text_message: 'first' });
    await send(support, { text_message: 'second' });
    const res = await t.api(support, 'GET', `/api/messages?ticketId=${ticket._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.deepEqual(
      res.body.data.map((m) => [m.senderName, m.text_message]),
      [['User One', 'first'], ['User Two', 'second']],
    );
    assert.equal(res.body.data[0].ticketId, String(ticket._id));
    assert.equal((await t.api(support, 'GET', '/api/messages')).status, 400);
  });
});
