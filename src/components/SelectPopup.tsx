import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

/**
 * Свой список SelectBox на компьютере (T74) — отдельный ленивый чанк, грузится при первом открытии.
 * Фокус остаётся на нативном select (combobox): здесь ARIA listbox в портале, aria-controls и
 * aria-activedescendant на select, клавиатура — нативным обработчиком на select (раньше React и окон под ним).
 * Позиция — position: fixed от поля: модальные окна, панели и прокрутка список не обрезают; вверх — если снизу мало места.
 */
export type PopupStart = { pick?: "first" | "last"; key?: string };

type Option = { kind: "option"; key: string; index: number; value: string; label: string; title?: string; disabled: boolean };
type Row = { kind: "group"; key: string; label: string } | Option;

const GAP = 4;
const EDGE = 8;
const MAX_H = 320;
const TYPE_MS = 600;

/** Варианты читаются из самого select: так работают и optgroup, и disabled, и любые дети-<option> */
function readRows(select: HTMLSelectElement): Row[] {
  const rows: Row[] = [];
  let group: HTMLOptGroupElement | null = null;
  Array.from(select.options).forEach((o, index) => {
    const g = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement : null;
    if (g && g !== group) rows.push({ kind: "group", key: `g${index}`, label: g.label });
    group = g;
    if (o.hidden) return;
    rows.push({ kind: "option", key: `o${index}`, index, value: o.value, label: o.text, title: o.title || undefined, disabled: o.disabled || !!g?.disabled });
  });
  return rows;
}

/** Выбор варианта — как у пользователя: selectedIndex и события input/change, их ловит onChange React */
function commit(select: HTMLSelectElement, index: number) {
  if (index < 0 || select.selectedIndex === index) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

type Typed = { text: string; at: number };

/** Набор по буквам: одна буква (или повтор одной) — следующий вариант на неё; несколько разных — по началу строки */
function typeahead(typed: Typed, char: string, enabled: Option[], current: number): { typed: Typed; hit?: number } {
  const now = Date.now();
  const text = now - typed.at < TYPE_MS ? typed.text + char.toLowerCase() : char.toLowerCase();
  const same = text.split("").every((c) => c === text[0]);
  const query = same ? text[0] : text;
  const at = Math.max(0, enabled.findIndex((o) => o.index === current));
  const order = same ? [...enabled.slice(at + 1), ...enabled.slice(0, at + 1)] : [...enabled.slice(at), ...enabled.slice(0, at)];
  return { typed: { text, at: now }, hit: order.find((o) => o.label.trim().toLowerCase().startsWith(query))?.index };
}

export default function SelectPopup({ select, start, textClass, onClose }: {
  select: HTMLSelectElement; start: PopupStart; textClass: string; onClose: () => void;
}): ReactNode {
  const listId = `sb-${useId().replace(/:/g, "")}`;
  const [rows] = useState(() => readRows(select));
  const [current] = useState(() => select.selectedIndex);
  const enabled = rows.filter((r): r is Option => r.kind === "option" && !r.disabled);
  // Начальный активный вариант: Home/End, буква (набор по буквам) или выбранный
  const [init] = useState(() => {
    const none: Typed = { text: "", at: 0 };
    if (!enabled.length) return { active: -1, typed: none };
    if (start.pick === "first") return { active: enabled[0].index, typed: none };
    if (start.pick === "last") return { active: enabled[enabled.length - 1].index, typed: none };
    const selected = (enabled.find((o) => o.index === select.selectedIndex) ?? enabled[0]).index;
    if (!start.key) return { active: selected, typed: none };
    const r = typeahead(none, start.key, enabled, select.selectedIndex);
    return { active: r.hit ?? selected, typed: r.typed };
  });
  const typed = useRef<Typed>(init.typed);
  const [active, setActive] = useState(init.active);
  const list = useRef<HTMLDivElement | null>(null);

  const choose = useCallback((index: number) => { onClose(); commit(select, index); }, [onClose, select]);

  // Позиция пишется прямо в style списка: под полем, вверх — если снизу мало места; не уже поля, не шире экрана
  const place = useCallback(() => {
    const box = list.current;
    if (!box) return;
    const r = select.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (r.width === 0 || r.bottom < 0 || r.top > vh) { onClose(); return; }
    const need = Math.min(box.scrollHeight, MAX_H);
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < need && above > below;
    const maxWidth = Math.max(r.width, Math.min(448, vw - 2 * EDGE));
    const st = box.style;
    st.minWidth = `${r.width}px`;
    st.maxWidth = `${maxWidth}px`;
    st.maxHeight = `${Math.max(96, Math.min(MAX_H, up ? above : below))}px`;
    st.top = up ? "" : `${r.bottom + GAP}px`;
    st.bottom = up ? `${vh - r.top + GAP}px` : "";
    const width = Math.min(Math.max(box.offsetWidth, r.width), maxWidth);
    st.left = `${Math.max(EDGE, Math.min(r.left, vw - EDGE - width))}px`;
    st.visibility = "";
  }, [select, onClose]);

  useLayoutEffect(() => {
    if (!enabled.length) { onClose(); return; }
    place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Связь с полем: aria-controls и aria-activedescendant на select, активный вариант всегда виден
  useLayoutEffect(() => {
    select.setAttribute("aria-controls", listId);
    return () => { select.removeAttribute("aria-controls"); select.removeAttribute("aria-activedescendant"); };
  }, [select, listId]);
  useLayoutEffect(() => {
    if (active < 0) return;
    select.setAttribute("aria-activedescendant", `${listId}-${active}`);
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [select, listId, active]);

  // Клавиатура открытого списка (APG select-only combobox). Escape закрывает только список: событие дальше не идёт.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    const move = (to: number | "first" | "last") => {
      if (!enabled.length) return;
      if (to === "first") return setActive(enabled[0].index);
      if (to === "last") return setActive(enabled[enabled.length - 1].index);
      const at = enabled.findIndex((o) => o.index === active);
      setActive(enabled[Math.max(0, Math.min(enabled.length - 1, (at < 0 ? 0 : at) + to))].index);
    };
    keyRef.current = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      const { key, altKey } = event;
      const stop = () => { event.preventDefault(); event.stopPropagation(); };
      const typing = Date.now() - typed.current.at < TYPE_MS;
      if (key === "Escape") { stop(); onClose(); }
      else if (key === "ArrowDown") { stop(); move(1); }
      else if (key === "ArrowUp" && altKey) { stop(); choose(active); }
      else if (key === "ArrowUp") { stop(); move(-1); }
      else if (key === "PageDown") { stop(); move(10); }
      else if (key === "PageUp") { stop(); move(-10); }
      else if (key === "Home") { stop(); move("first"); }
      else if (key === "End") { stop(); move("last"); }
      else if (key === "Enter" || (key === " " && !typing)) { stop(); choose(active); }
      else if (key === "Tab") { choose(active); }
      else if (key.length === 1 && !altKey) {
        stop();
        const r = typeahead(typed.current, key, enabled, active);
        typed.current = r.typed;
        if (r.hit !== undefined) setActive(r.hit);
      }
    };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    const onMove = () => place();
    // Нажатие вне списка и поля закрывает только список (как системный): до страницы оно не доходит
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (list.current?.contains(target) || select.contains(target)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), TYPE_MS);
    };
    select.addEventListener("keydown", onKey);
    select.addEventListener("blur", onClose);
    select.addEventListener("change", onClose);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      select.removeEventListener("keydown", onKey);
      select.removeEventListener("blur", onClose);
      select.removeEventListener("change", onClose);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [select, place, onClose]);

  return createPortal(
    <div ref={list} id={listId} role="listbox" data-select-list
      onMouseDown={(e) => e.preventDefault()}
      style={{ top: 0, left: 0, visibility: "hidden" }}
      className={`thin-scroll fixed z-[1000] overflow-y-auto overscroll-contain rounded-2xl bg-card p-1 text-ink shadow-[0_12px_40px_rgb(0_0_0/0.18)] ring-1 ring-line-strong ${textClass}`}>
      {rows.map((row) => row.kind === "group" ? (
        <div key={row.key} role="presentation" className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted first:pt-1">{row.label}</div>
      ) : (
        <div key={row.key} id={`${listId}-${row.index}`} role="option" aria-selected={row.index === current} aria-disabled={row.disabled || undefined}
          data-value={row.value} title={row.title}
          onPointerMove={() => { if (!row.disabled && active !== row.index) setActive(row.index); }}
          onClick={() => { if (!row.disabled) choose(row.index); }}
          className={`flex items-start gap-2 rounded-xl py-1.5 pl-2 pr-3 leading-snug break-words ${row.disabled ? "cursor-not-allowed text-subtle" : "cursor-pointer"} ${row.index === active ? "bg-panel-3" : ""}`}>
          <Check aria-hidden strokeWidth={2} className={`mt-[0.2em] h-4 w-4 shrink-0 text-accent ${row.index === current ? "" : "invisible"}`} />
          <span className="min-w-0 flex-1">{row.label}</span>
        </div>
      ))}
    </div>,
    document.body,
  );
}
