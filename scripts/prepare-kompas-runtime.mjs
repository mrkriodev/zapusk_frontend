import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Keep the runtime out of git and out of the application's initial bundle.
// The build copies only the local, lockfile-pinned files used by the module worker.
const destination = fileURLToPath(new URL('../public/vendor/pyodide/', import.meta.url))
// Vite copies public/ verbatim; never let a prior test build leak assets into
// a later default build from the same checkout.
await rm(destination, { recursive: true, force: true })
if (process.env.VITE_ENABLE_KOMPAS_LAB !== '1') process.exit(0)

const require = createRequire(import.meta.url)
const runtime = dirname(require.resolve('pyodide'))
const { version, license } = require(join(runtime, 'package.json'))
await mkdir(destination, { recursive: true })
await Promise.all([
  ...['pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip']
    .map(file => copyFile(join(runtime, file), join(destination, file))),
  // Old nginx MIME maps may not associate .mjs with JavaScript.
  copyFile(join(runtime, 'pyodide.mjs'), join(destination, 'pyodide.js')),
  copyFile(join(runtime, 'pyodide.asm.mjs'), join(destination, 'pyodide.asm.js')),
  writeFile(join(destination, 'NOTICE.txt'),
    `Pyodide ${version}; npm package license: ${license}.\n`
    + `Corresponding source: https://github.com/pyodide/pyodide/tree/${version}\n`
    + `License: https://github.com/pyodide/pyodide/blob/${version}/LICENSE\n`),
])
