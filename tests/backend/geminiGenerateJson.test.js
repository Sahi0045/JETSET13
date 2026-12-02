import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Gemini asked for JSON in a fixed shape: one quick, deterministic call whose
 * text must parse, or the caller hears that it failed.
 */

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(function GoogleGenAI() {
    this.models = { generateContent };
  }),
}));

const schema = { type: 'OBJECT', properties: { stops: { type: 'ARRAY', items: { type: 'INTEGER' } } } };

let geminiService;

beforeEach(async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  generateContent.mockReset();
  ({ default: geminiService } = await import('../../backend/services/gemini.service.js'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('geminiService.generateJson', () => {
  it('asks for JSON with the schema, temperature 0 and no thinking', async () => {
    generateContent.mockResolvedValue({ text: '{"stops":[0]}' });

    const answer = await geminiService.generateJson({ prompt: 'nonstop please', schema, timeoutMs: 6000 });

    expect(answer).toEqual({ stops: [0] });
    const call = generateContent.mock.calls[0][0];
    expect(call.contents).toEqual([{ role: 'user', parts: [{ text: 'nonstop please' }] }]);
    expect(call.config).toMatchObject({
      responseMimeType: 'application/json',
      responseSchema: schema,
      temperature: 0,
      thinkingConfig: { thinkingBudget: 0 },
    });
  });

  it('throws on text that is not JSON', async () => {
    generateContent.mockResolvedValue({ text: 'Sure! Here are' });
    await expect(geminiService.generateJson({ prompt: 'x', schema, timeoutMs: 6000 })).rejects.toThrow();
  });

  it('throws on an empty answer', async () => {
    generateContent.mockResolvedValue({ text: '' });
    await expect(geminiService.generateJson({ prompt: 'x', schema, timeoutMs: 6000 })).rejects.toThrow();
  });

  it('throws when Gemini is slower than the timeout', async () => {
    vi.useFakeTimers();
    generateContent.mockReturnValue(new Promise(() => {}));

    const pending = geminiService.generateJson({ prompt: 'x', schema, timeoutMs: 6000 });
    const outcome = expect(pending).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(6000);
    await outcome;
  });
});
