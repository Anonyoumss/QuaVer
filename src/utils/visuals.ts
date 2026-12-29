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

/** Builds the sandboxed iframe document for a stored animation (injects KaTeX + base styles). */
export function buildVisualDoc(rawHtml: string): string {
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

  return `You are a world-class math explainer and motion designer. Build ONE self-contained, interactive, animated HTML page that visually teaches this exact GAT Quantitative problem. Think of a vivid educational animation (like a 3Blue1Brown short made with CSS/SVG), not a static diagram.

HARD RULES
- Output ONLY the HTML. A full document starting with <!doctype html> is preferred (a snippet starting with <div> or <svg> also works). No markdown fences, no commentary.
- No external resources: no CDN, no images, no fonts, no iframes. Use inline CSS, vanilla JS and inline SVG only.
- Math: write every formula in LaTeX wrapped in $...$ or $$...$$. KaTeX renders them automatically. Write single backslashes (\\frac, not \\\\frac) and do NOT escape the dollar signs. Never put plain words inside $...$.
- Must feel alive: the animation starts automatically on load; include clearly styled, clickable controls: Play/Pause, Replay, and a step control (Back / Next or clickable numbered step dots). Also make key objects clickable/hoverable (for example flip a card, nudge a car, click a coin) with visual feedback. No alert() and no top-level navigation.
- Visual design: rich, saturated colour palette (violet #7c3aed, indigo #4f46e5, cyan #06b6d4, amber #f59e0b, emerald #10b981, rose #f43f5e), gradients, glow, soft shadows, rounded cards, bold typography, good contrast. The stage should fill the viewport (min-height:100vh, responsive) and look great both in a small 16:9 frame and fullscreen. Never a plain white page, never grey wireframes, never unstyled buttons.
- Make it concrete: draw the actual objects from the question with SVG/CSS and animate them. Examples of the expected style: cards flipping and being drawn from a deck with probability shown; cars driving along a road with speed/distance labels; coins stacking into piles; bars growing to compare quantities; geometric shapes rotating/being cut. Use the real numbers from the question on screen.
- Walk through the solution in 4-6 synced scenes: (1) show the given data visually, (2) the key idea or formula, (3) substitute the numbers, (4) compute step by step, (5) show the final answer $...$ highlighted with a cheerful success animation. Scene captions and formulas change together with the animation. Include at least one worked numeric example if it helps understanding.
- Keep it under 500 lines. Make sure all text and equations fit without overlapping at 700px width and 420px height, and scale up nicely in fullscreen.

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
