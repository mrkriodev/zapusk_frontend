import type { loadPyodide as LoadPyodide } from 'pyodide'
import { MAX_KOMPAS_CAD_BYTES } from './kompasCadTypes'
import type { KompasCadRequest, KompasCadResponse } from './kompasCadTypes'

const sources = import.meta.glob('./kompas-cad/kompas_reader/*.py', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const worker = self as unknown as {
  location: Location
  onmessage: ((event: MessageEvent<KompasCadRequest>) => void) | null
  postMessage: (message: KompasCadResponse) => void
}
const reply = (response: KompasCadResponse) => worker.postMessage(response)

worker.onmessage = async ({ data }) => {
  if (data?.kind !== 'parse' || !(data.buffer instanceof ArrayBuffer)) return
  // One parse per worker. The caller terminates this worker after any response.
  worker.onmessage = null
  if (data.buffer.byteLength > MAX_KOMPAS_CAD_BYTES) {
    reply({ kind: 'error', code: 'limit' })
    return
  }

  try {
    const indexURL = new URL(`${import.meta.env.BASE_URL}vendor/pyodide/`, worker.location.origin)
    const moduleURL = new URL('pyodide.js', indexURL).href
    const asmURL = new URL('pyodide.asm.js', indexURL).href
    const [{ loadPyodide }, { default: createPyodideModule }] = await Promise.all([
      import(/* @vite-ignore */ moduleURL) as Promise<{ loadPyodide: typeof LoadPyodide }>,
      import(/* @vite-ignore */ asmURL) as Promise<{
        default: NonNullable<NonNullable<Parameters<typeof LoadPyodide>[0]>['createPyodideModule']>
      }>,
    ])
    const py = await loadPyodide({
      indexURL: indexURL.href,
      packageBaseUrl: indexURL.href,
      checkAPIVersion: true,
      createPyodideModule,
      stdout: () => {},
      stderr: () => {},
    })
    py.FS.mkdir('/home/pyodide/kompas_reader')
    for (const [path, content] of Object.entries(sources)) {
      py.FS.writeFile(`/home/pyodide/kompas_reader/${path.split('/').pop()}`, content)
    }
    // A fixed anonymous path in this worker's in-memory FS, not IndexedDB/OPFS.
    // No original basename or file-derived data enters a network request.
    py.FS.writeFile('/input.cad', new Uint8Array(data.buffer))
    try {
      const envelope = py.runPython(`
from kompas_reader.browser import read_envelope
read_envelope('/input.cad', container_only=${data.extension === 'frw' ? 'True' : 'False'})
`) as string
      reply(JSON.parse(envelope) as KompasCadResponse)
    } finally {
      py.FS.unlink('/input.cad')
    }
  } catch {
    // Do not log errors or stack traces, which may contain local file data.
    reply({ kind: 'error', code: 'runtime' })
  }
}
