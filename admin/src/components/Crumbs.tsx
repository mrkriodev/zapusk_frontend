import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { t } from "../i18n";

/** Хлебные крошки над заголовком: «Раздел › Подраздел». Без ссылки — если раздел роли недоступен. */
export default function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label={t("nav.breadcrumbs")} className="mb-2">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="inline-flex items-center gap-1">
              {c.to && !last ? (
                <Link to={c.to} className="rounded hover:text-ink hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={last ? "text-ink-2" : undefined}>
                  {c.label}
                </span>
              )}
              {!last && <ChevronRight aria-hidden className="h-3.5 w-3.5" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
