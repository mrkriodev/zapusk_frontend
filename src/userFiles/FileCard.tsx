import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Box, FlaskConical } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { ConfirmRow } from "../pages/Home/Creating/components/chat/ConfirmCard";
import { useGetConversationsQuery, useCreateConversationMutation, useDeleteConversationMutation } from "../api/repository/ConversationsApi";
import {
  useConfirmUserFileValuesMutation, useGetUserFileDocumentQuery, useGetUserFileValuesQuery, useSendFileToLabMutation,
} from "../api/repository/UserFilesApi";
import { glossaryEntry, useParamGlossary } from "../glossary/paramGlossary";
import { t } from "../i18n/i18n";
import type { ConfirmCardField } from "../types/apiTypes/DialogTypes";
import type { EngineeringDocument, UserFile } from "../types/apiTypes/UserFilesTypes";
import { refText } from "./refText";
import { collect, httpStatus, type DocItem } from "./docItems";
import { DocExtras } from "./DocExtras";
import { DocRemarks } from "./DocRemarks";
import { FoldedValues } from "./FoldedValues";
import { ScanCrop } from "./ScanCrop";
import { useScanSources } from "./scanSources";
import { CaeModelCard } from "./CaeModelCard";
import { KompasModelCard } from "./KompasModelCard";
import { formatNumber, percent, toLabErrorText } from "./texts";
import SelectBox from "../components/SelectBox";

export function GeometrySummary({ doc }: { doc: EngineeringDocument }) {
  const g = doc.geometry;
  if (!g) return null;
  const rows: [string, string][] = [];
  if (g.bbox_mm?.length === 3) rows.push([t("Габариты"), `${g.bbox_mm.map((v) => formatNumber(Math.round(v * 10) / 10)).join(" × ")} ${t("мм")}`]);
  if (g.volume_mm3 != null) rows.push([t("Объём"), `${formatNumber(Math.round(g.volume_mm3))} ${t("мм³")}`]);
  if (g.area_mm2 != null) rows.push([t("Площадь поверхности"), `${formatNumber(Math.round(g.area_mm2))} ${t("мм²")}`]);
  // У родного файла САПР масса — в его свойствах ниже, второй раз не показываем
  if (g.mass_kg != null && doc.model3d?.mass_kg == null) rows.push([t("Масса"), `${formatNumber(Math.round(g.mass_kg * 1000) / 1000)} ${t("кг")}${g.material_code ? ` (${g.material_code})` : ""}`]);
  if (g.watertight != null) rows.push([t("Замкнутая сетка"), g.watertight ? t("да") : t("нет")]);
  if (g.min_wall_mm != null) rows.push([t("Минимальная стенка"), `${formatNumber(g.min_wall_mm)} ${t("мм")}`]);
  if (g.overhang_area_mm2 != null) rows.push([t("Нависания > {angle}° по оси {axis}", { angle: g.overhang_angle_deg ?? 45, axis: g.build_axis ?? "Z" }), `${formatNumber(Math.round(g.overhang_area_mm2))} ${t("мм²")}`]);
  if (g.units_guess && g.units_guess !== "mm") rows.push([t("Единицы файла"), g.units_guess === "unknown" ? t("не определены, считаем мм") : g.units_guess]);
  if (!rows.length) return null;
  return (
    <div data-geometry className="mt-3 rounded-xl bg-panel px-3 py-2">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink"><Box aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Геометрия")}</p>
      <dl className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 text-[13px] sm:grid-cols-2">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-3"><dt className="text-muted">{name}</dt><dd className="text-right text-ink">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

type Props = { file: UserFile; canEdit: boolean };

const NEED_CONFIRM = "Сначала подтвердите хотя бы одно значение";

/** Карточка «Как я понял» для файла (T146): строки общей карточки, у каждой — место в файле и уверенность;
 *  низкую уверенность подтверждают вручную; подтверждённые значения с ключом словаря переносятся в Лабораторию. */
export default function FileCard({ file, canEdit }: Props) {
  const navigate = useNavigate();
  const titleId = useId();
  const hintId = useId();
  const doc = useGetUserFileDocumentQuery(file.id);
  const confirmed = useGetUserFileValuesQuery(file.id);
  const conversations = useGetConversationsQuery({ limit: 20, offset: 0 }, { skip: !canEdit });
  const [confirmValues, confirmState] = useConfirmUserFileValuesMutation();
  const [toLab, toLabState] = useSendFileToLabMutation();
  const [createConversation, createState] = useCreateConversationMutation();
  const [deleteConversation] = useDeleteConversationMutation();
  const glossary = useParamGlossary();
  // Выбор пользователя поверх исходного: подтверждённые на сервере и уверенно прочитанные отмечены, низкая уверенность — нет
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [foldedOpen, setFoldedOpen] = useState(false);
  const [target, setTarget] = useState<string>("new");
  const [error, setError] = useState<string | null>(null);
  // Диалог, куда значения могли перенестись (5xx/обрыв после to-lab): ссылка рядом с ошибкой
  const [unconfirmedChat, setUnconfirmedChat] = useState<string | null>(null);

  const label = (key: string | null, raw: string) => (key && glossaryEntry(glossary, key, null, false)?.label) || raw;
  const items = useMemo(() => (doc.data ? collect(doc.data, label) : []), [doc.data, glossary]); // eslint-disable-line react-hooks/exhaustive-deps
  const scan = useScanSources(file.id, items.some((item) => item.ref.origin === "ocr"));

  const done = useMemo(() => new Set((confirmed.data?.items ?? []).map((v) => v.value_id)), [confirmed.data]);
  // Свёрнутые (card=folded, T194) не отмечены; подтверждённые на сервере всегда среди основных и отмечены
  const picked = useMemo(
    () => Object.fromEntries(items.map((item) => [item.id, overrides[item.id] ?? (done.has(item.id) || (!item.needsConfirm && !item.folded))])),
    [items, overrides, done],
  );

  if (doc.isLoading) return <p className="px-1 py-3 text-sm text-muted">{t("Загружаем прочитанное…")}</p>;
  if (doc.isError || !doc.data) {
    const notReady = (doc.error as FetchBaseQueryError | undefined)?.status === 409;
    return <p role="alert" className="px-1 py-3 text-sm text-danger">{notReady ? t("Файл ещё читается") : t("Не удалось загрузить прочитанное")}</p>;
  }
  const data = doc.data;
  const isMesh = data.kind === "mesh";
  const isScan = data.reader.name === "image-scan" || items.some((item) => item.ref.origin === "ocr");
  const isFolded = (item: DocItem) => item.folded && !done.has(item.id);
  const main = items.filter((item) => !isFolded(item));
  const folded = items.filter(isFolded);
  const waiting = main.filter((item) => item.needsConfirm && !picked[item.id]);
  const transferable = items.filter((item) => item.key && picked[item.id]);
  const busy = confirmState.isLoading || toLabState.isLoading || createState.isLoading;

  const onTransfer = async () => {
    setError(null);
    setUnconfirmedChat(null);
    try {
      const values = [
        ...items.filter((item) => picked[item.id]).map((item) => ({ value_id: item.id })),
        ...items.filter((item) => !picked[item.id] && done.has(item.id)).map((item) => ({ value_id: item.id, remove: true })),
      ];
      if (values.length) await confirmValues({ id: file.id, values }).unwrap();
      // to-lab требует существующий диалог: новый создаём перед переносом и удаляем, если сервер отказал (4xx, T151, zapusk #100).
      // При сетевой ошибке или 5xx значения могли уже перенестись — диалог не трогаем.
      const created = target === "new" ? (await createConversation({ title: file.name }).unwrap()).id : null;
      try {
        const result = await toLab({ id: file.id, conversation_id: created ?? target }).unwrap();
        navigate("/lab", { state: { chatId: result.conversation_id } });
      } catch (e) {
        const status = httpStatus(e);
        if (created && typeof status === "number" && status >= 400 && status < 500) await deleteConversation(created).unwrap().catch(() => undefined);
        else if (!(typeof status === "number" && status < 500)) setUnconfirmedChat(created ?? target);
        throw e;
      }
    } catch (e) {
      const detail = (e as FetchBaseQueryError & { data?: { detail?: { code?: string; message?: string; skipped?: { reason?: string }[] } } })?.data?.detail;
      // 422 nothing_confirmed: на сервере нет подтверждённых значений с полем Лаборатории — подсказка, что сделать
      setError(typeof detail === "object" && detail?.code === "nothing_confirmed" ? t(NEED_CONFIRM)
        : toLabErrorText(typeof detail === "object" ? detail : undefined, httpStatus(e)));
    }
  };

  const row = (item: DocItem) => {
    const low = item.needsConfirm && !picked[item.id];
    const field: ConfirmCardField = {
      key: item.id, label: item.label, value: item.display, unit: item.unit, si_value: null, si_unit: null,
      display: item.display, source_text: null, origin: null, level: low ? "atypical" : "ok",
      message: low ? item.check ?? t("Низкая уверенность чтения — проверьте по файлу и подтвердите") : null, glossary_key: item.key,
    };
    const where = refText(item.ref);
    const place = scan(item.id);
    const note = (
      <span data-ref>
        {item.raw && item.raw !== item.label ? `«${item.raw}» · ` : ""}
        {item.valueRaw && item.valueRaw !== item.display ? `${t("в файле: «{text}»", { text: item.valueRaw })} · ` : ""}
        {where ? `${where} · ` : ""}
        <span data-confidence={item.confidence}>{t("уверенность {p}", { p: percent(item.confidence) })}</span>
        {!item.key && item.id.startsWith("params/") ? ` · ${t("нет поля Лаборатории")}` : ""}
      </span>
    );
    return (
      <ConfirmRow key={item.id} field={field} note={note}
        valueTitle={[item.valueRaw && t("В файле: «{text}»", { text: item.valueRaw }), item.code && t("Код Лаборатории: {code}", { code: item.code })].filter(Boolean).join("\n") || undefined}>
        {place && <ScanCrop file={file} place={place} label={item.label} />}
        {canEdit && (
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" data-confirm={item.id} checked={Boolean(picked[item.id])} disabled={busy}
              onChange={(event) => setOverrides((prev) => ({ ...prev, [item.id]: event.target.checked }))}
              className="h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
            {item.needsConfirm ? t("Подтверждаю вручную") : t("Значение верно")}
          </label>
        )}
      </ConfirmRow>
    );
  };

  return (
    <section role="group" aria-labelledby={titleId} data-file-card={file.id} data-confirm-card data-status={waiting.length ? "atypical" : "ok"}
      className="rounded-2xl bg-card p-4 text-ink shadow-[0_8px_28px_rgb(0_0_0/0.08)] ring-1 ring-line">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="text-[15px] font-medium leading-snug">{t("Как я понял")}{isMesh ? ` · ${t("Расчётная модель")}` : ""}</h3>
        <span className="text-xs text-muted">{data.reader.name} {data.reader.version}</span>
      </div>
      <DocRemarks doc={data} />
      {isScan && items.length > 0 && (
        <p data-scan-note className="mt-2 flex items-start gap-1.5 text-[13px] text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{t("Распознано со скана — проверьте каждое значение по картинке")}
        </p>
      )}
      <GeometrySummary doc={data} />
      {data.model3d ? <KompasModelCard model={data.model3d} file={file} /> : isMesh ? <CaeModelCard doc={data} /> : items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t("Числовых значений в файле не нашлось. Текст файла доступен в поиске.")}</p>
      ) : (
        main.length > 0 && <ul className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-x-2">{main.map(row)}</ul>
      )}
      <FoldedValues items={folded} open={foldedOpen} onToggle={() => setFoldedOpen((v) => !v)} row={row} />
      <DocExtras doc={isMesh ? { ...data, tables: [] } : data} />
      {waiting.length > 0 && (
        <p data-waiting={waiting.length} className="mt-3 flex items-start gap-2 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {t("Ждут ручного подтверждения: {n}. Без подтверждения они не попадут в Лабораторию.", { n: waiting.length })}
        </p>
      )}
      {canEdit && items.some((item) => item.key) && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <label className="flex min-w-0 flex-col gap-1 text-xs text-muted sm:max-w-xs">
            {t("Диалог Лаборатории")}
            <SelectBox value={target} onChange={(event) => setTarget(event.target.value)} disabled={busy} variant="compact">
              <option value="new">{t("Новый диалог")}</option>
              {(conversations.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title || t("Без названия")}</option>)}
            </SelectBox>
          </label>
          <button type="button" data-to-lab onClick={onTransfer} disabled={busy || transferable.length === 0}
            aria-describedby={transferable.length === 0 ? hintId : undefined}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
            <FlaskConical aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
            {busy ? t("Переносим…") : t("Перенести в Лабораторию ({n})", { n: transferable.length })}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
      {canEdit && items.some((item) => item.key) && transferable.length === 0 && !error && (
        <p id={hintId} data-to-lab-hint className="mt-2 text-sm text-muted sm:text-right">{t(NEED_CONFIRM)}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
          {unconfirmedChat && (
            <>
              {" "}
              <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => navigate("/lab", { state: { chatId: unconfirmedChat } })}>
                {t("Открыть диалог")}
              </button>
            </>
          )}
        </p>
      )}
    </section>
  );
}
