/** «Открытое ПО» (/open-source): контракт GET /open-source (backend PR #134, third_party/components.json).
 *  Запасные данные ниже — на случай, если ручка недоступна. Логотипы сторонних проектов (в т. ч. LEAP 71)
 *  не показываем — только названия и лицензии. */
export type OpenSourceStatus = "in_product" | "integrating";
export type OpenSourceLinking = "dynamic" | "python" | "separate-process" | "static-in-runtime";

export type OpenSourceComponent = {
  id?: string;
  name: string;
  version?: string;
  /** SPDX-выражение */
  license: string;
  url?: string;
  used_in?: string[];
  status?: OpenSourceStatus | string;
  linking?: OpenSourceLinking | string;
  /** Для чего используется (на русском) */
  role?: string;
  note?: string;
};

export type OpenSourceData = {
  updated?: string;
  attribution?: string[];
  lines?: { occt?: string; picogk?: string };
  notes?: string[];
  licenses?: { license: string; count: number }[];
  components: OpenSourceComponent[];
  notices_url?: string;
};

/** Строки из заключения юриста; сервер присылает их же в lines.* */
export const OCCT_LINE = "использует Open CASCADE Technology";
export const PICOGK_LINE = "использует открытое ядро PicoGK (Apache-2.0)";

export const OPEN_SOURCE_FALLBACK: OpenSourceData = {
  lines: { occt: OCCT_LINE, picogk: PICOGK_LINE },
  components: [
    { id: "occt", name: "Open CASCADE Technology (OCCT)", license: "LGPL-2.1-only WITH OCCT-exception-1.0", url: "https://github.com/Open-Cascade-SAS/OCCT", status: "in_product", role: "Геометрическое ядро (B-rep, STEP/IGES/STL) для построения моделей" },
    { id: "picogk", name: "PicoGK", license: "Apache-2.0", url: "https://github.com/leap71/PicoGK", status: "integrating", role: "Открытое геометрическое ядро" },
  ],
};

/** Счётчик лицензий, если сервер не прислал licenses */
export const countLicenses = (components: OpenSourceComponent[]) => {
  const counts = new Map<string, number>();
  for (const c of components) counts.set(c.license, (counts.get(c.license) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([license, count]) => ({ license, count }));
};
