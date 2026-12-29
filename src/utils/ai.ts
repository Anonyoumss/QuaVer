import type { AiKeyEntry, AiProvider, AppSettings, Question } from '../types/gat';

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
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
  { id: 'gpt-4.1', label: 'GPT-4.1' },
];

export const ANTHROPIC_MODELS: { id: string; label: string }[] = [
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
  { id: 'claude-opus-4-1', label: 'Claude Opus 4.1' },
];

export const OPENROUTER_MODELS: { id: string; label: string }[] = [
  { id: 'openrouter/auto', label: 'OpenRouter Auto' },
  { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OpenRouter)' },
  { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B (OpenRouter)' },
  { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat (OpenRouter)' },
];

export const GROQ_MODELS: { id: string; label: string }[] = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
];

export const DEEPSEEK_MODELS: { id: string; label: string }[] = [
  { id: 'deepseek-chat', label: 'DeepSeek Chat' },
  { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner' },
];

export interface AiProviderInfo {
  id: AiProvider;
  label: string;
  defaultModel: string;
  models: { id: string; label: string }[];
  /** Model id can be typed freely (aggregators / fast-moving catalogs). */
  modelEditable?: boolean;
  keyHint: string;
}

export const AI_PROVIDER_INFO: Record<AiProvider, AiProviderInfo> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-3.1-flash-lite',
    models: GEMINI_MODELS,
    keyHint: 'aistudio.google.com/apikey',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: OPENAI_MODELS,
    keyHint: 'platform.openai.com/api-keys',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-haiku-4-5',
    models: ANTHROPIC_MODELS,
    keyHint: 'console.anthropic.com',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openrouter/auto',
    models: OPENROUTER_MODELS,
    modelEditable: true,
    keyHint: 'openrouter.ai/keys',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    models: GROQ_MODELS,
    modelEditable: true,
    keyHint: 'console.groq.com/keys',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    models: DEEPSEEK_MODELS,
    modelEditable: true,
    keyHint: 'platform.deepseek.com',
  },
};

export const AI_PROVIDERS: AiProviderInfo[] = Object.values(AI_PROVIDER_INFO);

export function defaultModelFor(provider: AiProvider): string {
  return AI_PROVIDER_INFO[provider]?.defaultModel ?? DEFAULT_GEMINI_MODEL;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

function friendlyAiError(provider: string, status: number, body: string): string {
  if (status === 429) {
    return `${provider} quota/rate limit reached. The next saved key will be tried automatically. (${body.slice(0, 100)})`;
  }
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return `${provider} API ${status}: the selected model or key was rejected. Check the model and API key in Settings. ${body.slice(0, 120)}`;
  }
  return `${provider} API ${status}: ${body.slice(0, 140)}`;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const OPENAI_COMPAT_ENDPOINTS: Partial<Record<AiProvider, string>> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};

/** Low-level single-provider chat call. Use aiChat/aiText for automatic fallback. */
async function rawChat(
  provider: AiProvider,
  model: string,
  apiKey: string,
  systemPrompt: string | undefined,
  history: ChatTurn[],
  maxTokens = 4096
): Promise<string> {
  const key = apiKey.trim();
  if (!key) throw new Error('Missing API key.');
  const info = AI_PROVIDER_INFO[provider] ?? AI_PROVIDER_INFO.gemini;
  const selectedModel = model.trim() || info.defaultModel;

  if (provider === 'gemini') {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        selectedModel
      )}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
          contents: history.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: { temperature: 0.7, maxOutputTokens: maxTokens },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(friendlyAiError(info.label, res.status, errText));
    }
    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('') ?? '';
    if (!text) {
      const reason = data?.promptFeedback?.blockReason;
      throw new Error(reason ? `${info.label} blocked the prompt (${reason}).` : `${info.label} returned an empty response.`);
    }
    return text;
  }

  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: selectedModel,
        max_tokens: maxTokens,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: history.map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(friendlyAiError(info.label, res.status, errText));
    }
    const data = await res.json();
    const text =
      data?.content
        ?.filter((c: { type?: string }) => c.type === 'text')
        .map((c: { text?: string }) => c.text ?? '')
        .join('') ?? '';
    if (!text) throw new Error(`${info.label} returned an empty response.`);
    return text;
  }

  const endpoint = OPENAI_COMPAT_ENDPOINTS[provider];
  if (!endpoint) throw new Error(`Unsupported AI provider: ${provider}`);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (provider === 'openrouter' && typeof window !== 'undefined') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'QuaVer';
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: selectedModel,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        ...history.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(friendlyAiError(info.label, res.status, errText));
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : '';
  if (!text) throw new Error(`${info.label} returned an empty response.`);
  return text;
}

/** Single-provider prompt call (kept for direct/test use). */
export async function callAi(
  provider: AiProvider,
  model: string,
  apiKey: string,
  prompt: string
): Promise<string> {
  if (!apiKey.trim()) {
    throw new Error('Add your API key in Settings first (stored locally only).');
  }
  return rawChat(provider, model, apiKey, undefined, [{ role: 'user', content: prompt }]);
}

/** Single-provider multi-turn chat (kept for direct use). */
export async function chatWithTutor(
  provider: AiProvider,
  model: string,
  apiKey: string,
  systemPrompt: string,
  history: ChatTurn[]
): Promise<string> {
  if (!apiKey.trim()) {
    throw new Error('Add your API key in Settings first (stored locally only).');
  }
  return rawChat(provider, model, apiKey, systemPrompt, history);
}

/** All configured keys, in fallback order. */
export function resolveAiEntries(settings: AppSettings): AiKeyEntry[] {
  const list = (settings.aiKeys ?? []).filter(
    (e) => e && e.apiKey && e.apiKey.trim() && e.provider && AI_PROVIDER_INFO[e.provider]
  );
  if (list.length > 0) return list;
  if (settings.aiApiKey && settings.aiApiKey.trim()) {
    return [
      {
        id: 'legacy-primary',
        provider: settings.aiProvider,
        model: settings.aiModel,
        apiKey: settings.aiApiKey,
      },
    ];
  }
  return [];
}

export function hasAiKey(settings: AppSettings): boolean {
  return resolveAiEntries(settings).length > 0;
}

/**
 * Runs an AI request against every saved key from top to bottom.
 * When a key hits its limit or fails for any reason, the next one is tried.
 */
export async function runAiWithFallback(
  settings: AppSettings,
  request: (entry: AiKeyEntry) => Promise<string>
): Promise<string> {
  const entries = resolveAiEntries(settings);
  if (entries.length === 0) {
    throw new Error('Add an API key in Settings first (stored locally only).');
  }
  const errors: string[] = [];
  for (const entry of entries) {
    try {
      return await request(entry);
    } catch (err) {
      const label = AI_PROVIDER_INFO[entry.provider]?.label ?? entry.provider;
      errors.push(`${label}: ${err instanceof Error ? err.message : 'request failed'}`);
    }
  }
  throw new Error(`All ${entries.length} AI key(s) failed. ${errors.join(' | ')}`);
}

/** Prompt call with automatic provider/key fallback. */
export function aiText(settings: AppSettings, prompt: string, maxTokens = 4096): Promise<string> {
  return runAiWithFallback(settings, (entry) =>
    rawChat(
      entry.provider,
      entry.model,
      entry.apiKey,
      undefined,
      [{ role: 'user', content: prompt }],
      maxTokens
    )
  );
}

/** Multi-turn chat with automatic provider/key fallback. */
export function aiChat(
  settings: AppSettings,
  systemPrompt: string,
  history: ChatTurn[]
): Promise<string> {
  return runAiWithFallback(settings, (entry) =>
    rawChat(entry.provider, entry.model, entry.apiKey, systemPrompt, history)
  );
}

const HINT_PROMPT = (question: Question) =>
  `You are a helpful GAT Quantitative tutor. Give a short 1-2 sentence hint for this quantitative reasoning question WITHOUT revealing the final answer letter.\n\nQuestion: ${question.promptText}\nChoices:\n${question.choices
    .map((c) => `${c.label}) ${c.text}`)
    .join('\n')}`;

export function getQuestionHint(
  provider: AiProvider,
  model: string,
  apiKey: string,
  question: Question
): Promise<string> {
  return callAi(provider, model, apiKey, HINT_PROMPT(question));
}

export function aiHint(settings: AppSettings, question: Question): Promise<string> {
  return aiText(settings, HINT_PROMPT(question));
}

/** Verifies a Gemini/OpenAI/other key + model with a tiny request. Returns null on success or an error message. */
export async function testAiConnection(
  provider: AiProvider,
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

function buildMistakePrompt(items: MistakeStoryItem[]): string {
  const list = items
    .slice(0, 25)
    .map(
      (it, i) =>
        `${i + 1}. [${it.type}] "${it.question.slice(0, 220)}" — picked ${it.picked}, correct ${it.correct}${it.misses && it.misses > 1 ? ` (missed ${it.misses}x)` : ''}`
    )
    .join('\n');
  return `You are a warm, encouraging GAT Quantitative tutor. A student just missed these questions:\n\n${list}\n\nWrite a short story (about 200-300 words) that explains the PATTERNS behind their mistakes — e.g. which question types they struggle with, which relationships or vocabulary keep tripping them up — and ends with 2-3 concrete tips. Weave the actual mistakes into the story naturally. Do not use bullet points; write flowing prose.`;
}

/**
 * Generates a short narrative explaining the patterns behind a set of
 * missed GAT Quantitative questions — used on quiz results and the Mistakes page.
 */
export function generateMistakeStory(
  provider: AiProvider,
  model: string,
  apiKey: string,
  items: MistakeStoryItem[]
): Promise<string> {
  return callAi(provider, model, apiKey, buildMistakePrompt(items));
}

export function aiMistakeStory(settings: AppSettings, items: MistakeStoryItem[]): Promise<string> {
  return aiText(settings, buildMistakePrompt(items));
}
