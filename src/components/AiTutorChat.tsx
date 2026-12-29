import { useEffect, useRef, useState } from 'react';
import type { AppSettings, ChatMessage, Question } from '../types/gat';
import { aiChat, hasAiKey, type ChatTurn } from '../utils/ai';
import { clearAiChat, loadAiChats, saveAiChats } from '../utils/storage';
import { MathText } from './MathText';
import { MaterialIcon } from './common/MaterialIcon';

interface AiTutorChatProps {
  question: Question;
  settings: AppSettings;
  studentName?: string;
}

/** Short notes from past threads so the tutor remembers earlier chats. */
function buildPastChatMemory(currentQuestionId: string): string {
  const all = loadAiChats();
  const entries = Object.entries(all)
    .filter(([id, msgs]) => id !== currentQuestionId && Array.isArray(msgs) && msgs.length > 0)
    .map(([id, msgs]) => ({ id, last: msgs[msgs.length - 1] }))
    .sort((a, b) => (b.last.at ?? '').localeCompare(a.last.at ?? ''))
    .slice(0, 5);
  if (entries.length === 0) return 'No earlier chats yet.';
  return entries
    .map((e) => `[${e.id}] ${e.last.content.replace(/\s+/g, ' ').slice(0, 220)}`)
    .join('\n');
}

function buildSystemPrompt(question: Question, studentName?: string): string {
  const correct = question.choices.find((c) => c.label === question.correctLabel);
  const choices = question.choices
    .map((c) => `${c.label}) ${c.text}${c.label === question.correctLabel ? '  [correct]' : ''}`)
    .join('\n');
  return `You are QuaVer AI Tutor, a patient expert tutor for the Saudi GAT Quantitative section.

STUDENT MEMORY
- Name: ${studentName?.trim() || 'the student'}
- Past chat notes (memory of earlier conversations):
${buildPastChatMemory(question.id)}

CURRENT QUESTION
- ID: ${question.id}
- Type: ${question.type}
- Difficulty: ${question.difficulty ?? 'medium'}
- Topic: ${question.lessonTitle ?? question.topic ?? 'Quantitative'}
- Prompt: ${question.promptText}
- Choices:
${choices}
- Correct answer: ${question.correctLabel}) ${correct?.text ?? ''}
${question.explanation ? `- Reference explanation: ${question.explanation}` : ''}

HOW TO ANSWER
- Explain clearly and in full detail: at least 4–6 short paragraphs for the first explanation, showing every calculation step.
- Use LaTeX for math: $...$ for inline math and $$...$$ for display math. Never wrap plain words in math. Write single backslashes (\frac, not \\frac) and do not escape the dollar signs.
- Use simple line breaks and **bold** for key ideas. No tables, no HTML.
- When the student replies, continue the conversation as a chat: answer their follow-up, connect it to what you said before, and remember their name and earlier chats.
- Reply in the same language the student writes in.`;
}

export function AiTutorChat({ question, settings, studentName }: AiTutorChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadAiChats()[question.id] ?? []);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const hasKey = hasAiKey(settings);

  function persist(next: ChatMessage[]) {
    setMessages(next);
    const all = loadAiChats();
    all[question.id] = next;
    saveAiChats(all);
  }

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, loading, open]);

  async function ask(text: string, base: ChatMessage[]) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    if (!hasKey) {
      setError('Add an AI key in Settings first (stored locally only).');
      return;
    }
    const userMsg: ChatMessage = {
      role: 'user',
      content: trimmed,
      at: new Date().toISOString(),
    };
    const withUser = [...base, userMsg];
    persist(withUser);
    setInput('');
    setLoading(true);
    try {
      const history: ChatTurn[] = withUser.slice(-16).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const reply = await aiChat(settings, buildSystemPrompt(question, studentName), history);
      persist([
        ...withUser,
        { role: 'assistant', content: reply, at: new Date().toISOString() },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get an AI response.');
    } finally {
      setLoading(false);
    }
  }

  function openOrExplain() {
    setOpen(true);
    if (messages.length === 0 && !loading) {
      void ask('Explain this question step by step.', []);
    }
  }

  function handleClear() {
    clearAiChat(question.id);
    setMessages([]);
    setError(null);
  }

  if (!open) {
    return (
      <button
        className="btn btn-tonal"
        onClick={openOrExplain}
        data-tip="Ask AI why this is correct, then keep chatting"
      >
        <MaterialIcon name="psychology" size={15} />
        {messages.length > 0 ? ' AI Tutor (continue)' : ' AI Explain'}
      </button>
    );
  }

  return (
    <div
      style={{
        marginTop: 10,
        borderTop: '1px solid rgba(127,127,127,0.25)',
        paddingTop: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <MaterialIcon name="psychology" size={16} />
        <strong style={{ fontSize: '0.86rem' }}>AI Tutor</strong>
        <span style={{ fontSize: '0.72rem', opacity: 0.75 }}>Remembers this chat and past chats</span>
        <span style={{ flex: 1 }} />
        {messages.length > 0 && (
          <button
            className="btn btn-ghost"
            style={{ fontSize: '0.72rem', padding: '3px 8px' }}
            onClick={handleClear}
            disabled={loading}
          >
            Clear chat
          </button>
        )}
        <button
          className="btn btn-ghost"
          style={{ fontSize: '0.72rem', padding: '3px 8px' }}
          onClick={() => setOpen(false)}
        >
          Hide
        </button>
      </div>

      <div
        ref={listRef}
        style={{
          maxHeight: 400,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '2px 2px',
        }}
      >
        {messages.length === 0 && !loading && (
          <div style={{ fontSize: '0.82rem', opacity: 0.75 }}>
            Ask anything about this question. The tutor keeps the memory of this conversation.
          </div>
        )}
        {messages.map((m, i) => {
          const isUser = m.role === 'user';
          return (
            <div
              key={`${m.at}-${i}`}
              style={{
                alignSelf: isUser ? 'flex-end' : 'flex-start',
                maxWidth: '92%',
                padding: '9px 12px',
                borderRadius: 14,
                fontSize: '0.88rem',
                lineHeight: 1.65,
                backgroundColor: isUser
                  ? 'var(--md-sys-color-primary-container)'
                  : 'var(--md-sys-color-surface-card)',
                color: isUser
                  ? 'var(--md-sys-color-on-primary-container)'
                  : 'var(--md-sys-color-on-surface)',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                wordBreak: 'break-word',
              }}
            >
              {isUser ? (
                <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>
              ) : (
                <MathText text={m.content} markdown />
              )}
            </div>
          );
        })}
        {loading && (
          <div
            style={{
              alignSelf: 'flex-start',
              padding: '8px 12px',
              borderRadius: 14,
              fontSize: '0.84rem',
              backgroundColor: 'var(--md-sys-color-surface-card)',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <span className="pulse-dot">Thinking…</span>
          </div>
        )}
      </div>

      {error && (
        <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-error)' }}>{error}</div>
      )}
      {!hasKey && (
        <div style={{ fontSize: '0.78rem', opacity: 0.8 }}>
          Add an AI key in Settings to chat with the tutor.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void ask(input, messages);
            }
          }}
          placeholder="Ask a follow-up question… (Enter to send, Shift+Enter for new line)"
          rows={2}
          style={{
            flex: 1,
            resize: 'vertical',
            fontSize: '0.86rem',
            backgroundColor: 'var(--md-sys-color-surface-card)',
            color: 'var(--md-sys-color-on-surface)',
          }}
        />
        <button
          className="btn btn-primary"
          onClick={() => void ask(input, messages)}
          disabled={loading || !input.trim() || !hasKey}
        >
          <MaterialIcon name="send" size={15} /> Send
        </button>
      </div>
    </div>
  );
}
