"""Title block (основная надпись) extraction.

Observed (see NOTEBOOK.md, entries S1-S6): every sheet stores a "stamp" record that
starts right after the layout-library path (…\\graphic.lyt) and contains cells.
A cell begins with a header that ends in  01 <nlines> 00 00 00 [00 00 00 00]  followed
by the first text line (u32 length + UTF-16LE). The cell number sits before it:
  flat KF / ZIP<=v23 : u16 at -6 from the 01 byte  (low 14 bits = cell, top 2 bits = flags)
  ZIP v24            : u32 at -10 from the 01 byte, u16 flags at -2
Cell numbers coincide with GOST 2.104 graph numbers (1 наименование, 2 обозначение, ...).
Following lines of the same cell have no header (just style record + string).
"""
import re
import struct

from .limits import MAX_SHEETS, LimitError
from .strings_ import u32_strings, clean

LYTS = ('.lyt'.encode('utf-16-le'), '.LYT'.encode('utf-16-le'))

# GOST 2.104 graph -> field name (verified on samples against PDFs, see notebook)
CELL_FIELDS = {
    1: 'naimenovanie',      # наименование изделия + наименование документа
    2: 'oboznachenie',      # обозначение документа
    3: 'material',          # материал
    5: 'massa',             # масса
    6: 'masshtab',          # масштаб
    7: 'list',              # порядковый номер листа
    8: 'listov',            # всего листов
    9: 'organizaciya',      # организация / кафедра, группа
    110: 'razrabotal',      # фамилия «Разраб.»
    111: 'proveril',        # фамилия «Пров.»
    112: 'tkontr',
    114: 'n_kontrol',
    115: 'utverdil',
    32: 'format',
    40: 'litera_1', 41: 'litera_2', 42: 'litera_3',
    130: 'data_razrab', 131: 'data_prov',
    43: 'file_path', 44: 'file_name',
    45: 'oboznachenie_povernutoe',   # graph 26 (rotated designation) in KOMPAS numbering
}

END_MARKERS = ('2.104-', '2.106-', 'Чертеж констр', 'Default', 'Лит-Масса-Масштаб')
FONT_TAIL = b'\x00\x00\x80\x3f'
_INLINE_FONT = re.compile(rb'\x02\x00\x39\x3a..\x01\x01\x00', re.S)

# In this observed specification form the file may retain drawing-only cells
# from a template, even though those cells are not printed.
_SPEC_FORM_96 = re.compile(r'^Спецификация\. (?:Первый лист|Посл\. листы)\. ГОСТ 2\.106-96 Ф1а?\.$')


def _cell_header(r, o):
    """Return (cell, flags, nlines, variant) if a cell header ends right before offset o
    (o = position of the u32 length of the first line)."""
    for z, var in ((7, 'L'), (3, 'S')):
        p = o - z
        if p < 20 or r[p:o] != b'\0' * z or r[p - 2] != 1:
            continue
        nlines = r[p - 1]
        if r[p - 4:p - 2] == b'\0\0':
            u = struct.unpack_from('<H', r, p - 6)[0]
            if u & 0x3FFF:
                return (u & 0x3FFF, u >> 14, nlines, 'u16/' + var)
        fl = struct.unpack_from('<H', r, p - 4)[0]
        if fl <= 3 and r[p - 8:p - 4] == b'\0\0\0\0':
            c = struct.unpack_from('<I', r, p - 12)[0]
            if 0 < c < 0x4000:
                return (c, fl, nlines, 'u32/' + var)
    return None


def _bare_header_positions(r):
    """Headers whose first item is not a plain string (e.g. scale with inline codes)."""
    out = []
    for m in re.finditer(rb'([\x01-\xff][\x00-\x3f]|[\x00-\xff][\x00\x40\x80\xc0])\x00\x00\x01([\x01-\x10])\x00\x00\x00', r):
        u = struct.unpack_from('<H', r, m.start())[0]
        c = u & 0x3FFF
        if c in CELL_FIELDS:
            out.append((m.start(), c))
    return out


_BARE_VALID = {
    6: re.compile(r'^\s*\d+([,.]\d+)?\s*:\s*\d+([,.]\d+)?\s*$'),   # scale
    5: re.compile(r'^\s*[\d,.\-]+\s*$'),                            # mass
    7: re.compile(r'^\s*\d{1,3}\s*$'), 8: re.compile(r'^\s*\d{1,3}\s*$'),
}


def _bare_ok(cell, s):
    """Bare (header-less) attachment is only trusted for short, format-checkable cells."""
    v = _BARE_VALID.get(cell)
    return bool(v and v.match(clean(s)))


def _is_style_text(r, o, s):
    end = o + 4 + 2 * len(s)
    return (r[o - 4:o] == FONT_TAIL
            or (_INLINE_FONT.fullmatch(r[o - 9:o]) and r[end:end + 8] == b'\0' * 4 + FONT_TAIL)
            or re.fullmatch(r'[a-z][A-Za-z]*', s))


def extract_stamps(blob_data: bytes, blob_origin: str, region: int = 30000, anchorless: bool = False):
    """Return list of stamps; each stamp = dict cell -> {lines:[...], offsets:[...], hdr}.
    anchorless=True: blob has no layout path (seen in some ZIP v2x files where the stamp
    record sits in its own zlib chunk); parse the whole blob, require >=3 known cells."""
    stamps = []
    start = 0
    seen_regions = []
    anchors = 0
    while True:
        cands = [x for x in (blob_data.find(t, start) for t in LYTS) if x >= 0]
        if anchorless and start == 0 and not cands:
            cands = [0]
        if not cands:
            break
        anchors += 1
        if anchors > 1024:
            raise LimitError
        L = min(cands)
        start = L + 1
        if any(a <= L < b for a, b in seen_regions):
            continue
        seg = blob_data[L:L + region]
        cells = {}
        cur = None
        last_end = None
        end_at = len(seg)
        layout = None
        strs = u32_strings(seg)
        for o, s in strs:
            if any(mk in s for mk in END_MARKERS):
                end_at = o
                layout = s
                break
            if '.lyt' in s.lower():
                continue
            h = _cell_header(seg, o)
            if h:
                cell, fl, nl, var = h
                if cell in cells and cell in CELL_FIELDS and cell < 1000:
                    # same cell again -> next sheet's stamp in the same record group
                    if len(stamps) >= MAX_SHEETS:
                        raise LimitError
                    stamps.append({'origin': blob_origin, 'offset': L, 'cells': cells})
                    cells = {}
                cur = cell
                d = cells.setdefault(cell, {'lines': [], 'offsets': [], 'hdr': var, 'nlines': nl})
                d['lines'].append(s)
                d['offsets'].append(L + o)
                last_end = o + 4 + 2 * len(s)
                continue
            if _is_style_text(seg, o, s):
                continue  # font name / attribute keys
            if cur is not None and last_end is not None and o - last_end < 400 \
                    and len(cells[cur]['lines']) < max(cells[cur]['nlines'], 1) + 0:
                cells[cur]['lines'].append(s)
                cells[cur]['offsets'].append(L + o)
                last_end = o + 4 + 2 * len(s)
                continue
            # orphan string: maybe belongs to a bare header (cell whose first item is not a string)
            bare = [c for p, c in _bare_header_positions(seg[max(0, o - 200):o])]
            if bare and bare[-1] not in cells and _bare_ok(bare[-1], s):
                c = bare[-1]
                cells[c] = {'lines': [s], 'offsets': [L + o], 'hdr': 'bare', 'nlines': 1}
                cur = c
                last_end = o + 4 + 2 * len(s)
        seen_regions.append((L, L + end_at))
        if anchorless and len([c for c in cells if c in CELL_FIELDS]) < 3:
            cells = {}
            stamps = [st for st in stamps if len([c for c in st['cells'] if c in CELL_FIELDS]) >= 3]
        if cells:
            if len(stamps) >= MAX_SHEETS:
                raise LimitError
            stamps.append({'origin': blob_origin, 'offset': L, 'cells': cells, 'layout': layout})
    return stamps


def stamp_fields(stamp):
    out = {}
    for cell, d in stamp['cells'].items():
        if cell == 6 and _SPEC_FORM_96.fullmatch(stamp.get('layout') or ''):
            continue
        name = CELL_FIELDS.get(cell)
        if not name:
            continue
        lines = [clean(x) for x in d['lines']]
        lines = [x for x in lines if x]
        if not lines:
            continue
        val = ' '.join(lines)
        conf = 0.95 if d['hdr'] != 'bare' else 0.7
        if len(d['lines']) < d['nlines']:
            conf -= 0.15   # fewer lines recovered than header announces
        out[name] = {'value': val, 'confidence': round(conf, 2),
                     'source': f"{stamp['origin']} +0x{d['offsets'][0]:x} cell {cell} ({d['hdr']})"}
    return out


# ---- specification (.spw) variant: cell number is a TRAILER after the cell text ----
_SPW_START = re.compile(rb'\x01\x01([\x01-\x10])\x00{7}\x01')
_SPW_TRAIL = re.compile(rb'\xff\xff\xff\xff\x00(..)(?:\x00{4}|\xff{4})', re.S)


def extract_stamps_trailer(blob_data: bytes, blob_origin: str):
    """Spec documents (observed on ZIP .spw/.cdw-spec samples): stamp record =
    sequence of [01 01 n 00*7 01][lines...][ff ff ff ff 00 <u16 cell> 00*5]."""
    trails = []
    for m in _SPW_TRAIL.finditer(blob_data):
        if len(trails) >= 16_384:
            raise LimitError
        trails.append((m.start(), struct.unpack('<H', m.group(1))[0] & 0x3FFF))
    known = [c for _, c in trails if c in CELL_FIELDS]
    if len(set(known)) < 3 and not (set(known) & {1, 2} and len(blob_data) < 20000):
        return []
    strs = u32_strings(blob_data)
    stamps = []
    cells = {}
    pending = []   # (offset, string) since last trailer
    ti = 0
    events = sorted([(o, 's', s) for o, s in strs] + [(o, 't', c) for o, c in trails])
    for o, kind, v in events:
        if kind == 's':
            if _is_style_text(blob_data, o, v):
                continue
            if any(mk in v for mk in END_MARKERS):
                continue
            pending.append((o, v))
        else:
            if pending:
                if v in cells and v in CELL_FIELDS:
                    if len(stamps) >= MAX_SHEETS:
                        raise LimitError
                    stamps.append({'origin': blob_origin, 'offset': cells[next(iter(cells))]['offsets'][0], 'cells': cells})
                    cells = {}
                cells[v] = {'lines': [x for _, x in pending], 'offsets': [x for x, _ in pending],
                            'hdr': 'trailer', 'nlines': len(pending)}
            pending = []
    if cells:
        if len(stamps) >= MAX_SHEETS:
            raise LimitError
        stamps.append({'origin': blob_origin, 'offset': cells[next(iter(cells))]['offsets'][0], 'cells': cells})
    return stamps
