import katexCss from 'katex/dist/katex.min.css?raw';
import type { AppSettings, Question, VisualVersion } from '../types/gat';
import { aiText } from './ai';
import { renderMathHtml } from '../components/MathText';
import {
  addAiVisual,
  getQuestionVisuals,
  mergeAiVisuals,
} from './storage';
import {
  canPublishShared,
  fetchSharedVisuals,
  publishSharedVisual,
} from './backend';

const KATEX_VERSION = '0.16.11';
const KATEX_CDN = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist`;

/** KaTeX stylesheet with font URLs pointed at the CDN so iframes can use them. */
const KATEX_INLINE_CSS = katexCss.replace(
  /url\((['"]?)fonts\/([^)'"]+)\1\)/g,
  (_m, _q: string, file: string) => `url(${KATEX_CDN}/fonts/${file})`
);

const MATH_RUNTIME = `
<link rel="stylesheet" href="${KATEX_CDN}/katex.min.css"/>
<script defer src="${KATEX_CDN}/katex.min.js"></script>
<script defer src="${KATEX_CDN}/contrib/auto-render.min.js" onload="try{renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false},{left:'$',right:'$',display:false}],throwOnError:false,ignoredTags:['script','noscript','style','textarea','pre','code','option'],ignoredClasses:['katex','katex-display']});}catch(e){}"></script>
<script>(function(){var send=function(){try{parent.postMessage({type:'quaver-visual-activity'},'*');}catch(e){}};['pointerdown','pointermove','keydown','wheel','touchstart'].forEach(function(ev){document.addEventListener(ev,send,{passive:true});});})();</script>
`;

const BASE_STYLE_FULL = `
html,body{margin:0;padding:0;width:100%;min-height:100%;font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden;}
.katex{font-size:1.08em;}
`;

// Material 3 Expressive fallback surface (light teal tonal palette, never purple).
const BASE_STYLE_SNIPPET = `${BASE_STYLE_FULL}body{background:#f6f9f9;color:#0f1d1e;}`;

function extractVisualHtml(raw: string): string {
  let text = raw.trim();
  // Drop markdown code fences.
  text = text.replace(/```[a-zA-Z0-9_-]*[ \t]*\r?\n/g, '').replace(/```/g, '').trim();

  const docStart = text.search(/<!doctype\s+html|<html[\s>]/i);
  if (docStart >= 0) {
    const lower = text.toLowerCase();
    const end = lower.lastIndexOf('</html>');
    return end > docStart ? text.slice(docStart, end + 7) : text.slice(docStart);
  }
  const start = text.search(/<[a-zA-Z]/);
  const end = text.lastIndexOf('>');
  if (start > 0 && end > start) text = text.slice(start, end + 1);
  return text.trim();
}

/**
 * Converts `$...$` / `\(...\)` text nodes into KaTeX markup in the generated
 * animation HTML so formulas render instantly, even before the runtime script
 * loads. Skips scripts and styles.
 */
function prerenderMath(doc: Document): void {
  if (!doc.body) return;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    const parent = n.parentElement;
    if (!parent) continue;
    const tag = parent.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') continue;
    const value = n.nodeValue ?? '';
    if (!value) continue;
    if (!/\$|\\[\(\[]/.test(value)) continue;
    // Skip already-rendered KaTeX output.
    if (parent.closest && parent.closest('.katex')) continue;
    nodes.push(n);
  }
  for (const node of nodes) {
    const rendered = renderMathHtml(node.nodeValue ?? '');
    if (!rendered) continue;
    const tpl = doc.createElement('template');
    tpl.innerHTML = rendered;
    node.replaceWith(tpl.content);
  }
}

/**
 * Older builds injected the math runtime with a string replace that expanded
 * `$'` into the rest of the page. That duplicated the body and leaked script
 * text into the iframe. Rebuild clean head + final body from such files.
 */
function repairLegacyVisual(rawHtml: string): string {
  if (!/onload="try\{renderMathInElement/.test(rawHtml)) return rawHtml;
  const runtimeStart = rawHtml.search(
    /<style>@font-face\{font-family:KaTeX_AMS|<link[^>]+katex(?:\.min)?\.css/i
  );
  const bodyIdx = rawHtml.lastIndexOf('<body');
  if (runtimeStart < 0 || bodyIdx <= runtimeStart) return rawHtml;
  const lower = rawHtml.toLowerCase();
  const bodyEnd = lower.lastIndexOf('</html>');
  const head = rawHtml.slice(0, runtimeStart).replace(/<\/head>\s*$/i, '');
  const tail = rawHtml.slice(bodyIdx, bodyEnd > bodyIdx ? bodyEnd + 7 : undefined);
  if (!/^<body[\s>]/i.test(tail) || !/<\/html>/i.test(tail)) return rawHtml;
  return `${head}</head>${tail}`;
}

/** Builds the sandboxed iframe document for a stored animation (injects KaTeX + base styles). */
export function buildVisualDoc(rawHtml: string): string {
  rawHtml = repairLegacyVisual(rawHtml);
  const isFullDoc = /<!doctype\s+html|<html[\s>]/i.test(rawHtml);
  const source = isFullDoc
    ? rawHtml
    : `<!doctype html><html><head></head><body>${rawHtml}</body></html>`;

  let serialized: string;
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(source, 'text/html');
      if (doc.head && !doc.head.querySelector('meta[name="viewport"]')) {
        const meta = doc.createElement('meta');
        meta.setAttribute('name', 'viewport');
        meta.setAttribute('content', 'width=device-width, initial-scale=1');
        doc.head.prepend(meta);
      }
      prerenderMath(doc);
      serialized = `<!doctype html>${doc.documentElement.outerHTML}`;
    } catch {
      serialized = source;
    }
  } else {
    serialized = source;
  }

  const baseStyle = isFullDoc ? BASE_STYLE_FULL : BASE_STYLE_SNIPPET;
  const injection = `<style>${KATEX_INLINE_CSS}${baseStyle}</style>${MATH_RUNTIME}`;
  // Use replacer functions: the injection contains "$'" (KaTeX delimiters),
  // which a string replacement would treat as a special replacement pattern.
  if (/<\/head>/i.test(serialized)) {
    return serialized.replace(/<\/head>/i, (m) => `${m}${injection}`);
  }
  if (/<head[^>]*>/i.test(serialized)) {
    return serialized.replace(/<head[^>]*>/i, (m) => `${m}${injection}`);
  }
  if (/<html[^>]*>/i.test(serialized)) {
    return serialized.replace(/<html[^>]*>/i, (m) => `${m}<head>${injection}</head>`);
  }
  return `<!doctype html><html><head>${injection}</head><body>${serialized}</body></html>`;
}

/** Prompt that asks the model for a Material 3 Expressive, interactive, self-contained animated lesson. */
export function buildVisualPrompt(question: Question): string {
  const correct = question.choices.find((c) => c.label === question.correctLabel);
  const choices = question.choices
    .map((c) => `${c.label}) ${c.text}${c.label === question.correctLabel ? '  [correct]' : ''}`)
    .join('\n');
  const steps = (question.explanationSteps?.length ? question.explanationSteps : question.explanation ? [question.explanation] : [])
    .filter((s) => s.trim().length > 0)
    .map((s, i) => `${i + 1}. ${s}`)
    .join('\n');

  return `You are a world-class math teacher and Material 3 Expressive motion designer. Build ONE self-contained, interactive, step-by-step animated HTML lesson that teaches this exact GAT Quantitative problem in depth. Match a hand-crafted interactive solver page — not a toy diagram and not a purple AI template.

HARD RULES
- Output ONLY the HTML. Always output a full document starting with <!DOCTYPE html>. No markdown fences, no commentary.
- No external resources: no CDN, no images, no web fonts, no iframes, no external scripts or stylesheets. Do NOT add your own KaTeX/MathJax script or link — the app injects KaTeX and its CSS automatically. Use inline CSS, vanilla JS and inline SVG only.
- Math: write every formula in HTML content as LaTeX wrapped in $...$ (inline) or $$...$$ (display). KaTeX renders them automatically. Write single backslashes (\\frac, not \\\\frac) and do NOT escape the dollar signs. Never put plain words inside $...$. Inside SVG <text> use plain Unicode labels (60°, ×, −, ∠, =) because KaTeX does not run inside SVG.
- Keep it under 1000 lines. It must run inside a sandboxed iframe with scripts only: use addEventListener or element properties, avoid inline event handlers that rely on top/window navigation. No alert(), no top-level navigation, no links that leave the page.

MATERIAL 3 EXPRESSIVE DESIGN (MANDATORY)
- Use Material 3 Expressive. NEVER use purple, violet, indigo or magenta page or panel backgrounds or gradients. These colours are forbidden anywhere in the page: #7c3aed, #8b5cf6, #a855f7, #6d28d9, #4c1d95, #4f46e5, #6366f1, #c084fc, #8b5cf6, #a78bfa (as a large background), #1e1b4b. No neon glow backgrounds and no dark navy/purple "AI" look.
- Light M3 tonal palette (default): page background #f6f9f9, surface #edf3f3, surface container #e2ebeb, surface container high #d9e4e4, card #ffffff, on-surface #0f1d1e, on-surface-variant #45585a, outline-variant #dbe5e5, primary #00696d, on-primary #f3fafd, primary-container #bdecef, on-primary-container #004f53, secondary-container #cde7e8, on-secondary-container #0d3436, tertiary-container #f0dfae, on-tertiary-container #584500, success #146c43 on #c4eed7, error #a8363b on #f9dede. Optional dark mode via @media (prefers-color-scheme: dark): background #0c1415, surface #121d1e, surface-container #1a2a2c, surface-container-high #223436, on-surface #e2efef, on-surface-variant #9db4b5, primary #59d2d7, on-primary #00363a, primary-container #0f4a4e, tertiary-container #4a3a12.
- Shape and components: large rounded corners (24–32px cards, 16–20px inner panels, 999px pills), tonal surfaces instead of hard borders, never grey wireframes or unstyled buttons. Highlight the active step with primary-container fill, a bold step chip and small expressive shapes/icons. Use colour for meaning only: teal primary, amber/gold for the formula/rule box, green for correct/final answer, red/rose for the common trap.
- Typography: system sans (system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif), headings 700–800 weight, body 15–17px with 1.55 line-height, generous spacing. Buttons: pill shape (999px radius), at least 44px tall, solid primary for the main action, tonal surface-container for secondary actions, clear hover/active states.
- Motion should feel M3 Expressive: springy easing cubic-bezier(0.2, 0.9, 0.2, 1) or cubic-bezier(0.34, 1.56, 0.64, 1), 180–420ms transitions, pop/overshoot when a step changes, staggered fade-slide-in for explanation lines, smooth SVG draw/morph and a gentle highlight pulse on the active object. Playful but readable.
- Layout: single column max-width 980px. (1) Header card with title, subtitle and numbered step pills; (2) main stage card with the animated SVG/CSS scene, "Step N of M" badge and progress dots; (3) explanation card with step title, detailed body and a formula/law box with a coloured left border; (4) controls row (Prev, Next, Auto-Play/Pause, Reset, step pills) under the stage; (5) interactive sandbox card; (6) "Core Rule & Exam Shortcut" summary card; (7) final answer reveal with success animation. Two-column grid for scene + explanation above 880px, single column below. Must look right at 700px wide and on mobile, scroll vertically, never clip controls with overflow:hidden.

CONTENT DEPTH (NOT A TOY)
- Draw the actual objects and the real numbers from this question with SVG/CSS and animate them (cards/deck, cars on a road, coins in piles, bars, geometric shapes, angle arcs, shaded regions, number lines, tables). The scene must change visibly on every step.
- Use 6 to 8 detailed, synced steps. Each step has a short title, 2–3 full sentences explaining WHY (not just a formula), the key formula/law in a highlighted box, and a visible change in the diagram with active values highlighted. Cover: (1) understand the question and show the given data, (2) choose the concept/formula and explain why it fits, (3) set up the equation clearly, (4) carry out the computation line by line including cancellation/units, (5) verify or estimate to check reasonableness, (6) state the final answer with the full correct choice text and a cheerful success animation, (7) exam shortcut and the common trap/wrong choice to avoid.
- Add a real interactive sandbox: sliders or preset buttons that change the numbers and instantly recompute the scene, live values and answer (for example change total, rate, ratio or side lengths). The sandbox must actually work and update the diagram and formulas.
- Include worked context on screen: the question's given data, topic and difficulty, and the common trap. Use the reference explanation steps provided in the question data.
- Auto-play the steps after load (about 3–3.5 seconds per step) with a working Pause; clicking a step pill jumps to that step and pauses autoplay.
- Do not include any visible text about these instructions. No placeholder text like "lorem".

ANIMATION PERFORMANCE (REQUIRED)
- Animate only transform and opacity (plus SVG stroke-dashoffset/fill) for smooth 60fps motion. Avoid animating width, height, top, left, box-shadow, filter or blur.
- Use CSS transitions/keyframes where possible. Use requestAnimationFrame only when needed, cancel it on step change, and pause timers/animations when document.hidden is true. Set will-change only on the few moving elements.
- Respect @media (prefers-reduced-motion: reduce) by disabling long/infinite animations while keeping the static diagram readable.
- Keep DOM and SVG modest (under about 300 nodes), no infinite heavy loops, no setInterval faster than 50ms, clean up timers on step change.

QUESTION CONTEXT
- ID: ${question.id}
- Topic: ${question.lessonTitle ?? question.topic ?? 'Quantitative'}
- Chapter: ${question.moduleTitle ?? question.topic ?? 'Quantitative'}
- Difficulty: ${question.difficulty ?? 'medium'}
- Prompt: ${question.promptText}
- Choices:
${choices}
- Correct answer: ${question.correctLabel}) ${correct?.text ?? ''}
${question.note ? `- Hint/note: ${question.note}\n` : ''}${steps ? `- Reference solution steps:\n${steps}\n` : ''}${question.explanation ? `- Reference explanation: ${question.explanation}\n` : ''}`;
}

/** Calls the AI (with key fallback) and returns cleaned, self-contained animation HTML. */
export async function generateAnimatedVisual(settings: AppSettings, question: Question): Promise<string> {
  const raw = await aiText(settings, buildVisualPrompt(question), 8192);
  const html = extractVisualHtml(raw);
  if (html.length < 40 || !html.includes('<')) {
    throw new Error('The AI did not return a usable animation. Try again.');
  }
  if (html.length > 200000) {
    throw new Error('The animation is too large to save. Try again.');
  }
  return html;
}

/** Local versions first (instant), then shared versions from other users. */
export async function loadVisualLibrary(questionId: string): Promise<VisualVersion[]> {
  const local = getQuestionVisuals(questionId);
  const shared = await fetchSharedVisuals(questionId);
  if (shared.length === 0) return local;
  return mergeAiVisuals(questionId, shared);
}

export interface SaveVisualResult {
  versions: VisualVersion[];
  shared: boolean;
  signedIn: boolean;
}

/** Saves a generated visual locally and publishes it for everyone when signed in. */
export async function saveNewVisual(
  questionId: string,
  html: string,
  authorName?: string
): Promise<SaveVisualResult> {
  const version: VisualVersion = {
    id: `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    questionId,
    html,
    title: 'Animated explanation',
    createdAt: new Date().toISOString(),
    authorName: authorName?.trim() || 'QuaVer student',
  };
  const versions = addAiVisual(version);
  const signedIn = canPublishShared();
  let shared = false;
  if (signedIn) {
    shared = await publishSharedVisual(version);
  }
  return { versions, shared, signedIn };
}
