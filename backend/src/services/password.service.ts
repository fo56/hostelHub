/**
 * Password policy for user accounts.
 *
 * Responsibility: decide whether a plaintext password is the hostel's shared
 * onboarding password, validate a proposed new password, and apply a password
 * change to a User document (hash, timestamp, and the forced-change flag).
 *
 * Boundaries: does not load or save documents, issue tokens, or send HTTP
 * responses. Callers own persistence and the request/response cycle.
 */
import bcrypt from 'bcrypt';

/**
 * Password used when an admin creates accounts and neither the request nor
 * the hostel settings supply one.
 * NOTE: Every hostel without `Hostel.defaultPassword` shares this value, which
 * is why accounts created with it must change it on first login.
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
