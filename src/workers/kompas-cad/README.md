# Browser CAD reader

The Python stamp/dimension rules are taken from the ZAPUSK `tools/kompas_reader`
stage 2 worktree at revision `9cd0936`. This browser copy replaces the
container reader with a bounded version and adds bounds to heuristic scans.
It does not include CAD/PDF examples, corpus annotations, a geometry model, or
a rendering implementation. A `.frw` selection only checks the container.

The test Vite build (`VITE_ENABLE_KOMPAS_LAB=1 npm run build`) stages the exact
npm-locked Pyodide distribution as same-origin static assets. An unflagged build
does not ship the reader or its runtime. No secondary Python packages are downloaded. The worker uses one
job and a fixed input path in a transient in-memory filesystem. It never writes
the selected file or extracted content to browser persistent storage.

| Browser guard | Limit |
|---|---:|
| Selected CAD file | 8 MiB |
| Outer ZIP entry or individual inner zlib stream | 16 MiB |
| Total decompressed data, across both nesting levels | 32 MiB |
| Metadata XML | 256 KiB |
| Outer ZIP entries / retained inner streams | 512 / 128 |
| Result sheets / dimension records | 128 / 4,096 |
| Serialized worker result | 2 MiB |

Only `Contents` and `MetaProductInfo` are decoded. There is also a bounded
compressed-work budget, bounds on text and markup scans, and a hard worker
deadline enforced by the caller. Other KOMPAS families and annotated hidden
content remain unsupported; an empty extraction does not establish that the
original document is empty.

Run synthetic parser tests from the project root:

```sh
python -m unittest discover -s src/workers/kompas-cad -v
```
