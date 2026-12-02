"""Dimension text extraction (clean-room, see NOTEBOOK.md, entries D1-D4).

Dimension text record observed in all container kinds/versions:
  ... f32 x, f32 y, u8, 00 80 3f 00 <flags> 00 00 01 <u32 n><UTF-16 nominal> ...
flags bits (empirical): 0x01 prefix text string first, 0x02 nominal present,
0x04 tolerance/deviation string present, 0x10/0x20 symbol-like flags (not a decoded symbol).
"""
import re, struct

from .limits import MAX_DIMS, LimitError

SIG = re.compile(rb'\x00\x80\x3f\x00([\x00-\xff])\x00\x00\x01', re.S)
_NUMBER = r'[0-9]+(?:[,.][0-9]+)?'
_NUM = re.compile(_NUMBER)
_DEV = re.compile(r'[+\-−]?' + _NUMBER)
_FIT_CODE = r'[A-Za-z]{1,2}[0-9]{1,2}'
_FIT = re.compile(_FIT_CODE)
# Fits explicitly written inline in the nominal text in the observed corpus.
# Leave other constructs (e.g. threads, angles, compound dimensions) untouched.
_INLINE_CODE = r'(?:js|JS|[dfhkmpDFHKMP])[0-9]{1,2}'
_INLINE_FIT = re.compile(rf'({_NUMBER})\s*({_INLINE_CODE}(?:/{_INLINE_CODE})?)')
_PARENTHESIZED_FIT = re.compile(rf'({_FIT_CODE})\((.*)\)')
# Observed between the nominal and tolerance strings, not a resync window.
_TOLERANCE_FRAME = b'\x01' + b'\x00' * 9 + b'\x01'


def _str_at(r, o, maxlen=80):
    if not 0 <= o <= len(r) - 4:
        return None
    n = struct.unpack_from('<I', r, o)[0]
    if not 0 < n <= maxlen or o + 4 + 2 * n > len(r):
        return None
    try:
        s = r[o + 4:o + 4 + 2 * n].decode('utf-16-le')
    except UnicodeDecodeError:
        return None
    if any(ord(c) < 32 and c not in '\x01\x02\x03' for c in s):
        return None
    return s, o + 4 + 2 * n


def parse_tolerance(t):
    """Decode supported layouts without supplying a deviation for an empty slot."""
    raw = t.replace('\x01', '|')
    if t.startswith('\x01\x01') and _NUM.fullmatch(v := t[2:].strip()):
        return {'raw': raw, 'kind': 'symmetric', 'text': '±' + v, 'upper': '+' + v, 'lower': '-' + v}
    if _FIT.fullmatch(t):
        return {'raw': raw, 'kind': 'fit', 'text': t, 'fit': t}
    if match := _PARENTHESIZED_FIT.fullmatch(t):
        # Preserve the earlier observed form where parentheses enclose both slots.
        t = match[1] + match[2]
    slots = t.split('\x01')
    if len(slots) == 4 and slots[-1] == '' and (not slots[0] or _FIT.fullmatch(slots[0])):
        fit = slots[0]
        sides = {}
        for name, value in zip(('upper', 'lower'), slots[1:3]):
            value = value.strip()
            if value.startswith('(') and value.endswith(')'):
                value = value[1:-1].strip()
            if value and not _DEV.fullmatch(value):
                break
            if value:
                sides[name] = value
        else:
            if sides:
                result = {'raw': raw, 'kind': 'deviations' if len(sides) == 2 else 'deviation',
                          'text': fit + '(' + ' '.join(sides.values()) + ')', **sides}
                if fit:
                    result['fit'] = fit
                return result
    return {'raw': raw, 'kind': 'text', 'text': raw}


def extract_dimensions(doc):
    dims = []
    for bl in doc.blobs:
        r = bl.data
        for m in SIG.finditer(r):
            flags = m.group(1)[0]
            if not flags & 0x03:
                continue
            got = _str_at(r, m.end())
            if not got:
                continue
            s, end = got
            prefix = None
            if flags & 0x01:
                # first string is prefix text; nominal (if any) follows
                prefix = s
                s = None
                if flags & 0x02:
                    for k in range(0, 24):
                        if end + k < len(r) and r[end + k] == 1:
                            g = _str_at(r, end + k + 1, 40)
                            if g:
                                s, end = g
                                break
            nominal_text = s.replace('\x01', '').strip() if s else None
            nominal = nominal_text
            tol = None
            if flags & 0x04 and s and r.startswith(_TOLERANCE_FRAME, end):
                at = end + len(_TOLERANCE_FRAME)
                g = _str_at(r, at, 60)
                if g and g[0].strip('\x01 '):
                    tol = parse_tolerance(g[0])
                    tol['source'] = {'kind': 'separate_text', 'offset': at}
            if not flags & 0x04 and nominal_text and (fit := _INLINE_FIT.fullmatch(nominal_text)):
                nominal, code = fit.groups()
                tol = {'kind': 'fit', 'fit': code, 'text': code, 'raw': code,
                       'source': {'kind': 'inline_nominal'}}
            if nominal is None and prefix is None:
                continue
            numeric = bool(nominal and _NUM.fullmatch(nominal))
            conf = 0.9 if numeric else 0.5
            if flags & 0x04 and (tol is None or tol['kind'] == 'text'):
                conf -= 0.2
            if len(dims) >= MAX_DIMS:
                raise LimitError
            dims.append({
                'nominal': nominal,
                'nominal_text': nominal_text,
                'prefix_text': prefix.replace('\x01', '') if prefix else None,
                'symbol_flag': bool(flags & 0x30),
                'tolerance': tol,
                'flags': flags,
                'confidence': round(conf, 2),
                'source': {'blob': bl.name, 'offset': m.start()},
            })
    return dims
