import type { ReactNode, RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PanelLeft } from "lucide-react";
import Sidebar from "./Sidebar";
import SidebarRail from "./SidebarRail";
import NotificationBell from "./notifications/NotificationBell";
import IdeaLamp from "./ideas/IdeaLamp";
import LangButton from "./LangButton";
import IdeaPanelHost from "./ideas/IdeaPanelHost";
import AccountButton from "./auth/AccountButton";
import AuthDialog from "./auth/AuthDialog";
import ListingsSync from "./modelplace/ListingsSync";
import { t } from "../i18n/i18n";
import { useLocation } from "react-router-dom";
import { activeNavItem } from "./navConfig";
import { HIDE_CLASS, isPrivatePage } from "../analytics/metrikaPage";

type LayoutProps = {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  onNewChat?: () => void;
  chatsSection?: ReactNode;
  /** Управляемое состояние мобильной панели (необязательно) */
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
  /** Прозрачная шапка поверх контента (по умолчанию): контент прокручивается под кнопками. false — шапка над контентом,
   *  как раньше (открытый чат Лаборатории: там свои прокручиваемые колонки и кнопки модели в шапке). */
  overlayHeader?: boolean;
  /** false — контент всегда начинается под кнопками шапки, даже без подписи раздела (страницы кабинета, где сверху
   *  карточки и кнопки на всю ширину, а не заголовок: профиль, идеи, уведомления, тариф, история). */
  liftContent?: boolean;
};

const COLLAPSE_KEY = "zapusk.sidebarCollapsed";

export default function Layout({ title, actions, children, onNewChat, chatsSection, mobileOpen, onMobileOpenChange, overlayHeader = true, liftContent = true }: LayoutProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  // Свёрнутое меню запоминается между разделами и после перезагрузки
  const [collapsed, setCollapsedState] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
  };
  // Фокус с кнопки разворота не теряется: после разворота — на «Свернуть панель», после сворачивания — на «Развернуть панель»
  const desktopAsideRef = useRef<HTMLElement>(null);
  const moveFocus = useRef(false);
  const toggleCollapsed = (value: boolean) => {
    moveFocus.current = desktopAsideRef.current?.contains(document.activeElement) ?? false;
    setCollapsed(value);
  };
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    desktopAsideRef.current?.querySelector<HTMLElement>(collapsed ? "[data-testid=rail-expand]" : "[data-sidebar-collapse]")?.focus();
  }, [collapsed]);
  const isMobileOpen = mobileOpen ?? innerOpen;
  // T137: название раздела в шапке повторяет подсвеченный пункт развёрнутого меню — на десктопе его не показываем.
  // При свёрнутом меню (только значки) и на телефоне (меню скрыто) оно остаётся: это единственная подпись раздела.
  const { pathname } = useLocation();
  const activeItem = activeNavItem(pathname);
  const activeLabel = activeItem?.label ?? null;
  const duplicateTitle = !collapsed && typeof title === "string" && activeLabel !== null && title === t(activeLabel);
  const setMobileOpen = (open: boolean) => (onMobileOpenChange ?? setInnerOpen)(open);
  // С lg без видимой подписи раздела h1 поднимается на уровень кнопок шапки («lift»); иначе контент начинается под кнопками
  const lift = overlayHeader && liftContent && (!title || duplicateTitle);
  const actionsRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const wide = useWideActions(lift, actionsRef, contentRef);
  const scrolled = useContentScrolled(overlayHeader, contentRef, pathname);
  const titleRef = useRef<HTMLDivElement>(null);
  // Название в шапке на телефоне не обрезается многоточием посреди слова (#216; smoke #226 — «Новый об…» на 390):
  // целиком в 18 px, иначе в 15 px. Своё название (объект, документ) дальше переносится по словам в две строки 15 px;
  // не входит и так (или это название раздела) — скрыто: на его месте значок раздела, полное название — в aria-label.
  const headerTitle = typeof title === "string" && title ? title : null;
  const ownTitle = headerTitle !== null && !(activeLabel !== null && headerTitle === t(activeLabel));
  const fit = useTitleFit(headerTitle, titleRef, ownTitle);
  const SectionIcon = fit === "none" ? activeItem?.icon : undefined;

  // Метрика: меню (имя, фото, чаты и объекты), название в шапке, кнопки шапки (аккаунт, уведомления, идеи) и окна
  // не записываются никогда; на личных страницах (isPrivatePage) — весь каркас вместе с содержимым
  const priv = isPrivatePage(pathname);

  // relative: каркас — блок-контейнер для всех absolute внутри. Без него sr-only и прочие absolute без
  // позиционированного предка выпадают из overflow-hidden и растягивают документ: страница уезжает
  // целиком, снизу открывается белая полоса (T142, /knowledge при 1024×768).
  return (
    <div data-ym-layout data-ym-private={priv ? "" : undefined} className={`relative flex h-app w-full overflow-hidden bg-surface text-ink ${priv ? HIDE_CLASS : ""}`}>
      <aside ref={desktopAsideRef} className={`${HIDE_CLASS} hidden shrink-0 border-r border-line/60 lg:block ${collapsed ? "w-16" : "w-60"}`}>
        {collapsed ? (
          <SidebarRail onNewChat={onNewChat} onExpand={() => toggleCollapsed(false)} />
        ) : (
          <Sidebar onNewChat={onNewChat} chatsSection={chatsSection} onCollapse={() => toggleCollapsed(true)} />
        )}
      </aside>

      {isMobileOpen && <div onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
      {/* Закрытое меню: inert убирает его из табуляции и чтения экранными дикторами, тень — только у открытого (S13) */}
      <aside className={`${HIDE_CLASS} fixed left-0 top-0 z-50 h-app w-[78%] max-w-72 transition-transform duration-300 lg:hidden ${isMobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`} aria-hidden={!isMobileOpen} inert={!isMobileOpen}>
        <Sidebar
          onNewChat={onNewChat ? () => { onNewChat(); } : undefined}
          chatsSection={chatsSection}
          onClose={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
        />
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* До 400 px (smoke #229): в Лаборатории у вошедшего пять кнопок справа, под название оставалось 84 px — даже
            «Корпус_насоса_v3.step» скрывался. Отступы уже — под название ~120 px, кнопки прежнего размера (36–44 px) */}
        {/* Шапка прозрачная, без фона и линии (08.12, Игорь): лежит поверх контента и клики не перехватывает —
            pointer-events только у кнопок; у кнопок свой фон, чтобы читались поверх текста и картинок.
            Контент прокручен (smoke #237: на 390 текст статьи под кнопками) — полупрозрачная подложка с размытием, без линии */}
        <header data-scrolled={scrolled ? "" : undefined} className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-16 items-center gap-3 px-4 transition-colors duration-200 max-[400px]:gap-2 max-[400px]:px-3 lg:px-6 data-scrolled:pointer-events-auto data-scrolled:bg-surface/85 data-scrolled:backdrop-blur-md">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label={t("Открыть панель")} className="pointer-events-auto rounded-lg bg-surface p-1.5 text-ink-2 hover:bg-panel-2 lg:hidden">
            <PanelLeft className="h-5 w-5" strokeWidth={1.6} />
          </button>
          <div ref={titleRef} className={`${HIDE_CLASS} relative min-w-0 flex-1 truncate data-[measure=one]:whitespace-nowrap! data-[measure=two]:line-clamp-none! data-[measure=two]:whitespace-normal! data-[measure=two]:wrap-anywhere! data-[measure=two]:text-[15px]! data-[measure=two]:leading-[1.3]! data-[measure=two]:py-0.5! data-[measure=two]:pe-1.5! text-lg font-medium tracking-tight lg:text-[22px] ${duplicateTitle ? "lg:invisible" : ""} ${TITLE_FIT[fit]}`}
            data-header-title data-duplicate={duplicateTitle ? "yes" : undefined} data-fit={fit === "full" ? undefined : fit}>{title && <span className="rounded-lg bg-surface box-decoration-clone px-1.5 py-0.5" aria-hidden={SectionIcon ? true : undefined}>{title}</span>}
            {SectionIcon && headerTitle && (
              <span role="img" aria-label={headerTitle} title={headerTitle} data-header-title-icon
                className="pointer-events-auto visible absolute left-0 top-1/2 -translate-y-1/2 rounded-lg bg-surface p-1.5 text-ink-2 lg:hidden">
                <SectionIcon className="h-5 w-5" strokeWidth={1.6} aria-hidden />
              </span>
            )}</div>
          <div ref={actionsRef} data-header-actions className="ym-hide-content pointer-events-auto flex shrink-0 items-center gap-3 max-[400px]:gap-1.5">
            {actions}
            <NotificationBell />
            <IdeaLamp />
            <LangButton />
            <AccountButton />
          </div>
        </header>
        {/* Отступ под шапку: у <main> — здесь, у других прокручиваемых областей — HEADER_CLEAR (src/components/pageLayout.ts).
            22.12 (дизайнер): над заголовками разделов на 16 px больше — 76 px под кнопками, 30 px на уровне кнопок с lg */}
        <div ref={contentRef} data-hdr={lift ? "lift" : "clear"} data-hdr-wide={wide ? "" : undefined}
          className={`group/hdr flex min-h-0 flex-1 flex-col ${overlayHeader ? `[&>main]:@container [&>main]:pt-19 ${lift ? "lg:[&>main]:pt-7.5" : ""}` : "pt-16"}`}>{children}</div>
      </div>
      <div className={`${HIDE_CLASS} contents`} data-ym-dialogs>
        <IdeaPanelHost />
        <AuthDialog />
      </div>
      <ListingsSync />
    </div>
  );
}

/** Прокручен ли основной блок под прозрачной шапкой (<main> или прямой потомок области контента): события scroll не всплывают,
 *  поэтому слушаем в фазе захвата и смотрим только на вертикальную прокрутку этих блоков (горизонтальные таблицы и формулы внутри не в счёт). */
function useContentScrolled(enabled: boolean, contentRef: RefObject<HTMLDivElement | null>, pathname: string) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const content = contentRef.current;
    if (!enabled || !content) { setScrolled(false); return; }
    // Не только <main>: у «Моих объектов» и других страниц с HEADER_CLEAR прокручивается свой блок (smoke 15.12, профиль на 390)
    const check = () => setScrolled([...content.children].some((el) => el.scrollTop > 4));
    check();
    // Новая страница: <main> сменился без события scroll
    const raf = requestAnimationFrame(check);
    content.addEventListener("scroll", check, { capture: true, passive: true });
    return () => { cancelAnimationFrame(raf); content.removeEventListener("scroll", check, { capture: true }); };
  }, [enabled, contentRef, pathname]);
  return scrolled;
}

/** Кнопки шапки шире, чем рассчитан h1 по центру (или вступление «Моих файлов», data-header-clear) (HERO_CENTER_CLEAR: 190 px справа у гостя), — например, у вошедшего
 *  в Лаборатории есть «Локальный файл»: тогда h1 начинается под кнопками (data-hdr-wide). Сравнивается только
 *  горизонталь — правый край блока h1 и левый край кнопок с зазором 8 px, — поэтому от сдвига h1 вниз ответ не меняется. */
function useWideActions(lift: boolean, actionsRef: RefObject<HTMLDivElement | null>, contentRef: RefObject<HTMLDivElement | null>) {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const actions = actionsRef.current;
    const content = contentRef.current;
    if (!lift || !actions || !content) { setWide(false); return; }
    const lg = window.matchMedia("(min-width: 1024px)");
    const check = () => {
      const hero = content.querySelector<HTMLElement>("[data-hero-center], [data-header-clear]");
      // Уже 1056 px h1 и так под кнопками (max-width не задан) — атрибут не нужен, и пререндер гостя его не получает
      if (!hero || !lg.matches || getComputedStyle(hero).maxWidth === "none") return setWide(false);
      setWide(hero.getBoundingClientRect().right > actions.getBoundingClientRect().left - 8);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(actions);
    observer.observe(content);
    // h1 появляется и пропадает вместе с содержимым страницы (список чатов загрузился, сменился раздел)
    const mutations = new MutationObserver(check);
    mutations.observe(content, { childList: true, subtree: true });
    lg.addEventListener("change", check);
    return () => { observer.disconnect(); mutations.disconnect(); lg.removeEventListener("change", check); };
  }, [lift, actionsRef, contentRef]);
  return wide;
}

type TitleFit = "full" | "small" | "two" | "none";
const TITLE_FIT: Record<TitleFit, string> = { full: "", small: "max-lg:text-[15px]", two: "max-lg:line-clamp-2 max-lg:whitespace-normal max-lg:wrap-anywhere max-lg:text-[15px] max-lg:leading-[1.3] max-lg:py-0.5 max-lg:pe-1.5", none: "max-lg:invisible" };
const TITLE_PX = 18; // text-lg
const TITLE_SMALL_PX = 15;

/** До lg: название раздела в шапке целиком в 18 px, иначе в 15 px, иначе скрыто (в странице есть свой заголовок).
 *  Ширина текста в 18 px считается из текущей (ширина span без padding 12 px, пропорционально кеглю).
 *  Своё название — ещё в две строки 15 px (перенос по словам, длинное слово — по символам), если входит по факту. */
function useTitleFit(title: string | null, ref: RefObject<HTMLDivElement | null>, allowTwo = false): TitleFit {
  const [fit, setFit] = useState<TitleFit>("full");
  useLayoutEffect(() => {
    const box = ref.current;
    const span = box?.firstElementChild as HTMLElement | null;
    if (!title || !box || !span) { setFit("full"); return; }
    const mobile = window.matchMedia("(max-width: 1023.98px)");
    const check = () => {
      if (!mobile.matches) return setFit("full");
      const size = parseFloat(getComputedStyle(box).fontSize) || TITLE_PX;
      // Ширина в одну строку: в режиме двух строк span перенесён, поэтому на время замера — без переноса
      box.dataset.measure = "one";
      const text = ((span.getBoundingClientRect().width - 12) * TITLE_PX) / size;
      const room = box.clientWidth - 12 - 1;
      const small = (text * TITLE_SMALL_PX) / TITLE_PX;
      let two = false;
      if (allowTwo && small > room) {
        // Две строки меряем по факту (ревью #227): раскладка 15 px без clamp, перенос по словам, а слово длиннее
        // строки («Корпус_насоса_v3.step») — по символам. Входит, если не больше двух строк и ничего не торчит вбок.
        box.dataset.measure = "two";
        // Отступы блока (py-0.5, pe-1.5) вмещают подложку span: перенос по символам не учитывает её правый отступ
        const edge = box.getBoundingClientRect();
        const lines = [...span.getClientRects()];
        two = lines.length <= 2 && lines.every((line) => line.right <= edge.right + 0.5 && line.top >= edge.top - 0.5 && line.bottom <= edge.bottom + 0.5);
      }
      delete box.dataset.measure;
      setFit(text <= room ? "full" : small <= room ? "small" : two ? "two" : "none");
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    // И сам текст: его ширина меняется без изменения блока (шрифт догрузился, подпись сменилась) — CI #234, en 390
    observer.observe(span);
    mobile.addEventListener("change", check);
    // Inter может догрузиться после первого замера: ширина текста меняется, а блок — нет, поэтому меряем ещё раз
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) check(); });
    return () => { alive = false; observer.disconnect(); mobile.removeEventListener("change", check); };
  }, [title, ref, allowTwo]);
  return fit;
}
