import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMenuConstraints } from '../services/menuConstraintParser.service';

describe('menu rules when Gemini is busy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('tries again, then says the AI is busy', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchMock = vi.fn(async () => new Response('{"error":{"code":503,"message":"high demand"}}', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(parseMenuConstraints('no paneer', [])).rejects.toMatchObject({
      message: 'The AI is busy right now. Try again in a minute.',
      status: 503,
      expose: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  }, 30_000);
});
