/**
 * Two-hostel integration test harness.
 *
 * Starts an in-memory MongoDB replica set (transactions work, like Atlas),
 * connects Mongoose, and seeds two hostels (A and B), each with:
 *   - a primary admin (all permissions)
 *   - a limited admin with MANAGE_USERS only
 *   - a menu admin with MANAGE_MENU only
 *   - a student
 *   - an ACTIVE dish
 *
 * Tests call routes with hostel A's tokens and hostel B's IDs and expect 404,
 * and with an admin missing a permission and expect 403.
 *
 * If mongodb-memory-server can't download MongoDB on your network, point it at
 * an installed binary with MONGOMS_SYSTEM_BINARY=/path/to/mongod.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Hostel } from '../../models/Hostel';
import { User } from '../../models/User';
import { Dish } from '../../models/Dish';
import { RefreshToken } from '../../models/RefreshToken';
import { generateAccessToken, generateRefreshToken } from '../../utils/jwt';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-secret';

export const PASSWORD = 'correct-horse-battery';

export type SeededUser = {
  id: string;
  username: string;
  token: string;
};

export type SeededHostel = {
  id: string;
  domain: string;
  primaryAdmin: SeededUser;
  usersAdmin: SeededUser;
  menuAdmin: SeededUser;
  student: SeededUser;
  dishId: string;
};

let replSet: MongoMemoryReplSet | undefined;
let passwordHash: string;

export const startDatabase = async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri(), { dbName: 'hostelhub_test' });
  // Build unique indexes before tests rely on them.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  passwordHash = await bcrypt.hash(PASSWORD, 4);
};

export const stopDatabase = async () => {
  await mongoose.disconnect();
  await replSet?.stop();
};

export const clearDatabase = async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
};

const tokenFor = (user: { _id: mongoose.Types.ObjectId; username: string; role: string; hostelId: mongoose.Types.ObjectId }) =>
  generateAccessToken({
    userId: user._id.toString(),
    username: user.username,
    role: user.role,
    hostelId: user.hostelId.toString(),
  });

const createUser = async (fields: Record<string, unknown>): Promise<SeededUser> => {
  const user = await User.create({ passwordHash, ...fields });
  return { id: user._id.toString(), username: user.username, token: tokenFor(user as any) };
};

export const seedHostel = async (label: string, options: { defaultPassword?: string } = {}): Promise<SeededHostel> => {
  const domain = `hostel${label.toLowerCase()}`;
  const hostel = await Hostel.create({
    name: `Hostel ${label}`,
    domain,
    defaultPassword: options.defaultPassword ?? 'welcome-to-hostel',
    mealPlan: [{ mealName: 'Lunch', offDays: [], categories: [{ categoryName: 'Main Course' }] }],
  });

  const primaryAdmin = await createUser({
    hostelId: hostel._id,
    username: `admin@${domain}`,
    name: `Primary ${label}`,
    role: 'ADMIN',
    isPrimaryAdmin: true,
    permissions: ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'],
  });
  const usersAdmin = await createUser({
    hostelId: hostel._id,
    username: `secadmin2@${domain}`,
    name: `Users admin ${label}`,
    role: 'ADMIN',
    permissions: ['MANAGE_USERS'],
  });
  const menuAdmin = await createUser({
    hostelId: hostel._id,
    username: `secadmin3@${domain}`,
    name: `Menu admin ${label}`,
    role: 'ADMIN',
    permissions: ['MANAGE_MENU'],
  });
  const student = await createUser({
    hostelId: hostel._id,
    username: `101.1@${domain}`,
    name: `Student ${label}`,
    role: 'STUDENT',
    roomNo: '101',
  });

  const dish = await Dish.create({
    hostelId: hostel._id,
    name: `Dal ${label}`,
    mealType: 'Lunch',
    category: 'Main Course',
    status: 'ACTIVE',
  });

  return {
    id: hostel._id.toString(),
    domain,
    primaryAdmin,
    usersAdmin,
    menuAdmin,
    student,
    dishId: dish._id.toString(),
  };
};

export const seedTwoHostels = async () => ({
  a: await seedHostel('A'),
  b: await seedHostel('B'),
});

export const issueRefreshToken = (userId: string) => generateRefreshToken(userId);

export const refreshTokenCount = (userId: string) => RefreshToken.countDocuments({ userId });

export const bearer = (user: SeededUser) => ({ Authorization: `Bearer ${user.token}` });
