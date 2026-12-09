import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { SeeAlsoLink } from "../seo/crosslinks";

/** Блок «См. также» в конце статьи: ссылки между «Инструкцией» и справочником (src/seo/crosslinks.ts) */
export default function SeeAlso({ id, title, links, className = "" }: { id: string; title: string; links: SeeAlsoLink[]; className?: string }) {
  if (links.length === 0) return null;
  return (
    <nav aria-labelledby={id} data-testid="see-also" className={className}>
      <h2 id={id} className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {links.map((l) => (
          <li key={l.path}>
            <Link to={l.path} data-testid="see-also-link" className="group flex h-full items-start justify-between gap-3 rounded-xl bg-panel p-3.5 ring-1 ring-line/70 transition-colors hover:bg-panel-2">
              <span className="text-[15px] font-medium text-ink">{l.title}</span>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-subtle group-hover:text-accent" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
