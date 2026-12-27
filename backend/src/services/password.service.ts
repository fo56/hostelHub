/**
 * Password policy for user accounts.
 *
 * Responsibility: decide whether a plaintext password is the hostel's shared
 * onboarding password, validate a proposed new password, and apply a password
 * change to a User document (hash, timestamp, and the forced-change flag).
 *
 * Boundaries: does not send HTTP responses. Only resetPassword saves the user;
 * for the rest, callers do.
 */
import { randomInt } from 'crypto';
import bcrypt from 'bcrypt';
import type { HydratedDocumentFromSchema } from 'mongoose';
import { Hostel } from '../models/Hostel';
import { User } from '../models/User';
import { generateAccessToken, generateRefreshToken, revokeAllRefreshTokens } from '../utils/jwt';

type UserDocument = HydratedDocumentFromSchema<typeof User.schema>;

/**
 * Shared password that older versions gave to accounts created without one.
 * New accounts never get it. It is kept so that anyone still using it is made
 * to change it at sign-in, and so that nobody can choose it.
 */
export const FALLBACK_DEFAULT_PASSWORD = 'abcdefgh';

export const MIN_PASSWORD_LENGTH = 8;

const BCRYPT_ROUNDS = 10;

/**
 * True when `plain` is a shared onboarding password: the hostel's configured
 * default or the global fallback.
 *
 * @param plain          Plaintext password the user typed.
 * @param hostelDefault  `Hostel.defaultPassword` for the user's hostel ('' or null when unset).
 */
export const isSharedDefaultPassword = (plain: string, hostelDefault?: string | null): boolean => {
  if (plain === FALLBACK_DEFAULT_PASSWORD) return true;
  return !!hostelDefault && plain === hostelDefault;
};

/**
 * Validate a proposed new password.
 *
 * @param newPassword    The password the user wants.
 * @param hostelDefault  `Hostel.defaultPassword` for the user's hostel.
 * @param currentHash    The user's current bcrypt hash, used to reject "changing" to the same password.
 * @returns An error message for the client, or null when the password is acceptable.
 */
export const validateNewPassword = async (
  newPassword: unknown,
  hostelDefault: string | null | undefined,
  currentHash: string
): Promise<string | null> => {
  if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  // The whole point of the forced change is to get off the shared password,
  // so it can never be chosen again, even by a user who already changed once.
  if (isSharedDefaultPassword(newPassword, hostelDefault)) {
    return 'New password cannot be the default password. Choose a password only you know.';
  }
  if (await bcrypt.compare(newPassword, currentHash)) {
    return 'New password must be different from your current password';
  }
  return null;
};

/**
 * Apply an already-validated password to a user document.
 * Side effect: mutates `user` (passwordHash, passwordChangedAt, mustChangePassword).
 * Does not save: the caller must call `user.save()`.
 */
export const applyNewPassword = async (
  user: { passwordHash: string; passwordChangedAt?: Date | null; mustChangePassword?: boolean | null },
  newPassword: string
): Promise<void> => {
  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.passwordChangedAt = new Date();
  user.mustChangePassword = false;
};

/**
 * Puts a new password on `user` if `currentPassword` is right and the new one is acceptable.
 * Used by both the first-login change and the profile form, so their rules can't drift apart.
 * Does not save.
 *
 * @returns An error message for the client, or null when the password was changed. Answer it
 *   with 400, not 401: the client treats 401 as an expired session and refreshes.
 */
export const changeOwnPassword = async (
  user: UserDocument,
  currentPassword: string,
  newPassword: unknown
): Promise<string | null> => {
  if (!(await bcrypt.compare(currentPassword, user.passwordHash || ''))) return 'Current password is incorrect';

  const hostel = await Hostel.findById(user.hostelId).select('defaultPassword');
  const error = await validateNewPassword(newPassword, hostel?.defaultPassword, user.passwordHash);
  if (error) return error;

  await applyNewPassword(user, newPassword as string);
  return null;
};

/** After a password change: signs out every device, and returns new tokens for this one. */
export const restartSessions = async (user: UserDocument) => {
  await revokeAllRefreshTokens(user._id.toString());
  return {
    accessToken: generateAccessToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
      hostelId: user.hostelId.toString(),
      mustChangePassword: false,
    }),
    refreshToken: await generateRefreshToken(user._id.toString()),
  };
};

// No characters that look alike, because people copy these by hand.
const TEMPORARY_PASSWORD_CHARACTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * Gives a user who forgot their password a temporary one, saves it, and signs them out.
 * They must replace it at the next sign-in. Returns the temporary password, which is not
 * stored anywhere in plain text.
 */
export const resetPassword = async (user: UserDocument): Promise<string> => {
  const temporaryPassword = Array.from(
    { length: 10 },
    () => TEMPORARY_PASSWORD_CHARACTERS[randomInt(TEMPORARY_PASSWORD_CHARACTERS.length)]
  ).join('');
  await applyNewPassword(user, temporaryPassword);
  user.mustChangePassword = true;
  await user.save();
  await revokeAllRefreshTokens(user._id.toString());
  return temporaryPassword;
};
