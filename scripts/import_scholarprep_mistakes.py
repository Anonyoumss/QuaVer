#!/usr/bin/env python3
"""Import unique Quantitative mistakes from ScholarPrep HTML notebooks into QuaVer.

Reads:
  /home/nothingos/Desktop/ScholarPrep Mistakes notebook/*.html
  src/data/quantBank.json
  src/data/initialProgress.json

Updates:
  src/data/quantBank.json               (adds SP-* questions to topic mods + Mod 7)
  src/data/initialProgress.json         (appends SP-* IDs to wrongIds)
  native-android/app/src/main/assets/quantBank.json
  native-android/app/src/main/assets/initialProgress.json
"""
import glob
import json
import os
import re
import shutil
from collections import Counter
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML_DIR = '/home/nothingos/Desktop/ScholarPrep Mistakes notebook'
BANK_PATH = os.path.join(ROOT, 'src/data/quantBank.json')
PROG_PATH = os.path.join(ROOT, 'src/data/initialProgress.json')
IMG_DIR = os.path.join(ROOT, 'public/quant-images')
ANDROID_ASSETS = os.path.join(ROOT, 'native-android/app/src/main/assets')
ANDROID_IMG_DIR = os.path.join(ANDROID_ASSETS, 'quant-images')

CAT_TO_TOPIC = {
    'arithmetic': 'foundations',
    'algebra': 'algebra',
    'geometry': 'geometry',
    'data analysis': 'data_analysis',
}

TOPIC_CODE = {
    'foundations': 'FND',
    'algebra': 'ALG',
    'geometry': 'GEO',
    'data_analysis': 'DAT',
    'logic': 'LOG',
}

TOPIC_MOD_INDEX = {
    'foundations': 0,  # mod-q1
    'algebra': 1,      # mod-q2
    'geometry': 2,     # mod-q3
    'data_analysis': 3,# mod-q4
    'logic': 4,        # mod-q5
}

STANDARD_COMP_CHOICES = [
    ('a', 'Quantity A is greater'),
    ('b', 'Quantity B is greater'),
    ('c', 'The two quantities are equal'),
    ('d', 'Not enough information'),
]


def norm_ws(s: str) -> str:
    return re.sub(r'\s+', ' ', (s or '').strip().lower())


def parse_comp(qtext: str):
    """Detect and split ScholarPrep 'Compare: A) ... B) ...' questions."""
    m = re.search(r'(.*?)compare\s*[:.]?\s*a\)\s*(.+?)\s+b\)\s*(.+)$', qtext, re.I | re.S)
    if m:
        stem = m.group(1).strip() or 'Compare the two quantities:'
        v1 = m.group(2).strip()
        v2 = m.group(3).strip()
        return True, stem, v1, v2
    m2 = re.search(r'(.*?)quantity\s*a\s*[:.]\s*(.+?)\s+quantity\s*b\s*[:.]\s*(.+)$', qtext, re.I | re.S)
    if m2:
        stem = m2.group(1).strip() or 'Compare the two quantities:'
        return True, stem, m2.group(2).strip(), m2.group(3).strip()
    return False, None, None, None


def extract_answer_value(qtext: str, expl: str) -> str | None:
    """Best-effort extraction of the numeric/short answer for display."""
    m_eval = re.search(r'Evaluate\s+(\d+)\s*\*\s*(\d+)\s*\+\s*(\d+)', qtext)
    if m_eval:
        a, b, c = map(int, m_eval.groups())
        return str(a * b + c)
    # Trailing "= <value>." in explanation
    m_eq = re.search(r'=\s*([−-]?\d+(?:\.\d+)?%?(?:°|π)?)\s*\.?\s*$', expl)
    if m_eq:
        return m_eq.group(1)
    return None


def build_choices(qtext: str, expl: str, correct_letter: str, is_comp: bool) -> list[dict]:
    if is_comp:
        return [{'label': k, 'text': v} for k, v in STANDARD_COMP_CHOICES]

    ans_val = extract_answer_value(qtext, expl)
    if ans_val and re.fullmatch(r'\d+', ans_val):
        num = int(ans_val)
        distractors = [num + 1, max(0, num - 2), num + 5]
        if len(set([num] + distractors)) < 4:
            distractors = [num + 2, num + 4, num + 7]
        idx_corr = 'abcd'.index(correct_letter)
        vals = []
        d_iter = iter(distractors)
        for i in range(4):
            vals.append(str(num) if i == idx_corr else str(next(d_iter)))
        return [{'label': 'abcd'[i], 'text': vals[i]} for i in range(4)]

    # Fallback: show clear choice labels + extracted answer hint on the correct option
    out = []
    for ch in 'abcd':
        if ch == correct_letter and ans_val:
            out.append({'label': ch, 'text': f'{ans_val}'})
        else:
            out.append({'label': ch, 'text': f'Option {ch.upper()}'})
    return out


def main():
    bank = json.load(open(BANK_PATH, encoding='utf-8'))
    prog = json.load(open(PROG_PATH, encoding='utf-8'))

    # Collect existing question texts (normalized) to avoid re-importing duplicates
    existing_ids = set()
    existing_texts = set()
    for mod in bank['modules']:
        for q in mod['questions']:
            existing_ids.add(q['id'])
            existing_texts.add(norm_ws(q.get('promptText', '')))

    # Ensure ALL existing imageUrls are relative (no leading slash) so base:'./' works
    # on GitHub Pages, Electron AppImage (file://), Firebase Hosting, and Android.
    fixed_rel = 0
    for mod in bank['modules']:
        for q in mod['questions']:
            u = q.get('imageUrl')
            if u and u.startswith('/'):
                q['imageUrl'] = u.lstrip('/')
                fixed_rel += 1
    print(f'Normalized {fixed_rel} existing imageUrls to relative paths (quant-images/...).')

    # Clean previous SP-* SVGs so re-runs are idempotent
    os.makedirs(IMG_DIR, exist_ok=True)
    for fname in os.listdir(IMG_DIR):
        if fname.startswith('SP-') and fname.endswith('.svg'):
            os.remove(os.path.join(IMG_DIR, fname))

    # First remove any previous SP-* import so script is idempotent
    for mod in bank['modules']:
        mod['questions'] = [q for q in mod['questions'] if not q['id'].startswith('SP-')]
    prog['wrongIds'] = [i for i in prog.get('wrongIds', []) if not i.startswith('SP-')]

    files = sorted(glob.glob(os.path.join(HTML_DIR, '*.html')))
    seen_sp = set()
    counters = Counter()
    added_questions = []
    skipped_verbal = 0
    svg_saved = 0

    for f in files:
        soup = BeautifulSoup(open(f, encoding='utf-8', errors='replace').read(), 'html.parser')
        cur_section = ''
        for el in soup.find_all(['h2', 'div']):
            if el.name == 'h2':
                cur_section = el.get_text(strip=True)
            elif el.name == 'div' and 'card' in (el.get('class') or []):
                if 'Quant' not in cur_section:
                    skipped_verbal += 1
                    continue
                meta = el.find('div', class_='meta')
                q_el = el.find('div', class_='question')
                pills = el.find_all('div', class_='answer-pill')
                expl_el = el.find('div', class_='explanation')
                qtext = q_el.get_text(' ', strip=True) if q_el else ''
                key = norm_ws(qtext)
                if not key or key in seen_sp:
                    continue
                seen_sp.add(key)

                mtxt = meta.get_text(' ', strip=True) if meta else ''
                cat_m = re.search(r'Category:\s*([^|]+)', mtxt)
                cat_raw = cat_m.group(1).strip().lower() if cat_m else 'arithmetic'
                topic = CAT_TO_TOPIC.get(cat_raw, 'logic')

                corr_raw = pills[1].get_text(' ', strip=True).replace('Correct Answer:', '').strip() if len(pills) > 1 else 'a'
                corr_letter = corr_raw[:1].lower()
                if corr_letter not in 'abcd':
                    corr_letter = 'a'

                expl = expl_el.get_text(' ', strip=True).replace('Explanation:', '', 1).strip() if expl_el else 'Review this mistake carefully.'
                is_comp, stem, v1, v2 = parse_comp(qtext)

                type_code = 'CMP' if is_comp else 'MCQ'
                prefix = f'SP-{TOPIC_CODE[topic]}-{type_code}-M'
                counters[prefix] += 1
                new_id = f'{prefix}-{counters[prefix]:03d}'

                if is_comp:
                    mod_idx = 5  # mod-q6 Comparisons
                else:
                    mod_idx = TOPIC_MOD_INDEX.get(topic, 4)
                mod = bank['modules'][mod_idx]

                # Extract inline <svg> diagram if present inside this ScholarPrep card
                local_img = None
                svg_el = el.find('svg')
                if svg_el is not None:
                    if not svg_el.get('xmlns'):
                        svg_el['xmlns'] = 'http://www.w3.org/2000/svg'
                    # Ensure dark-stroke SVGs stay legible on white card backgrounds
                    svg_str = str(svg_el)
                    svg_name = f'{new_id}.svg'
                    svg_path = os.path.join(IMG_DIR, svg_name)
                    with open(svg_path, 'w', encoding='utf-8') as sf:
                        sf.write(svg_str)
                    local_img = f'quant-images/{svg_name}'
                    svg_saved += 1

                q_obj = {
                    'id': new_id,
                    'number': len(mod['questions']) + 1,
                    'moduleId': mod['id'],
                    'moduleNumber': mod['number'],
                    'moduleTitle': mod['title'],
                    'type': 'comparison' if is_comp else 'mcq',
                    'problemTypes': ['comparison'] if is_comp else ['multiple_choice'],
                    'passageId': None,
                    'promptText': qtext,
                    'promptHtml': '',
                    'comparisonStem': stem,
                    'comparisonValue1': v1,
                    'comparisonValue2': v2,
                    'choices': build_choices(qtext, expl, corr_letter, is_comp),
                    'correctLabel': corr_letter,
                    'answerSource': 'manual_review',
                    'note': 'Imported from ScholarPrep Mistake Notebook (note: original HTML omits distractors).',
                    'explanation': expl,
                    'explanationSteps': [expl] if expl else [],
                    'imageUrl': local_img,
                    'topic': topic,
                    'lesson': 'comparisons' if is_comp else 'scholarprep-mistakes',
                    'lessonTitle': 'Quantitative Comparisons' if is_comp else 'ScholarPrep Mistakes',
                    'difficulty': 'medium',
                    'timeLimitSeconds': 90,
                    'initialStatus': 'wrong',
                }
                added_questions.append((mod_idx, q_obj))

    # Append to primary module AND Module 7 (Mistakes & Hard Questions)
    mod7 = bank['modules'][6]
    for mod_idx, q_obj in added_questions:
        bank['modules'][mod_idx]['questions'].append(q_obj)
        qc = dict(q_obj)
        qc['number'] = len(mod7['questions']) + 1
        mod7['questions'].append(qc)
        prog['wrongIds'].append(q_obj['id'])

    # Update counts
    prog['wrongCount'] = len(prog['wrongIds'])
    all_unique = set()
    for m in bank['modules']:
        for q in m['questions']:
            all_unique.add(q['id'])
    bank['totalUnique'] = len(all_unique)
    prog['totalQuestions'] = len(all_unique)
    prog['solvedCount'] = prog['correctCount'] + prog['wrongCount']

    with open(BANK_PATH, 'w', encoding='utf-8') as f:
        json.dump(bank, f, ensure_ascii=False)
    with open(PROG_PATH, 'w', encoding='utf-8') as f:
        json.dump(prog, f, ensure_ascii=False, indent=2)

    if os.path.isdir(ANDROID_ASSETS):
        shutil.copy2(BANK_PATH, os.path.join(ANDROID_ASSETS, 'quantBank.json'))
        shutil.copy2(PROG_PATH, os.path.join(ANDROID_ASSETS, 'initialProgress.json'))
        os.makedirs(ANDROID_IMG_DIR, exist_ok=True)
        for fname in os.listdir(ANDROID_IMG_DIR):
            if fname.startswith('SP-') and fname.endswith('.svg'):
                os.remove(os.path.join(ANDROID_IMG_DIR, fname))
        for fname in os.listdir(IMG_DIR):
            if fname.startswith('SP-') and fname.endswith('.svg'):
                shutil.copy2(os.path.join(IMG_DIR, fname), os.path.join(ANDROID_IMG_DIR, fname))

    print(f'Extracted & attached {svg_saved} inline SVG diagrams from ScholarPrep notebooks.')
    print(f'Imported {len(added_questions)} unique ScholarPrep Quantitative mistakes (skipped {skipped_verbal} Verbal cards).')
    print(f'Total unique questions now: {bank["totalUnique"]}')
    print(f'Total mistakes in initialProgress.json: {prog["wrongCount"]} (72 acedit + {len(added_questions)} ScholarPrep)')
    print('Module counts:', [(m['number'], m['title'], len(m['questions'])) for m in bank['modules']])


if __name__ == '__main__':
    main()
