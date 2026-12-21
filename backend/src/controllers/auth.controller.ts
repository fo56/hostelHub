import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { User } from '../models/User';
import { Hostel } from '../models/Hostel';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken, refreshAccessToken, revokeRefreshToken, revokeAllRefreshTokens } from '../utils/jwt';
import { isSharedDefaultPassword, validateNewPassword, applyNewPassword } from '../services/password.service';

// ADMIN REGISTRATION
export const registerAdmin = async (req: Request, res: Response): Promise<void> => {
  const session = await mongoose.startSession();
  try {
    session.startTransaction();

    const { hostelName, adminName, adminEmail, adminPassword, mealPlan } = req.body;

    if (!hostelName?.trim() || !adminName?.trim() || !adminEmail?.trim() || !adminPassword?.trim()) {
      res.status(400).json({ message: 'All fields are required' });
      return;
    }

    if (adminPassword.length < 8) {
      res.status(400).json({ message: 'Password must be at least 8 characters long' });
      return;
    }

    const domain = hostelName
      .toLowerCase()
      .replace(/\s+/g, '')
      .substring(0, 10);

    const generatedUsername = `admin@${domain}`;

    const existingHostel = await Hostel.findOne({
      $or: [{ name: hostelName }, { domain }]
    });

    if (existingHostel) {
      if (existingHostel.name.toLowerCase() === hostelName.toLowerCase()) {
        res.status(400).json({ message: 'This hostel name is already registered. Please choose a different name.' });
      } else {
        res.status(400).json({ 
          message: `The domain (${domain}) is already in use by another facility. Please choose a distinct domain.` 
        });
      }
      return;
    }

    const finalMealPlan = mealPlan || [
      { mealName: 'Breakfast', offDays: [], categories: [{ categoryName: 'Main Course' }, { categoryName: 'Beverage' }, { categoryName: 'Bread' }, { categoryName: 'Condiment' }] },
      { mealName: 'Lunch', offDays: [], categories: [{ categoryName: 'Main Course' }, { categoryName: 'Lentils' }, { categoryName: 'Rice' }, { categoryName: 'Sides' }, { categoryName: 'Condiment' }, { categoryName: 'Bread' }] },
      { mealName: 'Snack', offDays: [], categories: [{ categoryName: 'Snacks' }] },
      { mealName: 'Dinner', offDays: [], categories: [{ categoryName: 'Main Course' }, { categoryName: 'Lentils' }, { categoryName: 'Rice' }, { categoryName: 'Sides' }, { categoryName: 'Dessert' }, { categoryName: 'Bread' }] }
    ];

    const hostel = new Hostel({ name: hostelName, domain, mealPlan: finalMealPlan });
    await hostel.save({ session });

    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const user = new User({
      hostelId: hostel._id,
      name: adminName,
      username: generatedUsername,
      email: adminEmail,
      role: 'ADMIN',
      isPrimaryAdmin: true,
      permissions: ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'],
      passwordHash,
    });
    await user.save({ session });

    await session.commitTransaction();
    
    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
      hostelId: hostel._id.toString()
    });

    const refreshToken = await generateRefreshToken(user._id.toString());

    res.status(201).json({
      message: 'Admin registered successfully',
      hostel: { id: hostel._id, name: hostel.name, domain: hostel.domain },
      user: { id: user._id, name: user.name, username: user.username, email: user.email, role: user.role, isPrimaryAdmin: user.isPrimaryAdmin, permissions: user.permissions },
      accessToken,
      refreshToken
    });
  } catch (error) {
    await session.abortTransaction();
    logger.error('AUTH', `Admin registration error: ${(error as Error).message}`);
    res.status(500).json({ message: 'Internal server error during registration' });
  } finally {
    session.endSession();
  }
};

// A valid bcrypt hash of a random string, used to equalise login timing.
const DUMMY_PASSWORD_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.4Z8Sc3H0j5vKH1kVnQ7mFfRrq6Yy';

// UNIFIED LOGIN (Email & Password)
export const login = async (req: Request, res: Response): Promise<void> => {
    const { username, password } = req.body;

    if (!username?.trim() || !password?.trim()) {
      res.status(400).json({ message: 'Username and password are required' });
      return;
    }

    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) {
      // Spend the same time as a real password check so response timing
      // doesn't reveal whether the username exists.
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      res.status(401).json({ message: 'Invalid username or password' });
      return;
    }

    // Check the password first, so the "deactivated" message can't be used to
    // discover which usernames exist without knowing the password.
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash || '');
    if (!isPasswordValid) {
      res.status(401).json({ message: 'Invalid username or password' });
      return;
    }

    if (user.isActive === false) {
      res.status(403).json({ message: 'Your account has been deactivated. Please contact your admin.' });
      return;
    }

    // Accounts created before mustChangePassword existed have no flag. We only
    // see the plaintext here, so this is where we catch anyone still on the
    // shared default and hold them until they change it.
    if (!user.mustChangePassword) {
      const hostel = await Hostel.findById(user.hostelId).select('defaultPassword');
      if (isSharedDefaultPassword(password, hostel?.defaultPassword)) {
        user.mustChangePassword = true;
        await user.save();
      }
    }

    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
      hostelId: user.hostelId.toString(),
      mustChangePassword: user.mustChangePassword === true
    });
    const refreshToken = await generateRefreshToken(user._id.toString());

    res.status(200).json({
      message: 'Login successful',
      user: { id: user._id, name: user.name, username: user.username, email: user.email, role: user.role, isPrimaryAdmin: user.isPrimaryAdmin, permissions: user.permissions, mustChangePassword: user.mustChangePassword === true },
      accessToken,
      refreshToken
    });
};



// REFRESH TOKEN
export const refresh = async (req: Request, res: Response): Promise<void> => {
    const { refreshToken } = req.body;

    if (!refreshToken?.trim()) {
      res.status(400).json({ message: 'Refresh token is required' });
      return;
    }

    const userId = await verifyRefreshToken(refreshToken);
    if (!userId) {
      res.status(401).json({ message: 'Invalid or expired refresh token. Please login again.' });
      return;
    }

    const { accessToken, refreshToken: newRefreshToken } = await refreshAccessToken(userId);
    res.json({
      message: 'Token refreshed',
      tokens: { accessToken, refreshToken: newRefreshToken }
    });
};

// LOGOUT
export const logout = async (req: Request, res: Response): Promise<void> => {
    const { refreshToken } = req.body;
    if (refreshToken) {
      await revokeRefreshToken(refreshToken);
    }
    res.json({ message: 'Logged out successfully' });
};

/**
 * Change the signed-in user's password.
 *
 * Body: { currentPassword, newPassword }.
 * Returns: { message, user, accessToken, refreshToken } with the new tokens
 *   carrying mustChangePassword=false, so the client is released immediately.
 * Side effects: saves the user, and revokes every existing refresh token for
 *   the user (signs out other devices that knew the old password).
 */
// Change own password; the only route that clears the first-login password requirement.
export const changePassword = async (req: Request, res: Response): Promise<void> => {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' || !newPassword) {
      res.status(400).json({ message: 'Current password and new password are required' });
      return;
    }

    const user = await User.findById(req.user?._id);
    if (!user || user.isActive === false) {
      res.status(401).json({ message: 'User not found or inactive' });
      return;
    }

    // 400, not 401: the client treats 401 as an expired session and refreshes.
    if (!(await bcrypt.compare(currentPassword, user.passwordHash || ''))) {
      res.status(400).json({ message: 'Current password is incorrect' });
      return;
    }

    const hostel = await Hostel.findById(user.hostelId).select('defaultPassword');
    const error = await validateNewPassword(newPassword, hostel?.defaultPassword, user.passwordHash);
    if (error) {
      res.status(400).json({ message: error });
      return;
    }

    await applyNewPassword(user, newPassword);
    await user.save();

    await revokeAllRefreshTokens(user._id.toString());
    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
      hostelId: user.hostelId.toString(),
      mustChangePassword: false
    });
    const refreshToken = await generateRefreshToken(user._id.toString());

    res.status(200).json({
      message: 'Password changed successfully',
      user: { id: user._id, name: user.name, username: user.username, email: user.email, role: user.role, isPrimaryAdmin: user.isPrimaryAdmin, permissions: user.permissions, mustChangePassword: false },
      accessToken,
      refreshToken
    });
};
