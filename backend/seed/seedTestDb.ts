/**
 * Seeds a separate TEST database with the "home" hostel, its dishes and a few
 * sample students. Safe to run again: it wipes and rebuilds the test database
 * each time, and refuses to touch any database whose name does not end in "_test".
 *
 * Target database:
 *   - MONGODB_TEST_URI, if set (its database name must end in "_test"), else
 *   - the cluster in MONGODB_URI, with "_test" added to its database name
 *     (for example hostelHub -> hostelHub_test).
 *
 * Every seeded account uses SEED_PASSWORD, or "password123" when unset.
 *
 * Usage (from backend/): npm run seed
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

dotenv.config({ quiet: true });

import { Hostel } from '../src/models/Hostel';
import { User } from '../src/models/User';
import { Dish } from '../src/models/Dish';

const FIXTURE = path.join(__dirname, 'fixtures', 'home-hostel.json');
const SAMPLE_STUDENTS = [
  { username: 'f1.1@home', name: 'Test Student One', roomNo: 'F1-1' },
  { username: 'f1.2@home', name: 'Test Student Two', roomNo: 'F1-2' },
  { username: 'f2.1@home', name: 'Test Student Three', roomNo: 'F2-1' },
  { username: 'f2.2@home', name: 'Test Student Four', roomNo: 'F2-2' },
  { username: 'f3.1@home', name: 'Test Student Five', roomNo: 'F3-1' },
];

/** Database name in a mongodb:// or mongodb+srv:// URI, or '' when it has none. */
function dbNameOf(uri: string): string {
  const afterHosts = uri.replace(/^mongodb(\+srv)?:\/\/[^/]*/, '');
  return decodeURIComponent(afterHosts.replace(/^\//, '').split('?')[0]);
}

function resolveTarget(): { uri: string; dbName: string } {
  const testUri = process.env.MONGODB_TEST_URI;
  const mainUri = process.env.MONGODB_URI;
  if (testUri) return { uri: testUri, dbName: dbNameOf(testUri) };
  if (!mainUri) throw new Error('Set MONGODB_TEST_URI or MONGODB_URI in backend/.env');
  const mainDb = dbNameOf(mainUri) || 'test';
  return { uri: mainUri, dbName: `${mainDb}_test` };
}

async function seed() {
  const { uri, dbName } = resolveTarget();
  const liveDb = process.env.MONGODB_URI ? dbNameOf(process.env.MONGODB_URI) : '';
  if (!dbName.endsWith('_test') || dbName === liveDb) {
    throw new Error(`Refusing to seed "${dbName}": the target database name must end in "_test".`);
  }

  const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  await mongoose.connect(uri, { dbName });
  console.log(`Connected. Rebuilding test database "${mongoose.connection.db!.databaseName}"...`);
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const hostel = await Hostel.create({ ...fixture.hostel, defaultPassword: '' });
  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD || 'password123', 10);

  const admin = await User.create({
    hostelId: hostel._id,
    username: 'admin@home',
    passwordHash,
    role: 'ADMIN',
    isPrimaryAdmin: true,
    permissions: ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'],
  });

  await User.insertMany(
    SAMPLE_STUDENTS.map((s) => ({ ...s, hostelId: hostel._id, passwordHash, role: 'STUDENT' }))
  );

  await Dish.insertMany(
    fixture.dishes.map((d: object) => ({ ...d, hostelId: hostel._id, suggestedBy: admin._id, approvedBy: admin._id }))
  );

  console.log(
    `Seeded hostel "${hostel.domain}": 1 admin, ${SAMPLE_STUDENTS.length} students, ${fixture.dishes.length} dishes.`
  );
}

seed()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
