/* Модель графа кластеров ядра: данные GET /knowledge/graph */
import type { Lang } from '../../../i18n/i18n';
import type { KnowledgeConceptType, KnowledgeGraph, KnowledgeGraphEdge, KnowledgeGraphNode } from '../../../api/repository/KnowledgeApi';

export type ConceptType = KnowledgeConceptType;
export type GraphNode = KnowledgeGraphNode;
export type GraphEdge = KnowledgeGraphEdge;
export type GraphData = Pick<KnowledgeGraph, 'meta' | 'nodes' | 'edges'>;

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

/** Полное имя кластера на языке интерфейса (китайского нет — английское). */
export const nodeName = (n: GraphNode, lang: Lang): string =>
  lang === 'zh' ? n.name_zh || n.name_en : lang === 'en' ? n.name_en : n.name_ru;

/** Второе имя под основным: по-русски — английское, иначе — русское. */
export const nodeAltName = (n: GraphNode, lang: Lang): string => (lang === 'ru' ? n.name_en : n.name_ru);

/** Короткая подпись: без пояснения в скобках и без второй половины «A / B» (в китайском — «A／B»). */
export const shortName = (n: GraphNode, lang: Lang = 'ru') =>
  nodeName(n, lang).replace(/\s*[(（].*[)）]\s*/, ' ').trim().split(/\s+\/\s+|／/)[0].trim();
