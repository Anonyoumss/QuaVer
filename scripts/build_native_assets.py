#!/usr/bin/env python3
"""Sync the native Android assets with the web question bank.

- Rewrites Module 8 image URLs to PNG/JPG files inside assets/quant-images
  (the Compose app decodes bitmaps with BitmapFactory, so SVG is not usable).
- Renders the 15 Expected Questions SVG diagrams to PNG with headless Chrome.
- Copies the 49 original reference photos as EXP-REF-*.jpg.
- Writes native-android/app/src/main/assets/quantBank.json from src/data/quantBank.json.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_BANK = os.path.join(ROOT, 'src', 'data', 'quantBank.json')
NATIVE_BANK = os.path.join(ROOT, 'native-android', 'app', 'src', 'main', 'assets', 'quantBank.json')
NATIVE_IMG = os.path.join(ROOT, 'native-android', 'app', 'src', 'main', 'assets', 'quant-images')
SVG_DIR = os.path.join(ROOT, 'public', 'expected-images')
REF_DIR = os.path.join(ROOT, 'public', 'expected-reference')
DEC_SVG_DIR = os.path.join(ROOT, 'public', 'december-images')
DEC_REF_DIR = os.path.join(ROOT, 'public', 'december-reference')
PNG_WIDTH = 900


def svg_to_png(svg_path, out_path):
    svg = open(svg_path, encoding='utf-8').read()
    m = re.search(r'viewBox="([\d.\s-]+)"', svg)
    _, _, vw, vh = [float(x) for x in m.group(1).split()]
    height = int(round(PNG_WIDTH * vh / vw))
    with tempfile.TemporaryDirectory() as td:
        html = os.path.join(td, 'wrap.html')
        with open(html, 'w', encoding='utf-8') as f:
            f.write('<!doctype html><html><body style="margin:0;background:#ffffff">'
                    f'<img src="file://{svg_path}" style="display:block;width:{PNG_WIDTH}px"></body></html>')
        subprocess.run([
            'google-chrome', '--headless=new', '--no-sandbox', '--disable-gpu',
            '--hide-scrollbars', '--force-device-scale-factor=1',
            f'--window-size={PNG_WIDTH},{height}', f'--screenshot={out_path}', f'file://{html}',
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out_path


def main():
    bank = json.load(open(WEB_BANK, encoding='utf-8'))
    os.makedirs(NATIVE_IMG, exist_ok=True)
    made_png, made_ref = 0, 0
    for mod in bank['modules']:
        if mod['id'] == 'mod-q8':
            prefix, svg_dir, ref_dir, svg_prefix = 'EXP', SVG_DIR, REF_DIR, 'expected-images'
            ref_prefix = 'EXP-REF-'
            ref_strip = len('EXP-')
        elif mod['id'] == 'mod-q9':
            prefix, svg_dir, ref_dir, svg_prefix = 'DEC', DEC_SVG_DIR, DEC_REF_DIR, 'december-images'
            ref_prefix = 'DEC-REF-'
            ref_strip = len('DEC-')
        else:
            continue
        for q in mod['questions']:
            img = q.get('imageUrl')
            if img and img.startswith(svg_prefix + '/'):
                name = img.split('/', 1)[1]
                if name.endswith('.svg'):
                    png_name = prefix + '-' + name[:-4] + '.png'
                    out = os.path.join(NATIVE_IMG, png_name)
                    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(os.path.join(svg_dir, name)):
                        svg_to_png(os.path.join(svg_dir, name), out)
                    made_png += 1
                    q['imageUrl'] = 'quant-images/' + png_name
            ref = q.get('referenceImageUrl')
            if ref and ref.startswith(ref_dir.split('/')[-1] if False else ('expected-reference/' if mod['id']=='mod-q8' else 'december-reference/')):
                src_name = ref.split('/', 1)[1]
                dst_name = ref_prefix + src_name[len(prefix + '-'):]
                shutil.copyfile(os.path.join(ref_dir, src_name), os.path.join(NATIVE_IMG, dst_name))
                made_ref += 1
                q['referenceImageUrl'] = 'quant-images/' + dst_name
    with open(NATIVE_BANK, 'w', encoding='utf-8') as f:
        json.dump(bank, f, ensure_ascii=False, separators=(',', ':'))
    print(f'native bank written: {len(bank["modules"])} modules, totalUnique {bank["totalUnique"]}, '
          f'{made_png} diagrams, {made_ref} references')


if __name__ == '__main__':
    sys.exit(main())
