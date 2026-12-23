import type { Question } from '../types/gat';

/** Chat-capable Gemini models verified against generativelanguage v1beta listModels. */
export const GEMINI_MODELS: { id: string; label: string }[] = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (preview)' },
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (preview)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash (latest alias)' },
  { id: 'gemini-pro-latest', label: 'Gemini Pro (latest alias)' },
];

export const OPENAI_MODELS: { id: string; label: string }[] = [
  { id: 'gpt-4o', label: 'GPT-4o' },
  { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

function friendlyAiError(provider: string, status: number, body: string): string {
  if (status === 429) {
    return `${provider} quota exceeded for this model on the free tier. Try a different model in Settings (e.g. gemini-2.5-flash) or wait for the quota window to reset.`;
  }
  if (status === 400 || status === 403 || status === 404) {
    return `${provider} API ${status}: the selected model or key was rejected. Check the model picker and API key in Settings. ${body.slice(0, 120)}`;
  }
  return `${provider} API ${status}: ${body.slice(0, 140)}`;
}

export async function callAi(
  provider: 'gemini' | 'openai',
  model: string,
  apiKey: string,
  prompt: string
): Promise<string> {
  if (!apiKey.trim()) {
    throw new Error('Add your API key in Settings first (stored locally only).');
  }

  if (provider === 'gemini') {
    const selectedModel = model || DEFAULT_GEMINI_MODEL;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        selectedModel
      )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(friendlyAiError('Gemini', res.status, errText));
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? '')
      .join('') ?? '';
    if (!text) {
      const reason = data?.promptFeedback?.blockReason;
      throw new Error(reason ? `Gemini blocked the prompt (${reason}).` : 'Gemini returned an empty response.');
    }
    return text;
  }

  const selectedModel = model || DEFAULT_OPENAI_MODEL;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: selectedModel,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(friendlyAiError('OpenAI', res.status, errText));
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
}

export async function getQuestionHint(
  provider: 'gemini' | 'openai',
  model: string,
  apiKey: string,
  question: Question
): Promise<string> {
  const prompt = `You are a helpful GAT Quantitative tutor. Give a short 1-2 sentence hint for this quantitative reasoning question WITHOUT revealing the final answer letter.\n\nQuestion: ${question.promptText}\nChoices:\n${question.choices
    .map((c) => `${c.label}) ${c.text}`)
    .join('\n')}`;
  return callAi(provider, model, apiKey, prompt);
}

/** Verifies a Gemini/OpenAI key + model with a tiny request. Returns null on success or an error message. */
export async function testAiConnection(
  provider: 'gemini' | 'openai',
  model: string,
  apiKey: string
): Promise<string | null> {
  try {
    const out = await callAi(provider, model, apiKey, 'Reply with exactly: OK');
    return out.trim() ? null : 'Model returned an empty response.';
  } catch (err) {
    return err instanceof Error ? err.message : 'Connection test failed.';
  }
}

export interface MistakeStoryItem {
  question: string;
  type: string;
  picked: string;
  correct: string;
  misses?: number;
}

/**
 * Generates a short narrative explaining the patterns behind a set of
 * missed GAT Quantitative questions — used on quiz results and the Mistakes page.
 */
export async function generateMistakeStory(
  provider: 'gemini' | 'openai',
  model: string,
  apiKey: string,
  items: MistakeStoryItem[]
): Promise<string> {
  const list = items
    .slice(0, 25)
    .map(
      (it, i) =>
        `${i + 1}. [${it.type}] "${it.question.slice(0, 220)}" — picked ${it.picked}, correct ${it.correct}${it.misses && it.misses > 1 ? ` (missed ${it.misses}x)` : ''}`
    )
    .join('\n');
  const prompt = `You are a warm, encouraging GAT Quantitative tutor. A student just missed these questions:

${list}

Write a short story (about 200-300 words) that explains the PATTERNS behind their mistakes — e.g. which question types they struggle with, which relationships or vocabulary keep tripping them up — and ends with 2-3 concrete tips. Weave the actual mistakes into the story naturally. Do not use bullet points; write flowing prose.`;
  return callAi(provider, model, apiKey, prompt);
}
