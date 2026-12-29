#!/usr/bin/env python3
"""Build module 8 "Expected Questions" from the curated leak corpus.

- Deduplicates against the existing bank and within the new module.
- Attaches clean SVG diagrams (public/expected-images) and reference images
  (public/expected-reference) for the original leaked question.
- Idempotent: replaces mod-q8 on every run.
"""
import difflib
import json
import os
import re
import shutil
from collections import Counter

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BANK = os.path.join(ROOT, "src", "data", "quantBank.json")
EXPORT = "/home/nothingos/.var/app/org.telegram.desktop/data/TelegramDesktop/tdata/temp_data/ChatExport_2026-12-29"
PDF_DIR = "/tmp/qvid/pdf"
REF_OUT = os.path.join(ROOT, "public", "expected-reference")
os.makedirs(REF_OUT, exist_ok=True)

MODULE_TITLE = "Expected Questions"

# ---------------------------------------------------------------- helpers ----
def mcq(ref, topic, difficulty, prompt, choices, correct, steps, diagram=None, refimg=None):
    return {
        "ref": ref, "topic": topic, "difficulty": difficulty, "type": "mcq",
        "prompt": prompt.strip(), "choices": choices, "correct": correct,
        "steps": steps, "diagram": diagram, "refimg": refimg,
    }

def cmp(ref, topic, difficulty, stem, a, b, correct, steps, diagram=None, refimg=None):
    return {
        "ref": ref, "topic": topic, "difficulty": difficulty, "type": "comparison",
        "prompt": stem.strip(), "value1": a, "value2": b, "correct": correct,
        "steps": steps, "diagram": diagram, "refimg": refimg,
    }

# Comparison standard choices
CMP_CHOICES = [
    ["a", r"$\text{Quantity A is greater}$"],
    ["b", r"$\text{Quantity B is greater}$"],
    ["c", r"$\text{The two quantities are equal}$"],
    ["d", r"$\text{Not enough information}$"],
]

# ---------------------------------------------------------------- corpus ----
QUESTIONS = [
    # ---------------- Memo File ----------------
    mcq("Memo File", "foundations", "medium",
        r"The price of one litre of gasoline inside the city is 90 halalas. Outside the city it is 96 halalas per litre. If a car is filled outside the city for 48 SR, how many riyals less would the same amount of gasoline cost inside the city?",
        [["a", "2 SR"], ["b", "3 SR"], ["c", "4 SR"], ["d", "5 SR"]], "b",
        [r"Litres bought outside: $48 \div 0.96 = 50$ litres.",
         r"Cost inside: $50 \times 0.90 = 45$ SR.",
         r"Difference: $48 - 45 = 3$ SR. Correct answer: **3 SR**."],
        refimg="Memo_File-2"),
    mcq("Memo File", "logic", "easy",
        r"Saad, Ali, Muhammad and Fahd live in four different cities: Makkah, Abha, Qurayyat and Jeddah. Saad and Muhammad visited their friend in Jeddah. Ali lives in Abha. Muhammad lives in the north of the Kingdom. Who lives in Makkah?",
        [["a", "Ali"], ["b", "Saad"], ["c", "Muhammad"], ["d", "Fahd"]], "b",
        [r"Ali lives in Abha, so he is not in Makkah.",
         r"Muhammad lives in the north, so he is in Qurayyat, not Makkah.",
         r"Saad and Muhammad went to Jeddah to visit a friend, so Saad is not from Jeddah.",
         r"Saad must live in Makkah. Correct answer: **Saad**."],
        refimg="Memo_File-2"),
    mcq("Memo File", "algebra", "medium",
        r"If $ax^2 + by^2 = ay^2 + bx^2$ for $a \neq b$, then $x^2 - y^2 =$ ?",
        [["a", "2"], ["b", "1"], ["c", "0"], ["d", "-1"]], "c",
        [r"Group like terms: $ax^2 - bx^2 = ay^2 - by^2$.",
         r"Factor both sides: $x^2(a-b) = y^2(a-b)$.",
         r"Since $a \neq b$, divide by $(a-b)$: $x^2 = y^2$, so $x^2 - y^2 = 0$. Correct answer: **0**."],
        refimg="Memo_File-2"),
    mcq("Memo File", "logic", "easy",
        r"L, M, N, C and F are villages. L is east of M, and M is west of N. C is south-east of L, and F is south-east of N. Which village is farthest west?",
        [["a", "M"], ["b", "L"], ["c", "N"], ["d", "F"]], "a",
        [r"L is east of M, so M is west of L.",
         r"M is west of N, so M is west of N too.",
         r"C and F are south-east of L and N, so they are east of M.",
         r"M is the farthest west. Correct answer: **M**."],
        refimg="Memo_File-3"),
    mcq("Memo File", "geometry", "hard",
        r"A square has side length 4 cm. Four semicircles are drawn inside the square, each with one side of the square as its diameter. Find the area of the shaded region (the four petals where the semicircles overlap).",
        [["a", r"$32-8\pi$"], ["b", r"$16-8\pi$"], ["c", r"$8\pi-32$"], ["d", r"$8\pi-16$"]], "d",
        [r"Area of the square: $4 \times 4 = 16$.",
         r"Total area of the four semicircles: $4 \times \frac{1}{2}\pi(2)^2 = 8\pi$.",
         r"The four semicircles cover the square once, and the petals are covered twice. So the petals equal (total semicircles) minus (square): $8\pi - 16$.",
         r"Correct answer: **$8\pi - 16$**."],
        diagram="square-4-semicircles.svg", refimg="Memo_File-3"),
    mcq("Memo File", "foundations", "medium",
        r"One tree is 50 cm tall and its shadow is 80 cm long. At the same time, a second tree has a shadow 100 cm long. Find the ratio of the difference between the two tree heights to the height of the first tree.",
        [["a", r"$\frac{1}{4}$"], ["b", r"$\frac{1}{8}$"], ["c", r"$\frac{2}{5}$"], ["d", r"$\frac{1}{3}$"]], "a",
        [r"Similar triangles: $\frac{\text{height}}{\text{shadow}} = \frac{50}{80}$.",
         r"Second tree height: $100 \times \frac{50}{80} = 62.5$ cm.",
         r"Difference in heights: $62.5 - 50 = 12.5$ cm.",
         r"Ratio: $\frac{12.5}{50} = \frac{1}{4}$. Correct answer: **$\frac{1}{4}$**."],
        refimg="Memo_File-3"),
    mcq("Memo File", "logic", "medium",
        r"Ahmed is north-west of Saad. Khaled is directly north of Ahmed. Where is Saad located relative to Khaled?",
        [["a", "South-west"], ["b", "South-east"], ["c", "North-east"], ["d", "North-west"]], "b",
        [r"Put Ahmed at the origin. Khaled is directly north of Ahmed.",
         r"Saad is south-east of Ahmed because Ahmed is north-west of Saad.",
         r"From Khaled, moving south then east reaches Saad. Saad is **south-east** of Khaled.",
         r"Correct answer: **South-east**."],
        refimg="Memo_File-4"),
    mcq("Memo File", "geometry", "medium",
        r"A circle of diameter 10 cm is inscribed in a square of side 10 cm. Two opposite corner regions (outside the circle, inside the square) are shaded. Find the total shaded area. Use $\pi = 3.14$.",
        [["a", "6.60"], ["b", "10.75"], ["c", "9.25"], ["d", "10"]], "b",
        [r"Area of the square: $10 \times 10 = 100$.",
         r"Area of the circle: $\pi r^2 = 3.14 \times 5^2 = 78.5$.",
         r"Area of all four corners: $100 - 78.5 = 21.5$.",
         r"Two opposite corners are half of that: $21.5 \div 2 = 10.75$. Correct answer: **10.75**."],
        diagram="square-circle-corners.svg", refimg="Memo_File-4"),

    # ---------------- Memo File 2 ----------------
    mcq("Memo File 2", "algebra", "easy",
        r"If $F = \frac{5}{9}m + 32$, which formula gives $m$ in terms of $F$?",
        [["a", r"$m = \frac{9}{5}(F-32)$"], ["b", r"$m = F\left(\frac{9}{5}-32\right)$"], ["c", r"$m = \frac{9}{5}(F+32)$"], ["d", r"$m = \frac{1}{9}(F-32)$"]], "a",
        [r"Subtract 32 from both sides: $F - 32 = \frac{5}{9}m$.",
         r"Multiply by $\frac{9}{5}$: $m = \frac{9}{5}(F-32)$.",
         r"Correct answer: **$m = \frac{9}{5}(F-32)$**."],
        refimg="Memo_File_2-2"),
    mcq("Memo File 2", "foundations", "medium",
        r"The price of a TV increased by 300% in 2010, then increased by 200% in 2020. By what percentage did the price increase from 2000 to 2020?",
        [["a", "1400%"], ["b", "1200%"], ["c", "900%"], ["d", "1100%"]], "d",
        [r"Start with price $1$. After +300%: $1 \times 4 = 4$.",
         r"After +200%: $4 \times 3 = 12$.",
         r"Increase from 1 to 12 is 11 times the original: $1100\%$. Correct answer: **1100%**."],
        refimg="Memo_File_2-2"),
    mcq("Memo File 2", "algebra", "medium",
        r"If $0 < A < B$ and $B > 1$, which of the following is the largest?",
        [["a", r"$\frac{B}{A}$"], ["b", r"$\frac{A}{B}$"], ["c", r"$\frac{B^2}{A}$"], ["d", r"$\frac{A^2}{B}$"]], "c",
        [r"Since $0 < A < B$, the fraction $\frac{A}{B}$ is less than 1 and $\frac{A^2}{B}$ is even smaller.",
         r"Compare $\frac{B}{A}$ and $\frac{B^2}{A}$: multiply by $A$ to get $B$ and $B^2$.",
         r"Because $B > 1$, $B^2 > B$. So $\frac{B^2}{A}$ is the largest. Correct answer: **$\frac{B^2}{A}$**."],
        refimg="Memo_File_2-2"),
    cmp("Memo File 2", "algebra", "easy", r"Let $x$ be any real number.",
        r"Quantity A: the minimum value of $(x+1)^2$",
        r"Quantity B: $1$", "b",
        [r"For every real $x$, $(x+1)^2 \ge 0$, and it equals $0$ when $x = -1$.",
         r"Minimum of Quantity A is $0$, which is less than $1$.",
         r"Quantity B is greater. Correct answer: **B**."],
        refimg="Memo_File_2-2"),
    mcq("Memo File 2", "algebra", "medium",
        r"My sister's age is $\frac14$ of my age. My age plus my sister's age is half of my father's age. After 10 years my father will be 40 years old. How old is my sister now?",
        [["a", "2"], ["b", "9"], ["c", "5"], ["d", "3"]], "d",
        [r"Father now: $40 - 10 = 30$ years.",
         r"My age + sister's age: $\frac{30}{2} = 15$.",
         r"Let my age be $4s$, then my sister is $s$: $5s = 15$, so $s = 3$.",
         r"Sister is **3 years old**."],
        refimg="Memo_File_2-2"),
    mcq("Memo File 2", "algebra", "medium",
        r"Simplify: $\frac{1}{2x+4} + \frac{1}{2x}$",
        [["a", r"$\frac{1}{2+4x}$"], ["b", r"$x^2+4x$"], ["c", r"$\frac{x+1}{x^2+2x}$"], ["d", r"$\frac{4x+4}{2x^2+4x}$"]], "c",
        [r"Common denominator: $2x(2x+4) = 4x^2 + 8x$.",
         r"Numerator: $2x + (2x+4) = 4x+4$.",
         r"Fraction: $\frac{4x+4}{4x^2+8x} = \frac{4(x+1)}{4x(x+2)} = \frac{x+1}{x^2+2x}$.",
         r"Correct answer: **$\frac{x+1}{x^2+2x}$**."],
        refimg="Memo_File_2-2"),
    mcq("Memo File 2", "foundations", "medium",
        r"A swimming pool's volume decreases by one third in the summer. If its volume in the summer is 64,000 cubic metres, what was its volume before summer?",
        [["a", "84,000 cubic metres"], ["b", "96,000 cubic metres"], ["c", "110,000 cubic metres"], ["d", "72,000 cubic metres"]], "b",
        [r"Summer volume is two thirds of the original: $\frac{2}{3}V = 64{,}000$.",
         r"$V = 64{,}000 \times \frac{3}{2} = 96{,}000$.",
         r"Correct answer: **96,000 cubic metres**."],
        refimg="Memo_File_2-3"),
    mcq("Memo File 2", "geometry", "medium",
        r"The area of a small circle is $36\pi\text{ cm}^2$. A larger circle is concentric with it, and the gap between the two circumferences is 2 cm. Find the area of the large circle.",
        [["a", r"$64\pi$"], ["b", r"$81\pi$"], ["c", r"$72\pi$"], ["d", r"$50\pi$"]], "a",
        [r"Small radius: $r^2 = 36$, so $r = 6$ cm.",
         r"Large radius: $6 + 2 = 8$ cm.",
         r"Large area: $\pi \times 8^2 = 64\pi$. Correct answer: **$64\pi$**."],
        diagram="circle-36pi.svg", refimg="Memo_File_2-3"),
    mcq("Memo File 2", "foundations", "medium",
        r"The cost of sending a telegram is 2 SR for the first 15 words, then 12.5 halalas for every extra word. If a customer paid 5 SR, how many words did he send?",
        [["a", "39"], ["b", "35"], ["c", "40"], ["d", "50"]], "a",
        [r"Money left after the first 15 words: $5 - 2 = 3$ SR $= 300$ halalas.",
         r"Extra words: $300 \div 12.5 = 24$.",
         r"Total words: $15 + 24 = 39$. Correct answer: **39**."],
        refimg="Memo_File_2-3"),
    mcq("Memo File 2", "foundations", "medium",
        r"The cost of sending a telegram is 2 SR for the first 15 words, then 12.5 halalas for every extra word. If a customer paid 4 SR, how many words did he send?",
        [["a", "31"], ["b", "35"], ["c", "40"], ["d", "50"]], "a",
        [r"Money left after the first 15 words: $4 - 2 = 2$ SR $= 200$ halalas.",
         r"Extra words: $200 \div 12.5 = 16$.",
         r"Total words: $15 + 16 = 31$. Correct answer: **31**."],
        refimg="Memo_File_2-3"),
    mcq("Memo File 2", "algebra", "hard",
        r"Ali, Farid and Walid spent 270,000 riyals on three cars. Walid paid 25% more than Ali. Farid paid 10% less than Walid. How much did Farid pay?",
        [["a", "90,000"], ["b", "100,000"], ["c", "80,000"], ["d", "1,000,000"]], "a",
        [r"Let Ali pay $x$. Then Walid pays $1.25x$.",
         r"Farid pays $0.90 \times 1.25x = 1.125x$.",
         r"Total: $x + 1.25x + 1.125x = 3.375x = 270{,}000$, so $x = 80{,}000$.",
         r"Farid: $1.125 \times 80{,}000 = 90{,}000$. Correct answer: **90,000**."],
        refimg="Memo_File_2-4"),
    cmp("Memo File 2", "algebra", "hard", r"Compare the two quantities.",
        r"Quantity A: $\sqrt{6+\sqrt{11}} - \sqrt{6-\sqrt{11}}$",
        r"Quantity B: $2$", "b",
        [r"Let $u$ be Quantity A. Square it: $u^2 = (6+\sqrt{11}) + (6-\sqrt{11}) - 2\sqrt{(6+\sqrt{11})(6-\sqrt{11})}$.",
         r"$(6+\sqrt{11})(6-\sqrt{11}) = 36 - 11 = 25$, so $u^2 = 12 - 2(5) = 2$.",
         r"$u = \sqrt{2} \approx 1.41 < 2$. Quantity B is greater. Correct answer: **B**."],
        refimg="Memo_File_2-4"),
    mcq("Memo File 2", "geometry", "medium",
        r"An equilateral triangle has side length 12 cm. The midpoints of its sides are joined to form four smaller triangles. Find the area of one small triangle.",
        [["a", r"$9\sqrt{3}$"], ["b", r"$\frac{9\sqrt{3}}{2}$"], ["c", "18"], ["d", r"$18\sqrt{3}$"]], "a",
        [r"Each small triangle has side $\frac{12}{2} = 6$ cm.",
         r"Area of an equilateral triangle: $\frac{\sqrt{3}}{4} \times 6^2 = \frac{36\sqrt{3}}{4} = 9\sqrt{3}$.",
         r"Correct answer: **$9\sqrt{3}$**."],
        diagram="equilateral-12.svg", refimg="Memo_File_2-5"),
    mcq("Memo File 2", "foundations", "medium",
        r"How many paper notes do you get when you convert 7,777 riyals to Bahraini dinars at a rate of 10 riyals = 1 dinar, if the bank only has 20-dinar notes?",
        [["a", "32"], ["b", "34"], ["c", "38"], ["d", "39"]], "c",
        [r"Dinars: $7{,}777 \div 10 = 777.7$ dinars.",
         r"Number of 20-dinar notes: $777.7 \div 20 = 38.885$. You cannot get a part of a note, so 38 full notes.",
         r"Correct answer: **38**."],
        refimg="Memo_File_2-5"),
    mcq("Memo File 2", "geometry", "medium",
        r"Ten non-overlapping congruent small circles are drawn along the 100 cm diameter of a large circle. Find the ratio of the area of one small circle to the area of the large circle.",
        [["a", "1:10"], ["b", "1:200"], ["c", "1:100"], ["d", "1:400"]], "c",
        [r"Small diameter: $100 \div 10 = 10$ cm, so $r = 5$ cm.",
         r"Large radius: $50$ cm.",
         r"Area ratio: $\frac{\pi \cdot 5^2}{\pi \cdot 50^2} = \frac{25}{2500} = \frac{1}{100}$.",
         r"Correct answer: **1:100**."],
        diagram="circles-10-diameter.svg", refimg="Memo_File_2-5"),
    mcq("Memo File 2", "foundations", "hard",
        r"Ahmed has 400 SR. One eighth of it is in 0.5-riyal notes. One seventh of the remainder is in 1-riyal notes. One sixth of the new remainder is in 5-riyal notes. How much money is in 5-riyal notes?",
        [["a", "20"], ["b", "25"], ["c", "40"], ["d", "50"]], "d",
        [r"First part: $400 \div 8 = 50$ SR. Remainder: $350$ SR.",
         r"Second part: $350 \div 7 = 50$ SR. Remainder: $300$ SR.",
         r"Third part: $300 \div 6 = 50$ SR.",
         r"Correct answer: **50 SR**."],
        refimg="Memo_File_2-6"),
    mcq("Memo File 2", "foundations", "medium",
        r"A man left 240,000 SR. His wife gets $\frac18$, his two daughters get $\frac23$, and his sister gets the rest. How much does the sister get?",
        [["a", "50,000"], ["b", "60,000"], ["c", "70,000"], ["d", "25,000"]], "a",
        [r"Wife: $240{,}000 \div 8 = 30{,}000$.",
         r"Daughters: $\frac{2}{3} \times 240{,}000 = 160{,}000$.",
         r"Sister: $240{,}000 - 30{,}000 - 160{,}000 = 50{,}000$.",
         r"Correct answer: **50,000 SR**."],
        refimg="Memo_File_2-6"),
    mcq("Memo File 2", "logic", "medium",
        r"There are 27 rectangles and 15 squares. Each box needs 4 rectangles and 2 squares. What is the maximum number of boxes that can be made?",
        [["a", "6"], ["b", "7"], ["c", "5"], ["d", "8"]], "a",
        [r"Rectangles allow $27 \div 4 \approx 6$ boxes.",
         r"Squares allow $15 \div 2 = 7$ boxes.",
         r"The rectangles are the limit, so at most 6 boxes. Correct answer: **6**."],
        refimg="Memo_File_2-6"),
    mcq("Memo File 2", "algebra", "easy",
        r"Ahmed's age is four times Emad's age. Emad's age is three times Khalid's age. The sum of the three ages is 32 years. How old is Emad?",
        [["a", "6"], ["b", "12"], ["c", "4"], ["d", "8"]], "a",
        [r"Let Khalid's age be $k$. Then Emad is $3k$ and Ahmed is $4(3k) = 12k$.",
         r"$k + 3k + 12k = 16k = 32$, so $k = 2$.",
         r"Emad: $3 \times 2 = 6$. Correct answer: **6**."],
        refimg="Memo_File_2-7"),
    cmp("Memo File 2", "geometry", "hard",
        r"The angles of a triangle are $3h$, $3h+10^\circ$ and $2h-40^\circ$.",
        r"Quantity A: $35$",
        r"Quantity B: the measure of the smallest angle", "a",
        [r"Sum of angles: $3h + (3h+10) + (2h-40) = 180$.",
         r"$8h - 30 = 180$, so $8h = 210$ and $h = 26.25$.",
         r"Angles: $78.75^\circ$, $88.75^\circ$, $12.5^\circ$. Smallest angle is $12.5^\circ$.",
         r"$35 > 12.5$, so Quantity A is greater. Correct answer: **A**."],
        refimg="Memo_File_2-7"),

    # ---------------- Quantative Leak ----------------
    mcq("Quantative Leak", "geometry", "medium",
        r"The area of a triangle is 60 cm². Its midpoints are joined, and two of the four small triangles are shaded. Find the shaded area.",
        [["a", "15"], ["b", "30"], ["c", "45"], ["d", "20"]], "b",
        [r"The midsegments divide the triangle into 4 equal small triangles.",
         r"Each small triangle has area $60 \div 4 = 15$.",
         r"Two shaded: $2 \times 15 = 30$. Correct answer: **30 cm²**."],
        diagram="triangle-midsegments-half.svg", refimg="Quantative_Leak-1"),
    cmp("Quantative Leak", "geometry", "medium",
        r"The area of a triangle is 24 cm². Its midpoints are joined, and one of the four small triangles is shaded.",
        r"Quantity A: the area of the shaded region",
        r"Quantity B: $6$", "c",
        [r"The four small triangles have equal area: $24 \div 4 = 6$.",
         r"Shaded area $= 6$, so both quantities are equal. Correct answer: **C**."],
        diagram="triangle-midsegments-one.svg", refimg="Quantative_Leak-1"),
    mcq("Quantative Leak", "algebra", "easy",
        r"Majed's age is one quarter of his father's age. His father is 36 years old. Majed is 3 years older than his brother Khalid. How old is Khalid?",
        [["a", "3"], ["b", "6"], ["c", "9"], ["d", "12"]], "b",
        [r"Majed: $36 \div 4 = 9$ years.",
         r"Khalid: $9 - 3 = 6$ years. Correct answer: **6**."],
        refimg="Quantative_Leak-1"),
    mcq("Quantative Leak", "algebra", "hard",
        r"If $x^2 = y^2 + 16$ and $x + y = 2$, find $x - y$.",
        [["a", "2"], ["b", "4"], ["c", "8"], ["d", "16"]], "c",
        [r"Rewrite: $x^2 - y^2 = 16$.",
         r"Factor: $(x-y)(x+y) = 16$.",
         r"Substitute $x+y=2$: $2(x-y) = 16$, so $x-y = 8$. Correct answer: **8**."],
        refimg="Quantative_Leak-1"),
    mcq("Quantative Leak", "data_analysis", "easy",
        r"A school has 105 science students in second secondary and 95 science students in third secondary. It also has 55 shara'i students in second secondary and 45 shara'i students in third secondary. What is the total number of science-track students in the two years?",
        [["a", "150"], ["b", "190"], ["c", "200"], ["d", "210"]], "c",
        [r"Science students: $105 + 95 = 200$.",
         r"The shara'i numbers are not part of the science track.",
         r"Correct answer: **200**."],
        refimg="Quantative_Leak-1"),
    mcq("Quantative Leak", "data_analysis", "medium",
        r"The bar chart shows the number of pilgrims (in thousands) for the Hajj seasons 1416 to 1421. Which statement is FALSE?",
        [["a", "The number of pilgrims fluctuated between 1416 and 1419."],
         ["b", "The highest number of pilgrims was in 1421."],
         ["c", "The number of pilgrims decreased every year from 1417 to 1420."],
         ["d", "The number of pilgrims in 1420 was less than in 1421."]], "c",
        [r"Read the bars: 1416 = 100, 1417 = 120, 1418 = 110, 1419 = 100, 1420 = 120, 1421 = 130.",
         r"From 1417 to 1420 the values are 120, 110, 100, 120: they go down then up, not down every year.",
         r"So statement C is false. Correct answer: **C**."],
        diagram="pilgrims-bars.svg", refimg="Quantative_Leak-1"),
    mcq("Quantative Leak", "geometry", "medium",
        r"In the figure, two concentric circles have centre M. The points A, M and F are collinear. The points B, M and C are collinear. If $\angle AMB = 120^\circ$, find $\angle FMC$.",
        [["a", r"$30^\circ$"], ["b", r"$45^\circ$"], ["c", r"$60^\circ$"], ["d", r"$120^\circ$"]], "c",
        [r"Angles on a straight line add to $180^\circ$.",
         r"$\angle AMB$ and $\angle FMC$ lie on the straight line AF on opposite sides of MB, so $\angle FMC = 180^\circ - 120^\circ = 60^\circ$.",
         r"Correct answer: **$60^\circ$**."],
        diagram="concentric-angles.svg", refimg="Quantative_Leak-2"),
    mcq("Quantative Leak", "data_analysis", "medium",
        r"The table shows the marks of 20 students. What percentage of the students scored 6 or less?",
        [["a", "25%"], ["b", "40%"], ["c", "50%"], ["d", "60%"]], "c",
        [r"Students who scored 6 or less: $2 + 5 + 3 = 10$.",
         r"Total students: $2+5+3+2+3+4+1 = 20$.",
         r"Percentage: $\frac{10}{20} \times 100 = 50\%$. Correct answer: **50%**."],
        diagram="marks-table.svg", refimg="Quantative_Leak-2"),
    cmp("Quantative Leak", "geometry", "easy",
        r"A rectangle is divided by one diagonal into two triangles. One triangle is shaded.",
        r"Quantity A: the area of the shaded triangle",
        r"Quantity B: the area of the unshaded triangle", "c",
        [r"The diagonal of a rectangle splits it into two congruent triangles.",
         r"Congruent triangles have equal areas. Correct answer: **C**."],
        diagram="rect-diagonal.svg", refimg="Quantative_Leak-2"),
    mcq("Quantative Leak", "data_analysis", "easy",
        r"The pie chart shows the results of students: Excellent 25%, Very good 35%, Pass 15%, Bad 15%, Fail 10%. What percentage of the students passed or did better than pass (Excellent, Very good or Pass)?",
        [["a", "60%"], ["b", "65%"], ["c", "70%"], ["d", "75%"]], "d",
        [r"Add the successful groups: $25\% + 35\% + 15\%$.",
         r"$25 + 35 + 15 = 75\%$. Correct answer: **75%**."],
        diagram="grades-pie.svg", refimg="Quantative_Leak-2"),
    mcq("Quantative Leak", "foundations", "easy",
        r"A box has 60 apples. Every group of 12 apples contains 8 bad apples. How many good apples are in the box?",
        [["a", "12"], ["b", "16"], ["c", "20"], ["d", "24"]], "c",
        [r"Number of groups: $60 \div 12 = 5$.",
         r"Good apples per group: $12 - 8 = 4$.",
         r"Total good: $5 \times 4 = 20$. Correct answer: **20**."],
        refimg="Quantative_Leak-3"),
    cmp("Quantative Leak", "geometry", "easy",
        r"In the triangle shown, the base angles are $50^\circ$ and $60^\circ$, and the top angle is $x$.",
        r"Quantity A: $x$",
        r"Quantity B: $60$", "a",
        [r"The angles of a triangle add to $180^\circ$.",
         r"$x = 180 - 50 - 60 = 70$.",
         r"$70 > 60$, so Quantity A is greater. Correct answer: **A**."],
        diagram="triangle-angles-50-60.svg", refimg="Quantative_Leak-3"),
    mcq("Quantative Leak", "algebra", "easy",
        r"Solve for $x$: $(x-1)^2 = 49$, where $x > 0$.",
        [["a", "6"], ["b", "8"], ["c", "7"], ["d", "10"]], "b",
        [r"Take the positive square root: $x - 1 = 7$ (since $x > 0$).",
         r"$x = 8$. Check: $(8-1)^2 = 49$.",
         r"Correct answer: **8**."],
        refimg="Quantative_Leak-3"),
    mcq("Quantative Leak", "data_analysis", "easy",
        r"The pie chart shows the languages spoken by 800 students. The English sector is 30%. How many students speak English?",
        [["a", "200"], ["b", "220"], ["c", "240"], ["d", "280"]], "c",
        [r"$30\%$ of $800 = 0.30 \times 800$.",
         r"$0.30 \times 800 = 240$. Correct answer: **240**."],
        diagram="languages-pie.svg", refimg="Quantative_Leak-3"),
    mcq("Quantative Leak", "geometry", "medium",
        r"You have a rectangle with perimeter 28 cm. It is divided into 5 equal parts as shown, and the side of the rectangle is 4 cm. Find the area of one part.",
        [["a", "8"], ["b", "10"], ["c", "6"], ["d", "12"]], "a",
        [r"Half the perimeter: $28 \div 2 = 14$. Total width: $14 - 4 = 10$ cm.",
         r"Each part has width $10 \div 5 = 2$ cm and height 4 cm.",
         r"Area of one part: $2 \times 4 = 8$. Correct answer: **8 cm²**."],
        diagram="rectangle-5-parts.svg", refimg="Quantative_Leak-3"),
    mcq("Quantative Leak", "algebra", "easy",
        r"Solve for $x$: $\frac{3}{x} + \frac{6}{4} = 3$",
        [["a", "-1"], ["b", "1"], ["c", "2"], ["d", "3"]], "c",
        [r"$\frac{6}{4} = 1.5$, so $\frac{3}{x} = 3 - 1.5 = 1.5$.",
         r"$3 = 1.5x$, so $x = 2$. Correct answer: **2**."],
        refimg="Quantative_Leak-4"),
    mcq("Quantative Leak", "algebra", "medium",
        r"A father is 19 years old. After 3 years, he has a son. What is the sum of their ages after 10 more years (from the son's birth)?",
        [["a", "32"], ["b", "40"], ["c", "42"], ["d", "45"]], "c",
        [r"Father's age when the son is born: $19 + 3 = 22$.",
         r"After 10 years from the birth: father $22 + 10 = 32$, son $= 10$.",
         r"Sum: $32 + 10 = 42$. Correct answer: **42**."],
        refimg="Quantative_Leak-4"),
    mcq("Quantative Leak", "logic", "medium",
        r"A box contains 30 apples: 18 green and 12 red. There are 20 good apples in total, and 8 of the good apples are red. How many green apples are spoiled?",
        [["a", "4"], ["b", "6"], ["c", "8"], ["d", "10"]], "b",
        [r"Good green apples: $20 - 8 = 12$.",
         r"Total green apples: 18.",
         r"Spoiled green: $18 - 12 = 6$. Correct answer: **6**."],
        refimg="Quantative_Leak-4"),

    # ---------------- Photo bank (Tamer tests) ----------------
    mcq("photo", "foundations", "easy",
        r"Complete the pattern: $2, 3, 5, 8, 12, x$. What is the value of $x$?",
        [["a", "12"], ["b", "17"], ["c", "15"], ["d", "18"]], "b",
        [r"Differences between consecutive terms: $+1, +2, +3, +4$.",
         r"The next difference is $+5$: $12 + 5 = 17$. Correct answer: **17**."],
        refimg="p:12081"),
    mcq("photo", "foundations", "medium",
        r"Fahd has 1,800 riyals in 500-riyal and 200-riyal notes. He has 6 notes in total. How many 200-riyal notes does he have?",
        [["a", "2"], ["b", "3"], ["c", "5"], ["d", "4"]], "d",
        [r"Let $a$ = number of 500-riyal notes, $b$ = number of 200-riyal notes. $a + b = 6$.",
         r"$500a + 200b = 1800$. Substitute $a = 6-b$: $3000 - 300b = 1800$.",
         r"$300b = 1200$, so $b = 4$. Correct answer: **4**."],
        refimg="p:12082"),
    mcq("photo", "algebra", "medium",
        r"The weight of 5 oranges equals the weight of 4 red apples, and also equals the weight of 3 green apples. What is the total weight, in oranges, of 32 red apples and 33 green apples?",
        [["a", "125"], ["b", "75"], ["c", "70"], ["d", "95"]], "d",
        [r"32 red apples $= \frac{32}{4} = 8$ groups of 4, so $8 \times 5 = 40$ oranges.",
         r"33 green apples $= \frac{33}{3} = 11$ groups of 3, so $11 \times 5 = 55$ oranges.",
         r"Total: $40 + 55 = 95$ oranges. Correct answer: **95**."],
        refimg="p:12080"),
    mcq("photo", "foundations", "easy",
        r"If 100 pens cost 10 SR, how much do 10 pens cost?",
        [["a", "1 SR"], ["b", "2 SR"], ["c", "3 SR"], ["d", "10 SR"]], "a",
        [r"One pen: $10 \div 100 = 0.10$ SR.",
         r"Ten pens: $10 \times 0.10 = 1$ SR. Correct answer: **1 SR**."],
        refimg="p:12078"),
    mcq("photo", "algebra", "easy",
        r"If $x + y = 7$ and $x$ and $y$ are positive integers, which of the following could be the value of $x$?",
        [["a", "2"], ["b", "8"], ["c", "10"], ["d", "9"]], "a",
        [r"Positive integers less than 7 are possible: $1,2,3,4,5,6$.",
         r"Only 2 is in that range. Correct answer: **2**."],
        refimg="p:12091"),
    mcq("photo", "geometry", "medium",
        r"Which of the following shapes has the largest perimeter?",
        [["a", "A circle with radius 4"],
         ["b", "A square with side 6"],
         ["c", "A rectangle with sides 8 and 6"],
         ["d", "An equilateral triangle with side 9"]], "c",
        [r"Circle: $2\pi(4) \approx 25.1$. Square: $4 \times 6 = 24$.",
         r"Rectangle: $2(8+6) = 28$. Triangle: $3 \times 9 = 27$.",
         r"28 is the largest. Correct answer: **rectangle 8 by 6**."],
        refimg="p:12095"),
    cmp("photo", "geometry", "easy",
        r"Two circles: a large circle with radius 5 and a small circle with radius 3.",
        r"Quantity A: the area of the large circle",
        r"Quantity B: four times the area of the small circle", "b",
        [r"Large area: $\pi(5)^2 = 25\pi$.",
         r"Four small areas: $4 \times \pi(3)^2 = 36\pi$.",
         r"$36\pi > 25\pi$, so Quantity B is greater. Correct answer: **B**."],
        refimg="p:12089"),
    mcq("photo", "foundations", "easy",
        r"Complete the pattern: $0.125,\ 0.325,\ 0.525,\ \ldots$",
        [["a", "0.625"], ["b", "0.725"], ["c", "0.777"], ["d", "0.925"]], "b",
        [r"Each term increases by $0.200$.",
         r"$0.525 + 0.200 = 0.725$. Correct answer: **0.725**."],
        refimg="p:12173"),
    mcq("photo", "foundations", "easy",
        r"A factory makes 8 cars in 32 days. At this rate, how many cars will it make in 24 days?",
        [["a", "8"], ["b", "6"], ["c", "10"], ["d", "4"]], "b",
        [r"Rate: $8 \div 32 = \frac{1}{4}$ car per day.",
         r"In 24 days: $24 \times \frac{1}{4} = 6$ cars. Correct answer: **6**."],
        refimg="p:12174"),
    mcq("photo", "algebra", "easy",
        r"A two-digit number has a units digit that is half of its tens digit. The sum of the digits is 9. What is the number?",
        [["a", "63"], ["b", "84"], ["c", "42"], ["d", "21"]], "a",
        [r"Let the tens digit be $t$ and the units digit be $\frac{t}{2}$. $t + \frac{t}{2} = 9$.",
         r"$\frac{3t}{2} = 9$, so $t = 6$ and units $= 3$.",
         r"The number is 63. Check: $6 + 3 = 9$ and $3$ is half of $6$. Correct answer: **63**."],
        refimg="p:12176"),
    mcq("photo", "algebra", "easy",
        r"Three times the square of a number is 27. What is one possible value of the number?",
        [["a", "9"], ["b", "6"], ["c", "3"], ["d", "27"]], "c",
        [r"$3x^2 = 27$, so $x^2 = 9$.",
         r"$x = 3$ or $x = -3$. One possible value is 3. Correct answer: **3**."],
        refimg="p:12177"),
    mcq("photo", "algebra", "medium",
        r"If $n$ is an integer, which of the following could be the value of $8n + 6$?",
        [["a", "20"], ["b", "40"], ["c", "30"], ["d", "16"]], "c",
        [r"$8n + 6$ leaves remainder 6 when divided by 8.",
         r"$30 = 8(3) + 6$, so $n = 3$ works.",
         r"20, 40 and 16 are multiples of 4 but leave remainders 4, 0 and 0. Correct answer: **30**."],
        refimg="p:12137"),
    mcq("photo", "foundations", "easy",
        r"Find the approximate value of $0.499 \times 0.75 \times 8$.",
        [["a", "3"], ["b", "4"], ["c", "5"], ["d", "6"]], "a",
        [r"Approximate: $0.499 \approx 0.5$.",
         r"$0.5 \times 0.75 \times 8 = 0.5 \times 6 = 3$. Correct answer: **3**."],
        refimg="p:12138"),
    mcq("photo", "algebra", "medium",
        r"The sum of four consecutive integers is 46. What is the largest of them?",
        [["a", "10"], ["b", "12"], ["c", "13"], ["d", "14"]], "c",
        [r"Let the integers be $n, n+1, n+2, n+3$. Sum: $4n + 6 = 46$.",
         r"$4n = 40$, so $n = 10$. The integers are 10, 11, 12, 13.",
         r"Largest is 13. Correct answer: **13**."],
        refimg="p:12138"),
    mcq("photo", "foundations", "medium",
        r"Find the sum: $700 + 850 + 990 + 650 + 300 + 150 + 10 + 350 + 310 + 690$.",
        [["a", "5000"], ["b", "4500"], ["c", "5500"], ["d", "6000"]], "a",
        [r"Pair to make 1000s: $700+300=1000$, $850+150=1000$, $990+10=1000$, $650+350=1000$, $310+690=1000$.",
         r"Total: $5 \times 1000 = 5000$. Correct answer: **5000**."],
        refimg="p:12167"),
    mcq("photo", "geometry", "medium",
        r"The area of a rectangle is 72 cm². Its length is twice its width. Find its perimeter.",
        [["a", "24 cm"], ["b", "60 cm"], ["c", "36 cm"], ["d", "40 cm"]], "c",
        [r"Let width be $w$, length $2w$: $2w^2 = 72$, so $w^2 = 36$ and $w = 6$.",
         r"Length: $12$ cm.",
         r"Perimeter: $2(12+6) = 36$ cm. Correct answer: **36 cm**."],
        refimg="p:12167"),
    mcq("photo", "algebra", "easy",
        r"The sum of the heights of Fawaz and his sister is 310 cm. Fawaz is 20 cm taller than his sister. Find Fawaz's height.",
        [["a", "145 cm"], ["b", "165 cm"], ["c", "175 cm"], ["d", "185 cm"]], "b",
        [r"Sister: $s$. Fawaz: $s + 20$. Sum: $2s + 20 = 310$.",
         r"$2s = 290$, so $s = 145$.",
         r"Fawaz: $145 + 20 = 165$ cm. Correct answer: **165 cm**."],
        refimg="p:12168"),
    cmp("photo", "algebra", "easy",
        r"Compare the two speeds.",
        r"Quantity A: Ahmed's speed if he covers 240 km in 3 hours",
        r"Quantity B: Mazn's speed if she covers 375 km in 5 hours", "a",
        [r"Ahmed: $240 \div 3 = 80$ km/h.",
         r"Mazn: $375 \div 5 = 75$ km/h.",
         r"$80 > 75$, so Quantity A is greater. Correct answer: **A**."],
        refimg="p:12169"),
    dict(mcq("photo", "foundations", "medium",
        r"The ratio of two numbers is $4:3$ and their difference is 150. What is the first number?",
        [["a", "900"], ["b", "600"], ["c", "1200"], ["d", "450"]], "b",
        [r"Let the numbers be $4k$ and $3k$. Difference: $k = 150$.",
         r"First number: $4 \times 150 = 600$. Correct answer: **600**."],
        refimg="p:12143"), skip_dedupe=True),
    mcq("photo", "geometry", "medium",
        r"A rectangle has length 6 cm. Its area equals the area of a triangle with sides 6, 8 and 10 cm. Find the perimeter of the rectangle.",
        [["a", "20 cm"], ["b", "40 cm"], ["c", "36 cm"], ["d", "30 cm"]], "a",
        [r"The triangle is right-angled ($6^2+8^2=10^2$). Area: $\frac12 \times 6 \times 8 = 24$ cm².",
         r"Rectangle width: $24 \div 6 = 4$ cm.",
         r"Perimeter: $2(6+4) = 20$ cm. Correct answer: **20 cm**."],
        refimg="p:12140"),
    mcq("photo", "foundations", "medium",
        r"Muhammad wants to divide his money equally among 8, 9 or 12 people with no remainder. Which amount works?",
        [["a", "440 SR"], ["b", "480 SR"], ["c", "864 SR"], ["d", "434 SR"]], "c",
        [r"Need a multiple of $\text{LCM}(8,9,12) = 72$.",
         r"Check the choices: $864 = 72 \times 12$.",
         r"480 is not divisible by 9. Correct answer: **864 SR**."],
        refimg="p:12142"),
    mcq("photo", "logic", "easy",
        r"A factory makes oatmeal cookies, then chocolate, then vanilla, then fruits, and repeats. What flavour is the 46th cake?",
        [["a", "Oatmeal"], ["b", "Chocolate"], ["c", "Vanilla"], ["d", "Fruits"]], "b",
        [r"The cycle has 4 flavours. $46 \div 4 = 11$ remainder 2.",
         r"The 2nd item in the cycle is chocolate. Correct answer: **Chocolate**."],
        refimg="p:12144"),
    mcq("photo", "foundations", "easy",
        r"A 0.004-litre container is used to fill a 4-litre container. How many times must the small container be used?",
        [["a", "400"], ["b", "3000"], ["c", "1000"], ["d", "1500"]], "c",
        [r"$4 \div 0.004 = 1000$.",
         r"Correct answer: **1000**."],
        refimg="p:12148"),
    mcq("photo", "data_analysis", "easy",
        r"The ratio of successful students to failed students is $1:4$. What percentage of the students succeeded?",
        [["a", "20%"], ["b", "25%"], ["c", "40%"], ["d", "80%"]], "a",
        [r"Total parts: $1 + 4 = 5$.",
         r"Successful share: $\frac{1}{5} \times 100 = 20\%$. Correct answer: **20%**."],
        refimg="p:12149"),
    mcq("photo", "foundations", "medium",
        r"Ahmed drives for 6 hours and takes breaks that total $3 \times \frac12$ hour. He arrives at 7:30 PM. When did he leave?",
        [["a", "12:00 PM"], ["b", "2:00 PM"], ["c", "1:00 PM"], ["d", "11:00 AM"]], "a",
        [r"Breaks: $3 \times 30 = 90$ minutes $= 1.5$ hours.",
         r"Total trip time: $6 + 1.5 = 7.5$ hours.",
         r"Leave time: $7{:}30\text{ PM} - 7\text{ h }30\text{ min} = 12{:}00\text{ PM}$. Correct answer: **12:00 PM**."],
        refimg="p:12159"),
    mcq("photo", "logic", "easy",
        r"There are 83 students. Each bus fits 24 students. What is the minimum number of buses needed to carry all the students?",
        [["a", "6"], ["b", "4"], ["c", "3"], ["d", "5"]], "b",
        [r"$83 \div 24 = 3$ remainder 11.",
         r"3 full buses carry 72; the remaining 11 need one more bus: $3 + 1 = 4$. Correct answer: **4**."],
        refimg="p:12160"),
    mcq("photo", "foundations", "easy",
        r"If 200% of a number is 200, what is the number?",
        [["a", "50"], ["b", "400"], ["c", "150"], ["d", "100"]], "d",
        [r"$200\% = 2$, so $2x = 200$.",
         r"$x = 100$. Correct answer: **100**."],
        refimg="p:12163"),
    mcq("photo", "foundations", "easy",
        r"Ahmed covers one quarter of a distance in half an hour. How long does it take him to cover the whole distance at the same speed?",
        [["a", "1 hour"], ["b", "1.5 hours"], ["c", "2 hours"], ["d", "2.5 hours"]], "c",
        [r"One quarter takes 0.5 hours.",
         r"Four quarters take $4 \times 0.5 = 2$ hours. Correct answer: **2 hours**."],
        refimg="p:12099"),
    mcq("photo", "foundations", "easy",
        r"If 65% of the students attended a party and the school has 300 students, how many students attended?",
        [["a", "175"], ["b", "185"], ["c", "195"], ["d", "205"]], "c",
        [r"$65\% = 0.65$.",
         r"$0.65 \times 300 = 195$. Correct answer: **195**."],
        refimg="p:12175"),
]

# ---------------------------------------------------------------- build -----
def normalize(text):
    t = re.sub(r"\\[a-zA-Z]+", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()

def tokens(norm):
    return set(norm.split())

def main():
    if os.path.isdir(REF_OUT):
        for fn in os.listdir(REF_OUT):
            os.remove(os.path.join(REF_OUT, fn))
    bank = json.load(open(BANK, encoding="utf-8"))
    existing = []
    for m in bank["modules"]:
        if m["id"] == "mod-q8":
            continue
        for q in m["questions"]:
            existing.append((q["id"], normalize(q["promptText"])))

    accepted = []
    skipped = []
    seen = set()
    for cand in QUESTIONS:
        norm = normalize(cand["prompt"])
        if not norm or norm in seen:
            skipped.append((cand["ref"], norm[:70], "duplicate inside new module"))
            continue
        seen.add(norm)
        dup = None
        if cand.get("skip_dedupe"):
            accepted.append(cand)
            continue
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
            skipped.append((cand["ref"], norm[:70], f"matches {dup}"))
            continue
        # near duplicate inside the accepted set
        inner = None
        for a in accepted:
            an = normalize(a["prompt"])
            ratio = difflib.SequenceMatcher(None, norm, an).ratio()
            if ratio >= 0.86:
                inner = (a["ref"], round(ratio, 3))
                break
        if inner:
            skipped.append((cand["ref"], norm[:70], f"near-duplicate of new item ({inner})"))
            continue
        accepted.append(cand)

    topic_titles = {
        "foundations": "Arithmetic & Foundations",
        "algebra": "Algebra",
        "geometry": "Geometry",
        "data_analysis": "Data Analysis",
        "logic": "Logic & Problem Solving",
    }

    ref_used = {}
    questions = []
    counters = {"mcq": 0, "comparison": 0}
    for c in accepted:
        counters[c["type"]] += 1
        qid = f"EXP-{'MCQ' if c['type'] == 'mcq' else 'CMP'}-{counters[c['type']]:03d}"
        # reference image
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
                src = os.path.join(PDF_DIR, refimg + ".png")
            if src and os.path.exists(src):
                dst = os.path.join(REF_OUT, qid + ".jpg")
                im = Image.open(src).convert("RGB")
                maxw = 760 if refimg.startswith("p:") else 680
                if im.width > maxw:
                    im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
                im.save(dst, "JPEG", quality=82, optimize=True)
                ref_url = f"expected-reference/{qid}.jpg"
            else:
                print("WARN missing reference source for", qid, refimg)
        steps = c["steps"]
        explanation = "\n\n".join(steps)
        v1 = re.sub(r"^Quantity [AB]:\s*", "", c.get("value1") or "")
        v2 = re.sub(r"^Quantity [AB]:\s*", "", c.get("value2") or "")
        base = {
            "id": qid,
            "number": len(questions) + 1,
            "moduleId": "mod-q8",
            "moduleNumber": 8,
            "moduleTitle": MODULE_TITLE,
            "type": c["type"],
            "problemTypes": ["comparison" if c["type"] == "comparison" else "multiple_choice"],
            "passageId": None,
            "promptText": c["prompt"] if c["type"] != "comparison" else (
                c["prompt"] + "\n\nQuantity A: " + v1 + "\n\nQuantity B: " + v2
            ),
            "promptHtml": "",
            "comparisonStem": c["prompt"] if c["type"] == "comparison" else None,
            "comparisonValue1": v1 if c["type"] == "comparison" else None,
            "comparisonValue2": v2 if c["type"] == "comparison" else None,
            "choices": [{"label": l, "text": t} for l, t in (CMP_CHOICES if c["type"] == "comparison" else c["choices"])],
            "correctLabel": c["correct"],
            "answerSource": "manual_review",
            "note": "",
            "explanation": explanation,
            "explanationSteps": steps,
            "imageUrl": f"expected-images/{c['diagram']}" if c.get("diagram") else None,
            "referenceImageUrl": ref_url,
            "topic": c["topic"],
            "lesson": "exp-" + c["topic"],
            "lessonTitle": topic_titles[c["topic"]],
            "difficulty": c["difficulty"],
            "timeLimitSeconds": 75,
            "initialStatus": "unsolved",
        }
        questions.append(base)

    lessons = []
    for topic, title in topic_titles.items():
        lessons.append({"id": "exp-" + topic, "title": title, "count": sum(1 for q in questions if q["topic"] == topic)})
    lessons = [l for l in lessons if l["count"] > 0]

    module = {
        "id": "mod-q8",
        "number": 8,
        "title": MODULE_TITLE,
        "nickname": "The Leak Vault",
        "memoryStory": None,
        "score": None,
        "flaggedCount": 0,
        "passages": [],
        "questions": questions,
        "takeaways": [
            {"title": "Expected, not guaranteed", "text": "These items come from shared community revision leaks. They are useful practice, but the real exam is random. Learn the method, not only the answer."},
            {"title": "One clean path per item", "text": "Every question here was re-solved, de-duplicated against the main bank, and paired with a clean diagram and the original reference."},
        ],
        "lessons": lessons,
    }

    bank["modules"] = [m for m in bank["modules"] if m["id"] != "mod-q8"] + [module]
    ids = set()
    for m in bank["modules"]:
        for q in m["questions"]:
            ids.add(q["id"])
    bank["totalUnique"] = len(ids)
    with open(BANK, "w", encoding="utf-8") as f:
        json.dump(bank, f, ensure_ascii=False, separators=(",", ":"))

    report = []
    report.append(f"Accepted: {len(questions)} new questions (module 8)")
    report.append("By topic: " + str(dict(Counter(q['topic'] for q in questions))))
    report.append("By type: " + str(dict(Counter(q['type'] for q in questions))))
    report.append(f"With clean diagram: {sum(1 for q in questions if q['imageUrl'])}")
    report.append(f"With reference image: {sum(1 for q in questions if q['referenceImageUrl'])}")
    report.append(f"Skipped duplicates: {len(skipped)}")
    for s in skipped:
        report.append("  SKIP: " + str(s))
    out = "\n".join(report)
    open("/tmp/qvid/module_report.txt", "w").write(out)
    print(out)

if __name__ == "__main__":
    main()
