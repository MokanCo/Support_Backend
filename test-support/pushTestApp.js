/** Shared setup for the push notification tests: real app, in-memory MongoDB, fake FCM client. */
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret';

const { default: app } = await import('../src/app.js');
const { setMessagingClient } = await import('../src/config/firebase.js');
const { signToken } = await import('../src/utils/jwt.js');
const { pendingBackgroundTaskCount } = await import('../src/utils/backgroundTasks.js');
const { default: User } = await import('../src/models/User.js');
const { default: Location } = await import('../src/models/Location.js');
const { default: Ticket } = await import('../src/models/Ticket.js');

export class FakeFcm {
  constructor() {
    this.calls = [];
    this.errors = new Map();
    this.crash = null;
  }

  failToken(token, code, message = code) {
    this.errors.set(token, Object.assign(new Error(message), { code }));
  }

  async sendEachForMulticast(message) {
    this.calls.push(message);
    if (this.crash) throw this.crash;
    return {
      responses: message.tokens.map((t) =>
        this.errors.has(t) ? { success: false, error: this.errors.get(t) } : { success: true, messageId: `id-${t}` },
      ),
    };
  }

  /** Every token contacted, repeated when it was contacted twice. */
  get tokens() {
    return this.calls.flatMap((c) => c.tokens).sort();
  }
}

export async function startTestApp() {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('push-test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    async api(user, method, path, body) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(user ? { Authorization: `Bearer ${signToken({ sub: String(user._id) })}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    },
    async stop() {
      await settle();
      await new Promise((resolve) => server.close(resolve));
      await mongoose.disconnect();
      await mongo.stop();
    },
  };
}

/** Clears the database and installs a fresh fake FCM client. */
export async function resetState() {
  await settle();
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
  const fcm = new FakeFcm();
  setMessagingClient(fcm);
  return fcm;
}

/** Waits for background work such as push delivery to finish. */
export async function settle() {
  const deadline = Date.now() + 10_000;
  while (pendingBackgroundTaskCount() > 0) {
    if (Date.now() > deadline) throw new Error('Background tasks did not finish');
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

let seq = 0;

export function createLocation(extra = {}) {
  seq += 1;
  return Location.create({ name: `Location ${seq}`, email: `loc${seq}@test.dev`, phone: '1', address: 'x', ...extra });
}

export function createUser(role, extra = {}) {
  seq += 1;
  return User.create({ name: `${role} ${seq}`, email: `u${seq}@test.dev`, password: 'hashed', role, ...extra });
}

export function createTicket(location, createdBy, assignedTo = null) {
  seq += 1;
  return Ticket.create({
    ticketId: `MK-${String(seq).padStart(4, '0')}`,
    title: 'Printer',
    category: 'Hardware',
    locationId: location._id,
    createdBy: createdBy._id,
    assignedTo: assignedTo?._id ?? null,
  });
}
