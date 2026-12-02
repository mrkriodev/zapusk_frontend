"""ZIP-container document properties (MetaProductInfo, UTF-16 XML). See NOTEBOOK.md M1."""
import xml.etree.ElementTree as ET

from .limits import LimitError

# property id in MetaProductInfo -> our field name
META_MAP = {
    'name': 'naimenovanie', 'marking/base': 'oboznachenie', 'material/name': 'material',
    'mass': 'massa', 'stampAuthor': 'razrabotal', 'checkedBy': 'proveril',
    'approvedBy': 'utverdil', 'rateOfInspection': 'n_kontrol', 'organization': 'organizaciya',
    'format': 'format', 'sheetsNumber': 'listov',
}


def _props(el, prefix='', depth=0):
    if depth > 24 or len(prefix) > 1024:
        raise LimitError
    out = {}
    for p in el.findall('property'):
        pid = prefix + p.get('id', '')
        if pid in META_MAP and p.get('value') is not None:
            out[pid] = p.get('value')
        out.update(_props(p, pid + '/', depth + 1))
    return out


def read_meta(doc):
    raw = doc.entries.get('MetaProductInfo')
    if not raw:
        return {}
    try:
        txt = raw.decode('utf-16')
        # Document properties need neither document type declarations nor entities.
        if '<!DOCTYPE' in txt:
            return {}
        root = ET.fromstring(txt)
    except (UnicodeError, ET.ParseError):
        return {}
    this = None
    for prod in root.iter('product'):
        this = prod.get('thisDocument')
        if this:
            break
    el = None
    if this:
        for e in root.iter():
            if e.get('id') == this:
                el = e
                break
    if el is None:
        return {}
    props = _props(el)
    out = {}
    for pid, fname in META_MAP.items():
        v = (props.get(pid) or '').replace('@/', ' ').strip()
        if v and fname not in out:
            out[fname] = {'value': v, 'confidence': 0.8,
                          'source': f'zip:MetaProductInfo <{el.tag} id={this}> property {pid}'}
    return out
