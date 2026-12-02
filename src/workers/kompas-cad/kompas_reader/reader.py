"""High-level API: read(path) -> dict (JSON-serialisable)."""
import os
from .container import open_document
from .limits import MAX_SHEETS, LimitError
from .stamp import extract_stamps, extract_stamps_trailer, stamp_fields, LYTS
from .meta import read_meta
from .dims import extract_dimensions

TITLE_FIELDS = ['oboznachenie', 'naimenovanie', 'material', 'massa', 'masshtab', 'list', 'listov',
                'razrabotal', 'proveril', 'n_kontrol', 'utverdil', 'organizaciya', 'litera', 'format']


def _norm(v):
    return ' '.join(v.replace('\u00a0', ' ').split()).lower().replace('.', ',')


def read(path, with_dims=True, *, container_only=False):
    doc = open_document(path)
    container = {'kind': doc.kind, 'kf_version': doc.kf_version,
                 'entries': sorted(doc.entry_names) if doc.kind == 'zip' else None,
                 'blobs': len(doc.blobs)}
    if container_only:
        return {'container': container, 'title_block': {}, 'sheets': [], 'dimensions': []}
    stamps = []
    for bl in doc.blobs:
        sts = extract_stamps(bl.data, bl.origin)
        if not sts and not any(t in bl.data for t in LYTS):
            sts = extract_stamps_trailer(bl.data, bl.origin)
            if not sts and len(bl.data) < 50000:
                sts = extract_stamps(bl.data, bl.origin, region=len(bl.data), anchorless=True)
        if len(stamps) + len(sts) > MAX_SHEETS:
            raise LimitError
        stamps.extend(sts)
    sheets = [stamp_fields(st) for st in stamps]
    sheets = [s for s in sheets if s]
    meta = read_meta(doc)
    # Prefer an explicit first sheet. Number of fields is a fallback, not sheet order.
    main = max(sheets, key=lambda s: (s.get('list', {}).get('value') == '1',
                                    sum(k in s for k in TITLE_FIELDS)), default={})
    title = {}
    for k in TITLE_FIELDS:
        st, mt = main.get(k), meta.get(k)
        if st and mt:
            same = _norm(st['value']) == _norm(mt['value']) or _norm(mt['value']) in _norm(st['value'])
            f = dict(st)
            f['confidence'] = 0.99 if same else min(st['confidence'], 0.75)
            f['cross_check'] = 'meta_equal' if same else 'meta_differs: ' + mt['value']
            title[k] = f
        elif st:
            title[k] = st
        elif mt:
            title[k] = mt
    out = {
        'file': os.path.basename(path),
        'container': container,
        'title_block': title,
        'sheets': sheets,
    }
    if with_dims:
        out['dimensions'] = extract_dimensions(doc)
    return out
