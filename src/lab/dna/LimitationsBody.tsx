import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { t } from "../../i18n/i18n";
import { type TextPart, GROUP_ORDER, GROUP_TITLES, LEVEL_TITLES, RESEARCHER, codeLabel, gapKindLabel, parseLimitations, researchBlock, type Group, type LimitItem } from "./limitations";

/** Раздел «Ограничения» паспорта: группы по важности, замечания построителя бейджем, технические детали и
 *  недостающие знания исследования — списком (smoke после #274) */

const LEVEL_TONE: Record<string, string> = {
  error: "bg-danger-soft text-danger ring-danger/30",
  warn: "bg-warning-soft text-warning ring-warning/30",
  info: "bg-panel-3 text-ink-2 ring-line",
};
const GROUP_TONE: Record<Group, string> = { critical: "text-danger", warning: "text-warning", info: "text-ink-2" };

/** Заголовок свёрнутого блока со стрелкой (маркер summary в стилях сайта скрыт) */
function Summary({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <summary className={`flex w-fit cursor-pointer list-none select-none items-center gap-1 [&::-webkit-details-marker]:hidden ${className}`}>
    <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open/d:rotate-90" strokeWidth={1.8} aria-hidden />{children}
  </summary>;
}

function Parts({ parts }: { parts: TextPart[] }) {
  return <>{parts.map((p, i) => typeof p === "string" ? <span key={i}>{p}</span> : <code key={i} data-raw-key className="font-mono text-[11px]">{p.key}</code>)}</>;
}

function Item({ item }: { item: LimitItem }) {
  if (!item.code || !item.level) return <li data-limit className="break-words"><Parts parts={item.parts} /></li>;
  return <li data-limit data-limit-code={item.code} data-limit-level={item.level} className="break-words">
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${LEVEL_TONE[item.level]}`}>{t(LEVEL_TITLES[item.level])}</span>
      <span className="font-medium text-ink">{codeLabel(item.code)}</span>
    </div>
    {item.message && <p className="mt-0.5"><Parts parts={item.parts} /></p>}
    <details className="group/d mt-0.5 text-muted">
      <Summary>{t("Подробности")}</Summary>
      <p className="mt-0.5 break-all font-mono text-[11px]">{item.code} · {item.path}</p>
    </details>
  </li>;
}

function Where({ place }: { place: string }) {
  if (!RESEARCHER.test(place)) return <>{place}</>;
  const rest = place.replace(RESEARCHER, "");
  return <><Link to="/knowledge" data-researcher-link className="font-medium text-accent-text underline underline-offset-2">{t("Исследователь")}</Link>{rest ? `: ${rest}` : ""}</>;
}

/** lines — method_limitations и warnings строками; methodLines — первые из них; items — limitations.items сервера
 *  (уровень важности задаёт сервер, текст на языке сайта) */
export default function LimitationsBody({ lines, research, methodLines, items }: { lines: string[]; research: unknown; methodLines?: string[]; items?: unknown }) {
  const { groups, technical } = parseLimitations(lines, { methodLines, items });
  const block = researchBlock(research);
  const gaps = block?.gaps ?? [];
  const empty = GROUP_ORDER.every((g) => groups[g].length === 0) && technical.length === 0;
  return <div className="space-y-3">
    {empty && <p className="mt-1 text-muted">{t("Других ограничений и предупреждений нет.")}</p>}
    {GROUP_ORDER.map((group) => {
      const items = groups[group];
      if (!items.length) return null;
      const list = <ul className="mt-1 space-y-1.5">{items.map((item, i) => <Item key={i} item={item} />)}</ul>;
      const title = <span className={`font-medium ${GROUP_TONE[group]}`}>{t(GROUP_TITLES[group])} ({items.length})</span>;
      // «Справочно» в длинном списке свёрнуто: главное — критичное и предупреждения
      if (group === "info" && items.length > 3) return <details key={group} data-limit-group={group} className="group/d">
        <Summary>{title}</Summary>{list}
      </details>;
      return <div key={group} data-limit-group={group}>{title}{list}</div>;
    })}
    {technical.length > 0 && <details data-limit-technical className="group/d text-muted">
      <Summary className="font-medium">{t("Технические детали построения ({count})", { count: technical.length })}</Summary>
      <ul className="mt-1 space-y-1 break-words font-mono text-[11px]">{technical.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </details>}
    {block && (gaps.length > 0 || block.message) && <div data-research className="rounded-xl bg-panel-2 p-3">
      <p className="font-medium text-ink">{t("Исследование: каких знаний не хватает ({count})", { count: gaps.length })}</p>
      {block.message && <p className="mt-1">{block.message}</p>}
      {gaps.length > 0 && <ul className="mt-2 space-y-2">{gaps.map((gap, i) => {
        const kind = gapKindLabel(gap);
        const where = (gap.where ?? []).filter((w) => typeof w === "string" && w.trim());
        return <li key={gap.id ?? i} data-gap={gap.id} className="break-words">
          <p className="font-medium text-ink">{gap.title || gap.id}</p>
          {gap.why && <p className="mt-0.5">{t("Зачем: {why}", { why: gap.why })}</p>}
          {(kind || where.length > 0) && <p className="mt-0.5">
            <span className="text-muted">{t("Что нужно:")}</span> {kind}
            {where.length > 0 && <>{kind ? " · " : ""}<span className="text-muted">{t("где взять:")}</span> {where.map((w, j) => <span key={j}>{j > 0 ? "; " : ""}<Where place={w} /></span>)}</>}
          </p>}
        </li>;
      })}</ul>}
    </div>}
  </div>;
}
