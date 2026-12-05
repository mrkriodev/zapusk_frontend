import { ExternalLink, FileText } from "lucide-react";
import Layout from "../../components/Layout";
import { brandName, getLang, getLocale, t } from "../../i18n/i18n";
import { OCCT_LINE, OPEN_SOURCE_FALLBACK, PICOGK_LINE, countLicenses, type OpenSourceComponent } from "../../constants/openSource";
import { OPEN_SOURCE_NOTICES_URL, parseOpenSource, useGetOpenSourceQuery } from "../../api/repository/OpenSourceApi";

/** Ссылки приходят с сервера — только http(s) */
const safeUrl = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : null);

const LINKING: Record<string, string> = {
  dynamic: "Динамическая библиотека",
  python: "Пакет Python",
  "separate-process": "Отдельный процесс",
  "static-in-runtime": "В составе среды PicoGK",
};

/** Строки юриста дословно (в ru — как прислал сервер); в en/zh — перевод */
function Statements({ occt, picogk }: { occt?: string; picogk?: string }) {
  const ru = getLang() === "ru";
  const brand = brandName();
  const occtText = ru && occt ? `Продукт ${occt}.` : t("Продукт использует Open CASCADE Technology.");
  const picoText = ru && picogk ? `${brand} ${picogk}.` : t("{brand} использует открытое ядро PicoGK (Apache-2.0).", { brand });
  return (
    <div data-testid="oss-statements" className="mt-5 space-y-1.5 rounded-2xl bg-panel p-4 text-[15px] text-ink ring-1 ring-line/70 sm:p-5">
      <p data-testid="oss-occt">{occtText}</p>
      <p data-testid="oss-picogk">{picoText}</p>
    </div>
  );
}

function ComponentRow({ c }: { c: OpenSourceComponent }) {
  const url = safeUrl(c.url);
  const linking = c.linking && LINKING[c.linking];
  return (
    <li data-testid="oss-component" data-id={c.id} className="p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="break-words text-[15px] font-medium text-ink">{c.name}</span>
        {c.version && <span className="break-words text-sm text-muted">{c.version}</span>}
      </div>
      {c.role && <p className="mt-1 text-sm text-ink-2">{c.role}</p>}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span data-testid="oss-license" className="break-all rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-[12px] text-ink-2">{c.license}</span>
        {linking && <span className="text-muted">{t(linking)}</span>}
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
            {t("Сайт проекта")}
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
          </a>
        )}
      </p>
      {c.note && <p className="mt-1.5 break-words text-xs text-muted">{c.note}</p>}
    </li>
  );
}

function Group({ title, items, testId }: { title: string; items: OpenSourceComponent[]; testId: string }) {
  if (!items.length) return null;
  return (
    <section className="mt-6">
      <h3 className="text-sm font-medium text-muted">{t(title)} · {items.length}</h3>
      <ul data-testid={testId} className="mt-2 divide-y divide-line overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
        {items.map((c, i) => <ComponentRow key={c.id ?? `${c.name}-${i}`} c={c} />)}
      </ul>
    </section>
  );
}

export default function OpenSourcePage() {
  const query = useGetOpenSourceQuery();
  const fromApi = parseOpenSource(query.data);
  const data = fromApi ?? OPEN_SOURCE_FALLBACK;
  const licenses = data.licenses?.length ? data.licenses : countLicenses(data.components);
  const integrating = data.components.filter((c) => c.status === "integrating");
  const used = data.components.filter((c) => c.status !== "integrating");
  const updated = data.updated && !Number.isNaN(Date.parse(data.updated))
    ? new Date(data.updated).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" })
    : null;
  return (
    <Layout>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-2xl pt-6 sm:pt-10">
          <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[36px]">{t("Открытое ПО")}</h1>
          <p className="mt-2 text-[15px] text-muted">{t("Компоненты с открытым исходным кодом, которые использует {brand}, и их лицензии.", { brand: brandName() })}</p>
          <Statements occt={data.lines?.occt || OCCT_LINE} picogk={data.lines?.picogk || PICOGK_LINE} />

          {query.isLoading ? (
            <p data-testid="oss-loading" className="mt-6 text-sm text-muted">{t("Загрузка…")}</p>
          ) : (
            <div data-testid="oss-body" data-source={fromApi ? "api" : "fallback"}>
              <div className="mt-8 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-lg font-medium text-ink">{t("Компоненты и лицензии")}</h2>
                {updated && <span data-testid="oss-updated" className="text-xs text-muted">{t("Обновлено {date}", { date: updated })}</span>}
              </div>
              {getLang() !== "ru" && fromApi && (
                <p className="mt-2 text-sm text-muted">{t("Описания компонентов приведены на русском языке.")}</p>
              )}
              <ul data-testid="oss-licenses" aria-label={t("Лицензии")} className="mt-3 flex flex-wrap gap-1.5">
                {licenses.map((l) => (
                  <li key={l.license} className="max-w-full break-all rounded-full bg-panel-2 px-2.5 py-1 font-mono text-[12px] text-ink-2">
                    {l.license} <span className="text-muted">· {l.count}</span>
                  </li>
                ))}
              </ul>
              <Group title="Используются" items={used} testId="oss-used" />
              <Group title="Подключаются" items={integrating} testId="oss-integrating" />
              {fromApi && !!data.notes?.length && (
                <ul data-testid="oss-notes" className="mt-6 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
                  {data.notes.map((n) => <li key={n}>{n}</li>)}
                </ul>
              )}
              <a data-testid="oss-notices" href={OPEN_SOURCE_NOTICES_URL} target="_blank" rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline">
                <FileText className="h-4 w-4" strokeWidth={1.8} aria-hidden />
                {t("Полные тексты лицензий и уведомлений (THIRD_PARTY_NOTICES)")}
              </a>
            </div>
          )}
          <p className="mt-6 text-xs text-muted">
            {t("Названия проектов принадлежат их правообладателям и приведены только для указания на используемые компоненты.")}
          </p>
        </div>
      </main>
    </Layout>
  );
}
