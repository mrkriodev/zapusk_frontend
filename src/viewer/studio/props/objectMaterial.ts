import { useGetCadVersionsQuery } from "../../../api/repository/CadApi";
import { useGetConservationByIdQuery } from "../../../api/repository/ConversationsApi";
import type { CadState } from "../../../types/apiTypes/CadTypes";
import type { StudioModel } from "../types";
import type { Material } from "./materialsApi";

/** «Inconel 718», «inconel718», «Ti‑6Al‑4V» → сравнимый ключ */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const materialOf = (params: unknown): string | null => {
  const value = (params as { material?: unknown } | null | undefined)?.material;
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/**
 * Позиция справочника для материала объекта: по коду (CU-05), иначе по сплаву или названию —
 * «по умолчанию для сплава», иначе первая этого сплава. null — сопоставить нельзя.
 */
export function matchMaterial(items: Material[], raw: string | null): Material | null {
  if (!raw) return null;
  const byCode = items.find((m) => m.code.toLowerCase() === raw.toLowerCase());
  if (byCode) return byCode;
  const key = norm(raw);
  if (!key) return null;
  const same = items.filter((m) => norm(m.alloy) === key || norm(m.name) === key);
  return same.find((m) => m.default_for_alloy) ?? same[0] ?? null;
}

function fromVersions(items: CadState[] | undefined, version: number): string | null {
  if (!items?.length) return null;
  const opened = items.find((v) => v.version === version);
  if (opened) return materialOf(opened.params);
  // Открытой версии нет в списке — ближайшая более ранняя с материалом
  const earlier = [...items].filter((v) => v.version < version).sort((a, b) => b.version - a.version);
  for (const v of earlier) {
    const m = materialOf(v.params);
    if (m) return m;
  }
  return null;
}

/**
 * Материал объекта: params открытой версии CAD, иначе параметры беседы (текущая CAD, черновик диалога).
 * pending — источники ещё загружаются; ошибки источников = «материал неизвестен».
 */
export function useObjectMaterial(model: StudioModel): { material: string | null; pending: boolean } {
  const cad = useGetCadVersionsQuery(model.conversationId);
  const cadMaterial = fromVersions(cad.data?.items, model.version);
  const needConversation = !cad.isFetching && !cadMaterial;
  const conv = useGetConservationByIdQuery(model.conversationId, { skip: !needConversation });
  const convMaterial = needConversation
    ? materialOf(conv.data?.current_cad?.params) ?? materialOf(conv.data?.dialog_state?.draft?.params)
    : null;
  return {
    material: cadMaterial ?? convMaterial,
    pending: cad.isFetching || (needConversation && conv.isFetching),
  };
}
