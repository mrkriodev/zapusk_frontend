export type LocalPdfResult = {
  version: string
  xref: 'table' | 'stream'
}

export const MAX_LOCAL_PDF_BYTES = 16 * 1024 * 1024
