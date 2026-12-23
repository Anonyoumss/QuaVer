#!/usr/bin/env python3
"""Build QuaVer's quantitative question bank + flashcards from scraped acedit.me data.

Inputs:
  scripts/scrape/acedit_questions.json   (raw API dump, category==quantitative used)
  ~/Desktop/GAT_Resources/English/Anki Quant/*.csv  (laws / drills / traps)

Outputs:
  src/data/quantBank.json     - GatBank-compatible modules (chapters) with questions
  src/data/flashcards.json    - formula-selection flashcards with worked examples
  public/quant-images/*       - downloaded question diagrams
"""
import csv, json, os, re, sys, urllib.request, urllib.parse
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRAPE = os.path.join(ROOT, 'scripts/scrape/acedit_questions.json')
CSV_DIR = os.path.expanduser('~/Desktop/GAT_Resources/English/Anki Quant')
IMG_DIR = os.path.join(ROOT, 'public/quant-images')
OUT_BANK = os.path.join(ROOT, 'src/data/quantBank.json')
OUT_CARDS = os.path.join(ROOT, 'src/data/flashcards.json')

TOPIC_TO_CHAPTER = {
    'foundations': 'arithmetic',
    'algebra': 'algebra', 'Algebra': 'algebra',
    'geometry': 'geometry', 'Geometry': 'geometry',
    'data_analysis': 'data', 'Data Analysis': 'data',
    'logic': 'logic', 'Logic & Problem Solving': 'logic',
}

CHAPTERS = [
    ('arithmetic', 1, 'Arithmetic & Number Sense'),
    ('algebra', 2, 'Algebra'),
    ('geometry', 3, 'Geometry'),
    ('data', 4, 'Data Analysis'),
    ('logic', 5, 'Logic & Problem Solving'),
]

# Ordered (chapter, [(lesson_id, lesson_title, regex)]) — first match wins.
LESSON_RULES = {
    'arithmetic': [
        ('operations', 'Order of Operations & Evaluation', r'evaluate|compute|simplif|order of operations|expression'),
        ('number-sense', 'Number Sense & Divisibility', r'prime|divisib|digit|remainder|factor|multiple|odd|even|consecutive|perfect square|gcd|lcm'),
        ('percent', 'Percentages', r'percent|%'),
        ('arithmetic', 'Arithmetic', r'.*'),
    ],
    'algebra': [
        ('comparisons', 'Quantitative Comparisons', r'quantity\s+[ab]\b|column\s+[ab]\b|which is greater|compare\b|greater:'),
        ('logarithms', 'Logarithms', r'\blog\b|\bln\b|logarithm'),
        ('exponents', 'Exponents, Powers & Roots', r'exponent|\bpower\b|\broot\b|sqrt|radical|scientific notation|cube root|nth root'),
        ('functions', 'Functions & Sequences', r'function|f\(x\)|\bsequence\b|\bseries\b|progression|nth term|term of'),
        ('equations', 'Equations & Inequalities', r'solve|equation|inequal|system|simultaneous|value of x|find x\b|find the|which of the following|could be|given:|unknown|positive integers'),
        ('expressions', 'Expressions & Evaluation', r'calculate|simplif|expand|factor|combine|evaluate|algebraic|substitut'),
        ('word-problems', 'Algebra Word Problems', r'.*'),
    ],
    'geometry': [
        ('comparisons', 'Quantitative Comparisons', r'quantity\s+[ab]\b|column\s+[ab]\b|which is greater|compare\b|greater:'),
        ('coordinate', 'Coordinate Geometry', r'coordinate|slope|midpoint|distance between.*point|axis'),
        ('angles', 'Angles & Triangles', r'angle|degrees|inscribed|circumscribed|similar triangle|congruent|supplement|complement'),
        ('circles', 'Circles', r'circle|radius|diameter|circumference|\barc|sector|chord'),
        ('area-volume', 'Area, Perimeter & Volume', r'area|perimeter|volume|surface|shaded|base.*height'),
        ('shapes', 'Polygons & 3D Shapes', r'polygon|quadrilateral|parallelogram|rhombus|trapezoid|cube|sphere|cylinder|cone|prism|pyramid|pentagon|hexagon|octagon|rectangle|square'),
        ('geometry-general', 'Geometry General', r'.*'),
    ],
    'data': [
        ('comparisons', 'Quantitative Comparisons', r'quantity\s+[ab]\b|column\s+[ab]\b|which is greater|compare\b|greater:'),
        ('charts', 'Charts & Graphs', r'chart|graph|bar\b|pie\b|histogram|line graph|scatter|axis|plot|diagram|image|figure'),
        ('probability', 'Probability & Counting', r'probability|chance|coin|die\b|card|combin|permutation|arrange|at random|select.*ball|marble'),
        ('statistics', 'Statistics & Averages', r'average|mean|median|mode|range|deviation|percentile|quartile|zakat|distribution'),
        ('percent-data', 'Percentages & Ratios', r'percent|%|ratio|proportion|share|part of'),
        ('data-calc', 'Data Calculation', r'.*'),
    ],
    'logic': [
        ('comparisons', 'Quantitative Comparisons', r'quantity\s+[ab]\b|column\s+[ab]\b|which is greater|compare\b|greater:|less:'),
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

def norm_latex(t):
    return t or ''

def classify_lesson(chapter, text):
    t = text.lower()
    for lid, title, pat in LESSON_RULES.get(chapter, []):
        if re.search(pat, t, re.I):
            return lid, title
    rules = LESSON_RULES.get(chapter, [('general', 'General', r'.*')])
    return rules[-1][0], rules[-1][1]

def is_comparison(q):
    txt = ((q.get('question_text') or '') + ' ' + (q.get('explanation') or '')).lower()
    txt = txt.replace('\\text', '').replace('{', ' ').replace('}', ' ')
    return bool(re.search(r'quantity\s*a|column\s*a|which is greater|\\bcompare\\b|greater\?|less\?|a\s*:\s*.*b\s*:', txt)) or \
           bool(q.get('comparison_value_1') or q.get('comparison_value_2'))

def download_image(qid, url):
    os.makedirs(IMG_DIR, exist_ok=True)
    ext = os.path.splitext(urllib.parse.urlparse(url).path)[1] or '.png'
    dest = os.path.join(IMG_DIR, f'{qid}{ext}')
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return f'/quant-images/{qid}{ext}'
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        data = urllib.request.urlopen(req, timeout=30).read()
        if len(data) < 100:
            return None
        open(dest, 'wb').write(data)
        return f'/quant-images/{qid}{ext}'
    except Exception as e:
        print('  image fail', qid, e)
        return None

def split_steps(expl):
    """Split a LaTeX explanation into display steps for the step player."""
    if not expl:
        return []
    # Normalize: split on blank lines / display-math blocks boundaries.
    parts = re.split(r'\n\s*\n', expl.strip())
    steps = []
    for p in parts:
        p = p.strip()
        if p:
            steps.append(p)
    return steps[:30]

def main():
    raw = json.load(open(SCRAPE))
    qs = [q for q in raw if q.get('category') == 'quantitative' and q.get('status') == 'approved']
    print('quant questions:', len(qs))

    # Download images
    for q in qs:
        if q.get('image_url'):
            local = download_image(q['id'], q['image_url'])
            q['_image'] = local

    modules = []
    for cid, num, title in CHAPTERS:
        cq = [q for q in qs if TOPIC_TO_CHAPTER.get(q.get('topic')) == cid]
        questions = []
        lesson_counts = Counter()
        for i, q in enumerate(cq, 1):
            text = norm_latex(q.get('question_text'))
            lesson_id, lesson_title = classify_lesson(cid, text)
            lesson_counts[lesson_id] += 1
            comp = is_comparison(q) or lesson_id == 'comparisons'
            opts = [{'label': o['id'].upper()[:1], 'text': norm_latex(o.get('text'))} for o in q.get('options', [])]
            # dedupe/sort labels A-D in option order
            for idx, o in enumerate(opts):
                o['label'] = chr(ord('A') + idx)
            correct = (q.get('correct_answer') or '').strip().upper()
            correct_label = correct if correct in 'ABCD' else 'A'
            explanation = norm_latex(q.get('explanation'))
            questions.append({
                'id': f'qnt-{q["id"]}',
                'number': i,
                'moduleId': f'mod-q{num}',
                'moduleNumber': num,
                'moduleTitle': title,
                'type': 'comparison' if comp else 'mcq',
                'passageId': None,
                'promptText': text,
                'promptHtml': '',
                'choices': opts,
                'correctLabel': correct_label,
                'answerSource': 'review-box',
                'note': '',
                'explanation': explanation,
                'explanationSteps': split_steps(explanation),
                'imageUrl': q.get('_image'),
                'topic': cid,
                'lesson': lesson_id,
                'lessonTitle': lesson_title,
                'difficulty': (q.get('difficulty') or 'medium').lower(),
                'timeLimitSeconds': int(q.get('time_limit_seconds') or 90),
            })
        lessons = [{'id': lid, 'title': lt, 'count': lesson_counts[lid]}
                   for lid, lt, _ in LESSON_RULES.get(cid, []) if lesson_counts.get(lid)]
        modules.append({
            'id': f'mod-q{num}', 'number': num, 'title': title,
            'nickname': None, 'memoryStory': None, 'score': None,
            'flaggedCount': 0, 'passages': [], 'questions': questions,
            'takeaways': [], 'lessons': lessons,
        })
        print(f'  {title}: {len(questions)} questions, lessons:', {l["id"]: l["count"] for l in lessons})

    bank = {'modules': modules, 'source': 'acedit.me quantitative bank (682 questions)'}
    json.dump(bank, open(OUT_BANK, 'w'), ensure_ascii=False)
    print('wrote', OUT_BANK, os.path.getsize(OUT_BANK)//1024, 'KB')

    # ---- Flashcards from Al-Muaser laws + speed tricks + traps/master MCQs ----
    cards = []
    def law_chapter(tags):
        t = ' '.join(tags)
        if 'Ch0' in t or 'Number_Skills' in t: return 'Arithmetic & Number Sense'
        if 'Ch1' in t or 'Decimals' in t: return 'Arithmetic & Number Sense'
        if 'Ch2' in t or 'Ratios' in t: return 'Algebra'
        if 'Ch3' in t or 'Geometry' in t: return 'Geometry'
        if 'Speed_Tricks' in t or 'Divis' in t or 'Vocab' in t or 'Traps' in t: return 'Speed Tricks & Traps'
        return 'Core Formulas'

    def card_topic(tagstr):
        t = ' ' + tagstr + ' '
        if 'Speed_Tricks' in t: return 'Speed Tricks'
        if 'Trap' in t: return 'Traps & Checklists'
        if 'Worked_Examples' in t and 'AlMuaser' in t: return 'Worked Examples'
        if 'Vocab' in t: return 'Vocabulary'
        if 'Divisibility_and_Primes' in t: return 'Divisibility & Primes'
        if 'Geometry_Formulas' in t: return 'Geometry Formulas'
        if 'Algebra_Shortcuts' in t: return 'Algebra Shortcuts'
        if 'Ch0' in t: return 'Number Skills'
        if 'Ch1' in t: return 'Decimals, Fractions & Powers'
        if 'Ch2' in t: return 'Ratios, Percents & Means'
        if 'Ch3' in t: return 'Geometry'
        if 'Laws_and_Formulas' in t: return 'Laws & Formulas'
        return 'General'
    for fname in ['almuaser_11_laws_anki.csv', 'almuaser_examples_and_speed_tricks.csv',
                  'gat_quant_traps_anki.csv', 'gat_quant_master.csv']:
        path = os.path.join(CSV_DIR, fname)
        if not os.path.exists(path):
            path = os.path.expanduser('~/Desktop/GAT_Resources/English/' + fname)
        if not os.path.exists(path):
            continue
        for r in csv.DictReader(open(path)):
            tags = (r.get('Tags') or '').split()
            ans = (r.get('AnswerLetter') or '').strip().upper()
            opts = [r.get(f'Opt{c}') for c in 'ABCD']
            if not all(opts):
                continue
            ans_idx = 'ABCD'.find(ans)
            correct_text = r.get('AnswerText') or (opts[ans_idx] if ans_idx >= 0 else '')
            # Split "formula — Example: ..." into formula + example
            m = re.split(r'\s*[—–-]\s*Example:', correct_text, maxsplit=1)
            formula = m[0].strip()
            example = m[1].strip() if len(m) > 1 else ''
            # Clean the question prompt (strip "Al-Muaser Law:" prefix for display title)
            qtext = r.get('Question') or ''
            title = re.sub(r'^(Al-Muaser Law|Math Vocab|Speed Trick|Trap|Check):\s*', '', qtext).strip()
            cards.append({
                'id': r['ID'],
                'chapter': law_chapter(tags),
                'topic': card_topic(r.get('Tags') or ''),
                'title': title,
                'prompt': qtext,
                'formula': formula,
                'example': example,
                'choices': [o.strip() for o in opts],
                'correctIndex': ans_idx if ans_idx >= 0 else 0,
                'explanation': correct_text,
            })
    json.dump({'cards': cards}, open(OUT_CARDS, 'w'), ensure_ascii=False, indent=1)
    print('wrote', OUT_CARDS, len(cards), 'cards')

if __name__ == '__main__':
    main()
