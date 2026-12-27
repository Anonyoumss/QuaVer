/**
 * Web Audio feedback sounds + lightweight Canvas confetti celebrations.
 *
 * Sounds sourced from user's soundboard specs:
 * - Correct: 800Hz -> 1000Hz dual sine chime + haptic vibrate (web_audio_soundboard.html)
 * - Incorrect: 220Hz square beep (simple_beep_test.html)
 * - Complete / Goal: C5 -> E5 -> G5 -> C6 sine arpeggio (web_audio_soundboard.html)
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx) sharedCtx = new AudioCtx();
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/** 800Hz -> 1000Hz dual sine chime + vibrate (web_audio_soundboard.html). */
export function playCorrectSound(): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([100, 50, 100]);
    }
  } catch { /* ignore */ }

  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.connect(gain1);
  gain1.connect(ctx.destination);
  osc1.frequency.value = 800;
  osc1.type = 'sine';
  gain1.gain.setValueAtTime(0.3, now);
  gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
  osc1.start(now);
  osc1.stop(now + 0.15);

  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.connect(gain2);
  gain2.connect(ctx.destination);
  osc2.frequency.value = 1000;
  osc2.type = 'sine';
  gain2.gain.setValueAtTime(0.25, now + 0.08);
  gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
  osc2.start(now + 0.08);
  osc2.stop(now + 0.25);
}

/** 220Hz square beep (simple_beep_test.html). */
export function playIncorrectSound(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(220, now);
  gain.gain.setValueAtTime(0.3, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.25);
}

/** C5 -> E5 -> G5 -> C6 completion fanfare (web_audio_soundboard.html). */
export function playGoalCompleteFanfare(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
  const base = ctx.currentTime;
  notes.forEach((freq, idx) => {
    const start = base + idx * 0.09;
    const duration = idx === notes.length - 1 ? 0.35 : 0.15;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.25, start);
    gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
    osc.start(start);
    osc.stop(start + duration);
  });
}

/* ---------------- lightweight canvas confetti ---------------- */

const CONFETTI_COLORS = ['#14b8a6', '#0ea5e9', '#f59e0b', '#22c55e', '#ef4444', '#a855f7'];

export function launchConfetti(durationMs = 2200, count = 110): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '10000';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const w = window.innerWidth;
  const h = window.innerHeight;
  const pieces = Array.from({ length: count }, () => ({
    x: w * 0.5 + (Math.random() - 0.5) * (w * 0.4),
    y: h * 0.25 + (Math.random() - 0.5) * 40,
    vx: (Math.random() - 0.5) * 11,
    vy: -Math.random() * 10 - 4,
    size: 6 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.22,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    shape: Math.random() > 0.35 ? 'rect' : 'circle',
  }));

  const start = performance.now();
  const tick = (now: number) => {
    const elapsed = now - start;
    ctx.clearRect(0, 0, w, h);
    const fade = elapsed > durationMs * 0.65 ? Math.max(0, 1 - (elapsed - durationMs * 0.65) / (durationMs * 0.35)) : 1;
    ctx.globalAlpha = fade;

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32; // gravity
      p.vx *= 0.99;
      p.rot += p.vrot;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (elapsed < durationMs) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(tick);
}

/* ---------------- 10-question milestone counter ---------------- */

const LS_STREAK_Q_COUNT = 'quaver_answered_milestone_v1';

/** Increments answered counter and triggers confetti every 10 questions. */
export function recordMilestoneAnswer(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const next = (parseInt(localStorage.getItem(LS_STREAK_Q_COUNT) ?? '0', 10) || 0) + 1;
    localStorage.setItem(LS_STREAK_Q_COUNT, String(next));
    if (next % 10 === 0) {
      launchConfetti();
      return true;
    }
  } catch { /* ignore */ }
  return false;
}
