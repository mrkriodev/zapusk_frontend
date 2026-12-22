import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

/**
 * Свой список SelectBox на компьютере (T74) — отдельный ленивый чанк, грузится при первом открытии.
 * Шаблон APG «Collapsible Dropdown Listbox»: при открытии фокус переходит в список (role=listbox, tabindex=-1,
 * имя — как у поля, активный вариант — aria-activedescendant), нативный select на это время скрыт из дерева
 * доступности (aria-hidden), чтобы варианты не были в дереве дважды. При закрытии сначала снимается aria-hidden,
 * потом фокус возвращается на select: элемент с фокусом не бывает скрыт.
 * Портал — в ближайшее окно (aria-modal, role=dialog/alertdialog, <dialog>): иначе Chromium прячет список от
 * диктора, а ловушки фокуса и blur окон считали бы фокус ушедшим; вне окон — в body. Позиция — position: fixed от поля, с поправкой на
 * трансформированного предка; вверх — если снизу мало места.
 */
export type PopupStart = { pick?: "first" | "last"; key?: string; mouse?: boolean };

type Option = { kind: "option"; key: string; index: number; value: string; label: string; title?: string; disabled: boolean };
type Row = { kind: "group"; key: string; label: string } | Option;
type Section = { key: string; label?: string; options: Option[] };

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

/** Варианты по группам optgroup: группа — role=group с именем */
function sections(rows: Row[]): Section[] {
  const out: Section[] = [];
  for (const row of rows) {
    if (row.kind === "group") out.push({ key: row.key, label: row.label, options: [] });
    else {
      if (!out.length) out.push({ key: "top", options: [] });
      out[out.length - 1].options.push(row);
    }
  }
  return out;
}

/** Имя списка — как у поля: aria-labelledby, aria-label или текст <label> */
function nameOf(select: HTMLSelectElement): { labelledby?: string; label?: string } {
  const by = select.getAttribute("aria-labelledby");
  if (by) return { labelledby: by };
  const label = select.getAttribute("aria-label") || Array.from(select.labels ?? []).map((l) => l.textContent?.trim()).filter(Boolean).join(" ");
  return label ? { label } : {};
}

/** Поле формы, нажатие на которое закрывает список и проходит дальше (фокус остаётся на нём) */
const FIELD = "input, select, textarea, [contenteditable=''], [contenteditable='true']";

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

type Snap = { rows: Row[]; current: number; count: number };
const snap = (select: HTMLSelectElement): Snap => ({ rows: readRows(select), current: select.selectedIndex, count: select.options.length });

export default function SelectPopup({ select, start, textClass, onClose }: {
  select: HTMLSelectElement; start: PopupStart; textClass: string; onClose: () => void;
}): ReactNode {
  const listId = `sb-${useId().replace(/:/g, "")}`;
  // Варианты и отметка следуют за полем и при открытом списке: внешнее значение, reset формы, новые варианты
  const [data, setData] = useState(() => snap(select));
  const { rows, current } = data;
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
  // Активный вариант пропал или стал недоступен — переходим к выбранному
  const shown = enabled.some((o) => o.index === active) ? active : (enabled.find((o) => o.index === current) ?? enabled[0])?.index ?? -1;
  const list = useRef<HTMLDivElement | null>(null);
  const [host] = useState(() => (select.closest("[aria-modal='true'], [role=dialog], [role=alertdialog], dialog") as HTMLElement | null) ?? document.body);
  const [name] = useState(() => nameOf(select));
  /** Вернуть ли фокус на select при закрытии: нет, если фокус уже ушёл (Tab, нажатие на другое поле) */
  const restore = useRef(true);

  const close = useCallback((back: boolean) => { restore.current = back; onClose(); }, [onClose]);
  const choose = useCallback((index: number) => { close(true); commit(select, index); }, [close, select]);

  // Позиция пишется прямо в style списка: под полем, вверх — если снизу мало места; не уже поля, не шире экрана.
  // Если у предка есть transform, fixed считается от него — поправка по фактическому положению списка.
  const place = useCallback(() => {
    const box = list.current;
    if (!box) return;
    const r = select.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (r.width === 0 || r.bottom < 0 || r.top > vh) { close(false); return; }
    const st = box.style;
    st.top = "0px";
    st.left = "0px";
    const origin = box.getBoundingClientRect();
    const need = Math.min(box.scrollHeight, MAX_H);
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < need && above > below;
    const maxWidth = Math.max(r.width, Math.min(448, vw - 2 * EDGE));
    st.minWidth = `${r.width}px`;
    st.maxWidth = `${maxWidth}px`;
    st.maxHeight = `${Math.max(96, Math.min(MAX_H, up ? above : below))}px`;
    const height = box.offsetHeight;
    const width = Math.min(Math.max(box.offsetWidth, r.width), maxWidth);
    st.top = `${(up ? r.top - GAP - height : r.bottom + GAP) - origin.top}px`;
    st.left = `${Math.max(EDGE, Math.min(r.left, vw - EDGE - width)) - origin.left}px`;
    st.visibility = "";
  }, [select, close]);

  // Открытие: сначала фокус в список, потом aria-hidden на select. Закрытие (и размонтирование при disabled или
  // уходе поля): сначала снять aria-hidden, потом вернуть фокус. Фокус уже ушёл, пока грузился чанк, — не открываемся.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || !enabled.length || document.activeElement !== select) { close(false); return; }
    place();
    box.focus({ preventScroll: true });
    select.setAttribute("aria-hidden", "true");
    return () => {
      select.removeAttribute("aria-hidden");
      const inside = box.contains(document.activeElement) || document.activeElement === document.body;
      if (restore.current && inside && select.isConnected && !select.disabled) select.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (shown >= 0) document.getElementById(`${listId}-${shown}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, shown]);

  // Клавиатура списка. Escape закрывает только список: событие дальше не идёт (ни окнам, ни React-обработчикам).
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    const move = (to: number | "first" | "last") => {
      if (!enabled.length) return;
      if (to === "first") return setActive(enabled[0].index);
      if (to === "last") return setActive(enabled[enabled.length - 1].index);
      const at = enabled.findIndex((o) => o.index === shown);
      setActive(enabled[Math.max(0, Math.min(enabled.length - 1, (at < 0 ? 0 : at) + to))].index);
    };
    keyRef.current = (event: KeyboardEvent) => {
      const { key, altKey } = event;
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) return;
      const stop = () => event.preventDefault();
      const typing = Date.now() - typed.current.at < TYPE_MS;
      if (key === "Escape") { stop(); close(true); }
      else if (key === "ArrowDown") { stop(); move(1); }
      else if (key === "ArrowUp" && altKey) { stop(); choose(shown); }
      else if (key === "ArrowUp") { stop(); move(-1); }
      else if (key === "PageDown") { stop(); move(10); }
      else if (key === "PageUp") { stop(); move(-10); }
      else if (key === "Home") { stop(); move("first"); }
      else if (key === "End") { stop(); move("last"); }
      else if (key === "Enter" || (key === " " && !typing)) { stop(); choose(shown); }
      else if (key === "Tab") {
        // Выбрать и отдать фокус полю: Tab браузера уведёт его на следующее (Shift+Tab — на предыдущее) поле формы
        close(false);
        select.removeAttribute("aria-hidden");
        select.focus({ preventScroll: true });
        commit(select, shown);
      } else if (key.length === 1 && !altKey) {
        stop();
        const r = typeahead(typed.current, key, enabled, shown);
        typed.current = r.typed;
        if (r.hit !== undefined) setActive(r.hit);
      }
    };
  });

  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    const onMove = () => place();
    // Нажатие вне списка закрывает его. На поле формы (в том числе другой SelectBox) — проходит дальше, фокус
    // остаётся на нём; мимо полей — до страницы не доходит, фокус возвращается на select (как у системного списка).
    // Касание того же поля — закрываем свой список, открывается системный.
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (box.contains(target)) return;
      if (select.contains(target)) {
        if (event.pointerType === "touch") close(false);
        return;
      }
      if (target.closest?.(FIELD)) { close(false); return; }
      event.preventDefault();
      event.stopPropagation();
      close(true);
      const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), TYPE_MS);
    };
    // Фокус ушёл из списка (не через наши закрытия): окно браузера потеряло фокус — вернём на поле, иначе — нет
    const onFocusOut = (event: FocusEvent) => {
      const to = event.relatedTarget as Node | null;
      if (to && box.contains(to)) return;
      if (to === select) return;
      close(!to && !document.hasFocus());
    };
    // Ушли из вкладки или окна браузера — закрываем, как системный список; фокус вернётся на поле.
    // Только blur самого window: blur элементов (переход фокуса в список, в iframe страницы) сюда не всплывает.
    const onWindowBlur = (event: Event) => { if (event.target === window) close(true); };
    // Значение, варианты и reset формы меняются снаружи — перечитываем
    let frame = 0;
    const tick = () => {
      setData((d) => (d.current === select.selectedIndex && d.count === select.options.length ? d : snap(select)));
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    const observer = new MutationObserver(() => setData(snap(select)));
    observer.observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "hidden", "label", "value", "title"] });
    box.addEventListener("keydown", onKey);
    box.addEventListener("focusout", onFocusOut);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("blur", onWindowBlur);
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      box.removeEventListener("keydown", onKey);
      box.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [select, place, close]);

  const option = (row: Option) => (
    <div key={row.key} id={`${listId}-${row.index}`} role="option" aria-selected={row.index === current} aria-disabled={row.disabled || undefined}
      data-value={row.value} title={row.title}
      onPointerMove={() => { if (!row.disabled && shown !== row.index) setActive(row.index); }}
      onClick={() => { if (!row.disabled) choose(row.index); }}
      className={`flex items-start gap-2 rounded-xl py-1.5 pl-2 pr-3 leading-snug break-words ${row.disabled ? "cursor-not-allowed text-subtle" : "cursor-pointer"} ${row.index === shown ? "bg-panel-3" : ""}`}>
      <Check aria-hidden strokeWidth={2} className={`mt-[0.2em] h-4 w-4 shrink-0 text-accent ${row.index === current ? "" : "invisible"}`} />
      <span className="min-w-0 flex-1">{row.label}</span>
    </div>
  );

  return createPortal(
    <div ref={list} id={listId} role="listbox" tabIndex={-1} data-select-list
      aria-labelledby={name.labelledby} aria-label={name.label} aria-activedescendant={shown >= 0 ? `${listId}-${shown}` : undefined}
      onMouseDown={(e) => e.preventDefault()}
      style={{ top: 0, left: 0, visibility: "hidden" }}
      className={`thin-scroll fixed z-[1000] overflow-y-auto overscroll-contain rounded-2xl bg-card p-1 text-ink shadow-[0_12px_40px_rgb(0_0_0/0.18)] outline-none ring-1 ring-line-strong ${textClass}`}>
      {sections(rows).map((s) => s.label === undefined ? s.options.map(option) : (
        <div key={s.key} role="group" className="group/sb" aria-labelledby={`${listId}-${s.key}`}>
          <div id={`${listId}-${s.key}`} aria-hidden className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted group-first/sb:pt-1">{s.label}</div>
          {s.options.map(option)}
        </div>
      ))}
    </div>,
    host,
  );
}
