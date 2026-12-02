"""Deliberately conservative limits for the browser-only reader."""

MIB = 1024 * 1024
MAX_FILE = 8 * MIB
MAX_DECODED = 32 * MIB
MAX_MEMBER = 16 * MIB
MAX_META = MIB
MAX_ZIP_ENTRIES = 512
MAX_ZLIB_CANDIDATES = 512
MAX_BLOBS = 192
MAX_SHEETS = 128
MAX_DIMS = 4096
MAX_RESULT = 2 * MIB


class LimitError(Exception):
    pass


class UnsupportedError(Exception):
    pass


class CorruptError(Exception):
    pass
