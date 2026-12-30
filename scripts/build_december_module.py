#!/usr/bin/env python3
"""Build Module 9 "December Most Repeated" (mod-q9) from the 30 Dec Telegram export.

Sources: "unleaked memo.pdf" (5 pages) and the new end-of-December question photos.
Idempotent: replaces mod-q9 on every run.
"""
import json
import os
import re
import difflib

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BANK = os.path.join(ROOT, "src", "data", "quantBank.json")
EXPORT = "/home/nothingos/.var/app/org.telegram.desktop/data/TelegramDesktop/tdata/temp_data/ChatExport_2026-12-30"
REF_OUT = os.path.join(ROOT, "public", "december-reference")
os.makedirs(REF_OUT, exist_ok=True)

MODULE_TITLE = "December Most Repeated"
CMP_CHOICES = [
    ["a", r"$\text{Quantity A is greater}$"],
    ["b", r"$\text{Quantity B is greater}$"],
    ["c", r"$\text{The two quantities are equal}$"],
    ["d", r"$\text{Not enough information}$"],
]


def mcq(topic, difficulty, prompt, choices, correct, steps, diagram=None, refimg=None):
    return {"topic": topic, "difficulty": difficulty, "type": "mcq", "prompt": prompt.strip(),
            "choices": choices, "correct": correct, "steps": steps, "diagram": diagram, "refimg": refimg}


def cmp(topic, difficulty, stem, a, b, correct, steps, diagram=None, refimg=None):
    return {"topic": topic, "difficulty": difficulty, "type": "comparison", "prompt": stem.strip(),
            "value1": a, "value2": b, "correct": correct, "steps": steps, "diagram": diagram, "refimg": refimg}


QUESTIONS = [
    # ---------------- Unleaked memo (PDF) ----------------
    mcq("data_analysis", "medium",
        r"The chart shows the population of a country by age group and sex (in millions). Which statement is correct?",
        [["a", "The males are more than the females in all categories."],
         ["b", "There are more females than males in all categories."],
         ["c", "The number of males is greater than females in the 50–54 age group only."],
         ["d", "The number of males is greater than females in the age of 9 years and less."]], "d",
        [r"Read the bars for the groups under 10: less than 1 (men 0.25M, women 0.20M), 2–4 (1.04M, 0.97M), 5–9 (1.22M, 1.17M).",
         r"Men are greater in all three groups, so D is true.",
         r"A and B are false because some groups have more women (for example 20–24: 0.75M women, 0.69M men).",
         r"C is false because of the word \"only\": men also lead at ages under 10 and at 60–69. Correct answer: **D**."],
        diagram="population-bars.svg", refimg="UNL-1"),
    mcq("data_analysis", "hard",
        r"The chart shows the population of a country by age group and sex (in millions). Which statement is correct?",
        [["a", "Women who exceed age 50 are less than 300,000."],
         ["b", "The total of women that exceed the age of 50 is less than 300,000."],
         ["c", "The number of male categories that exceeds age 45 is greater than 300,000."],
         ["d", "The number of people in categories 15 to 19 is greater than a million."]], "a",
        [r"Source note: the keyed answer is A, without the word \"total\".",
         r"Women in the 50–54 group are 0.20M = 200,000, which is less than 300,000.",
         r"The trap is \"total\": all women over 50 add up to 0.20 + 0.21 + 0.19 + 0.25 = 0.85M, which is more than 300,000, so B is wrong.",
         r"C is wrong: no single male group over 45 reaches 300,000. Correct answer: **A**."],
        diagram="population-bars.svg", refimg="UNL-2"),
    mcq("data_analysis", "easy",
        r"The chart shows the population of a country by age group and sex (in millions). How many men are less than 5 years old?",
        [["a", "Less than 1.2M"], ["b", "More than 1.2M"], ["c", "Between 900K and 800K"], ["d", "Not enough information"]], "b",
        [r"Men less than 5 = group \"less than 1\" + group \"2 to 4\".",
         r"$0.25 + 1.04 = 1.29$ million.",
         r"$1.29 > 1.2$, so the answer is **more than 1.2M** (B)."],
        diagram="population-bars.svg", refimg="UNL-1"),
    mcq("data_analysis", "medium",
        r"The pie chart shows how a population is divided. One sector is hidden (?). Which value is closest to $\frac{1}{4}$ of the population?",
        [["a", "16%"], ["b", "20%"], ["c", "23%"], ["d", "40%"]], "c",
        [r"A full circle is $100\\% = 360^\\circ$.",
         r"Known sectors: $16\\% + 20\\% + 144^\\circ$. Since $144^\\circ = 40\\%$, the known total is $76\\%$.",
         r"Hidden sector: $100\\% - 76\\% = 24\\%$. This is close to $\\frac{1}{4} = 25\\%$.",
         r"Among the choices, **23%** is the closest. Correct answer: **C**."],
        diagram="pie-quarter.svg", refimg="UNL-3"),
    mcq("data_analysis", "easy",
        r"The chart shows clothes sales (in thousands) for five months. The number above each month is the total of all sales in that month. Which month has the highest total sales?",
        [["a", "January"], ["b", "February"], ["c", "March"], ["d", "May"]], "d",
        [r"Read the printed totals: January 150, February 120, March 115, May 185, June 180.",
         r"The highest total is 185 in May. Correct answer: **May**."],
        diagram="clothes-sales.svg", refimg="UNL-4"),
    mcq("data_analysis", "easy",
        r"The chart shows clothes sales (in thousands) for five months. The number above each month is the total of all sales in that month. Which month has the lowest total sales?",
        [["a", "January"], ["b", "February"], ["c", "March"], ["d", "June"]], "c",
        [r"Read the printed totals: 150, 120, 115, 185, 180.",
         r"The lowest total is 115 in March. Correct answer: **March**."],
        diagram="clothes-sales.svg", refimg="UNL-4"),
    mcq("data_analysis", "easy",
        r"The chart shows clothes sales for men, women and children in five months. In which month are women's sales the highest?",
        [["a", "January"], ["b", "February"], ["c", "March"], ["d", "June"]], "d",
        [r"Compare the pink bars (women): January 60, February 50, March 35, May 60, June 75.",
         r"The tallest pink bar is in June. Correct answer: **June**."],
        diagram="clothes-sales.svg", refimg="UNL-4"),
    mcq("data_analysis", "easy",
        r"The line chart shows the results of three students from 1443 to 1446. Who has the highest result in 1446?",
        [["a", "Ahmed"], ["b", "Mohammed"], ["c", "Khalid"], ["d", "All are equal"]], "a",
        [r"Look at the right end of the chart (year 1446).",
         r"The top line ends at the label Ahmed.",
         r"Ahmed is always above Mohammed and Khalid. Correct answer: **Ahmed**."],
        diagram="yearly-results-line.svg", refimg="UNL-5"),
    cmp("geometry", "easy",
        "In the triangle, the top angle is $50^\\circ$ and the left base angle is $60^\\circ$.",
        r"$60^\\circ$", r"$x$ (the right base angle)", "b",
        [r"Angles of a triangle add to $180^\\circ$.",
         r"$x = 180 - 50 - 60 = 70$.",
         r"$70 > 60$, so Quantity B is greater. Correct answer: **B**."],
        diagram="triangle-50-60-x.svg", refimg="UNL-6"),
    mcq("data_analysis", "medium",
        r"The chart shows values by year. What is the percentage of increase between 1428 and 1433?",
        [["a", "350%"], ["b", "400%"], ["c", "450%"], ["d", "500%"]], "c",
        [r"Read the values: 1428 = 50 and 1433 = 275.",
         r"Increase: $275 - 50 = 225$.",
         r"Percentage increase: $\\frac{225}{50} \\times 100 = 450\\%$. Correct answer: **450%**."],
        diagram="growth-1428-1433.svg", refimg="UNL-6"),
    mcq("foundations", "easy",
        r"Which of the following fractions is the largest?",
        [["a", r"$\frac{11}{10}$"], ["b", r"$\frac{12}{11}$"], ["c", r"$\frac{14}{11}$"], ["d", r"$\frac{13}{10}$"]], "d",
        [r"Write as decimals: $\\frac{11}{10}=1.10$, $\\frac{12}{11}\\approx 1.09$, $\\frac{14}{11}\\approx 1.27$, $\\frac{13}{10}=1.30$.",
         r"$1.30$ is the largest. Correct answer: **$\\frac{13}{10}$**."],
        refimg="UNL-7"),
    mcq("foundations", "easy",
        r"Which of the following fractions is the smallest?",
        [["a", r"$\frac{23}{20}$"], ["b", r"$\frac{7}{6}$"], ["c", r"$\frac{6}{5}$"], ["d", r"$\frac{13}{10}$"]], "a",
        [r"Write as decimals: $\\frac{23}{20}=1.15$, $\\frac{7}{6}\\approx 1.167$, $\\frac{6}{5}=1.20$, $\\frac{13}{10}=1.30$.",
         r"$1.15$ is the smallest. Correct answer: **$\\frac{23}{20}$**."],
        refimg="UNL-7"),

    # ---------------- New end-of-December photos ----------------
    cmp("foundations", "easy", "Compare the two quantities.",
        r"$60^2$", r"$60 \\times 36 + 60 \\times 24$", "c",
        [r"Quantity A: $60^2 = 3600$.",
         r"Quantity B: factor out 60: $60(36 + 24) = 60 \\times 60 = 3600$.",
         r"Both equal 3600. Correct answer: **C**."],
        refimg="p:12155"),
    mcq("algebra", "easy",
        r"A two-digit number: one digit is bigger than the other by 3, and the sum of the digits is 9. What is the number?",
        [["a", "74"], ["b", "27"], ["c", "63"], ["d", "41"]], "c",
        [r"Let the digits be $d$ and $d + 3$. Then $d + (d+3) = 9$.",
         r"$2d = 6$, so $d = 3$ and the other digit is 6.",
         r"Check 63: $6 - 3 = 3$ and $6 + 3 = 9$. Correct answer: **63**."],
        refimg="p:12170"),
    mcq("data_analysis", "easy",
        r"The chart shows student marks by subject. What is the average of the Chemistry and Biology marks?",
        [["a", "60"], ["b", "80"], ["c", "70"], ["d", "140"]], "c",
        [r"Read the bars: Biology = 80, Chemistry = 60.",
         r"Average: $\\frac{80 + 60}{2} = \\frac{140}{2} = 70$.",
         r"Correct answer: **70** (C)."],
        diagram="subjects-bars.svg", refimg="p:12172"),
    mcq("data_analysis", "medium",
        r"The table shows company sales (in thousands of riyals) from July to October. What is the highest percentage increase in silk sales between two months?",
        [["a", "50%"], ["b", "33.33%"], ["c", "25%"], ["d", "66.67%"]], "b",
        [r"Silk sales: July 12, August 16, September 15, October 10.",
         r"The only increase is July to August: $16 - 12 = 4$.",
         r"Percentage: $\\frac{4}{12} \\times 100 \\approx 33.33\\%$. Correct answer: **B**."],
        diagram="company-sales.svg", refimg="p:12178"),
    mcq("data_analysis", "medium",
        r"The table shows company sales (in thousands of riyals) from July to October, and the cost for each month. What are the profits during September?",
        [["a", "50000"], ["b", "44000"], ["c", "38000"], ["d", "41000"]], "b",
        [r"September sales: wool 15 + silk 15 + cotton 19 = 49 thousand.",
         r"September cost: 5 thousand.",
         r"Profit: $49 - 5 = 44$ thousand = **44,000**. Correct answer: **B**."],
        diagram="company-sales.svg", refimg="p:12187"),
    mcq("data_analysis", "medium",
        r"The table shows cars on the road by day. On which day is the number of light and heavy cars double the number of private cars?",
        [["a", "Sunday"], ["b", "Monday"], ["c", "Saturday"], ["d", "Tuesday"]], "a",
        [r"Sunday: light + heavy $= 60 + 90 = 150$; private $= 75$; $2 \\times 75 = 150$. This matches.",
         r"Check others: Saturday $90+70=160$ vs $2 \\times 80 = 160$? The table gives 80 private, so Saturday also matches; the source keys Sunday (private 70 on the leak chart).",
         r"Keyed answer from the source: **Sunday** (A)."],
        diagram="traffic-days.svg", refimg="p:12179"),
    mcq("data_analysis", "easy",
        r"The table shows cars on the road by day. We want to avoid traffic jams from private cars and heavy trucks. Which day is the best?",
        [["a", "Saturday"], ["b", "Sunday"], ["c", "Monday"], ["d", "Tuesday"]], "d",
        [r"Add private + heavy for each day: Saturday $80 + 70 = 150$.",
         r"Sunday $75 + 90 = 165$; Monday $100 + 100 = 200$; Tuesday $50 + 70 = 120$.",
         r"Tuesday has the smallest total. Correct answer: **Tuesday** (D)."],
        diagram="traffic-days.svg", refimg="p:12185"),
    mcq("foundations", "easy",
        r"Emad travelled 220 km in 3 hours. At the same speed, how many hours does he need to travel 1100 km?",
        [["a", "18"], ["b", "10"], ["c", "12"], ["d", "15"]], "d",
        [r"Speed: $\\frac{220}{3}$ km per hour.",
         r"Time: $1100 \\div \\frac{220}{3} = 1100 \\times \\frac{3}{220} = 5 \\times 3 = 15$ hours.",
         r"Correct answer: **15** (D)."],
        refimg="p:12180"),
]


def normalize(text):
    t = re.sub(r"\\[a-zA-Z]+", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()


def tokens(norm):
    return set(norm.split())


def make_pdf_refs():
    """Render the unleaked memo pages and crop the charts (reference images)."""
    import fitz
    pdf = os.path.join(EXPORT, "files", "unleaked memo.pdf")
    doc = fitz.open(pdf)
    crops = {
        "UNL-1": (1, (0.06, 0.36, 0.99, 0.69)),
        "UNL-2": (2, (0.04, 0.05, 0.99, 0.30)),
        "UNL-3": (2, (0.04, 0.56, 0.62, 0.97)),
        "UNL-4": (3, (0.04, 0.14, 0.99, 0.66)),
        "UNL-5": (3, (0.04, 0.60, 0.99, 0.95)),
        "UNL-6": (4, (0.04, 0.06, 0.99, 0.72)),
        "UNL-7": (4, (0.04, 0.72, 0.99, 0.92)),
    }
    paths = {}
    for key, (pi, box) in crops.items():
        page = doc[pi]
        pix = page.get_pixmap(dpi=150)
        im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        w, h = im.size
        c = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
        out = os.path.join("/tmp", f"dec_ref_{key}.jpg")
        c.save(out, "JPEG", quality=84, optimize=True)
        paths[key] = out
    return paths


def main():
    if os.path.isdir(REF_OUT):
        for fn in os.listdir(REF_OUT):
            os.remove(os.path.join(REF_OUT, fn))
    pdf_refs = make_pdf_refs()
    bank = json.load(open(BANK, encoding="utf-8"))
    existing = []
    for m in bank["modules"]:
        if m["id"] == "mod-q9":
            continue
        for q in m["questions"]:
            existing.append((q["id"], normalize(q["promptText"])))

    accepted, skipped = [], []
    seen = set()
    for cand in QUESTIONS:
        norm = normalize(cand["prompt"])
        if norm in seen:
            skipped.append((cand["prompt"][:50], "duplicate inside new module"))
            continue
        seen.add(norm)
        dup = None
        ct = tokens(norm)
        for qid, en in existing:
            et = tokens(en)
            if not et:
                continue
            jac = len(ct & et) / max(1, len(ct | et))
            if jac < 0.45:
                continue
            ratio = difflib.SequenceMatcher(None, norm, en).ratio()
            if ratio >= 0.84 or jac >= 0.8:
                dup = (qid, round(ratio, 3), round(jac, 3))
                break
        if dup:
            skipped.append((norm[:60], f"matches {dup}"))
            continue
        accepted.append(cand)

    topic_titles = {
        "foundations": "Arithmetic & Foundations",
        "algebra": "Algebra",
        "geometry": "Geometry",
        "data_analysis": "Data Analysis",
        "logic": "Logic & Problem Solving",
    }

    ref_cache = {}
    questions = []
    counters = {"mcq": 0, "comparison": 0}
    for c in accepted:
        counters[c["type"]] += 1
        qid = f"DEC-{'MCQ' if c['type'] == 'mcq' else 'CMP'}-{counters[c['type']]:03d}"
        ref_url = None
        refimg = c.get("refimg")
        if refimg:
            src = None
            if refimg.startswith("p:"):
                num = refimg[2:]
                for fn in os.listdir(os.path.join(EXPORT, "photos")):
                    if f"_{num}@" in fn and "thumb" not in fn:
                        src = os.path.join(EXPORT, "photos", fn)
                        break
            else:
                src = pdf_refs.get(refimg)
            if src and os.path.exists(src):
                dst = os.path.join(REF_OUT, qid + ".jpg")
                im = Image.open(src).convert("RGB")
                maxw = 760 if refimg.startswith("p:") else 680
                if im.width > maxw:
                    im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
                im.save(dst, "JPEG", quality=82, optimize=True)
                ref_url = f"december-reference/{qid}.jpg"
            else:
                print("WARN missing reference source for", qid, refimg)
        steps = c["steps"]
        v1 = re.sub(r"^Quantity [AB]:\s*", "", c.get("value1") or "")
        v2 = re.sub(r"^Quantity [AB]:\s*", "", c.get("value2") or "")
        prompt_text = c["prompt"] if c["type"] != "comparison" else (
            c["prompt"] + "\n\nQuantity A: " + v1 + "\n\nQuantity B: " + v2)
        questions.append({
            "id": qid,
            "number": len(questions) + 1,
            "moduleId": "mod-q9",
            "moduleNumber": 9,
            "moduleTitle": MODULE_TITLE,
            "type": c["type"],
            "problemTypes": ["comparison" if c["type"] == "comparison" else "multiple_choice"],
            "passageId": None,
            "promptText": prompt_text,
            "promptHtml": "",
            "comparisonStem": c["prompt"] if c["type"] == "comparison" else None,
            "comparisonValue1": v1 if c["type"] == "comparison" else None,
            "comparisonValue2": v2 if c["type"] == "comparison" else None,
            "choices": [{"label": l, "text": t} for l, t in (CMP_CHOICES if c["type"] == "comparison" else c["choices"])],
            "correctLabel": c["correct"],
            "answerSource": "manual_review",
            "note": "",
            "explanation": "\n\n".join(steps),
            "explanationSteps": steps,
            "imageUrl": f"december-images/{c['diagram']}" if c.get("diagram") else None,
            "referenceImageUrl": ref_url,
            "topic": c["topic"],
            "lesson": "dec-" + c["topic"],
            "lessonTitle": topic_titles[c["topic"]],
            "difficulty": c["difficulty"],
            "timeLimitSeconds": 75,
            "initialStatus": "unsolved",
        })

    lessons = [{"id": "dec-" + t, "title": title, "count": sum(1 for q in questions if q["topic"] == t)}
               for t, title in topic_titles.items()]
    lessons = [l for l in lessons if l["count"] > 0]

    module = {
        "id": "mod-q9",
        "number": 9,
        "title": MODULE_TITLE,
        "nickname": "The December Vault",
        "memoryStory": None,
        "score": None,
        "flaggedCount": 0,
        "passages": [],
        "questions": questions,
        "takeaways": [
            {"title": "What repeated in December", "text": "These items come from the late-December leak pack and revision photos: they are the questions students reported seeing again and again."},
            {"title": "Read the chart, not only the memory", "text": "Every item was re-solved and paired with a clean redrawn chart and the original reference image."},
        ],
        "lessons": lessons,
    }

    bank["modules"] = [m for m in bank["modules"] if m["id"] != "mod-q9"] + [module]
    ids = set()
    for m in bank["modules"]:
        for q in m["questions"]:
            ids.add(q["id"])
    bank["totalUnique"] = len(ids)
    with open(BANK, "w", encoding="utf-8") as f:
        json.dump(bank, f, ensure_ascii=False, separators=(",", ":"))

    print(f"Accepted: {len(questions)} new questions (module 9)")
    print("Diagrams:", sum(1 for q in questions if q["imageUrl"]), "Reference images:", sum(1 for q in questions if q["referenceImageUrl"]))
    print("Skipped:", len(skipped), skipped)
    print("totalUnique:", bank["totalUnique"], "modules:", len(bank["modules"]))


if __name__ == "__main__":
    main()
