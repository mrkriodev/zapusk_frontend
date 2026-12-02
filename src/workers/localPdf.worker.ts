/* eslint-disable no-control-regex -- NUL is a PDF delimiter, and only bounded byte slices are inspected. */
import { MAX_LOCAL_PDF_BYTES, type LocalPdfResult } from './localPdfTypes'

// Inspect only bounded markers. Do not inflate streams, follow objects, execute actions,
// load fonts, or embed the input as a document. This is not a PDF validity check.
const TAIL_BYTES = 8192
const XREF_BYTES = 2048
const decoder = new TextDecoder('latin1')

function inspect(buffer: ArrayBuffer): LocalPdfResult | 'unsupported' | 'corrupt' | 'limit' {
  const size = buffer.byteLength
  if (size > MAX_LOCAL_PDF_BYTES) return 'limit'
  const bytes = new Uint8Array(buffer)
  const version = /^%PDF-(1\.[0-7]|2\.0)[\r\n]/.exec(decoder.decode(bytes.subarray(0, 16)))?.[1]
  if (!version) return decoder.decode(bytes.subarray(0, 5)) === '%PDF-' ? 'unsupported' : 'corrupt'

  const tailStart = Math.max(0, size - TAIL_BYTES)
  const tail = decoder.decode(bytes.subarray(tailStart))
  const end = /(?:^|[\r\n])startxref[ \t]*[\r\n]+[ \t]*([0-9]{1,10})[ \t]*[\r\n]+%%EOF[\x00\t\n\f\r ]*$/.exec(tail)
  if (!end) return 'corrupt'
  const offset = Number(end[1])
  if (offset < 9 || offset >= tailStart + end.index) return 'corrupt'
  const xref = decoder.decode(bytes.subarray(offset, Math.min(offset + XREF_BYTES, tailStart + end.index)))
  if (/^xref[\x00\t\n\f\r ]+[0-9]+[ \t]+[1-9][0-9]*[ \t]*[\r\n]+(?:[0-9]{10} [0-9]{5} [nf])/.test(xref)) {
    return { version, xref: 'table' }
  }
  // Recognize an xref-stream declaration only when its dictionary fits this window.
  const xrefStream = /^[0-9]+[ \t]+[0-9]+[ \t]+obj[\x00\t\n\f\r ]*<<([\s\S]*?)>>[\x00\t\n\f\r ]*stream[\r\n]/.exec(xref)
  if (xrefStream && /\/Type[\x00\t\n\f\r ]*\/XRef(?=[\x00\t\n\f\r />[\]()])/.test(xrefStream[1])) {
    return { version, xref: 'stream' }
  }
  return 'unsupported'
}

self.onmessage = ({ data }: MessageEvent<{ kind: 'parse'; buffer: ArrayBuffer }>) => {
  if (data?.kind !== 'parse' || !(data.buffer instanceof ArrayBuffer)) return
  self.onmessage = null
  const result = inspect(data.buffer)
  if (typeof result === 'string') self.postMessage({ kind: 'error', code: result })
  else self.postMessage({ kind: 'result', result })
}
