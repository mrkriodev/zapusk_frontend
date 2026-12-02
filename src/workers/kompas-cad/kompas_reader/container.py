"""Bounded browser variant of the ZAPUSK stage 2 clean-room container reader."""
import re
import struct
import zlib
from dataclasses import dataclass, field

from .limits import (MAX_BLOBS, MAX_DECODED, MAX_FILE, MAX_MEMBER, MAX_META, MAX_ZIP_ENTRIES,
                     MAX_ZLIB_CANDIDATES, CorruptError, LimitError, UnsupportedError)


@dataclass
class Blob:
    name: str
    data: bytes
    origin: str


@dataclass
class Document:
    path: str
    kind: str
    kf_version: int | None = None
    entries: dict = field(default_factory=dict)
    blobs: list = field(default_factory=list)
    entry_names: list = field(default_factory=list)


class Budget:
    def __init__(self):
        self.decoded = 0
        self.work = 0

    def add(self, decoded):
        self.decoded += decoded
        if self.decoded > MAX_DECODED:
            raise LimitError

    def scan(self, compressed):
        # Count work even on false signatures or failed decompression attempts.
        self.work += compressed
        if self.work > MAX_DECODED:
            raise LimitError


def _inflate(source, wbits, budget, member_cap):
    """Return one stream and compressed bytes consumed, with bounded output.

    Feed small views so arbitrary trailing bytes never produce a full-size
    unused_data copy. Never use max_length=0 (which means unlimited).
    """
    state = zlib.decompressobj(wbits)
    buf = bytearray()
    view = memoryview(source)
    for p in range(0, len(view), 64 * 1024):
        part = view[p:p + 64 * 1024]
        budget.scan(len(part))
        room = min(member_cap - len(buf), MAX_DECODED - budget.decoded)
        chunk = state.decompress(part, room + 1)
        if len(chunk) > room:
            raise LimitError
        budget.add(len(chunk))
        buf.extend(chunk)
        if state.eof:
            return bytes(buf), p + len(part) - len(state.unused_data)
        if state.unconsumed_tail:
            raise LimitError
    raise CorruptError


_ZLIB = re.compile(rb'\x78[\x01\x5e\x9c\xda]')


def _split(contents, budget):
    i = 2
    for _ in range(MAX_ZLIB_CANDIDATES):
        match = _ZLIB.search(contents, i)
        if not match:
            return
        start = match.start()
        try:
            data, consumed = _inflate(memoryview(contents)[start:], 15, budget, MAX_MEMBER)
        except (zlib.error, CorruptError):
            i = start + 1
            continue
        yield start, data
        i = start + consumed
    if _ZLIB.search(contents, i):
        raise LimitError


def _directory(raw):
    # ZIP comment length is u16. Search only the region in which EOCD can end,
    # and require that its comment ends at EOF.
    end = len(raw)
    floor = max(0, end - 22 - 65535)
    while True:
        eocd = raw.rfind(b'PK\x05\x06', floor, end)
        if eocd < 0:
            raise CorruptError
        if eocd + 22 <= len(raw):
            disk, c_disk, on_disk, count, size, offset, comment = struct.unpack_from('<HHHHIIH', raw, eocd + 4)
            if eocd + 22 + comment == len(raw):
                break
        end = eocd
    if disk or c_disk or on_disk != count or count == 0xFFFF or offset == 0xFFFFFFFF or size == 0xFFFFFFFF:
        raise UnsupportedError
    if count > MAX_ZIP_ENTRIES:
        raise LimitError
    dir_end = offset + size
    if dir_end > eocd:
        raise CorruptError
    pos = offset
    records = []
    for _ in range(count):
        if pos + 46 > dir_end or not raw.startswith(b'PK\x01\x02', pos):
            raise CorruptError
        flags, method = struct.unpack_from('<HH', raw, pos + 8)
        crc, csize, size, nlen, xlen, clen = struct.unpack_from('<IIIHHH', raw, pos + 16)
        local = struct.unpack_from('<I', raw, pos + 42)[0]
        next_pos = pos + 46 + nlen + xlen + clen
        if next_pos > dir_end:
            raise CorruptError
        if nlen > 1024:
            raise LimitError
        name = raw[pos + 46:pos + 46 + nlen].decode('utf-8' if flags & 0x800 else 'cp437', 'replace')
        # As in the original lenient reader, do not interpret malformed writer
        # extras; local data is always separately bounded and CRC-checked below.
        records.append((name, flags, method, crc, csize, size, local))
        pos = next_pos
    return offset, records


def _entry(raw, directory_offset, record, budget, cap):
    _, flags, method, crc, csize, size, local = record
    if flags & 1 or method not in (0, 8) or local == 0xFFFFFFFF:
        raise UnsupportedError
    size_is_known = size != 0xFFFFFFFF
    csize_is_known = csize != 0xFFFFFFFF
    if size_is_known and size > cap:
        raise LimitError
    if local + 30 > directory_offset or not raw.startswith(b'PK\x03\x04', local):
        raise CorruptError
    local_flags, local_method = struct.unpack_from('<HH', raw, local + 6)
    if local_flags & 1 or local_method != method:
        raise CorruptError
    nlen, xlen = struct.unpack_from('<HH', raw, local + 26)
    start = local + 30 + nlen + xlen
    end = start + csize if csize_is_known else directory_offset
    if not start <= end <= directory_offset:
        raise CorruptError
    view = memoryview(raw)[start:end]
    if method == 0:
        if not csize_is_known:
            raise UnsupportedError
        if len(view) > cap:
            raise LimitError
        budget.add(len(view))
        data = bytes(view)
    else:
        # A known length must agree with the stream boundary. For malformed
        # writer extra fields, an unknown size may instead end at checked EOF.
        data, consumed = _inflate(view, -15, budget, min(cap, size) if size_is_known else cap)
        if csize_is_known and consumed != csize:
            raise CorruptError
    if (size_is_known and size != len(data)) or zlib.crc32(data) != crc:
        raise CorruptError
    return data


def open_document(path):
    with open(path, 'rb') as f:
        raw = f.read(MAX_FILE + 1)
    if len(raw) > MAX_FILE:
        raise LimitError
    if raw.startswith(b'KF'):
        if len(raw) < 3:
            raise CorruptError
        return Document(path, 'kf', raw[2], blobs=[Blob('flat', raw, 'flat file')])
    if not raw.startswith(b'PK'):
        raise UnsupportedError

    directory_offset, records = _directory(raw)
    doc = Document(path, 'zip')
    budget = Budget()
    for record in records:
        name = record[0]
        if name.endswith('/') or not record[5]:
            continue
        doc.entry_names.append(name)
        if name not in ('Contents', 'MetaProductInfo'):
            continue
        if name in doc.entries:
            raise CorruptError
        doc.entries[name] = _entry(raw, directory_offset, record, budget,
                                   MAX_MEMBER if name == 'Contents' else MAX_META)
    if not doc.entries:
        raise UnsupportedError
    contents = doc.entries.get('Contents')
    if contents is not None:
        if not contents.startswith(b'KF'):
            raise UnsupportedError
        for i, (start, data) in enumerate(_split(contents, budget)):
            if i >= MAX_BLOBS:
                raise LimitError
            doc.blobs.append(Blob(f'Contents#{i}', data, f'zip:Contents zlib#{i} @0x{start:x}'))
    return doc
