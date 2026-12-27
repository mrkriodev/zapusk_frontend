import { useMemo } from "react";
import { useGetUserFilePassportQuery } from "../api/repository/UserFilesApi";
import type { PassportSheet } from "../types/apiTypes/UserFilesTypes";

/** Место значения на странице скана: лист и рамка в его единицах */
export type ScanPlace = { sheet: PassportSheet; bbox: number[] };

/** Рамки распознанных значений — из паспорта (там же размеры страниц). Паспорт на сервере выключен — вырезок нет, карточка прежняя. */
export function useScanSources(fileId: string, active: boolean): (valueId: string) => ScanPlace | undefined {
  const { currentData } = useGetUserFilePassportQuery(fileId, { skip: !active });
  return useMemo(() => {
    const places = new Map<string, ScanPlace>();
    for (const item of Object.values(currentData?.groups ?? {}).flat()) {
      const { bbox, sheet_n, origin } = item.source;
      const sheet = currentData?.sheets.find((s) => s.n === sheet_n && s.kind === "png");
      if (origin === "ocr" && sheet && bbox?.length === 4 && bbox[2] > bbox[0] && bbox[3] > bbox[1]) places.set(item.value_id, { sheet, bbox });
    }
    return (valueId) => places.get(valueId);
  }, [currentData]);
}
