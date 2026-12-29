/**
 * Creates (up) or removes (down) the collections and indexes used by push
 * notifications and announcements: device_tokens, announcements,
 * announcement_deliveries. No existing collection is touched.
 *
 *   npm run migrate:push
 *   npm run migrate:push:down              refuses when any of them contains data
 *   npm run migrate:push:down -- --force   drops them including their data
 *
 * Requires MONGODB_URI in .env. Safe to run more than once.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import Announcement from '../src/models/Announcement.js';
import AnnouncementDelivery from '../src/models/AnnouncementDelivery.js';
import DeviceToken from '../src/models/DeviceToken.js';

const MODELS = [DeviceToken, Announcement, AnnouncementDelivery];

async function up() {
  for (const model of MODELS) {
    await model.createCollection();
    await model.createIndexes();
    const indexes = Object.keys(await model.collection.indexInformation());
    console.log(`  ${model.collection.name}: ready (${indexes.join(', ')})`);
  }
}

async function down(force) {
  const counts = await Promise.all(MODELS.map((m) => m.countDocuments()));
  if (counts.some((n) => n > 0) && !force) {
    const list = MODELS.map((m, i) => `${m.collection.name}=${counts[i]}`).join(', ');
    throw new Error(`Refusing to drop collections that contain data (${list}). Add --force to drop them anyway.`);
  }
  for (const model of MODELS) {
    await mongoose.connection.db.dropCollection(model.collection.name).catch((e) => {
      if (e?.codeName !== 'NamespaceNotFound') throw e;
    });
    console.log(`  ${model.collection.name}: dropped`);
  }
}

async function main() {
  const [direction, ...flags] = process.argv.slice(2);
  if (direction !== 'up' && direction !== 'down') throw new Error('Usage: migrate-push-notifications.js up|down [--force]');
  // Indexes are managed explicitly here; `down` must not have them recreated in the background.
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await connectDb();
  console.log(`Push notifications migration (${direction}) on database "${mongoose.connection.name}"`);
  if (direction === 'up') await up();
  else await down(flags.includes('--force'));
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
