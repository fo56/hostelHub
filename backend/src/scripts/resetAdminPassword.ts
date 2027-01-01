/**
 * Lets a primary admin who forgot their password back in. Everyone else can be
 * reset from the Users page.
 *
 * Usage (from backend/, with MONGODB_URI pointing at the right database):
 *   npm run reset-admin-password -- admin@home
 */
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

import mongoose from 'mongoose';
import { User } from '../models/User';
import { resetPassword } from '../services/password.service';

async function main() {
  const username = process.argv[2]?.toLowerCase();
  if (!username) throw new Error('Usage: npm run reset-admin-password -- admin@home');
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI in backend/.env');

  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
  const admin = await User.findOne({ username, isPrimaryAdmin: true });
  if (!admin) throw new Error(`No primary admin is called "${username}" in this database.`);

  console.log(`Temporary password for ${username}: ${await resetPassword(admin)}`);
  console.log('It must be changed at the next sign-in. After 5 wrong tries, wait 15 minutes first.');
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
