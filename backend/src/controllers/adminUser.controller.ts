import { Request, Response } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { User } from '../models/User';
import { ActivityLog } from '../models/ActivityLog';
import { Hostel } from '../models/Hostel';
import { StudentVote } from '../models/StudentVote';
import { RefreshToken } from '../models/RefreshToken';
import { escapeRegex } from '../utils/text';
import { resetPassword } from '../services/password.service';
import { clearFailedLogins } from '../middlewares/rateLimit.middleware';

const ALL_PERMISSIONS = ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'] as const;
type Permission = (typeof ALL_PERMISSIONS)[number];

const NO_DEFAULT_PASSWORD_MESSAGE =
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
const nextStudentUsername = async (hostelId: mongoose.Types.ObjectId, roomNo: string | number, domain: string) => {
  const room = String(roomNo).trim().toLowerCase();
  return `${room}.${(await highestUsernameNumber(hostelId, `${room}.`, domain)) + 1}@${domain}`;
};

/** The primary admin is admin@<domain> (number 1); others are secadmin2, secadmin3, ... */
const nextAdminUsername = async (hostelId: mongoose.Types.ObjectId, domain: string) => {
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
const validateGrantedPermissions = (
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

// Create user (student or admin)
export const createUser = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    let { username, password, name, role, roomNo, permissions } = req.body;

    if (!role) {
      return res.status(400).json({ message: 'Role is required' });
    }

    if (role === 'STUDENT' && !roomNo && !username) {
      return res.status(400).json({ message: 'Room number is required for students if username is not provided' });
    }

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can create users' });
    }

    const hostel = await Hostel.findById(admin.hostelId);
    if (!hostel) {
      return res.status(500).json({ message: 'Hostel information not found' });
    }

    // Generate or format username
    if (username) {
      const suffix = `@${hostel.domain}`;
      if (!username.endsWith(suffix)) {
        username = `${username}${suffix}`;
      }
    } else {
      if (role === 'STUDENT') {
         username = await nextStudentUsername(hostel._id, roomNo, hostel.domain);
      } else if (role === 'ADMIN') {
         username = await nextAdminUsername(hostel._id, hostel.domain);
      } else {
         return res.status(400).json({ message: 'Username is required' });
      }
    }

    if (role !== 'STUDENT' && role !== 'ADMIN') {
      return res.status(400).json({ message: 'Role must be STUDENT or ADMIN' });
    }

    let grantedPermissions: Permission[] = [];
    if (role === 'ADMIN') {
      const result = validateGrantedPermissions(permissions, admin);
      if ('error' in result) return res.status(403).json({ message: result.error });
      grantedPermissions = result.permissions;
    }

    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(409).json({ message: 'Generated username already exists' });
    }

    const rawPassword = password || hostel.defaultPassword;
    if (!rawPassword) {
      return res.status(400).json({ message: NO_DEFAULT_PASSWORD_MESSAGE });
    }
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const newUser = new User({
      hostelId: admin.hostelId,
      name,
      username,
      role,
      roomNo,
      permissions: grantedPermissions,
      passwordHash,
      // The admin knows this password, so the owner must replace it on first login.
      mustChangePassword: true
    });

    await newUser.save();

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: adminId,
      action: `Created ${role.toLowerCase()} - ${name || username} (${username})`,});

    return res.status(201).json({
      message: 'User created successfully',
      user: {
        id: newUser._id,
        name: newUser.name,
        username: newUser.username,
        role: newUser.role,
        roomNo: newUser.roomNo,
      },
      rawPassword
    });
};

/** A row of a bulk import that made no account. `row` counts from 1. */
interface SkippedRow {
  row: number;
  name?: string;
  roomNo?: string;
  reason: string;
}

// Bulk Create Users. Rows that can't be used are skipped and reported in `skipped`.
export const bulkCreateUsers = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const { users } = req.body; // Array of { username, password, name?, role, roomNo? }

    if (!Array.isArray(users)) {
      return res.status(400).json({ message: 'Users must be an array' });
    }

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can bulk create users' });
    }

    const hostel = await Hostel.findById(admin.hostelId);
    if (!hostel) {
      return res.status(500).json({ message: 'Hostel information not found' });
    }

    // Refuse the whole import up front if any row would end up with no password,
    // rather than creating some accounts and silently skipping others.
    if (!hostel.defaultPassword && users.some((u: any) => !u?.password)) {
      return res.status(400).json({ message: NO_DEFAULT_PASSWORD_MESSAGE });
    }

    // Validate admin rows' permissions up front too, so nothing is created if one row is invalid.
    for (const u of users) {
      if (u?.role === 'ADMIN') {
        const result = validateGrantedPermissions(u.permissions, admin);
        if ('error' in result) return res.status(403).json({ message: result.error });
      }
    }

    const createdUsers = [];
    const skipped: SkippedRow[] = [];

    for (const [index, u] of users.entries()) {
      const skip = (reason: string) =>
        skipped.push({
          row: index + 1,
          ...(typeof u?.name === 'string' && u.name && { name: u.name }),
          ...(u?.roomNo && { roomNo: String(u.roomNo) }),
          reason,
        });

      if (!u || typeof u !== 'object') {
        skip('Row is not a user');
        continue;
      }
      let { username, password, name, role = 'STUDENT', roomNo, permissions } = u;

      if (role !== 'STUDENT' && role !== 'ADMIN') {
        skip('Role must be STUDENT or ADMIN');
        continue;
      }
      if ([username, password].some((v) => v && typeof v !== 'string')) {
        skip('Username and password must be text');
        continue;
      }

      // Generate or format username
      if (username) {
        const suffix = `@${hostel.domain}`;
        if (!username.endsWith(suffix)) {
          username = `${username}${suffix}`;
        }
      } else {
        if (role === 'ADMIN') {
          username = await nextAdminUsername(hostel._id, hostel.domain);
        } else if (roomNo) {
          username = await nextStudentUsername(hostel._id, roomNo, hostel.domain);
        } else {
          skip('Room number is missing');
          continue;
        }
      }

      const existingUser = await User.findOne({ username });
      if (existingUser) {
        skip(`Username ${username} is already taken`);
        continue;
      }

      const rawPassword = password || hostel.defaultPassword;
      const passwordHash = await bcrypt.hash(rawPassword, 10);

      const grantedPermissions =
        role === 'ADMIN' ? (validateGrantedPermissions(permissions, admin) as { permissions: Permission[] }).permissions : [];

      const newUser = new User({
        hostelId: admin.hostelId,
        name,
        username,
        role,
        roomNo,
        permissions: grantedPermissions,
        passwordHash,
        // The admin knows this password, so the owner must replace it on first login.
        mustChangePassword: true
      });

      try {
        await newUser.save();
      } catch (err: any) {
        // The row itself is at fault. Anything else, such as a lost connection, stops the import.
        if (err?.name === 'ValidationError') skip('Name, room number or username is not valid');
        else if (err?.code === 11000) skip(`Username ${username} is already taken`);
        else throw err;
        continue;
      }
      createdUsers.push({
        username: newUser.username,
        rawPassword,
        name: newUser.name,
        role: newUser.role,
        roomNo: newUser.roomNo
      });
    }

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: adminId,
      action: `Bulk created ${createdUsers.length} users`,});

    return res.status(201).json({
      message: `${createdUsers.length} users created successfully`,
      createdCount: createdUsers.length,
      createdUsers,
      skipped
    });
};

// Get all users for hostel (with filters)
export const getUsers = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const { role, status } = req.query;

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can view users' });
    }

    const query: any = { hostelId: admin.hostelId };
    if (role) query.role = role;
    if (status === 'inactive') query.isActive = false;
    else if (status === 'active') query.isActive = true;

    const hostel = await Hostel.findById(admin.hostelId);
    if (!hostel) return res.status(500).json({ message: 'Hostel not found' });

    const users = await User.find(query).select('-passwordHash').lean();
    
    const usersWithPrimaryAdmin = users.map(u => ({
      ...u,
      isPrimaryAdmin: u.role === 'ADMIN' && u.username === `admin@${hostel.domain}`
    }));

    return res.status(200).json({ users: usersWithPrimaryAdmin });
};

// Deactivate user
export const deactivateUser = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const { userId } = req.params;

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can deactivate users' });
    }

    const user = await User.findOne({ _id: userId, hostelId: admin.hostelId }).populate('hostelId');
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    const hostel = user.hostelId as any;
    if (user.role === 'ADMIN' && user.username === `admin@${hostel.domain}`) {
      return res.status(403).json({ message: 'The primary admin cannot be deactivated' });
    }

    user.isActive = false;
    await user.save();

    // End their sessions: refresh tokens can no longer be exchanged for access tokens.
    await RefreshToken.deleteMany({ userId: user._id });

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: adminId,
      action: `Deactivated user - ${user.name} (${user.username})`,});

    return res.status(200).json({ message: 'User deactivated successfully' });
};

// Reactivate user
export const reactivateUser = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const { userId } = req.params;

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can reactivate users' });
    }

    const user = await User.findOne({ _id: userId, hostelId: admin.hostelId });
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.isActive = true;
    await user.save();

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: adminId,
      action: `Reactivated user - ${user.name} (${user.username})`,});

    return res.status(200).json({ message: 'User reactivated successfully' });
};

// Reset a forgotten password. The temporary one is shown to the admin once.
export const resetUserPassword = async (req: Request, res: Response) => {
    const { userId } = req.params;

    const admin = await User.findById(req.user?._id);
    if (!admin) return res.status(403).json({ message: 'Only admins can reset passwords' });

    const user = await User.findOne({ _id: userId, hostelId: admin.hostelId });
    if (!user) return res.status(404).json({ message: 'User not found' });

    // The new password opens the account, so this must not be a way to take over another admin.
    if (user.role === 'ADMIN' && (!admin.isPrimaryAdmin || user._id.equals(admin._id))) {
      return res.status(403).json({ message: 'Only the primary admin can reset the password of another admin' });
    }

    const temporaryPassword = await resetPassword(user);
    await clearFailedLogins(user.username);

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: admin._id,
      action: `Reset password of ${user.name || user.username} (${user.username})`,
    });

    return res.status(200).json({ temporaryPassword });
};

// Delete user
export const deleteUser = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const { userId } = req.params;

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only admins can delete users' });
    }

    const user = await User.findOne({ _id: userId, hostelId: admin.hostelId }).populate('hostelId');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const hostel = user.hostelId as any;
    if (user.role === 'ADMIN' && user.username === `admin@${hostel.domain}`) {
      return res.status(403).json({ message: 'The primary admin cannot be deleted' });
    }

    // Issues and reviews stay, so ratings and the issue history remain accurate.
    await Promise.all([
      StudentVote.deleteMany({ userId }),
      RefreshToken.deleteMany({ userId }),
    ]);

    await User.deleteOne({ _id: userId });

    await ActivityLog.create({
      hostelId: admin.hostelId,
      userId: adminId,
      action: `Deleted user - ${user.name} (${user.username})`,});

    return res.status(200).json({ message: 'User deleted. Any issues and reviews they submitted were kept.' });
};

export const updateUser = async (req: Request, res: Response) => {
    const adminId = req.user?._id;
    const id = req.params.userId;
    const { name, roomNo, permissions } = req.body;

    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'ADMIN' || !admin.isActive) {
      return res.status(403).json({ message: 'Only admins can update users' });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Scoped to the admin's own hostel: users of other hostels look like they don't exist.
    const userToUpdate = await User.findOne({ _id: id, hostelId: admin.hostelId });
    if (!userToUpdate) return res.status(404).json({ message: 'User not found' });

    const isSelf = userToUpdate._id.equals(admin._id);

    // Only the primary admin may edit other admin accounts (rename, demote, change access).
    if (userToUpdate.role === 'ADMIN' && !isSelf && !admin.isPrimaryAdmin) {
      return res.status(403).json({ message: 'Only the primary admin can edit other admins' });
    }

    let permissionsChanged = false;
    if (permissions !== undefined) {
      if (isSelf) {
        return res.status(403).json({ message: 'You cannot change your own permissions' });
      }
      if (!admin.isPrimaryAdmin) {
        return res.status(403).json({ message: 'Only the primary admin can change permissions' });
      }
      if (userToUpdate.role !== 'ADMIN') {
        return res.status(400).json({ message: 'Only admins have permissions' });
      }
      const result = validateGrantedPermissions(permissions, admin);
      if ('error' in result) return res.status(400).json({ message: result.error });

      const before = [...(userToUpdate.permissions || [])].sort().join(',');
      const after = [...result.permissions].sort().join(',');
      permissionsChanged = before !== after;
      userToUpdate.permissions = result.permissions;
    }

    if (name !== undefined) userToUpdate.name = name;

    if (roomNo !== undefined && userToUpdate.role === 'STUDENT') {
        userToUpdate.roomNo = roomNo;
    }

    await userToUpdate.save();

    if (permissionsChanged) {
      // Make the admin sign in again so their new permissions apply everywhere.
      await RefreshToken.deleteMany({ userId: userToUpdate._id });
      await ActivityLog.create({
        hostelId: admin.hostelId,
        userId: adminId,
        action: `Changed permissions of ${userToUpdate.name || userToUpdate.username} (${userToUpdate.username}) to ${userToUpdate.permissions.join(', ') || 'none'}`,
      });
    }

    const { passwordHash, ...safeUser } = userToUpdate.toObject();
    return res.status(200).json({ user: safeUser });
};
