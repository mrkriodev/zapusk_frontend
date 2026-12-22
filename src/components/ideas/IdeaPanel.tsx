import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useLocation } from "react-router-dom";
import { Paperclip, X } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { t } from "../../i18n/i18n";
import SelectBox from "../SelectBox";
import { useSubmitIdeaMutation } from "../../api/repository/IdeasApi";
import type { IdeaSection, IdeaType } from "../../types/apiTypes/IdeaTypes";
import { IDEA_SECTIONS, IDEA_TYPES, ideasUi, useIdeasUi } from "./ideasUi";
import { clearIntent, requireAuth, takeIntent } from "../../auth/guard";
import { getAuthUser, useAuth } from "../../auth/authStore";
import { ideaTitleFrom } from "./ideaTitle";
import { stripHandoff } from "../../exportPackage/handoffUrl";

// title — только у черновиков до входа, сохранённых до объединения полей
type IdeaDraft = { title?: string; description: string; section: IdeaSection; type: IdeaType; shareContext: boolean; contactAllowed: boolean };

// Одно поле «Описание идеи»: минимум — как у прежней «Сути» (1 символ), максимум — как у описания (сервер: DESCRIPTION_MAX)
const DESCRIPTION_MIN = 1;
const DESCRIPTION_MAX = 3000;
/** Предел высоты поля «Описание идеи»: около 12 строк, дальше прокрутка */
const DESCRIPTION_MAX_H = 320;

function fitDescription(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  const full = el.scrollHeight;
  el.style.height = `${Math.min(full, DESCRIPTION_MAX_H)}px`;
  el.style.overflowY = full > DESCRIPTION_MAX_H ? "auto" : "hidden";
}
const FILE_MAX = 10 * 1024 * 1024;

/** Черновик идеи до отправки: окно закрыли (Esc, «Закрыть», подложка) — при следующем открытии всё на месте, ничего не
 *  пропадает молча. Только в памяти вкладки, вместе с вложением; после отправки — сбрасывается. Привязан к аккаунту:
 *  выход или вход другим пользователем стирает его вместе с файлом (черновик гостя переходит к тому, кто вошёл). */
type Draft = Omit<IdeaDraft, "title"> & { file: File | null; owner: string | null };
let draft: Draft | null = null;
const ownDraft = (): Draft | null => {
  if (draft && draft.owner !== null && draft.owner !== (getAuthUser()?.id ?? null)) draft = null;
  return draft;
};

/** Раздел подставляется по текущей странице, пользователь может сменить */
const sectionByPath = (path: string): IdeaSection => {
  if (path === "/lab") return "lab";
  if (path.startsWith("/knowledge")) return "core";
  if (path.startsWith("/modelplace")) return "mplace";
  if (path.startsWith("/factory")) return "fab";
  if (path.startsWith("/studio")) return "studio";
  if (path.startsWith("/profile") || path.startsWith("/account")) return "cabinet";
  return "home";
};

const errorText = (error: unknown) => {
  const status = (error as FetchBaseQueryError | undefined)?.status;
  if (status === 429) return t("Лимит — 10 идей в сутки. Попробуйте завтра.");
  if (status === 404 || status === 405 || status === 501) return t("Сервис идей пока не подключён на сервере. Идея не отправлена.");
  if (status === 413) return t("Файл слишком большой. Максимум — 10 МБ.");
  const code = ((error as FetchBaseQueryError | undefined)?.data as { detail?: { code?: string } } | undefined)?.detail?.code;
  if (code === "invalid_attachment") return t("Можно приложить PNG, JPG, WebP, PDF или TXT.");
  if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") return t("Нет связи с сервером. Идея не отправлена.");
  return t("Не удалось отправить идею. Попробуйте ещё раз.");
};

function IdeaForm() {
  const location = useLocation();
  const [submitIdea, { isLoading }] = useSubmitIdeaMutation();
  // T180: идея, начатая до входа, — поля из sessionStorage (вложение не сохраняется)
  const [intent] = useState(() => takeIntent<IdeaDraft>("idea")?.data);
  const [own] = useState(ownDraft);
  const saved: IdeaDraft | undefined = intent ?? own ?? undefined;
  const [description, setDescription] = useState(() =>
    saved?.title && !saved.description.startsWith(saved.title) ? `${saved.title}\n\n${saved.description}`.trim() : (saved?.description ?? ""));
  const [section, setSection] = useState<IdeaSection>(() => saved?.section ?? sectionByPath(location.pathname));
  const [type, setType] = useState<IdeaType>(saved?.type ?? "feature");
  const [file, setFile] = useState<File | null>(() => (intent ? null : (own?.file ?? null)));
  const [shareContext, setShareContext] = useState(saved?.shareContext ?? false);
  const [contactAllowed, setContactAllowed] = useState(saved?.contactAllowed ?? false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = description.trim().length >= DESCRIPTION_MIN && !isLoading;

  // Черновик — пока есть что терять (текст или файл); пустое окно раздел по странице не запоминает
  useEffect(() => {
    draft = description.trim() || file ? { description, section, type, shareContext, contactAllowed, file, owner: getAuthUser()?.id ?? null } : null;
  }, [description, section, type, shareContext, contactAllowed, file]);

  const handleFile = (next: File | null) => {
    setError(null);
    if (next && next.size > FILE_MAX) {
      setFile(null);
      setError(t("Файл слишком большой. Максимум — 10 МБ."));
      return;
    }
    setFile(next);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    if (!requireAuth("idea", { description, section, type, shareContext, contactAllowed } satisfies IdeaDraft)) return;
    setError(null);
    try {
      const idea = await submitIdea({
        // Сервер требует «суть» — берём первую строку описания (до 120 символов, по слову)
        title: ideaTitleFrom(description),
        description: description.trim(),
        section,
        type,
        contact_allowed: contactAllowed,
        page_context: shareContext
          ? { url: stripHandoff(window.location.href), user_agent: navigator.userAgent, ui_version: import.meta.env.MODE }
          : null,
        attachment: file,
      }).unwrap();
      clearIntent();
      draft = null;
      // Лампочка загорается только после подтверждения сервера
      ideasUi.ignite(String(idea.number ?? idea.id));
    } catch (err) {
      console.error("Ошибка отправки идеи", err);
      setError(errorText(err));
    }
  };

  const field = "w-full rounded-xl bg-panel px-3 py-2.5 text-[15px] text-ink outline-none ring-1 ring-line placeholder:text-subtle focus:ring-accent";
  const label = "mb-1 block text-sm font-medium text-ink";

  // Поле идеи растёт по тексту до DESCRIPTION_MAX_H, дальше — прокрутка (без ручки растягивания).
  // Высота пересчитывается и при смене ширины поля (поворот экрана, окно уже).
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = descriptionRef.current;
    if (el) fitDescription(el);
  }, [description]);
  useLayoutEffect(() => {
    const el = descriptionRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return; // своя смена высоты — не повод пересчитывать
      width = el.clientWidth;
      fitDescription(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
        <div>
          <label htmlFor="idea-description" className={label}>{t("Описание идеи")}</label>
          <textarea ref={descriptionRef} id="idea-description" value={description} maxLength={DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder={t("Что улучшить: какая задача, как сейчас, как было бы лучше")} className={`${field} thin-scroll block resize-none overflow-y-hidden leading-relaxed`} required />
          <p className="mt-1 flex justify-between gap-3 text-xs text-muted">
            <span>{t("Первая строка станет заголовком идеи.")}</span>
            <span className="shrink-0">{description.length} / {DESCRIPTION_MAX}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="idea-section" className={label}>{t("Раздел платформы")}</label>
            <SelectBox id="idea-section" value={section} onChange={(e) => setSection(e.target.value as IdeaSection)} className="!bg-panel">
              {IDEA_SECTIONS.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
            </SelectBox>
          </div>
          <div>
            <label htmlFor="idea-type" className={label}>{t("Тип")}</label>
            <SelectBox id="idea-type" value={type} onChange={(e) => setType(e.target.value as IdeaType)} className="!bg-panel">
              {IDEA_TYPES.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
            </SelectBox>
          </div>
        </div>
        <p className="-mt-2 text-xs text-muted">{t("Если что-то работает с ошибкой, опишите это — сообщение сразу уйдёт в поддержку.")}</p>

        <div>
          <span className={label}>{t("Вложение")}</span>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-panel px-3 py-2.5 text-sm text-ink-2 ring-1 ring-line hover:text-ink">
            <Paperclip className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            <span className="truncate">{file ? file.name : t("Снимок экрана или файл до 10 МБ")}</span>
            <input type="file" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0] ?? null)} />
          </label>
          {file && <button type="button" onClick={() => handleFile(null)} className="mt-1 text-xs text-muted underline">{t("Убрать файл")}</button>}
          <p className="mt-1 text-xs text-muted">{t("Модель из Студии прикладывайте ссылкой.")}</p>
        </div>

        <label className="flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={shareContext} onChange={(e) => setShareContext(e.target.checked)} className="mt-0.5 accent-accent" />
          <span>{t("Приложить адрес страницы, браузер и версию интерфейса")}</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={contactAllowed} onChange={(e) => setContactAllowed(e.target.checked)} className="mt-0.5 accent-accent" />
          <span>{t("Команда может связаться со мной с уточняющими вопросами")}</span>
        </label>

        <p className="text-xs leading-relaxed text-muted">{t("Отправляя идею, вы разрешаете платформе безвозмездно её использовать. Исключительные права на модели и изобретения при этом не передаются.")}</p>
      </div>

      <div className="border-t border-line/70 px-5 py-4">
        {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={!canSubmit} className="w-full rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-50">
          {isLoading ? t("Отправка…") : t("Отправить идею")}
        </button>
      </div>
    </form>
  );
}

export default function IdeaPanel() {
  const { panelOpen } = useIdeasUi();
  // Выход из аккаунта или другой пользователь: черновик прежнего (с файлом) стирается, открытое окно закрывается
  const userId = useAuth().user?.id ?? null;
  const prevUser = useRef(userId);
  useEffect(() => {
    const prev = prevUser.current;
    prevUser.current = userId;
    if (prev === null || prev === userId) return;
    draft = null;
    ideasUi.close();
  }, [userId]);
  // Окно закрыто любым способом — фокус на кнопку, которой его открыли
  useEffect(() => {
    if (!panelOpen) return;
    return () => ideasUi.restoreFocus();
  }, [panelOpen]);
  // Esc — как кнопка «Закрыть». Открытый свой список (SelectBox) гасит свой Esc сам: первый Esc закрывает только его
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
    event.preventDefault();
    ideasUi.close();
  };
  if (!panelOpen) return null;
  return (
    <div className="fixed inset-0 z-[60] flex justify-end">
      <div className="absolute inset-0 bg-black/35" onClick={ideasUi.close} />
      <div role="dialog" aria-modal="true" aria-labelledby="idea-panel-title" onKeyDown={onKeyDown} className="relative flex h-full w-full max-w-md flex-col bg-card shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div>
            <h2 id="idea-panel-title" className="text-xl font-medium tracking-tight text-ink">{t("Предложить идею")}</h2>
            <p className="mt-1 text-sm text-muted">{t("Как сделать платформу лучше? Мы ответим на каждую идею.")}</p>
          </div>
          <button type="button" onClick={ideasUi.close} aria-label={t("Закрыть")} className="rounded-lg p-1.5 text-ink-2 hover:bg-panel-2">
            <X className="h-5 w-5" strokeWidth={1.7} />
          </button>
        </div>
        <IdeaForm />
      </div>
    </div>
  );
}
