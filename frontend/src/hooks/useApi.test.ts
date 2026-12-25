import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useApi } from './useApi';
import { authService } from '../services/auth.service';
import { AuthRejectedError } from '../lib/authErrors';

// Mock authService
vi.mock('../services/auth.service', () => ({
  authService: {
    refreshToken: vi.fn(),
    clearTokens: vi.fn()
  }
}));

describe('useApi Hook', () => {
  beforeEach(() => {
    localStorage.clear();
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should make a GET request and return data', async () => {
    const mockData = { id: 1, name: 'Test' };
    (globalThis.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => mockData
    });

    const { result } = renderHook(() => useApi());
    
    const data = await result.current.request('/test-endpoint');
    
    expect(data).toEqual(mockData);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/test-endpoint'),
      expect.objectContaining({
        method: 'GET'
      })
    );
  });

  it('should include Authorization header if token exists in localStorage', async () => {
    localStorage.setItem('accessToken', 'mock-token');
    
    (globalThis.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true })
    });

    const { result } = renderHook(() => useApi());
    
    await result.current.request('/auth-endpoint');
    
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer mock-token'
        })
      })
    );
  });

  it('should throw an error if the request fails (e.g. 403 Forbidden)', async () => {
    (globalThis.fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Forbidden' })
    });

    const { result } = renderHook(() => useApi());
    
    await expect(result.current.request('/forbidden-endpoint'))
      .rejects.toThrow('You do not have permission to perform this action.');
  });

  describe('when a token refresh is needed', () => {
    const originalLocation = window.location;
    beforeEach(() => {
      localStorage.setItem('accessToken', 'expired');
      localStorage.setItem('refreshToken', 'refresh');
      Object.defineProperty(window, 'location', { configurable: true, value: { href: '/student' } });
      (globalThis.fetch as any).mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) });
    });
    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    });

    it("keeps the session when the server can't be reached", async () => {
      (authService.refreshToken as any).mockRejectedValueOnce(new TypeError('Failed to fetch'));
      const { result } = renderHook(() => useApi());

      await expect(result.current.request('/student/menu/current', 'GET', undefined, { skipCache: true }))
        .rejects.toThrow("Can't reach the server");
      expect(authService.clearTokens).not.toHaveBeenCalled();
      expect(window.location.href).toBe('/student');
    });

    it('signs out when the server refuses the session', async () => {
      (authService.refreshToken as any).mockRejectedValueOnce(new AuthRejectedError('expired'));
      const { result } = renderHook(() => useApi());

      await expect(result.current.request('/student/menu/current', 'GET', undefined, { skipCache: true }))
        .rejects.toThrow('Session expired');
      expect(authService.clearTokens).toHaveBeenCalled();
      expect(window.location.href).toBe('/login');
    });
  });
});
