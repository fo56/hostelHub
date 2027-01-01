import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { User } from '../models/User';
import { ActivityLog } from '../models/ActivityLog';
import { Hostel } from '../models/Hostel';
import {
  NO_DEFAULT_PASSWORD_MESSAGE,
  nextAdminUsername,
  nextStudentUsername,
  validateGrantedPermissions,
  type Permission,
} from '../services/userAccount.service';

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
