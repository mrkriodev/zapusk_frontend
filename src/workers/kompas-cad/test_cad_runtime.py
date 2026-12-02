"""Synthetic civil-document tests; no uploaded or corpus data is needed."""
import io
import json
import struct
import tempfile
import unittest
import zipfile
import zlib
from pathlib import Path
from unittest.mock import patch

from kompas_reader import container
from kompas_reader.browser import read_envelope
from kompas_reader.limits import CorruptError, LimitError
from kompas_reader.stamp import extract_stamps_trailer


def text(value):
    encoded = value.encode('utf-16-le')
    return struct.pack('<I', len(encoded) // 2) + encoded


def cell(number, value):
    return b'\0' * 12 + struct.pack('<H', number) + b'\0\0\1\1' + b'\0' * 7 + text(value)


def fixture_records():
    stamp = text('local\\graphic.lyt') + cell(1, 'Учебная втулка') + cell(7, '1')
    stamp += text('Чертеж констр. Первый лист. ГОСТ 2.104-2006.')
    dimension = b'\0\x80\x3f\0\2\0\0\1' + text('18H7/h6')
    return stamp, dimension


def fit_archive(method):
    stamp, dimension = fixture_records()
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', compression=method) as archive:
        archive.writestr('Contents', b'KF' + zlib.compress(stamp) + zlib.compress(dimension))
        xml = '<root><product thisDocument="A"/><part id="A"><property id="name" value="Учебная втулка"/></part></root>'
        archive.writestr('MetaProductInfo', xml.encode('utf-16'))
        archive.writestr('Preview', b'not consumed by this reader')
    return stream.getvalue()


class CadRuntimeTests(unittest.TestCase):
    def run_reader(self, raw, *, container_only=False):
        with tempfile.TemporaryDirectory() as workdir:
            path = Path(workdir) / 'not-exposed.cdw'
            path.write_bytes(raw)
            return json.loads(read_envelope(path, container_only=container_only))

    def test_zip_stored_and_deflated_with_multiple_inner_streams(self):
        for method in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            envelope = self.run_reader(fit_archive(method))
            self.assertEqual(envelope['kind'], 'result')
            result = envelope['result']
            self.assertNotIn('file', result)
            self.assertEqual(result['container']['entries'], ['Contents', 'MetaProductInfo', 'Preview'])
            self.assertEqual(result['container']['blobs'], 2)
            self.assertEqual(result['title_block']['naimenovanie']['value'], 'Учебная втулка')
            self.assertEqual(result['title_block']['naimenovanie']['cross_check'], 'meta_equal')
            self.assertEqual(result['dimensions'][0]['nominal'], '18')
            self.assertEqual(result['dimensions'][0]['tolerance']['fit'], 'H7/h6')

    def test_flat_and_frw_container_only(self):
        flat = b'KF\x21' + b''.join(fixture_records())
        self.assertEqual(self.run_reader(flat)['result']['dimensions'][0]['nominal'], '18')
        with patch('kompas_reader.reader.extract_stamps', side_effect=AssertionError), \
             patch('kompas_reader.reader.extract_dimensions', side_effect=AssertionError):
            result = self.run_reader(flat, container_only=True)['result']
            self.assertEqual(result['container']['kf_version'], 33)
            self.assertEqual(result['title_block'], {})
            self.assertEqual(result['dimensions'], [])

    def test_corrupt_and_unsupported_are_distinct(self):
        self.assertEqual(self.run_reader(b'KF')['code'], 'corrupt')
        self.assertEqual(self.run_reader(b'PK\x03\x04')['code'], 'corrupt')
        self.assertEqual(self.run_reader(b'Text, not a document')['code'], 'unsupported')
        self.assertEqual(self.run_reader(fit_archive(zipfile.ZIP_DEFLATED)[:-1])['code'], 'corrupt')

    def test_decompressed_limit_exact_boundary_and_eof(self):
        payload = b'civil' * 12
        compressed = zlib.compress(payload)
        self.assertEqual(container._inflate(compressed, 15, container.Budget(), len(payload))[0], payload)
        with self.assertRaises(LimitError):
            container._inflate(compressed, 15, container.Budget(), len(payload) - 1)
        with self.assertRaises(CorruptError):
            container._inflate(compressed[:-2], 15, container.Budget(), len(payload))

    def test_aggregate_decompressed_and_input_bounds(self):
        with patch.object(container, 'MAX_DECODED', 512):
            self.assertEqual(self.run_reader(fit_archive(zipfile.ZIP_DEFLATED))['code'], 'limit')
        with patch.object(container, 'MAX_FILE', 16):
            self.assertEqual(self.run_reader(b'KF\x21' + b''.join(fixture_records()))['code'], 'limit')

    def test_skips_unused_zip_member(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('Contents', b'KF' + zlib.compress(b''))
            archive.writestr('Preview', b'a' * 2048)
        with patch.object(container, 'MAX_MEMBER', 128):
            self.assertEqual(self.run_reader(stream.getvalue())['kind'], 'result')

    def test_many_small_blocks_and_large_metadata_stay_bounded(self):
        extra_blocks = zlib.compress(b'ordinary block') * 143
        stamp, _ = fixture_records()
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('Contents', b'KF' + zlib.compress(stamp) + extra_blocks)
            archive.writestr('MetaProductInfo', ('<root>' + ' ' * 320_000 + '</root>').encode('utf-16'))
        envelope = self.run_reader(stream.getvalue())
        self.assertEqual(envelope['result']['container']['blobs'], 144)
        self.assertEqual(envelope['result']['title_block']['naimenovanie']['value'], 'Учебная втулка')
        with patch.object(container, 'MAX_BLOBS', 128):
            self.assertEqual(self.run_reader(stream.getvalue())['code'], 'limit')
        with patch.object(container, 'MAX_META', 256 * 1024):
            self.assertEqual(self.run_reader(stream.getvalue())['code'], 'limit')

    def test_trailer_without_known_cells_does_not_scan_text(self):
        with patch('kompas_reader.stamp.u32_strings', side_effect=AssertionError):
            self.assertEqual(extract_stamps_trailer(b'\0' * 64, 'test'), [])


if __name__ == '__main__':
    unittest.main()
