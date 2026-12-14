import { useId, useState, type FormEvent } from "react";
import { Check, Copy, Eye, Link2, Plus, ShieldCheck, X } from "lucide-react";
import SelectBox from "../../components/SelectBox";
import {
  useCreateProjectLinkMutation, useGetProjectLinksQuery, useRevokeProjectLinkMutation, useUpdateProjectLinkMutation,
  type Project, type ProjectLink,
} from "../../api/repository/ProjectsApi";
import { can, errorText, fmtDate, fmtDateTime } from "../../projects/roles";
import { DEFAULT_EXPIRY, EXPIRY_DAYS, EXPORT_CHECK, EXPORT_CHECK_HINT, LINK_TONE, NEVER_SHOWN, expiryLabel, visibleByLink, linkMask, linkStatusLabel } from "../../projects/links";
import { Switch } from "../../projects/ProjectBits";
import { card, list, danger, field, label, primary, secondary } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// P5 (ТЗ 9.6.10): вкладка «Ссылки» — внешние ссылки только для просмотра (links_manage: owner, architect).
// Полный адрес приходит один раз, в ответе POST: показываем его сразу с «Скопировать». Объекты по ссылке
// включает только owner, отметив проверку экспортного контроля (export_check_confirmed, P5.5).

function ExportCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div data-testid="export-check" className="rounded-xl bg-warning-soft p-3">
      <div className="flex items-start gap-2.5">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
        <label htmlFor={id} className="min-w-0 cursor-pointer text-sm leading-relaxed text-ink">{t(EXPORT_CHECK)}</label>
      </div>
      <p className="mt-1.5 pl-6.5 text-xs leading-relaxed text-ink-2">{t(EXPORT_CHECK_HINT)}</p>
    </div>
  );
}

function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    // ym-hide-content: Вебвизор Метрики не записывает полный адрес ссылки (в нём токен доступа к проекту)
    <div className="ym-hide-content flex flex-col gap-2 sm:flex-row">
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label={t("Ссылка на проект")} className={`${field} h-9 font-mono text-xs sm:text-xs`} />
      <button type="button" data-action="copy-link" onClick={() => void copy()} className={`${primary} h-9 shrink-0`}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t("Скопировано") : t("Скопировать ссылку")}
      </button>
    </div>
  );
}

function CreateLink({ project, onCreated, onCancel }: { project: Project; onCreated: (link: ProjectLink) => void; onCancel: () => void }) {
  const rights = can(project.my_role, project.status === "archived");
  const [create, { isLoading }] = useCreateProjectLinkMutation();
  const [title, setTitle] = useState("");
  const [days, setDays] = useState<number>(DEFAULT_EXPIRY);
  const [showTasks, setShowTasks] = useState(true);
  const [showObjects, setShowObjects] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needCheck = showObjects && !confirmed;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needCheck) return setError(t("Подтвердите проверку экспортного контроля, чтобы показать объекты по ссылке."));
    try {
      const link = await create({
        projectId: project.id, title: title.trim() || null, expires_in_days: days, show_tasks: showTasks, show_objects: showObjects,
        ...(showObjects ? { export_check_confirmed: true } : {}),
      }).unwrap();
      onCreated(link);
    } catch (err) {
      setError(errorText(err, "Не удалось создать ссылку. Попробуйте ещё раз."));
    }
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} data-testid="link-create" className={`${card} mb-4 space-y-3 sm:p-5`}>
      <h3 className="flex items-center gap-2 text-sm font-medium text-ink"><Link2 className="h-4 w-4 text-muted" />{t("Новая ссылка")}</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <div className="min-w-0">
          <label htmlFor="pl-title" className={label}>{t("Подпись для себя")}</label>
          <input id="pl-title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder={t("Например, «для заказчика»")} className={field} />
        </div>
        <div className="min-w-0">
          <label htmlFor="pl-days" className={label}>{t("Срок действия")}</label>
          <SelectBox id="pl-days" value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
            {EXPIRY_DAYS.map((d) => <option key={d} value={d}>{expiryLabel(d)}</option>)}
          </SelectBox>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className={label}>{t("Что показать")}</legend>
        <Switch name="show_tasks" checked={showTasks} onChange={setShowTasks} label={t("Этапы и задачи")} hint={t("Названия, статусы и сроки — без ответственных и описаний.")} />
        <Switch name="show_objects" checked={showObjects} disabled={!rights.linkObjects}
          onChange={(v) => { setShowObjects(v); if (!v) setConfirmed(false); }}
          label={t("Объекты с 3D-превью")}
          hint={rights.linkObjects ? t("По умолчанию выключено: объекты группы ЖРД наружу не показываются без проверки.") : t("Включить объекты может только владелец проекта.")} />
      </fieldset>
      {showObjects && <ExportCheck checked={confirmed} onChange={setConfirmed} />}
      <p data-testid="link-visible" aria-live="polite" className="text-sm leading-relaxed text-ink-2">{t(visibleByLink(showTasks))}</p>
      <p className="text-xs leading-relaxed text-muted">{t(NEVER_SHOWN)}</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondary}>{t("Отмена")}</button>
        <button type="submit" disabled={isLoading || needCheck} className={primary}>{isLoading ? t("Создаём…") : t("Создать ссылку")}</button>
      </div>
    </form>
  );
}

function LinkRow({ project, link }: { project: Project; link: ProjectLink }) {
  const rights = can(project.my_role, project.status === "archived");
  const [update, updating] = useUpdateProjectLinkMutation();
  const [revoke, revoking] = useRevokeProjectLinkMutation();
  const [askRevoke, setAskRevoke] = useState(false);
  const [askObjects, setAskObjects] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = link.status === "active";
  const editable = active && rights.editLinks;
  const name = link.title || t("Без подписи");

  const patch = async (body: { show_tasks?: boolean; show_objects?: boolean; export_check_confirmed?: boolean }) => {
    setError(null);
    try {
      await update({ projectId: project.id, linkId: link.id, ...body }).unwrap();
      setAskObjects(false);
      setConfirmed(false);
    } catch (err) {
      setError(errorText(err, "Не удалось изменить ссылку. Попробуйте ещё раз."));
    }
  };
  const doRevoke = async () => {
    setError(null);
    try {
      await revoke({ projectId: project.id, linkId: link.id }).unwrap();
      setAskRevoke(false);
    } catch (err) {
      setError(errorText(err, "Не удалось отозвать ссылку. Попробуйте ещё раз."));
    }
  };

  return (
    <li data-link={link.id} data-status={link.status} className="px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-56">
          <p className={`text-sm font-medium [overflow-wrap:anywhere] ${active ? "text-ink" : "text-ink-2"}`}>{name}</p>
          <p className="mt-0.5 font-mono text-xs text-muted [overflow-wrap:anywhere]">{linkMask(link.token_prefix)}</p>
        </div>
        <span data-link-status className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${LINK_TONE[link.status]}`}>{linkStatusLabel(link.status)}</span>
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        <div>
          <dt className="inline text-muted">{link.status === "revoked" ? t("Отозвана") : link.status === "expired" ? t("Истекла") : t("Действует до")}: </dt>
          <dd className="inline">{fmtDate(link.status === "revoked" && link.revoked_at ? link.revoked_at : link.expires_at)}{link.status === "revoked" && link.revoked_by ? ` · @${link.revoked_by.handle}` : ""}</dd>
        </div>
        <div className="inline-flex items-center gap-1">
          <Eye className="h-3.5 w-3.5 text-muted" strokeWidth={1.8} aria-hidden />
          <dt className="sr-only">{t("Открытий")}</dt>
          <dd>{t("Открытий: {n}", { n: link.views_count })}{link.last_viewed_at ? ` · ${t("последнее {date}", { date: fmtDateTime(link.last_viewed_at) })}` : ""}</dd>
        </div>
        {link.created_by && <div><dt className="inline text-muted">{t("Создал(а)")}: </dt><dd className="inline">@{link.created_by.handle}, {fmtDate(link.created_at)}</dd></div>}
      </dl>

      {active && (
        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
          <Switch name="show_tasks" checked={link.show_tasks} disabled={!editable || updating.isLoading}
            onChange={(v) => void patch({ show_tasks: v })} label={t("Этапы и задачи")} />
          <Switch name="show_objects" checked={link.show_objects || askObjects}
            disabled={updating.isLoading || !editable || (!link.show_objects && !rights.linkObjects)}
            onChange={(v) => (v ? setAskObjects(true) : askObjects ? (setAskObjects(false), setConfirmed(false)) : void patch({ show_objects: false }))}
            label={t("Объекты с 3D-превью")}
            hint={!link.show_objects && !rights.linkObjects && editable ? t("Включить объекты может только владелец проекта.") : undefined} />
        </div>
      )}
      {askObjects && (
        <div className="mt-2 space-y-2">
          <ExportCheck checked={confirmed} onChange={setConfirmed} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => { setAskObjects(false); setConfirmed(false); }} className={secondary}>{t("Отмена")}</button>
            <button type="button" data-action="enable-objects" disabled={!confirmed || updating.isLoading}
              onClick={() => void patch({ show_objects: true, export_check_confirmed: true })} className={`${primary} py-1.5 text-xs`}>
              <ShieldCheck className="h-3.5 w-3.5" />{t("Показать объекты")}
            </button>
          </div>
        </div>
      )}

      {active && rights.manageLinks && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!askRevoke ? (
            <button type="button" data-action="revoke-link" onClick={() => setAskRevoke(true)} className={`${secondary} text-danger hover:bg-danger-soft`}>
              <X className="h-3.5 w-3.5" />{t("Отозвать")}
            </button>
          ) : (
            <span role="group" data-testid="revoke-confirm" className="flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft py-1 pl-3 pr-1 text-xs text-ink">
              {t("Отозвать ссылку «{name}»? Доступ по ней пропадёт сразу.", { name })}
              <button type="button" onClick={() => void doRevoke()} disabled={revoking.isLoading} className={danger}>{t("Отозвать")}</button>
              <button type="button" onClick={() => setAskRevoke(false)} className={secondary}>{t("Отмена")}</button>
            </span>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </li>
  );
}

export default function ProjectLinks({ project }: { project: Project }) {
  const archived = project.status === "archived";
  const rights = can(project.my_role, archived);
  const { data, isLoading, isError } = useGetProjectLinksQuery(project.id);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ProjectLink | null>(null);
  const items = data?.items ?? [];

  return (
    <div>
      <p className="mb-3 text-sm text-muted">{t("Ссылка открывает проект только для просмотра — без входа на платформу. Создавать и отзывать ссылки могут владелец и архитекторы.")}</p>
      {archived && <p role="status" className="mb-3 text-sm text-ink-2">{t("Проект в архиве: ссылки работают, новые создать нельзя. Отозвать ссылку можно.")}</p>}

      {created?.url && (
        <div role="status" data-testid="link-created" className="mb-4 rounded-2xl bg-accent-soft p-4 text-sm text-ink">
          <p className="mb-2 flex items-start gap-2"><Link2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
            {t("Полный адрес показывается один раз — скопируйте его сейчас, потом увидеть его целиком будет нельзя. Ссылка действует до {date}", { date: fmtDate(created.expires_at) })}
          </p>
          <CopyUrl url={created.url} />
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={() => setCreated(null)} className={secondary}>{t("Готово")}</button>
          </div>
        </div>
      )}

      {rights.editLinks && !creating && !created && (
        <button type="button" data-action="new-link" onClick={() => setCreating(true)} className={`${primary} mb-4`}><Plus className="h-4 w-4" />{t("Создать ссылку")}</button>
      )}
      {creating && rights.editLinks && (
        <CreateLink project={project} onCancel={() => setCreating(false)} onCreated={(link) => { setCreated(link); setCreating(false); }} />
      )}

      {isLoading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {isError && <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить ссылки.")}</p>}
      {!isLoading && !isError && items.length === 0 && <div className={`${card} p-8 text-center text-sm text-ink-2`}>{t("Ссылок пока нет.")}</div>}
      {items.length > 0 && (
        <ul data-testid="project-links" className={`${list} divide-y divide-line`}>
          {items.map((link) => <LinkRow key={link.id} project={project} link={link} />)}
        </ul>
      )}
    </div>
  );
}
