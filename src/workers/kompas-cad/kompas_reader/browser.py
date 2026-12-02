"""Translate the local reader API to the static worker's JSON message protocol."""
import json
import struct
import zlib

from .limits import MAX_RESULT, CorruptError, LimitError, UnsupportedError
from .reader import read


def read_envelope(path, *, container_only=False):
    try:
        result = read(path, container_only=container_only)
        result.pop('file', None)
        for sheet in result['sheets']:
            sheet.pop('file_path', None)
            sheet.pop('file_name', None)
        # Use the incremental encoder so oversize results are hard-stopped
        # before creating a single giant string or transporting it to JS.
        out = []
        size = 0
        for chunk in json.JSONEncoder(ensure_ascii=False, separators=(',', ':')).iterencode(
            {'kind': 'result', 'result': result}
        ):
            size += len(chunk.encode('utf-8'))
            if size > MAX_RESULT:
                raise LimitError
            out.append(chunk)
        return ''.join(out)
    except UnsupportedError:
        return '{"kind":"error","code":"unsupported"}'
    except LimitError:
        return '{"kind":"error","code":"limit"}'
    except (CorruptError, struct.error, zlib.error):
        return '{"kind":"error","code":"corrupt"}'
