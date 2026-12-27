import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMenuConstraints } from '../services/menuConstraintParser.service';
import { validateConstraints } from '../services/menuConstraintValidator.service';

describe('menu rules when Gemini is busy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('tries again, then a second model, then says the AI is busy', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchMock = vi.fn(async (_url: string) => new Response('{"error":{"code":503,"message":"high demand"}}', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(parseMenuConstraints('no paneer', [])).rejects.toMatchObject({
      message: 'The AI is busy right now. Try again in a minute.',
      status: 503,
      expose: true,
    });
    const models = fetchMock.mock.calls.map(([url]) => /models\/([^:]+)/.exec(String(url))![1]);
    expect(models).toEqual([...Array(3).fill('gemini-3.6-flash'), ...Array(3).fill('gemini-3.5-flash-lite')]);
  }, 30_000);
});

describe('a rule whose condition is not valid JSON', () => {
  it('is refused, not applied every day', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const answer = {
      rules: [{ action: 'REQUIRE_IF', appliesTo: { tag: 'Dal' }, condition: '{"==": [{"var": "day"}, 0]', sourcePhrase: 'Dal on Monday' }],
      preview: 'Dal on Monday',
    };
    const body = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })));

    const { rules } = await parseMenuConstraints('Dal on Monday', []);
    expect(validateConstraints(rules, new Set())).toEqual({
      valid: false,
      errors: ['Rule "Dal on Monday" could not be read by the AI. Preview the rules again.'],
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
