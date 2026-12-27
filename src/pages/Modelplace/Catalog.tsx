import { useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDialogFocus } from "../../components/useDialogFocus";
import { HERO_BELOW_HEADER, PAGE_HERO_TOP, PAGE_SEARCH_WIDTH } from "../../components/pageLayout";
import { ChevronLeft, ChevronRight, Flame, Gift, Plus, Search, ServerOff, SlidersHorizontal, Store, X } from "lucide-react";
import Layout from "../../components/Layout";
import SelectBox from "../../components/SelectBox";
import CatalogTileCard from "./components/CatalogTileCard";
import { useGetCatalogQuery } from "../../api/repository/ModelplaceApi";
import { CATEGORIES, LICENSE_SHORT } from "../../modelplace/catalog";
import { getLang, getLocale, t } from "../../i18n/i18n";
import type { CatalogFacets, CatalogSort, FacetLabels } from "../../types/apiTypes/ModelplaceTypes";

const PAGE_SIZE = 12;
const KEYS = ["q", "category", "license", "material", "technology", "price_min", "price_max", "free", "lre", "sort", "page"] as const;
type Key = (typeof KEYS)[number];

const SORTS: { value: CatalogSort; label: string }[] = [
  { value: "new", label: "Сначала новые" },
  { value: "popular", label: "Популярные" },
  { value: "price_asc", label: "Сначала дешёвые" },
  { value: "price_desc", label: "Сначала дорогие" },
];

// Поле цены — в одну высоту и рамку с выпадающими фильтрами (SelectBox variant="field")
const input = "h-11 w-full rounded-xl bg-card px-3.5 text-base text-ink ring-1 ring-line-strong outline-none transition-[box-shadow] placeholder:text-subtle hover:ring-subtle focus:ring-2 focus:ring-accent sm:text-[15px]";
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    // Разделитель — у обёртки, а не у fieldset: иначе legend разрывает линию и заголовки групп выглядят по-разному (S23)
    <div className="border-t border-line pt-4 first:border-t-0 first:pt-0">
      <fieldset>
        <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</legend>
        {children}
      </fieldset>
    </div>
  );
}

function Toggle({ on, onChange, icon, label }: { on: boolean; onChange: (v: boolean) => void; icon: ReactNode; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium ring-1 transition-colors ${on ? "bg-accent-soft text-accent-text ring-accent/40" : "bg-card text-ink-2 ring-line hover:bg-panel-2"}`}
    >
      {icon}
      <span className="min-w-0 flex-1 text-left">{label}</span>
    </button>
  );
}

function Filters({ v, set, facets, labels }: { v: Record<Key, string>; set: (p: Partial<Record<Key, string>>) => void; facets?: CatalogFacets; labels?: FacetLabels }) {
  const label = (group: keyof FacetLabels, code: string, fallback: string) => labels?.[group]?.[code] || fallback;
  const count = (group: keyof CatalogFacets, key: string) => {
    const f = facets?.[group] as Record<string, number> | undefined;
    return f && typeof f[key] === "number" ? ` (${f[key]})` : "";
  };
  const materials = Object.keys(facets?.material ?? {});
  const technologies = Object.keys(facets?.technology ?? {});
  const [pmin, setPmin] = useState(v.price_min);
  const [pmax, setPmax] = useState(v.price_max);
  // Цена из адреса (сброс фильтров, «назад», ссылка) заменяет введённую — но только в том поле, чьё значение
  // в адресе изменилось, и только если это не то число, которое поле само туда записало: уход фокуса с «от»
  // меняет адрес, и запоздавшая перерисовка не должна стирать то, что уже набрано в «до» (Д11)
  const [seenMin, setSeenMin] = useState(v.price_min);
  const [seenMax, setSeenMax] = useState(v.price_max);
  const [sentMin, setSentMin] = useState<string | null>(null);
  const [sentMax, setSentMax] = useState<string | null>(null);
  if (seenMin !== v.price_min) {
    setSeenMin(v.price_min);
    if (v.price_min !== sentMin) setPmin(v.price_min);
    setSentMin(null);
  }
  if (seenMax !== v.price_max) {
    setSeenMax(v.price_max);
    if (v.price_max !== sentMax) setPmax(v.price_max);
    setSentMax(null);
  }
  const applyPrice = (patch: { price_min?: string; price_max?: string }) => {
    if (patch.price_min !== undefined && patch.price_min !== v.price_min) setSentMin(patch.price_min);
    if (patch.price_max !== undefined && patch.price_max !== v.price_max) setSentMax(patch.price_max);
    set({ ...patch, page: "" });
  };
  const priceHint = facets?.price && facets.price.max != null ? t("от {min} до {max} ₽", { min: (facets.price.min ?? 0).toLocaleString(getLocale()), max: facets.price.max.toLocaleString(getLocale()) }) : null;

  return (
    <div className="space-y-4">
      <FilterGroup title={t("Категория")}>
        <SelectBox aria-label={t("Категория")} value={v.category} onChange={(e) => set({ category: e.target.value, page: "" })}>
          <option value="">{t("Все категории")}</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{label("category", c.value, t(c.label))}{count("category", c.value)}</option>
          ))}
        </SelectBox>
      </FilterGroup>
      <FilterGroup title={t("Лицензия")}>
        <SelectBox aria-label={t("Лицензия")} value={v.license} onChange={(e) => set({ license: e.target.value, page: "" })}>
          <option value="">{t("Любая лицензия")}</option>
          {(Object.keys(LICENSE_SHORT) as (keyof typeof LICENSE_SHORT)[]).map((l) => (
            <option key={l} value={l}>{t(LICENSE_SHORT[l])}{count("license", l)}</option>
          ))}
        </SelectBox>
      </FilterGroup>
      <FilterGroup title={t("Материал")}>
        <SelectBox aria-label={t("Материал")} value={v.material} onChange={(e) => set({ material: e.target.value, page: "" })}>
          <option value="">{t("Любой материал")}</option>
          {[...new Set([...materials, ...(v.material ? [v.material] : [])])].map((m) => (
            <option key={m} value={m}>{label("material", m, m)}{count("material", m)}</option>
          ))}
        </SelectBox>
      </FilterGroup>
      <FilterGroup title={t("Технология")}>
        <SelectBox aria-label={t("Технология")} value={v.technology} onChange={(e) => set({ technology: e.target.value, page: "" })}>
          <option value="">{t("Любая технология")}</option>
          {[...new Set([...technologies, ...(v.technology ? [v.technology] : [])])].map((m) => (
            <option key={m} value={m}>{label("technology", m, m)}{count("technology", m)}</option>
          ))}
        </SelectBox>
      </FilterGroup>
      <FilterGroup title={t("Цена, ₽")}>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            applyPrice({ price_min: pmin, price_max: pmax });
          }}
        >
          <input aria-label={t("Цена от")} inputMode="numeric" placeholder={t("от")} value={pmin} onChange={(e) => setPmin(e.target.value.replace(/[^\d]/g, ""))} onBlur={() => applyPrice({ price_min: pmin })} className={`${input} min-w-0`} />
          <span className="text-muted">—</span>
          <input aria-label={t("Цена до")} inputMode="numeric" placeholder={t("до")} value={pmax} onChange={(e) => setPmax(e.target.value.replace(/[^\d]/g, ""))} onBlur={() => applyPrice({ price_max: pmax })} className={`${input} min-w-0`} />
          <button type="submit" className="sr-only">{t("Применить")}</button>
        </form>
        {priceHint && <p className="mt-1.5 text-xs text-muted">{priceHint}</p>}
      </FilterGroup>
      <div className="space-y-2 border-t border-line pt-4">
        <Toggle on={v.free === "1"} onChange={(on) => set({ free: on ? "1" : "", page: "" })} icon={<Gift className="h-4 w-4 shrink-0" strokeWidth={1.8} />} label={t("Только бесплатные")} />
        <Toggle on={v.lre === "1"} onChange={(on) => set({ lre: on ? "1" : "", page: "" })} icon={<Flame className="h-4 w-4 shrink-0" strokeWidth={1.8} />} label={t("Только ЖРД")} />
      </div>
    </div>
  );
}

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const v = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<Key, string>;
  const set = (patch: Partial<Record<Key, string>>) => {
    const next = new URLSearchParams(params);
    for (const [k, val] of Object.entries(patch)) {
      if (val) next.set(k, val);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const page = Math.max(1, Number(v.page) || 1);
  const [query, setQuery] = useState(v.q);
  const [seenQ, setSeenQ] = useState(v.q);
  if (seenQ !== v.q) {
    setSeenQ(v.q);
    setQuery(v.q);
  }
  const [filtersOpen, setFiltersOpen] = useState(false);

  const { data, isFetching, isError, refetch } = useGetCatalogQuery({
    q: v.q || undefined,
    category: v.category || undefined,
    license: v.license || undefined,
    material: v.material || undefined,
    technology: v.technology || undefined,
    price_min: num(v.price_min),
    price_max: num(v.price_max),
    free: v.free === "1",
    lre: v.lre === "1",
    sort: (v.sort as CatalogSort) || "new",
    page,
    page_size: PAGE_SIZE,
    lang: getLang(),
  });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeFilters = (["category", "license", "material", "technology", "price_min", "price_max", "free", "lre"] as Key[]).filter((k) => v[k]).length;
  const anyQuery = activeFilters > 0 || !!v.q;

  const placeCta = (
    <Link to="/profile" aria-label={t("Разместить модель")} title={t("Разместить модель")} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent-strong px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
      <Plus className="h-4 w-4" strokeWidth={1.8} />
      <span className="hidden sm:inline">{t("Разместить модель")}</span>
    </Link>
  );

  return (
    <Layout title={t("Моделплейс")} actions={placeCta}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-[1136px]">
          <section className={`pb-8 ${PAGE_HERO_TOP} ${HERO_BELOW_HEADER} text-center`}>
            <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[40px]">{t("Ваши идеи уже обрели форму")}</h1>
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                set({ q: query.trim(), page: "" });
              }}
              className={`${PAGE_SEARCH_WIDTH} mt-6 flex items-center gap-2 rounded-full bg-card p-1.5 pl-4 shadow-[0_8px_30px_rgb(0_0_0/0.06)] ring-1 ring-line`}
            >
              <Search className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.7} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t("Поиск моделей")}
                placeholder={t("Например: кронштейн на 50 кг, алюминий")}
                className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-ink placeholder:text-subtle focus:outline-none"
              />
              {query && (
                <button type="button" aria-label={t("Очистить поиск")} onClick={() => { setQuery(""); set({ q: "", page: "" }); }} className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-panel-2">
                  <X className="h-4 w-4" />
                </button>
              )}
              <button type="submit" className="shrink-0 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active sm:px-5">{t("Найти")}</button>
            </form>
          </section>

          {/* xl+: панель справа от сетки, сверху в ней число моделей и сортировка; верх панели — на линии первой плитки.
              Уже xl (1024, телефон): та же шапка панели стоит над сеткой, фильтры — по кнопке «Фильтры». Один экземпляр в DOM, порядок — через order. */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_264px] xl:gap-6">
            <aside aria-label={t("Параметры каталога")} data-testid="catalog-panel" className="xl:order-2">
              <div className="xl:sticky xl:top-0 xl:rounded-2xl xl:bg-panel xl:p-4">
                <div className="flex flex-wrap items-center gap-2 xl:mb-4 xl:border-b xl:border-line xl:pb-4">
                  <h2 id="catalog-results" className="mr-auto w-full text-lg font-medium tracking-tight text-ink sm:w-auto sm:text-xl xl:w-full xl:text-lg">
                    {data ? t("Моделей: {n}", { n: total.toLocaleString(getLocale()) }) : t("Каталог")}
                  </h2>
                  <button type="button" onClick={() => setFiltersOpen(true)} className="flex items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-panel-2 xl:hidden">
                    <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />
                    {t("Фильтры")}
                    {activeFilters > 0 && <span className="rounded-full bg-accent-strong px-1.5 text-[11px] font-semibold text-white">{activeFilters}</span>}
                  </button>
                  <SelectBox variant="pill" aria-label={t("Сортировка")} value={v.sort || "new"} onChange={(e) => set({ sort: e.target.value === "new" ? "" : e.target.value, page: "" })}>
                    {SORTS.map((s) => (
                      <option key={s.value} value={s.value}>{t(s.label)}</option>
                    ))}
                  </SelectBox>
                  {anyQuery && (
                    <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className="rounded-full px-3 py-2 text-sm text-accent-text hover:bg-accent-soft">
                      {t("Сбросить")}
                    </button>
                  )}
                </div>
                <div className="hidden xl:block">
                  <Filters v={v} set={set} facets={data?.facets} labels={data?.facet_labels} />
                </div>
              </div>
            </aside>

            <section aria-labelledby="catalog-results" data-testid="catalog-results" className="min-w-0 xl:order-1">
              {isError && (
                <div role="alert" className="flex items-start gap-3 rounded-2xl bg-panel p-5 text-sm text-ink-2">
                  <ServerOff className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
                  <div>
                    <p>{t("Каталог сейчас недоступен. Попробуйте обновить страницу чуть позже.")}</p>
                    <button type="button" onClick={() => refetch()} className="mt-3 rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
                  </div>
                </div>
              )}

              {!data && !isError && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
                  {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[360px] animate-pulse rounded-2xl bg-panel" />)}
                </div>
              )}

              {data && items.length === 0 && (
                <div className="flex flex-col items-center rounded-2xl bg-panel px-6 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2">
                    <Store className="h-6 w-6" strokeWidth={1.6} />
                  </span>
                  <p className="mt-4 text-lg font-medium text-ink">{anyQuery ? t("Ничего не нашлось") : t("Каталог пока пуст")}</p>
                  <p className="mt-1 max-w-md text-sm text-muted">
                    {anyQuery ? t("Попробуйте изменить запрос или сбросить фильтры. А может, нужную модель создадите именно вы?") : t("Здесь появятся модели, прошедшие проверку модератором.")}
                  </p>
                  <Link to="/profile" className="mt-5 flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
                    <Plus className="h-4 w-4" />
                    {t("Разместите свою модель")}
                  </Link>
                </div>
              )}

              {items.length > 0 && (
                <ul className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${isFetching ? "opacity-60" : ""}`} aria-busy={isFetching}>
                  {items.map((tile) => (
                    <li key={tile.id}>
                      <CatalogTileCard tile={tile} />
                    </li>
                  ))}
                </ul>
              )}

              {pages > 1 && (
                <nav aria-label={t("Страницы")} className="mt-6 flex items-center justify-center gap-2">
                  <button type="button" disabled={page <= 1} onClick={() => set({ page: page - 1 > 1 ? String(page - 1) : "" })} aria-label={t("Предыдущая страница")} className="flex h-9 w-9 items-center justify-center rounded-full bg-card text-ink ring-1 ring-line hover:bg-panel-2 disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-sm tabular-nums text-ink-2">{t("Страница {page} из {pages}", { page, pages })}</span>
                  <button type="button" disabled={page >= pages} onClick={() => set({ page: String(page + 1) })} aria-label={t("Следующая страница")} className="flex h-9 w-9 items-center justify-center rounded-full bg-card text-ink ring-1 ring-line hover:bg-panel-2 disabled:opacity-40">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              )}
            </section>
          </div>
        </div>
      </main>

      {filtersOpen && (
        <FiltersSheet onClose={() => setFiltersOpen(false)}>
          <div className="mb-4 flex items-center justify-between">
            <h2 id="filters-title" className="text-lg font-medium text-ink">{t("Фильтры")}</h2>
            <button type="button" onClick={() => setFiltersOpen(false)} aria-label={t("Закрыть")} className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-2 text-surface hover:bg-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
          <Filters v={v} set={set} facets={data?.facets} labels={data?.facet_labels} />
          <button type="button" onClick={() => setFiltersOpen(false)} className="mt-5 w-full rounded-full bg-accent-strong py-3 text-sm font-medium text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
            {data ? t("Показать {n}", { n: total }) : t("Показать")}
          </button>
        </FiltersSheet>
      )}
    </Layout>
  );
}

/** Фильтры на телефоне и планшете — окно снизу: фокус внутри, Escape закрывает, фокус возвращается на кнопку «Фильтры» */
function FiltersSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div className="fixed inset-0 z-[60] xl:hidden">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="filters-title" className="thin-scroll absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-card p-5 shadow-[0_-12px_40px_rgb(0_0_0/0.18)] focus:outline-none">
        {children}
      </div>
    </div>
  );
}
