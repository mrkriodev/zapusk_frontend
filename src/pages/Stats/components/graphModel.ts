/* Модель графа понятий (прототип T57) */
export type ConceptType = 'law' | 'material' | 'method' | 'parameter';
export type GraphNode = {
  id: string;
  name_ru: string;
  name_en: string;
  type: ConceptType;
  domain: string;
  fragments: number;
  sources: number;
  collections: Record<string, number>;
};
export type GraphEdge = { source: string; target: string; fragments: number; npmi: number; jaccard: number; pmi: number };
export type GraphData = { meta: Record<string, unknown>; nodes: GraphNode[]; edges: GraphEdge[] };

export const TYPE_COLOR: Record<ConceptType, string> = {
  law: '#1493ff',
  material: '#e8590c',
  method: '#12a150',
  parameter: '#8b5cf6',
};
export const TYPE_LABEL: Record<ConceptType, string> = {
  law: 'Законы и корреляции',
  material: 'Материалы и топлива',
  method: 'Методы и технологии',
  parameter: 'Параметры',
};

/** Короткая подпись: без пояснения в скобках и без второй половины «A / B». */
export const shortName = (n: GraphNode) => n.name_ru.replace(/\s*\(.*\)\s*/, ' ').trim().split(' / ')[0];
