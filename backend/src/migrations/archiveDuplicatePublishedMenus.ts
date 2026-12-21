/**
 * One-off migration for Phase 2: archive all but the newest PUBLISHED menu in
 * each hostel, then build the one-published-menu-per-hostel unique index.
 *
 * Run once against each environment after deploying:
 *   npm run migrate:published-menus
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import { MessMenu } from '../models/MessMenu';
import { archiveDuplicatePublishedMenus } from '../services/menuMigration.service';

async function main() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hostelHub';
  await mongoose.connect(uri, { autoIndex: false });
  const archived = await archiveDuplicatePublishedMenus();
  console.log(`Archived ${archived} duplicate published menu(s).`);
  await MessMenu.createIndexes();
  console.log('MessMenu indexes are in place.');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
