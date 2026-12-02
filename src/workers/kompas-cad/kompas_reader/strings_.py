"""Length-prefixed UTF-16LE strings: u32 char count followed by UTF-16LE code units.
Chars 0x01..0x03 are used as in-text control codes (observed in stamp/dimension texts)."""
import struct

from .limits import LimitError


def _ok(c):
    return (c >= 0x20 and c not in (0xFFFF, 0xFFFE) and not (0xD800 <= c < 0xE000)) or c in (1, 2, 3)


def u32_strings(r: bytes, minlen: int = 1, maxlen: int = 4000):
    out = []
    i = 0
    n = len(r)
    examined_chars = 0
    accepted_chars = 0
    while i + 4 <= n:
        k = struct.unpack_from('<I', r, i)[0]
        if minlen <= k <= maxlen and i + 4 + 2 * k <= n:
            examined_chars += k
            if examined_chars > 2_000_000:
                raise LimitError
            cs = struct.unpack_from('<%dH' % k, r, i + 4)
            if all(_ok(c) for c in cs) and any(c >= 0x21 for c in cs):
                accepted_chars += k
                if len(out) >= 16_384 or accepted_chars > 256_000:
                    raise LimitError
                out.append((i, ''.join(map(chr, cs))))
                i += 4 + 2 * k
                continue
        i += 1
    return out


def clean(s: str) -> str:
    """Strip in-text control codes."""
    return ''.join(ch for ch in s if ord(ch) >= 0x20).strip()
