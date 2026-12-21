import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcrypt';
import {
  FALLBACK_DEFAULT_PASSWORD,
  isSharedDefaultPassword,
  validateNewPassword,
  applyNewPassword
} from '../services/password.service';

vi.mock('bcrypt');

describe('password.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never);
  });

  describe('isSharedDefaultPassword', () => {
    it('matches the hostel default', () => {
      expect(isSharedDefaultPassword('welcome123', 'welcome123')).toBe(true);
    });
    it('matches the global fallback even when the hostel has its own default', () => {
      expect(isSharedDefaultPassword(FALLBACK_DEFAULT_PASSWORD, 'welcome123')).toBe(true);
    });
    it('does not treat an empty hostel default as matching', () => {
      expect(isSharedDefaultPassword('', '')).toBe(false);
    });
    it('does not match a personal password', () => {
      expect(isSharedDefaultPassword('my-own-secret', 'welcome123')).toBe(false);
    });
  });

  describe('validateNewPassword', () => {
    it('accepts a new personal password', async () => {
      expect(await validateNewPassword('my-own-secret', 'welcome123', 'hash')).toBeNull();
    });
    it('rejects short passwords', async () => {
      expect(await validateNewPassword('short', 'welcome123', 'hash')).toMatch(/at least 8/);
    });
    it('rejects non-string input', async () => {
      expect(await validateNewPassword(12345678, 'welcome123', 'hash')).toMatch(/at least 8/);
    });
    it('rejects the hostel default', async () => {
      expect(await validateNewPassword('welcome123', 'welcome123', 'hash')).toMatch(/default/);
    });
    it('rejects the fallback default', async () => {
      expect(await validateNewPassword(FALLBACK_DEFAULT_PASSWORD, '', 'hash')).toMatch(/default/);
    });
    it('rejects the current password', async () => {
      vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
      expect(await validateNewPassword('my-own-secret', 'welcome123', 'hash')).toMatch(/different/);
    });
  });

  it('applyNewPassword hashes, stamps the time and clears the flag', async () => {
    vi.mocked(bcrypt.hash).mockResolvedValue('new-hash' as never);
    const user = { passwordHash: 'old', passwordChangedAt: null as Date | null, mustChangePassword: true };

    await applyNewPassword(user, 'my-own-secret');

    expect(user.passwordHash).toBe('new-hash');
    expect(user.passwordChangedAt).toBeInstanceOf(Date);
    expect(user.mustChangePassword).toBe(false);
  });
});
