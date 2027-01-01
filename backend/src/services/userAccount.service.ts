/**
 * Usernames and permissions for accounts that an admin creates or edits.
 */
import mongoose from 'mongoose';
import { User } from '../models/User';
import { escapeRegex } from '../utils/text';

const ALL_PERMISSIONS = ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];

export const NO_DEFAULT_PASSWORD_MESSAGE =
  'Set a default student password in Settings before adding users without a password.';

/**
 * Highest number N already used in usernames of the form `<prefix>N@<domain>`
 * in this hostel, or 0. Counting users instead breaks after a delete: with
 * 101.1 deleted and 101.2 left, a count of 1 hands out 101.2 again.
 */
const highestUsernameNumber = async (hostelId: mongoose.Types.ObjectId, prefix: string, domain: string): Promise<number> => {
  const pattern = new RegExp(`^${escapeRegex(prefix)}(\\d+)@${escapeRegex(domain)}$`);
  const users = await User.find({ hostelId, username: pattern }).select('username').lean();
  return users.reduce((max, u) => Math.max(max, Number(pattern.exec(u.username)?.[1] ?? 0)), 0);
};

// Usernames are stored in lower case, so look the room up that way too.
export const nextStudentUsername = async (hostelId: mongoose.Types.ObjectId, roomNo: string | number, domain: string) => {
  const room = String(roomNo).trim().toLowerCase();
  return `${room}.${(await highestUsernameNumber(hostelId, `${room}.`, domain)) + 1}@${domain}`;
};

/** The primary admin is admin@<domain> (number 1); others are secadmin2, secadmin3, ... */
export const nextAdminUsername = async (hostelId: mongoose.Types.ObjectId, domain: string) => {
  const highest = Math.max(1, await highestUsernameNumber(hostelId, 'secadmin', domain));
  return `secadmin${highest + 1}@${domain}`;
};

// The permissions an admin actually holds. The primary admin implicitly holds all of them.
const effectivePermissions = (admin: { isPrimaryAdmin?: boolean | null; permissions?: string[] | null }): Permission[] =>
  admin.isPrimaryAdmin ? [...ALL_PERMISSIONS] : ((admin.permissions || []) as Permission[]);

/**
 * Validates a requested permission list for a new or edited admin.
 * Returns the cleaned list, or an error message when the request is not allowed.
 * An admin can only hand out permissions they hold themselves.
 */
export const validateGrantedPermissions = (
  requested: unknown,
  grantor: { isPrimaryAdmin?: boolean | null; permissions?: string[] | null }
): { permissions: Permission[] } | { error: string } => {
  if (requested === undefined || requested === null) return { permissions: [] };
  if (!Array.isArray(requested) || requested.some((p) => typeof p !== 'string')) {
    return { error: 'Permissions must be a list of permission names' };
  }
  const unknown = requested.filter((p) => !(ALL_PERMISSIONS as readonly string[]).includes(p));
  if (unknown.length) {
    return { error: `Unknown permission: ${unknown.join(', ')}` };
  }
  const held = effectivePermissions(grantor);
  const notHeld = requested.filter((p) => !held.includes(p as Permission));
  if (notHeld.length) {
    return { error: `You cannot grant a permission you do not have: ${notHeld.join(', ')}` };
  }
  return { permissions: [...new Set(requested as Permission[])] };
};
