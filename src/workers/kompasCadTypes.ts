export const MAX_KOMPAS_CAD_BYTES = 8 * 1024 * 1024

export type KompasCadField = {
  value: string
  confidence: number
  source: string
  cross_check?: string
}

export type KompasCadTolerance = {
  raw: string
  kind: 'symmetric' | 'fit' | 'deviations' | 'deviation' | 'text'
  text: string
  upper?: string
  lower?: string
  fit?: string
  source: { kind: 'inline_nominal' } | { kind: 'separate_text'; offset: number }
}

export type KompasCadDimension = {
  nominal: string | null
  nominal_text: string | null
  prefix_text: string | null
  symbol_flag: boolean
  tolerance: KompasCadTolerance | null
  flags: number
  confidence: number
  source: { blob: string; offset: number }
}

export type KompasCadResult = {
  container: {
    kind: 'zip' | 'kf'
    kf_version: number | null
    entries: string[] | null
    blobs: number
  }
  title_block: Record<string, KompasCadField>
  sheets: Record<string, KompasCadField>[]
  dimensions: KompasCadDimension[]
}

export type KompasCadRequest = { kind: 'parse'; buffer: ArrayBuffer; extension?: 'cdw' | 'spw' | 'frw' }
export type KompasCadResponse =
  | { kind: 'result'; result: KompasCadResult }
  | { kind: 'error'; code: 'unsupported' | 'corrupt' | 'limit' | 'runtime' }
