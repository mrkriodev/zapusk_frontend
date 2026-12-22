import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { FileUp, Link2, ScanText, Upload as UploadIcon, X } from "lucide-react";
import { ApiError } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import {
  canUpload,
  checkSourceUrl,
  DOMAIN,
  DOMAINS,
  fmtBytes,
  fmtMb,
  FULL_EXT,
  LANGUAGE,
  OCR_EXT,
  RIGHTS,
  RIGHTS_FORM,
  uploadSource,
  uploadMaxMb,
  uploadSourceFromUrl,
  URL_SITES,
  urlTitle,
  useJobPoll,
  type KDomain,
  type KOverview,
  type KRights,
  type KSource,
} from "../../knowledge";
import { Button, Card, Field, Forbidden, inputCls, PageHeader } from "../../components/ui";
import { selectCls } from "../../components/selectCls";
import { KnowledgeTabs } from "./common";
import JobPanel from "./JobPanel";

const ACCEPT = [...FULL_EXT, ...OCR_EXT].map((e) => `.${e}`).join(",");
const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

function checkFile(f: File, maxMb: number): string | null {
  const ext = extOf(f.name);
  if (![...FULL_EXT, ...OCR_EXT].includes(ext)) return `Формат .${ext || "?"} не поддерживается. Подходят: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV, а также PNG, JPG, TIFF (с распознаванием на шаге 2).`;
  if (f.size > maxMb * 1024 * 1024) return `Файл ${fmtBytes(f.size)} — больше ${fmtMb(maxMb)} МБ. Разделите его на части или сожмите.`;
  if (f.size === 0) return "Файл пустой";
  return null;
}

type Form = {
  title: string;
  authors: string;
  year: string;
  language: string;
  domain: KDomain;
  rights_basis: KRights | "";
  rights_note: string;
  license_url: string;
  registry_id: string;
  visibility: "public" | "internal";
  tags: string;
  probes: string;
};
const EMPTY: Form = { title: "", authors: "", year: "", language: "ru", domain: "auto", rights_basis: "", rights_note: "", license_url: "", registry_id: "", visibility: "internal", tags: "", probes: "" };


type Fail = { status: number; code?: string | null; message: string; sourceId: string | null; field?: string | null };

const FIELD_LABEL: Record<string, string> = {
  title: "Название",
  authors: "Авторы",
  year: "Год",
  language: "Язык",
  domain: "Домен",
  rights_basis: "Основание прав",
  rights_note: "Комментарий о правах",
  license_url: "Ссылка на лицензию",
  registry_id: "ID в реестре",
  visibility: "Видимость",
  tags: "Теги",
  probe_queries: "Контрольные запросы",
  file: "Файл",
  url: "Ссылка",
};

function failTitle(f: Fail) {
  switch (f.code) {
    case "duplicate":
      return "Такой файл уже есть в ядре";
    case "file_name_taken":
      return "Файл с таким именем уже загружен";
    case "rights_required":
      return "Укажите основание прав";
    case "invalid_field":
      return "Проверьте поля формы";
    case "signature_mismatch":
      return "Содержимое файла не совпадает с расширением";
    case "unsupported_format":
      return "Формат файла не поддерживается";
    case "file_too_large":
      return "Файл слишком большой";
    case "low_disk":
      return "На сервере мало места";
    case "duplicate_url":
      return "Эта ссылка уже загружена";
    case "url_not_allowed":
      return "Сайт не в списке разрешённых";
    case "url_blocked":
      return "Ссылка ведёт на внутренний адрес";
    case "url_scheme":
    case "url_port":
    case "invalid_url":
      return "Проверьте ссылку";
    case "dns_failed":
      return "Сайт не найден";
    case "busy":
      return "Сервер занят другими скачиваниями";
  }
  if (f.status === 409) return "Такой файл уже есть в ядре";
  if (f.status === 413) return "Файл слишком большой";
  if (f.status === 415) return "Формат файла не поддерживается";
  if (f.status === 422) return "Проверьте поля формы";
  if (f.status === 507) return "На сервере мало места";
  return "Файл не принят";
}

type Mode = "file" | "url";

export default function Upload() {
  const { me } = useSession();
  const [mode, setMode] = useState<Mode>("file");
  const [url, setUrl] = useState("");
  const [posting, setPosting] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [drag, setDrag] = useState(false);
  const [sending, setSending] = useState<{ loaded: number; total: number } | null>(null);
  const [fail, setFail] = useState<Fail | null>(null);
  const [created, setCreated] = useState<{ source: KSource; jobId: string | null } | null>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { job, setJob } = useJobPoll(created?.jobId ?? null);
  // Лимит файла — из ответа сервера (disk.upload_max_mb), пока не пришёл или при ошибке — MAX_MB
  const overview = useApi<Pick<KOverview, "disk">>(canUpload(me?.roles) ? "/admin/knowledge/overview" : null);
  const maxMb = uploadMaxMb(overview.data);

  if (!canUpload(me?.roles)) return <Forbidden />;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const probes = form.probes.split("\n").map((s) => s.trim()).filter(Boolean);
  const errors: Partial<Record<keyof Form | "file" | "url", string>> = {};
  const urlErr = mode === "url" ? checkSourceUrl(url) : null;
  if (mode === "file" && !file) errors.file = "Выберите файл";
  if (urlErr) errors.url = urlErr;
  if (!form.title.trim()) errors.title = "Укажите название";
  if (!form.rights_basis) errors.rights_basis = "Укажите основание прав";
  if (form.rights_basis === "open_license" && !form.license_url.trim()) errors.license_url = "Для открытой лицензии нужна ссылка на её текст";
  if (["licensed", "permission"].includes(form.rights_basis) && !form.rights_note.trim()) errors.rights_note = "Укажите договор или письмо, на основании которого используем материал";
  if (form.year && !/^\d{4}$/.test(form.year)) errors.year = "Год — четыре цифры";
  if (probes.length > 10) errors.probes = "Не больше 10 контрольных запросов";
  const ext = file ? extOf(file.name) : "";
  const ocr = OCR_EXT.includes(ext);

  function pick(f: File | undefined | null) {
    if (!f) return;
    const e = checkFile(f, maxMb);
    setFileErr(e);
    setFail(null);
    setFile(e ? null : f);
    if (!e && !form.title.trim()) set("title", f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " "));
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDrag(false);
    pick(e.dataTransfer.files?.[0]);
  }

  function pickUrl(v: string) {
    setUrl(v);
    setFail(null);
    const t = urlTitle(v);
    if (t && (!form.title.trim() || form.title === urlTitle(url))) set("title", t);
  }

  async function submitUrl() {
    const year = form.year ? Number(form.year) : undefined;
    setFail(null);
    setPosting(true);
    try {
      const r = await uploadSourceFromUrl({
        url: url.trim(),
        title: form.title.trim(),
        authors: form.authors.trim() || undefined,
        year,
        language: form.language,
        domain: form.domain,
        rights_basis: form.rights_basis,
        rights_note: form.rights_note.trim() || undefined,
        license_url: form.license_url.trim() || undefined,
        registry_id: form.registry_id.trim() || undefined,
        visibility: form.visibility,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
        probe_queries: probes,
      });
      setCreated({ source: r.source, jobId: r.job?.id ?? null });
      if (r.job) setJob(r.job);
    } catch (err) {
      const ae = err as ApiError & { detail?: Record<string, unknown> };
      setFail({ status: ae.status, code: (ae.detail?.code as string | undefined) ?? ae.code, message: ae.message, sourceId: (ae.detail?.source_id as string | undefined) ?? null, field: (ae.detail?.field as string | undefined) ?? null });
    } finally {
      setPosting(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) return;
    if (mode === "url") return submitUrl();
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", form.title.trim());
    if (form.authors.trim()) fd.append("authors", form.authors.trim());
    if (form.year) fd.append("year", form.year);
    fd.append("language", form.language);
    fd.append("domain", form.domain);
    fd.append("rights_basis", form.rights_basis);
    if (form.rights_note.trim()) fd.append("rights_note", form.rights_note.trim());
    if (form.license_url.trim()) fd.append("license_url", form.license_url.trim());
    if (form.registry_id.trim()) fd.append("registry_id", form.registry_id.trim());
    fd.append("visibility", form.visibility);
    form.tags.split(",").map((t) => t.trim()).filter(Boolean).forEach((t) => fd.append("tags", t));
    probes.forEach((q) => fd.append("probe_queries", q));
    setFail(null);
    setSending({ loaded: 0, total: file.size });
    const { promise, abort } = uploadSource(fd, (loaded, total) => setSending({ loaded, total }), maxMb);
    abortRef.current = abort;
    try {
      const r = await promise;
      setCreated({ source: r.source, jobId: r.job?.id ?? null });
      if (r.job) setJob(r.job);
    } catch (err) {
      const ae = err as ApiError & { detail?: Record<string, unknown> };
      if (ae.code !== "aborted") {
        const sid = (ae.detail?.source_id ?? (ae.detail?.source as { id?: string } | undefined)?.id ?? ae.detail?.existing_id) as string | undefined;
        setFail({ status: ae.status, code: (ae.detail?.code as string | undefined) ?? ae.code, message: ae.message, sourceId: sid ?? null, field: (ae.detail?.field as string | undefined) ?? null });
      }
    } finally {
      setSending(null);
      abortRef.current = null;
    }
  }

  function reset() {
    setFile(null);
    setUrl("");
    setForm(EMPTY);
    setTouched(false);
    setCreated(null);
    setJob(null);
    setFail(null);
  }

  const show = (k: keyof typeof errors) => touched && errors[k] ? <span className="mt-1 block text-xs text-danger">{errors[k]}</span> : null;
  const uploadPct = sending ? (sending.total ? (sending.loaded / sending.total) * 100 : 0) : null;
  const locked = !!sending || !!created || posting;

  return (
    <>
      <PageHeader title="Ядро знаний" subtitle="Новый источник проходит разбор, нарезку, эмбеддинги, индексацию и оценку качества" />
      <KnowledgeTabs />

      {(sending || created) && (
        <Card
          className="mb-5"
          title={created ? created.source.title : `Отправка: ${file?.name ?? ""}`}
          actions={
            sending ? (
              <Button size="sm" variant="ghost" onClick={() => abortRef.current?.()}>
                <X className="h-4 w-4" /> Прервать отправку
              </Button>
            ) : created ? (
              <Link to={`/knowledge/sources/${created.source.id}`} className="text-sm font-medium text-accent-text hover:underline">
                Карточка источника
              </Link>
            ) : null
          }
        >
          {created?.source.status === "needs_ocr" ? (
            <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm">
              <ScanText className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
              <div>
                <div className="font-medium text-ink">Файл сохранён. {created.source.status_message || "Нужно распознавание текста — будет на шаге 2"}</div>
                <div className="mt-0.5 text-ink-2">Источник получил статус «Нужно распознавание» и пока не участвует в поиске.</div>
              </div>
            </div>
          ) : (
            <JobPanel
              job={job}
              onChange={(j) => {
                setJob(j);
                setCreated((c) => (c ? { ...c, jobId: j.id } : c));
              }}
              uploadPct={uploadPct} uploadTotal={sending ? fmtBytes(sending.total) : undefined} />
          )}
          {created && job && !["queued", "running"].includes(job.status) && (
            <div className="mt-4">
              <Button onClick={reset}>
                <FileUp className="h-4 w-4" /> Добавить ещё источник
              </Button>
            </div>
          )}
          {created?.source.status === "needs_ocr" && (
            <div className="mt-4">
              <Button onClick={reset}>
                <FileUp className="h-4 w-4" /> Добавить ещё источник
              </Button>
            </div>
          )}
        </Card>
      )}

      {fail && (
        <div role="alert" className="mb-5 rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm">
          <div className="font-medium text-danger">
            {failTitle(fail)}
          </div>
          <div className="mt-0.5 break-words text-ink-2">{fail.message}</div>
          {fail.field && FIELD_LABEL[fail.field] && <div className="mt-1 text-ink-2">Поле: «{FIELD_LABEL[fail.field]}»</div>}
          {fail.status === 409 && fail.sourceId && (
            <Link to={`/knowledge/sources/${fail.sourceId}`} className="mt-2 inline-block font-medium text-accent-text hover:underline">
              Открыть существующий источник
            </Link>
          )}
          {fail.status === 413 && (
            <div className="mt-1 text-ink-2">
              {fail.message.includes(" МБ") ? "" : `Предел — ${fmtMb(maxMb)} МБ на файл. `}Разделите файл на части или сожмите.
            </div>
          )}
          {fail.status === 507 && <div className="mt-1 text-ink-2">Загрузка новых файлов временно невозможна. Сообщите инженеру ядра.</div>}
        </div>
      )}

      {!created && (
        <form onSubmit={submit} noValidate className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card title={mode === "file" ? "Файл" : "Ссылка на файл"}>
            <div role="group" aria-label="Способ загрузки" className="mb-4 flex flex-wrap gap-2">
              {([["file", "Файл", FileUp], ["url", "По ссылке", Link2]] as const).map(([m, label, Icon]) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={mode === m ? "primary" : "secondary"}
                  aria-pressed={mode === m}
                  disabled={locked}
                  onClick={() => {
                    setMode(m);
                    setFail(null);
                    setTouched(false);
                  }}
                >
                  <Icon className="h-4 w-4" /> {label}
                </Button>
              ))}
            </div>
            {mode === "url" ? (
              <div>
                <Field label="Ссылка *" hint={`Сервер сам скачает файл до ${fmtMb(maxMb)} МБ — подходит для больших файлов`}>
                  <input
                    className={`${inputCls} ${touched && errors.url ? "border-danger" : ""}`}
                    type="url"
                    inputMode="url"
                    aria-label="Ссылка на файл"
                    value={url}
                    onChange={(e) => pickUrl(e.target.value)}
                    disabled={locked}
                    placeholder="https://ntrs.nasa.gov/api/citations/…/downloads/….pdf"
                  />
                  {show("url")}
                </Field>
                <p className="mt-2 text-sm text-ink-2">
                  Разрешённые сайты: {URL_SITES.join(", ")}. Только https; Google Диск и другие хранилища не подойдут.
                </p>
              </div>
            ) : (<>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!locked) setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={locked ? (e) => e.preventDefault() : onDrop}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
                drag ? "border-accent bg-accent-soft" : touched && errors.file ? "border-danger" : "border-line-strong bg-panel"
              }`}
            >
              <UploadIcon className="h-8 w-8 text-muted" />
              {file ? (
                <div className="mt-3 min-w-0 max-w-full">
                  <div className="break-all text-sm font-medium text-ink">{file.name}</div>
                  <div className="tabular mt-0.5 text-xs text-muted">
                    {fmtBytes(file.size)} · {ext.toUpperCase()}
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-ink-2">Перетащите файл сюда или выберите его</p>
              )}
              <input ref={input} type="file" accept={ACCEPT} className="sr-only" aria-label="Файл источника" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} disabled={locked} />
              <Button type="button" size="sm" className="mt-3" onClick={() => input.current?.click()} disabled={locked}>
                {file ? "Выбрать другой файл" : "Выбрать файл"}
              </Button>
            </div>
            {fileErr && <p role="alert" className="mt-2 text-sm text-danger">{fileErr}</p>}
            {!fileErr && show("file")}
            {ocr && (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-warning">
                <ScanText className="mt-0.5 h-4 w-4 shrink-0" /> Нужно распознавание текста — будет на шаге 2. Файл сохранится со статусом «Нужно распознавание».
              </p>
            )}
            </>)}
            <p className="mt-3 text-xs text-muted">
              Полная обработка: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV. Сканы DJVU без текстового слоя и изображения (PNG, JPG, TIFF) принимаются, но ждут распознавания. Не больше {fmtMb(maxMb)} МБ.
            </p>
          </Card>

          <Card title="Сведения и права">
            <fieldset disabled={locked} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Название *">
                  <input className={inputCls} value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={500} />
                  {show("title")}
                </Field>
              </div>
              <Field label="Авторы">
                <input className={inputCls} value={form.authors} onChange={(e) => set("authors", e.target.value)} placeholder="Фамилия И. О., …" />
              </Field>
              <Field label="Год">
                <input className={inputCls} value={form.year} inputMode="numeric" onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="2021" />
                {show("year")}
              </Field>
              <Field label="Язык">
                <select className={`${selectCls} w-full`} value={form.language} onChange={(e) => set("language", e.target.value)}>
                  {Object.entries(LANGUAGE).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Домен" hint="«Автоматически» — домен каждого фрагмента определит классификатор">
                <select className={`${selectCls} w-full`} value={form.domain} onChange={(e) => set("domain", e.target.value as KDomain)}>
                  {(["auto", ...DOMAINS] as KDomain[]).map((d) => (
                    <option key={d} value={d}>
                      {DOMAIN[d]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Основание прав *">
                <select className={`${selectCls} w-full ${touched && errors.rights_basis ? "border-danger" : ""}`} value={form.rights_basis} onChange={(e) => set("rights_basis", e.target.value as KRights)}>
                  <option value="">Выберите…</option>
                  {RIGHTS_FORM.map((r) => (
                    <option key={r} value={r}>
                      {RIGHTS[r]}
                    </option>
                  ))}
                </select>
                {show("rights_basis")}
              </Field>
              <Field label="ID в реестре Исследователя" hint="Строка из registry.csv, например SRC-0142">
                <input className={inputCls} value={form.registry_id} onChange={(e) => set("registry_id", e.target.value)} placeholder="SRC-0000" />
              </Field>
              <Field label="Ссылка на лицензию">
                <input className={inputCls} value={form.license_url} type="url" onChange={(e) => set("license_url", e.target.value)} placeholder="https://…" />
                {show("license_url")}
              </Field>
              <Field label="Видимость" hint={form.visibility === "public" ? "Название можно показать на странице /statistics" : "Не показывается на сайте"}>
                <select className={`${selectCls} w-full`} value={form.visibility} onChange={(e) => set("visibility", e.target.value as Form["visibility"])}>
                  <option value="internal">Внутренний</option>
                  <option value="public">Публичный</option>
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Комментарий о правах">
                  <textarea className={`${inputCls} min-h-[64px] py-2`} value={form.rights_note} onChange={(e) => set("rights_note", e.target.value)} placeholder="Договор, письмо правообладателя или где опубликован материал" />
                  {show("rights_note")}
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Теги" hint="Через запятую">
                  <input className={inputCls} value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="SLM, теплообмен, Inconel 718" />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={`Контрольные запросы · ${probes.length} из 10`} hint="По одному в строке. После загрузки покажем, попадает ли источник в выдачу по каждому">
                  <textarea className={`${inputCls} min-h-[96px] py-2`} value={form.probes} onChange={(e) => set("probes", e.target.value)} placeholder={"Коэффициент теплоотдачи в канале охлаждения\nДопустимая толщина стенки при SLM"} />
                  {show("probes")}
                </Field>
              </div>
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" disabled={locked}>
                <UploadIcon className="h-4 w-4" /> {posting ? "Отправляем ссылку…" : "Загрузить в ядро"}
              </Button>
              {touched && Object.keys(errors).length > 0 && <span className="text-sm text-danger">Заполните отмеченные поля</span>}
            </div>
          </Card>
        </form>
      )}
    </>
  );
}
