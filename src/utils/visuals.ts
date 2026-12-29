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

const BASE_STYLE_SNIPPET = `${BASE_STYLE_FULL}body{background:#0b1020;color:#f8fafc;}`;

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

/** Prompt that asks the model for a colourful, interactive, self-contained animated lesson. */
export function buildVisualPrompt(question: Question): string {
  const correct = question.choices.find((c) => c.label === question.correctLabel);
  const choices = question.choices
    .map((c) => `${c.label}) ${c.text}${c.label === question.correctLabel ? '  [correct]' : ''}`)
    .join('\n');
  const steps = (question.explanationSteps?.length ? question.explanationSteps : question.explanation ? [question.explanation] : [])
    .filter((s) => s.trim().length > 0)
    .map((s, i) => `${i + 1}. ${s}`)
    .join('\n');

  return `You are a world-class math explainer and motion designer. Build ONE self-contained, interactive, step-by-step animated HTML lesson that visually teaches this exact GAT Quantitative problem. Match the quality and layout of a hand-crafted interactive solver page, not a tiny static diagram.

HARD RULES
- Output ONLY the HTML. Always output a full document starting with <!DOCTYPE html>. No markdown fences, no commentary.
- No external resources: no CDN, no images, no web fonts, no iframes, no external scripts or stylesheets. Do NOT add your own KaTeX/MathJax script or link — the app injects KaTeX and its CSS automatically. Use inline CSS, vanilla JS and inline SVG only.
- Math: write every formula in HTML content as LaTeX wrapped in $...$ (inline) or $$...$$ (display). KaTeX renders them automatically. Write single backslashes (\\frac, not \\\\frac) and do NOT escape the dollar signs. Never put plain words inside $...$. Inside SVG <text> use plain Unicode labels (60°, ×, −, ∠, =) because KaTeX does not run inside SVG.
- Must feel alive: start on step 1 and auto-play the steps after load (about 2.5–3.5 s per step), with a working Pause. Include clearly styled clickable controls: Prev, Next Step, Auto-Play/Pause, Reset, and clickable numbered step pills/dots. Add at least one interactive sandbox (range slider, preset buttons, or clickable objects/tokens) that changes a value and updates the diagram and numbers instantly. No alert(), no top-level navigation, no links that leave the page.
- Keep it under 700 lines. It must run inside a sandboxed iframe with scripts only: use addEventListener or element properties, avoid inline event handlers that rely on top/window navigation. Make it responsive and readable at 700×440 and fullscreen; allow vertical scrolling for long pages and never clip controls with overflow:hidden.

REFERENCE LOOK AND FEEL (follow this layout closely)
- Dark slate theme: page background #0f172a (or #0f1117), cards/panels #1e293b (or #181c26), inner panels #263348/#0b1222, borders #334155/#2d3548, primary text #f1f5f9, muted text #94a3b8.
- Accent colours: cyan/blue #38bdf8 or #4f8cff, green #34d399 or #4ade80, amber/gold #fbbf24 or #f5b041, rose/pink #fb7185 or #f472b6, violet #a78bfa. Use tinted backgrounds (rgba accent at 12–20% opacity), 1px accent borders and coloured left borders on rule boxes.
- Structure: (1) header card with a bold accent title, short subtitle and a step pill row; (2) a main stage card with a large animated SVG/CSS scene/diagram and a highlighted token or formula line, plus a step indicator ("Step N of M") and progress dots/pills; (3) an explanation panel/card with a small "Step N of M" badge, bold step title, short body text and a highlighted "law/formula box" (or a dark inner box with a coloured left border); (4) a controls bar under the scene (Prev / Next / Auto-Play / Reset / step pills); (5) one compact interactive sandbox card (sliders/table or preset buttons); (6) a "Core Rule / Exam Shortcut" summary card at the bottom.
- Motion: animate scene elements with CSS transitions/keyframes — fade, slide, pop-in, stroke draw, pulsing glow — and highlight the active step's tokens/objects in accent colours (for example common-factor tokens as chips, hidden "× 1" chips, coloured angle arcs, arrows showing flips). Update the diagram, active step pill, explanation and numbers together on every step.
- Use a two-column responsive grid for scene + explanation when it fits (single column under 900px). Buttons: dark panel background with 1px border, 8–10px radius, bold 600 text; primary button uses the accent background. Never plain white, never grey wireframes, never unstyled buttons.

CONTENT
- Make it concrete: draw the actual objects from the question with SVG/CSS and animate them (cards/deck, cars on a road, coins in piles, bars comparing quantities, geometric shapes, angle arcs, shaded regions, number lines). Show the real numbers from the question on screen.
- Walk through the solution in 4–6 synced steps: (1) show the given data visually, (2) the key idea or formula, (3) substitute the numbers, (4) compute step by step, (5) show the final answer $...$ highlighted with a cheerful success animation. Include the correct choice text and a short exam shortcut.
- Do not include any visible text that explains these instructions. No placeholder text like "lorem".

QUESTION
- ID: ${question.id}
- Topic: ${question.lessonTitle ?? question.topic ?? 'Quantitative'}
- Difficulty: ${question.difficulty ?? 'medium'}
- Prompt: ${question.promptText}
- Choices:
${choices}
- Correct answer: ${question.correctLabel}) ${correct?.text ?? ''}
${steps ? `- Reference solution steps:\n${steps}` : question.explanation ? `- Reference explanation: ${question.explanation}` : ''}
`;
}

/** Calls the AI (with key fallback) and returns cleaned, self-contained animation HTML. */
export async function generateAnimatedVisual(settings: AppSettings, question: Question): Promise<string> {
  const raw = await aiText(settings, buildVisualPrompt(question));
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
