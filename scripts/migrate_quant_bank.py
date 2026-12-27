#!/usr/bin/env python3
"""Migrate QuaVer to the clean 682-question acedit.me bank + progress dataset.

Inputs:
  /home/nothingos/Desktop/aceditme_quant_bank.json
  /home/nothingos/Desktop/acedit_progress.json

Outputs:
  src/data/quantBank.json          (7 modules: 5 topic MCQs, 6 Comparisons, 7 Mistakes & Hard)
  src/data/initialProgress.json    (remapped wrong/correct/unsolved IDs + counts)
  public/quant-images/<NEW_ID>.ext (verified non-zero local images)

Preserves:
  src/data/flashcards.json
"""
import json
import os
import re
import shutil
import urllib.parse
import urllib.request
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANK_SRC = '/home/nothingos/Desktop/aceditme_quant_bank.json'
PROG_SRC = '/home/nothingos/Desktop/acedit_progress.json'
IMG_DIR = os.path.join(ROOT, 'public/quant-images')
OUT_BANK = os.path.join(ROOT, 'src/data/quantBank.json')
OUT_PROG = os.path.join(ROOT, 'src/data/initialProgress.json')
OLD_BANK = os.path.join(ROOT, 'src/data/quantBank.json')
OLD_SCRAPE = os.path.join(ROOT, 'scripts/scrape/acedit_questions.json')

TOPIC_NORM = {
    'foundations': 'foundations',
    'algebra': 'algebra',
    'geometry': 'geometry',
    'data analysis': 'data_analysis',
    'data_analysis': 'data_analysis',
    'logic': 'logic',
    'logic & problem solving': 'logic',
}

TOPIC_CODE = {
    'foundations': 'FND',
    'algebra': 'ALG',
    'geometry': 'GEO',
    'data_analysis': 'DAT',
    'logic': 'LOG',
}

DIFF_CODE = {'easy': 'E', 'medium': 'M', 'hard': 'H'}

MODULES_META = [
    ('mod-q1', 1, 'Arithmetic & Foundations', 'foundations'),
    ('mod-q2', 2, 'Algebra', 'algebra'),
    ('mod-q3', 3, 'Geometry', 'geometry'),
    ('mod-q4', 4, 'Data Analysis', 'data_analysis'),
    ('mod-q5', 5, 'Logic & Problem Solving', 'logic'),
    ('mod-q6', 6, 'Comparisons', 'comparison'),
    ('mod-q7', 7, 'Mistakes & Hard Questions', 'mistakes_hard'),
]

LESSON_RULES = {
    'foundations': [
        ('operations', 'Order of Operations & Evaluation', r'evaluate|compute|simplif|order of operations|expression'),
        ('number-sense', 'Number Sense & Divisibility', r'prime|divisib|digit|remainder|factor|multiple|odd|even|consecutive|perfect square|gcd|lcm'),
        ('percent', 'Percentages', r'percent|%'),
        ('arithmetic', 'Arithmetic', r'.*'),
    ],
    'algebra': [
        ('logarithms', 'Logarithms', r'\blog\b|\bln\b|logarithm'),
        ('exponents', 'Exponents, Powers & Roots', r'exponent|\bpower\b|\broot\b|sqrt|radical|scientific notation|cube root|nth root'),
        ('functions', 'Functions & Sequences', r'function|f\(x\)|\bsequence\b|\bseries\b|progression|nth term|term of'),
        ('equations', 'Equations & Inequalities', r'solve|equation|inequal|system|simultaneous|value of x|find x\b|find the|which of the following|could be|given:|unknown|positive integers'),
        ('expressions', 'Expressions & Evaluation', r'calculate|simplif|expand|factor|combine|evaluate|algebraic|substitut'),
        ('word-problems', 'Algebra Word Problems', r'.*'),
    ],
    'geometry': [
        ('coordinate', 'Coordinate Geometry', r'coordinate|slope|midpoint|distance between.*point|axis'),
        ('angles', 'Angles & Triangles', r'angle|degrees|inscribed|circumscribed|similar triangle|congruent|supplement|complement'),
        ('circles', 'Circles', r'circle|radius|diameter|circumference|\barc|sector|chord'),
        ('area-volume', 'Area, Perimeter & Volume', r'area|perimeter|volume|surface|shaded|base.*height'),
        ('shapes', 'Polygons & 3D Shapes', r'polygon|quadrilateral|parallelogram|rhombus|trapezoid|cube|sphere|cylinder|cone|prism|pyramid|pentagon|hexagon|octagon|rectangle|square'),
        ('geometry-general', 'Geometry General', r'.*'),
    ],
    'data_analysis': [
        ('charts', 'Charts & Graphs', r'chart|graph|bar\b|pie\b|histogram|line graph|scatter|axis|plot|diagram|image|figure'),
        ('probability', 'Probability & Counting', r'probability|chance|coin|die\b|card|combin|permutation|arrange|at random|select.*ball|marble'),
        ('statistics', 'Statistics & Averages', r'average|mean|median|mode|range|deviation|percentile|quartile|zakat|distribution'),
        ('percent-data', 'Percentages & Ratios', r'percent|%|ratio|proportion|share|part of'),
        ('data-calc', 'Data Calculation', r'.*'),
    ],
    'logic': [
        ('sequences', 'Number & Shape Sequences', r'sequence|pattern|next term|missing number|complete the|series|row\b|figure.*pattern'),
        ('rates-work', 'Rates, Speed & Work', r'speed|km/h|km per|distance|journey|travel|work|rate|factory|production|paint|pipe|faster|slower|hour.*finish|days.*finish'),
        ('money', 'Money & Transactions', r'riyal|\bsr\b|halala|coin|note|cost|price|buy|sell|pay|discount|telegram|invoice|salary'),
        ('ages', 'Ages & Time', r'\bage\b|years old|father|son\b|daughter|child|birthday|years later|ago\b'),
        ('averages', 'Averages & Mixtures', r'average|mean|mixture|alloy|concentration'),
        ('divisibility', 'Divisibility & Digits', r'divisible|digit|remainder|divided by|multiple of|factor of|perfect'),
        ('counting', 'Counting & Combinatorics', r'how many|number of ways|arrange|combination|different.*ways|contain.*digit|integers|numbers from'),
        ('word-problems', 'Word Problems', r'.*'),
    ],
}


def norm_ws(s: str) -> str:
    return re.sub(r'\s+', ' ', (s or '').strip().lower())


def norm_topic(raw: str) -> str:
    return TOPIC_NORM.get((raw or '').strip().lower(), 'logic')


def norm_diff(raw: str) -> str:
    d = (raw or 'medium').strip().lower()
    return d if d in ('easy', 'medium', 'hard') else 'medium'


def detect_comparison(q: dict) -> bool:
    c1 = (q.get('comparison_value_1') or '').strip()
    c2 = (q.get('comparison_value_2') or '').strip()
    if c1 or c2:
        return True
    t = (q.get('question_text') or '').lower()
    opts_txt = ' '.join((o.get('text') or '').lower() for o in (q.get('options') or []))
    return (
        'compare' in t
        or 'quantity a' in t
        or 'quantity b' in t
        or 'column a' in t
        or 'column b' in t
        or 'which is greater' in t
        or 'two quantities are equal' in opts_txt
        or 'quantity a is greater' in opts_txt
    )


def strip_wrapping_dollars(s: str) -> str:
    s = s.strip()
    if s.startswith('$$') and s.endswith('$$') and len(s) > 4:
        s = s[2:-2].strip()
    elif s.startswith('$') and s.endswith('$') and len(s) > 2:
        s = s[1:-1].strip()
    # Clean dangling \text{ ... } fragments
    if s.endswith('}') and '\\text{' not in s:
        s = s[:-1].strip()
    return s.strip()


def balance_and_clean_latex(s: str) -> str:
    """Strip orphaned leading/trailing braces and $$ delimiters from split \\text{...} blocks."""
    s = (s or '').strip()
    s = re.sub(r'^\s*\$\$\s*', '', s)
    s = re.sub(r'\s*\$\$\s*$', '', s)
    s = s.strip()
    while s.startswith('}'):
        s = s[1:].strip()
    s = re.sub(r'\s*\$\$\s*$', '', s).strip()
    opens = s.count('{')
    closes = s.count('}')
    while closes > opens and s.endswith('}'):
        s = s[:-1].strip()
        closes -= 1
    if opens > closes:
        s = s + ('}' * (opens - closes))
    s = re.sub(r'^\s*\$\$\s*', '', s)
    s = re.sub(r'\s*\$\$\s*$', '', s)
    return s.strip()


def clean_display_math(s: str) -> str:
    """Wrap raw LaTeX expressions safely in $$...$$ if needed for MathText."""
    s = balance_and_clean_latex(s)
    if not s:
        return ''
    if '$' in s:
        return s
    if not re.search(r'[\\^_=<>+*/]', s):
        return s
    return f'$${s}$$'


def parse_comparison(q: dict) -> tuple[str, str, str]:
    """Return (stem, val1, val2) for comparison questions."""
    c1 = (q.get('comparison_value_1') or '').strip()
    c2 = (q.get('comparison_value_2') or '').strip()
    text = (q.get('question_text') or '').strip()
    if c1 or c2:
        return text, c1, c2

    # Pattern 1: Quantity/Value/Column A: ... Quantity/Value/Column B: ...
    m = re.search(
        r'(.*?)(?:\\text\{\s*)?(?:Quantity|Value|Column)\s*[A1]\s*[:.]\s*\}?\s*(.*?)\s*(?:\$\$\s*)?(?:\\text\{\s*)?(?:Quantity|Value|Column)\s*[B2]\s*[:.]\s*\}?\s*(.*)',
        text, re.I | re.S,
    )
    if m:
        stem = re.sub(r'(?:\$\$|\\text\{)\s*$', '', m.group(1).strip()).strip()
        stem = re.sub(r'\$\$\s*\$\$', '', stem).strip()
        v1 = clean_display_math(m.group(2))
        v2 = clean_display_math(m.group(3))
        if v1 and v2:
            return stem, v1, v2

    # Pattern 2: Inline "A: ... B: ..."
    m = re.search(
        r'(.*?)(?:\\text\{\s*)?\b(?:Quantity\s*)?A\s*[:.]\s*\}?\s*(.*?)\s*(?:\$\$\s*)?(?:\\text\{\s*)?\b(?:Quantity\s*)?B\s*[:.]\s*\}?\s*(.*)',
        text, re.I | re.S,
    )
    if m and m.group(2).strip() and m.group(3).strip():
        stem = re.sub(r'(?:\$\$|\\text\{)\s*$', '', m.group(1).strip()).strip()
        stem = re.sub(r'\$\$\s*\$\$', '', stem).strip()
        v1 = clean_display_math(m.group(2))
        v2 = clean_display_math(m.group(3))
        if v1 and v2:
            return stem, v1, v2

    # Pattern 3: A=... \qquad \text{or} \qquad B=...
    m = re.search(
        r'(.*?)\$\$\s*A\s*=\s*(.*?)\s*\\qquad\s*\\text\{or\}\s*\\qquad\s*B\s*=\s*(.*?)\s*\$\$',
        text, re.I | re.S,
    )
    if m:
        return m.group(1).strip(), clean_display_math(m.group(2)), clean_display_math(m.group(3))

    # Pattern 4: "Compare <X> and <Y>."
    m = re.search(r'Compare\s+(.+?)\s+(?:and|with)\s+(.+?)\.?(\s*\$\$\s*)?$', text, re.I | re.S)
    if m:
        v1 = clean_display_math(re.sub(r'\\text\{', '', m.group(1)).replace('}', '').strip())
        v2 = clean_display_math(re.sub(r'\\text\{', '', m.group(2)).replace('}', '').strip())
        return 'Compare the two quantities:', v1, v2

    return text, 'Quantity A (see prompt)', 'Quantity B (see prompt)'


def classify_lesson(topic: str, text: str, is_comp: bool) -> tuple[str, str]:
    if is_comp:
        return 'comparisons', 'Quantitative Comparisons'
    t = (text or '').lower()
    for lid, title, pat in LESSON_RULES.get(topic, []):
        if re.search(pat, t, re.I):
            return lid, title
    rules = LESSON_RULES.get(topic, [('general', 'General', r'.*')])
    return rules[-1][0], rules[-1][1]


def split_steps(expl: str) -> list[str]:
    if not expl:
        return []
    return [p.strip() for p in re.split(r'\n\s*\n', expl.strip()) if p.strip()][:30]


def ensure_image(old_id: str, new_id: str, url: str, existing_by_old: dict[str, str]) -> str | None:
    os.makedirs(IMG_DIR, exist_ok=True)
    ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
    if ext not in ('.png', '.svg', '.jpg', '.jpeg', '.webp'):
        ext = '.png'
    dest = os.path.join(IMG_DIR, f'{new_id}{ext}')
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return f'/quant-images/{new_id}{ext}'
    # Reuse already-downloaded image from old_id if present and non-zero
    cached = existing_by_old.get(old_id)
    if cached and os.path.exists(cached) and os.path.getsize(cached) > 0:
        shutil.copy2(cached, dest)
        return f'/quant-images/{new_id}{ext}'
    # Otherwise download fresh
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        data = urllib.request.urlopen(req, timeout=30).read()
        if len(data) == 0:
            raise ValueError('0-byte response')
        with open(dest, 'wb') as f:
            f.write(data)
        return f'/quant-images/{new_id}{ext}'
    except Exception as e:
        print(f'  WARNING: image download failed for {new_id} ({old_id}): {e}')
        return None


def main():
    raw_qs = json.load(open(BANK_SRC))
    prog = json.load(open(PROG_SRC))
    print(f'Loaded {len(raw_qs)} raw questions from {BANK_SRC}')
    print(f'Loaded progress: {prog["solved_count"]} solved ({prog["correct_count"]} correct, {prog["wrong_count"]} wrong)')

    wrong_set = set(prog.get('wrong_ids', []))
    correct_set = set(prog.get('correct_ids', []))
    unsolved_set = set(prog.get('unsolved_ids', []))

    # Deduplicate by (normalized_prompt, normalized_options, normalized_image_url)
    seen_keys = set()
    unique_qs = []
    dup_count = 0
    for q in raw_qs:
        opts_key = tuple(norm_ws(o.get('text', '')) for o in (q.get('options') or []))
        key = (norm_ws(q.get('question_text', '')), opts_key, norm_ws(q.get('image_url', '')))
        if key in seen_keys:
            dup_count += 1
            continue
        seen_keys.add(key)
        unique_qs.append(q)
    print(f'After dedup: {len(unique_qs)} unique questions ({dup_count} duplicates removed)')

    # Index any existing cached images by old hex id before renaming
    existing_by_old = {}
    if os.path.isdir(IMG_DIR):
        for fname in os.listdir(IMG_DIR):
            base, _ = os.path.splitext(fname)
            full = os.path.join(IMG_DIR, fname)
            if os.path.isfile(full) and os.path.getsize(full) > 0:
                existing_by_old[base] = full

    # Assign descriptive uppercase IDs: <TOPIC>-<TYPE>-<DIFF>-<NNN>
    id_counters = Counter()
    old_to_new = {}
    processed = []
    downloaded_files = set()
    img_ok = 0
    img_fail = 0

    for q in unique_qs:
        old_id = q['id']
        topic = norm_topic(q.get('topic', ''))
        diff = norm_diff(q.get('difficulty', ''))
        text = (q.get('question_text') or '').strip()
        is_comp = detect_comparison(q)
        has_table = '\\begin{array}' in text

        problem_types = []
        if is_comp:
            problem_types.append('comparison')
            type_code = 'CMP'
        else:
            problem_types.append('multiple_choice')
            type_code = 'TBL' if has_table else 'MCQ'
        if has_table:
            problem_types.append('graph_table')

        prefix = f'{TOPIC_CODE[topic]}-{type_code}-{DIFF_CODE[diff]}'
        id_counters[prefix] += 1
        new_id = f'{prefix}-{id_counters[prefix]:03d}'
        old_to_new[old_id] = new_id

        # Status from acedit_progress.json
        if old_id in wrong_set:
            init_status = 'wrong'
        elif old_id in correct_set:
            init_status = 'correct'
        else:
            init_status = 'unsolved'

        # Download/verify image if present
        img_url = (q.get('image_url') or '').strip()
        local_img = None
        if img_url:
            local_img = ensure_image(old_id, new_id, img_url, existing_by_old)
            if local_img:
                downloaded_files.add(os.path.basename(local_img))
                img_ok += 1
            else:
                img_fail += 1

        # Normalize choices & correct answer to lowercase a/b/c/d
        raw_opts = q.get('options') or []
        choices = []
        for idx, o in enumerate(raw_opts):
            oid = (o.get('id') or chr(ord('a') + idx)).strip().lower()[:1]
            if oid not in 'abcd':
                oid = chr(ord('a') + idx)
            choices.append({
                'label': oid,
                'text': (o.get('text') or '').strip(),
            })
        correct_raw = (q.get('correct_answer') or 'a').strip().lower()[:1]
        correct_label = correct_raw if correct_raw in 'abcd' else 'a'

        # Comparison table extraction
        comp_stem = None
        comp_v1 = None
        comp_v2 = None
        if is_comp:
            comp_stem, comp_v1, comp_v2 = parse_comparison(q)

        lesson_id, lesson_title = classify_lesson(topic, text, is_comp)
        expl = (q.get('explanation') or '').strip()

        # Primary module assignment (Comparisons moved out of 1-5 into mod-q6)
        if is_comp:
            mod_id, mod_num, mod_title = 'mod-q6', 6, 'Comparisons'
        else:
            mod_map = {
                'foundations': ('mod-q1', 1, 'Arithmetic & Foundations'),
                'algebra': ('mod-q2', 2, 'Algebra'),
                'geometry': ('mod-q3', 3, 'Geometry'),
                'data_analysis': ('mod-q4', 4, 'Data Analysis'),
                'logic': ('mod-q5', 5, 'Logic & Problem Solving'),
            }
            mod_id, mod_num, mod_title = mod_map[topic]

        processed.append({
            'id': new_id,
            'number': 0,  # assigned per module
            'moduleId': mod_id,
            'moduleNumber': mod_num,
            'moduleTitle': mod_title,
            'type': 'comparison' if is_comp else 'mcq',
            'problemTypes': problem_types,
            'passageId': None,
            'promptText': text,
            'promptHtml': '',
            'comparisonStem': comp_stem,
            'comparisonValue1': comp_v1,
            'comparisonValue2': comp_v2,
            'choices': choices,
            'correctLabel': correct_label,
            'answerSource': 'review-box',
            'note': '',
            'explanation': expl,
            'explanationSteps': split_steps(expl),
            'imageUrl': local_img,
            'topic': topic,
            'lesson': lesson_id,
            'lessonTitle': lesson_title,
            'difficulty': diff,
            'timeLimitSeconds': int(q.get('time_limit_seconds') or 90),
            'initialStatus': init_status,
        })

    # Clean old image files not referenced by any new question
    removed_imgs = 0
    if os.path.isdir(IMG_DIR):
        for fname in os.listdir(IMG_DIR):
            if fname not in downloaded_files:
                os.remove(os.path.join(IMG_DIR, fname))
                removed_imgs += 1

    # Verify every image in downloaded_files is non-zero bytes
    zero_imgs = [f for f in downloaded_files if os.path.getsize(os.path.join(IMG_DIR, f)) == 0]
    print(f'Images: {img_ok} verified non-zero, {img_fail} failed, {removed_imgs} old files cleaned, {len(zero_imgs)} zero-byte')

    # Build 7 modules
    modules = []
    for mod_id, num, title, key in MODULES_META:
        if key == 'comparison':
            mq = [q for q in processed if q['type'] == 'comparison']
        elif key == 'mistakes_hard':
            mq = [q for q in processed if q['initialStatus'] == 'wrong' or q['difficulty'] == 'hard']
        else:
            mq = [q for q in processed if q['type'] != 'comparison' and q['topic'] == key]

        # Assign per-module numbers; for mod-q7 keep copies with canonical id
        mod_questions = []
        lesson_counts = Counter()
        for i, q in enumerate(mq, 1):
            qc = dict(q)
            qc['number'] = i
            lesson_counts[q['lesson']] += 1
            mod_questions.append(qc)

        lessons = [
            {'id': lid, 'title': lt, 'count': cnt}
            for lid, cnt in lesson_counts.most_common()
            for lt in [next((q['lessonTitle'] for q in mq if q['lesson'] == lid), lid)]
        ]
        modules.append({
            'id': mod_id,
            'number': num,
            'title': title,
            'nickname': None,
            'memoryStory': None,
            'score': None,
            'flaggedCount': 0,
            'passages': [],
            'questions': mod_questions,
            'takeaways': [],
            'lessons': lessons,
        })
        print(f'  Module {num} ({title}): {len(mod_questions)} questions')

    bank = {
        'modules': modules,
        'source': 'acedit.me quantitative bank (682 questions, migrated)',
        'totalUnique': len(processed),
    }
    with open(OUT_BANK, 'w', encoding='utf-8') as f:
        json.dump(bank, f, ensure_ascii=False)

    # Remapped initial progress JSON
    new_wrong = [old_to_new[i] for i in prog.get('wrong_ids', []) if i in old_to_new]
    new_correct = [old_to_new[i] for i in prog.get('correct_ids', []) if i in old_to_new]
    new_unsolved = [old_to_new[i] for i in prog.get('unsolved_ids', []) if i in old_to_new]
    prog_out = {
        'totalQuestions': len(processed),
        'solvedCount': len(new_wrong) + len(new_correct),
        'correctCount': len(new_correct),
        'wrongCount': len(new_wrong),
        'unsolvedCount': len(new_unsolved),
        'wrongIds': new_wrong,
        'correctIds': new_correct,
        'unsolvedIds': new_unsolved,
    }
    with open(OUT_PROG, 'w', encoding='utf-8') as f:
        json.dump(prog_out, f, ensure_ascii=False, indent=2)

    # Remove legacy raw scrape file if present
    if os.path.exists(OLD_SCRAPE):
        os.remove(OLD_SCRAPE)
        print(f'Removed legacy scrape file: {OLD_SCRAPE}')

    # Verify stats
    print('\n=== Summary ===')
    print(f'Total unique questions: {len(processed)}')
    print('By topic:', Counter(q['topic'] for q in processed))
    print('By difficulty:', Counter(q['difficulty'] for q in processed))
    print('By type:', Counter(q['type'] for q in processed))
    print('With graph_table:', sum(1 for q in processed if 'graph_table' in q['problemTypes']))
    print('By initialStatus:', Counter(q['initialStatus'] for q in processed))
    print('By correctLabel:', Counter(q['correctLabel'] for q in processed))
    print('Sample IDs:', [q['id'] for q in processed[:6]])
    print(f'Wrote {OUT_BANK} ({os.path.getsize(OUT_BANK)//1024} KB)')
    print(f'Wrote {OUT_PROG}')


if __name__ == '__main__':
    main()
