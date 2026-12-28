import type { MouseEvent, ReactNode } from "react";
import { ScanText } from "lucide-react";
import { t } from "../i18n/i18n";
import MathText from "../math/MathText";
import { citationAnchor, licenseName, quoted, quotedIn, safeUrl, type SourceInfo } from "./sourceInfo";

const clean = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Переход к фрагменту [k]: фокус и заметная отметка, пока фокус на пункте (видно и без прокрутки) */
function jump(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  el.setAttribute("data-cite-target", "");
  el.addEventListener("blur", () => el.removeAttribute("data-cite-target"), { once: true });
  el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  el.focus({ preventScroll: true });
}

const linkClass = "text-accent-text underline underline-offset-2 hover:no-underline [overflow-wrap:anywhere]";

/** Метка «Распознано со скана, сверьте с оригиналом» — только при ocr === true; без поля вид прежний.
 *  Предупреждение внутри текста ответа приходит с сервера, здесь его не повторяем. */
export function SourceOcrBadge({ source }: { source: SourceInfo }) {
  if (source.ocr !== true) return null;
  return (
    <span data-testid="source-ocr" className="inline-flex max-w-full items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 align-middle text-[11px] font-medium text-ink-2 ring-1 ring-warning/30">
      <ScanText aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{t("Распознано со скана, сверьте с оригиналом")}</span>
    </span>
  );
}

/** «Открыть источник» и лицензия со ссылкой на текст; ничего не выводит, если полей нет */
export function SourceLinks({ source, className }: { source: SourceInfo; className: string }) {
  const url = safeUrl(source.source_url);
  const license = clean(source.license);
  const licenseUrl = safeUrl(source.license_url);
  if (!url && !license) return null;
  const parts: ReactNode[] = [];
  if (url) parts.push(<a key="src" data-testid="source-open" href={url} target="_blank" rel="noopener noreferrer" className={linkClass}>{t("Открыть источник")}</a>);
  if (license) {
    const label = t("Лицензия: {name}", { name: licenseName(license) });
    parts.push(licenseUrl
      ? <a key="lic" data-testid="source-license" href={licenseUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>{label}</a>
      : <span key="lic" data-testid="source-license" className="[overflow-wrap:anywhere]">{label}</span>);
  }
  return (
    <p data-testid="source-links" className={className}>
      {parts.map((p, i) => <span key={i}>{i > 0 && " · "}{p}</span>)}
    </p>
  );
}

type ExcerptProps = { sources: SourceInfo[]; index: number; scope: string; className: string; keepEmpty?: boolean };

/** Фрагмент и под ним пометка сервера (notice), если она есть: мелкий спокойный текст, как пришёл — сервер уже
 *  выбрал язык. Без notice вид прежний. */
export function SourceExcerpt(props: ExcerptProps) {
  const notice = clean(props.sources[props.index].notice);
  if (!notice) return <ExcerptBody {...props} />;
  return (
    <>
      <ExcerptBody {...props} />
      <p data-testid="source-notice" className="mt-1 text-[11px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{notice}</p>
    </>
  );
}

/** Фрагмент: цитата в кавычках с подписью «Цитата», «сокращено» у полного текста, отсылка «Цитата приведена в [k]» */
/** keepEmpty — как раньше в чате Лаборатории: пустой фрагмент остаётся пустым абзацем */
function ExcerptBody({ sources, index, scope, className, keepEmpty = false }: ExcerptProps) {
  const source = sources[index];
  const excerpt = source.excerpt;
  const ref = quotedIn(sources, index);
  if (ref != null) {
    const id = citationAnchor(scope, ref);
    return (
      <p data-testid="source-quoted-in" className="mt-1 text-xs text-muted">
        {t("Цитата приведена в")} <a href={`#${id}`} onClick={(e) => jump(e, id)} aria-label={t("Цитата приведена во фрагменте {n}", { n: ref })} className={linkClass}>[{ref}]</a>
      </p>
    );
  }
  if (!excerpt) return keepEmpty ? <MathText text={excerpt} className={className} /> : null;
  if (source.display_mode === "quote") {
    return (
      <figure data-testid="source-quote" className="mt-1.5">
        <figcaption className="text-[11px] font-medium uppercase tracking-wide text-muted">{t("Цитата")}</figcaption>
        <MathText as="blockquote" text={quoted(excerpt)} className={`${className} mt-0.5 border-l-2 border-line-strong pl-3`} />
      </figure>
    );
  }
  return (
    <>
      <MathText text={excerpt} className={className} />
      {source.truncated && <p data-testid="source-truncated" className="mt-0.5 text-[11px] text-muted">{t("сокращено")}</p>}
    </>
  );
}
