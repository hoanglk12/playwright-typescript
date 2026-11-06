"""Export every "Proposed Xray steps" block in the GRA-3859 report to one Excel workbook.

Usage: python .claude/skills/revise-xray-test-case/scripts/export-proposed-xlsx.py
           Guideline/GRA-3859-e2e-traceability.html Guideline/GRA-3859-proposed-xray-steps.xlsx

Needs openpyxl 3.1 or newer (pip install openpyxl).

Sheets: Tests (one row per card), Steps (one row per step), and one reference sheet per card
holding its "Expected ..." table. Bold text from the report stays bold in the cells.
"""
import math
import re
import sys
from html import unescape
from html.parser import HTMLParser

from openpyxl import Workbook
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.hyperlink import Hyperlink

FONT = 'Arial'
SIZE = 10
HEADER_FILL = PatternFill('solid', fgColor='1F3864')
KEY_FILL = PatternFill('solid', fgColor='E8EEF7')
THIN = Side(style='thin', color='BFBFBF')
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical='top')


class Runs(HTMLParser):
    """Turn an HTML fragment into (text, bold) runs. <br> becomes a line break."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.runs, self.bold = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ('strong', 'b'):
            self.bold += 1
        elif tag == 'br':
            self.runs.append(['\n', False])

    def handle_endtag(self, tag):
        if tag in ('strong', 'b'):
            self.bold -= 1

    def handle_data(self, data):
        self.runs.append([re.sub(r'\s+', ' ', data), self.bold > 0])


def runs_of(fragment):
    p = Runs()
    p.feed(fragment)
    merged = []
    for text, bold in p.runs:
        # A space-only run between two bold runs is written as <t> </t>, which Excel rejects.
        if merged and (merged[-1][1] == bold or not text.strip()):
            merged[-1][0] += text
        else:
            merged.append([text, bold])
    # Trim spaces around line breaks and at the ends, then drop empty runs.
    for r in merged:
        r[0] = re.sub(r' *\n *', '\n', r[0])
    if merged:
        merged[0][0] = merged[0][0].lstrip()
        merged[-1][0] = merged[-1][0].rstrip()
    return [(t, b) for t, b in merged if t]


def plain(fragment):
    return ''.join(t for t, _ in runs_of(fragment))


def rich(fragment):
    runs = runs_of(fragment)
    if not any(b for _, b in runs):
        return ''.join(t for t, _ in runs)
    return CellRichText(*[TextBlock(InlineFont(rFont=FONT, sz=SIZE, b=b), t) for t, b in runs])


def cells_of(row_html, tag):
    return re.findall(rf'<{tag}>(.*?)</{tag}>', row_html, re.S)


def parse_table(table_html):
    head = cells_of(re.search(r'<thead><tr>(.*?)</tr>', table_html, re.S).group(1), 'th')
    rows = [cells_of(r, 'td') for r in re.findall(r'<tr>(.*?)</tr>', table_html.split('<tbody>', 1)[1], re.S)]
    return [plain(h) for h in head], rows


def parse_report(path):
    html = open(path, encoding='utf-8').read()
    cards = []
    for m in re.finditer(r"<article class='test' id='([^']+)'(.*?)</article>", html, re.S):
        key, art = m.group(1), m.group(2)
        block = re.search(r"<details class='xsteps proposed'[^>]*>(.*?)</details>", art, re.S)
        if not block:
            continue
        block = block.group(1)
        summary = unescape(re.search(r'<summary>(.*?)</summary>', block, re.S).group(1))
        paras = re.findall(r'<p>(.*?)</p>', block, re.S)
        tables = [parse_table(t) for t in re.findall(r"<table class='steps'>(.*?)</table>", block, re.S)]
        steps_table = next(t for t in tables if t[0][:1] == ['#'])
        ref_tables = [t for t in tables if t is not steps_table]
        cards.append({
            'key': key,
            'title': plain(re.search(r'<h3[^>]*>(.*?)</h3>', art, re.S).group(1)),
            'steps_count': int(re.search(r'(\d+) steps', summary).group(1)),
            'drafted': re.search(r'drafted (\d{4}-\d{2}-\d{2})', summary).group(1),
            'precondition': re.sub(r'^<strong>Precondition:</strong>\s*', '', paras[0]),
            'ref_note': paras[1] if len(paras) > 1 else None,
            'ref_tables': ref_tables,
            'steps': steps_table[1],
        })
    return cards


def line_count(value, width):
    """Rough wrapped line count, used to size rows since openpyxl can't autofit."""
    if isinstance(value, CellRichText):
        text = ''.join(b.text if isinstance(b, TextBlock) else b for b in value)
    else:
        text = '' if value is None else str(value)
    chars = max(width * 0.95, 1)
    # Capitals run wider than the column-width unit (VANS store names wrap a line early otherwise).
    wide = lambda line: len(line) + 0.3 * sum(ch.isupper() for ch in line)
    return sum(max(1, math.ceil(wide(line) / chars)) for line in text.split('\n'))


def write_sheet(ws, headers, widths, rows, key_cols=(), start=1):
    for col, (h, w) in enumerate(zip(headers, widths), start=1):
        ws.column_dimensions[ws.cell(start, col).column_letter].width = w
        c = ws.cell(start, col, h)
        c.font = Font(name=FONT, size=SIZE, bold=True, color='FFFFFF')
        c.fill = HEADER_FILL
        c.alignment = WRAP
        c.border = BORDER
    ws.row_dimensions[start].height = 15 * max(line_count(h, w) for h, w in zip(headers, widths))
    for r, values in enumerate(rows, start=start + 1):
        for col, (v, w) in enumerate(zip(values, widths), start=1):
            c = ws.cell(r, col, v)
            c.font = Font(name=FONT, size=SIZE, bold=col in key_cols)
            c.alignment = WRAP
            c.border = BORDER
            if col in key_cols:
                c.fill = KEY_FILL
        ws.row_dimensions[r].height = 13.5 * max(line_count(v, w) for v, w in zip(values, widths)) + 4
    ws.freeze_panes = ws.cell(start + 1, 1)
    ws.auto_filter.ref = f'A{start}:{ws.cell(start + len(rows), len(headers)).coordinate}'


def build(cards, out):
    wb = Workbook()

    tests = wb.active
    tests.title = 'Tests'
    write_sheet(
        tests,
        ['Test key', 'Title', 'Steps', 'Drafted', 'Status', 'Precondition', 'Reference table'],
        [11, 30, 7, 11, 14, 70, 26],
        [[c['key'], c['title'], c['steps_count'], c['drafted'], 'Not yet in Xray', rich(c['precondition']),
          f"{c['key']} reference" if c['ref_tables'] else 'None'] for c in cards],
        key_cols=(1,),
    )
    for r, c in enumerate(cards, start=2):
        if c['ref_tables']:
            link = tests.cell(r, 7)
            link.hyperlink = Hyperlink(ref=link.coordinate, location=f"'{c['key']} reference'!A1")
            link.font = Font(name=FONT, size=SIZE, color='0563C1', underline='single')

    steps = wb.create_sheet('Steps')
    write_sheet(
        steps,
        ['Test key', 'Title', '#', 'Action', 'Data', 'Expected Result'],
        [11, 22, 5, 42, 46, 72],
        [[c['key'], c['title'], int(plain(s[0])), rich(s[1]), rich(s[2]), rich(s[3])] for c in cards for s in c['steps']],
        key_cols=(1,),
    )
    # A heavier line where each test starts, so the cards read as groups.
    first = 2
    for c in cards:
        for col in range(1, 7):
            cell = steps.cell(first, col)
            cell.border = Border(left=THIN, right=THIN, bottom=THIN, top=Side(style='medium', color='1F3864'))
        first += len(c['steps'])

    for c in cards:
        for head, rows in c['ref_tables']:
            ws = wb.create_sheet(f"{c['key']} reference")
            ws.append([f"{c['key']} · {c['title']}"])
            ws['A1'].font = Font(name=FONT, size=12, bold=True)
            ws.append([rich(c['ref_note']) if c['ref_note'] else ''])
            ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(head))
            ws['A2'].alignment = WRAP
            ws['A2'].font = Font(name=FONT, size=SIZE)
            ws.row_dimensions[2].height = 13.5 * line_count(plain(c['ref_note'] or ''), 22 * len(head)) + 4
            # Size each column to its longest line, so URLs stay on one line instead of wrapping mid-word.
            longest = [max(len(line) for v in col for line in plain(v).split('\n')) for col in zip(*rows)]
            # Bold capitals run wider than the character count suggests.
            widths = [16] + [min(64, max(24, math.ceil(n * 1.15) + 4)) for n in longest[1:]]
            write_sheet(ws, head, widths, [[rich(v) for v in row] for row in rows], key_cols=(1,), start=4)

    wb.active = 0
    wb.save(out)


if __name__ == '__main__':
    report, out = sys.argv[1], sys.argv[2]
    cards = parse_report(report)
    build(cards, out)
    for c in cards:
        print(f"{c['key']}: {len(c['steps'])} steps (summary says {c['steps_count']}), {len(c['ref_tables'])} reference table(s)")
    print('Saved', out)
