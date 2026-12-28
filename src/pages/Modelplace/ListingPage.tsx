import { FullscreenImage } from "../../components/Fullscreen";
import { Suspense, useState } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BadgeCheck, Bot, Box, CheckCircle2, ChevronDown, Clock, Eye, FileText, ShoppingCart, UserRound } from "lucide-react";
import Layout from "../../components/Layout";
import { LreBadge } from "./components/CatalogTileCard";
import { requireAuth } from "../../auth/guard";
import PurchaseModal from "./components/PurchaseModal";
import { useGetCatalogCardQuery } from "../../api/repository/ModelplaceApi";
import { PURCHASE_STATUS, apiUrl, authorLabel, categoryLabel, distributionPoints, fmtDate, fmtPrice, fmtSpec, licenseLabel, specGroups } from "../../modelplace/catalog";
import { useAuth } from "../../auth/authStore";
import { brandName, getLang, getLocale, t } from "../../i18n/i18n";
import type { CatalogCard } from "../../types/apiTypes/ModelplaceTypes";
import { useHumanSpec } from "../../modelplace/specLabels";
import Seo from "../../seo/Seo";

const InlineStlViewer = lazyChunk(() => import("../../viewer/InlineStlViewer"));


function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section className="rounded-2xl bg-panel p-4 sm:p-5" aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-base font-medium tracking-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** Карточка не пререндерится (список моделей меняется без пересборки): заголовок и описание ставятся в рантайме */
const clip = (text: string, max: number) => ([...text].length <= max ? text : [...text].slice(0, max - 1).join("").trimEnd() + "…");
const listingTitle = (title: string) => {
  const suffix = ` — Моделплейс | ${brandName()}`;
  return clip(title, 60 - suffix.length) + suffix;
};
const listingDescription = (card: CatalogCard) =>
  clip(card.summary?.trim() || `${card.title}: инженерная 3D-модель на Моделплейсе ЗАПУСК — характеристики, лицензия и 3D-просмотр.`, 160);

function Specs({ card }: { card: CatalogCard }) {
  const human = useHumanSpec();
  const groups = specGroups(card).filter((g) => g.items?.length).map((g) => ({ ...g, items: g.items.map(human) }));
  if (!groups.length) return <p className="text-sm text-muted">{t("Автор не указал характеристики.")}</p>;
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.key ?? g.title}>
          {groups.length > 1 && <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{g.title}</h3>}
          <table className="w-full text-sm">
            <tbody>
              {g.items.map((s) => (
                <tr key={s.key ?? s.label} className="border-t border-line first:border-t-0">
                  <th scope="row" className="w-1/2 py-2 pr-3 text-left align-top font-normal text-ink-2">{s.label}</th>
                  <td className="break-words py-2 text-right align-top font-medium tabular-nums text-ink">{fmtSpec(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function LicenseText({ card }: { card: CatalogCard }) {
  const [open, setOpen] = useState(false);
  const lt = card.license_terms;
  if (!lt) return null;
  return (
    <div className="mt-4 rounded-xl bg-card ring-1 ring-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-ink">
        <FileText className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
        <span className="min-w-0 flex-1">{t("Текст лицензии «{title}»", { title: lt.title })}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-line px-4 py-3">
          <p className="mb-2 inline-block rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">{t("Проект условий, до утверждения юристом")}</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{lt.body}</p>
          <p className="mt-2 text-xs text-muted">{t("Версия условий {v}", { v: lt.version })}</p>
        </div>
      )}
    </div>
  );
}

function BuyBox({ card, onBuy, authed }: { card: CatalogCard; onBuy: () => void; authed: boolean }) {
  const req = card.my_request && card.my_request.status !== "cancelled" ? card.my_request : null;
  return (
    <div className="rounded-2xl bg-panel p-4 sm:p-5">
      <p className="text-xs text-muted">{licenseLabel(card.license)}</p>
      <p className={`mt-0.5 text-[28px] font-semibold tracking-tight tabular-nums ${card.price_rub > 0 ? "text-ink" : "text-success"}`}>{fmtPrice(card.price_rub)}</p>
      {card.is_own ? (
        <div className="mt-4 rounded-xl bg-card p-3 text-sm ring-1 ring-line">
          <p className="font-medium text-ink">{t("Это ваша модель")}</p>
          <Link to="/profile" className="mt-1 inline-block text-accent-text hover:underline">{t("Открыть «Мои объекты»")}</Link>
        </div>
      ) : req ? (
        <div className="mt-4 rounded-xl bg-card p-3 text-sm ring-1 ring-line">
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.8} />
            {t("Запрос отправлен")}
          </p>
          <p className="mt-1 text-xs text-muted">
            {t(PURCHASE_STATUS[req.status]?.label ?? req.status)} · {fmtDate(req.created_at)}
          </p>
          <Link to="/account/purchases" className="mt-2 inline-block text-accent-text hover:underline">{t("Мои запросы на покупку")}</Link>
        </div>
      ) : (
        <button type="button" onClick={onBuy} disabled={authed && card.can_request === false} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-accent-strong py-3 text-[15px] font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-muted">
          <ShoppingCart className="h-[18px] w-[18px]" strokeWidth={1.8} />
          {card.price_rub > 0 ? t("Купить") : t("Получить")}
        </button>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted">{t("Оплата на платформе появится позже — автор получит запрос.")}</p>
    </div>
  );
}

export default function ListingPage() {
  const { id = "" } = useParams();
  const { token } = useAuth();
  const { data: card, isError, error, refetch } = useGetCatalogCardQuery({ id, lang: getLang() });
  const [buying, setBuying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Неверный id (не UUID) сервер отклоняет с 422 — для пользователя это та же «Модель не найдена», а не сбой.
  const errStatus = (error as { status?: number | string } | undefined)?.status;
  const notFound = isError && (errStatus === 404 || errStatus === 422 || errStatus === 400);

  const onBuy = () => {
    setNotice(null);
    // T180: заявка на покупку — только в аккаунте; после входа — обратно на карточку
    if (!requireAuth("purchase")) return;
    setBuying(true);
  };

  const back = (
    <Link to="/modelplace" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-accent-text">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
      {t("Каталог")}
    </Link>
  );

  return (
    <Layout title={t("Моделплейс")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-[1136px] pt-2">
          {back}
          {isError && (
            <div role="alert" className="rounded-2xl bg-panel p-6 text-center">
              <p className="text-lg font-medium text-ink">{notFound ? t("Модель не найдена") : t("Не удалось загрузить модель")}</p>
              <p className="mt-1 text-sm text-muted">{notFound ? t("Её сняли с публикации или ссылка устарела.") : t("Попробуйте ещё раз чуть позже.")}</p>
              {!notFound && <button type="button" onClick={() => refetch()} className="mt-4 rounded-full bg-card px-4 py-1.5 text-sm font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>}
            </div>
          )}
          {!card && !isError && <div className="h-[480px] animate-pulse rounded-2xl bg-panel" aria-busy="true" />}

          {card && (
            <>
              <Seo title={listingTitle(card.title)} description={listingDescription(card)} />
              <header className="mb-5">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-panel-2 px-2.5 py-0.5 text-xs font-medium text-ink-2">{card.category_label || categoryLabel(card.category)}</span>
                  {card.lre_label && <LreBadge />}
                  {card.moderation?.checked_at && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success" title={fmtDate(card.moderation.checked_at)}>
                      <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
                      {t("Проверено модерацией")}
                    </span>
                  )}
                </div>
                <h1 className="break-words text-[26px] font-medium leading-tight tracking-tight text-ink sm:text-[34px]">{card.title}</h1>
                {card.summary && <p className="mt-1.5 text-[15px] text-muted">{card.summary}</p>}
              </header>

              {notice && <p role="status" className="mb-4 rounded-2xl bg-success-soft px-4 py-3 text-sm text-success">{notice}</p>}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-5">
                  {card.preview?.mesh_url && (!card.preview.status || card.preview.status === "ready") ? (
                    <Suspense fallback={<div className="aspect-[16/10] animate-pulse rounded-2xl bg-panel" />}>
                      <InlineStlViewer url={apiUrl(card.preview.mesh_url)!} label={t("3D-просмотр модели «{title}»", { title: card.title })} note={t("Облегчённое превью — исходная геометрия после покупки")} fallbackImage={apiUrl(card.preview.png_url)} />
                    </Suspense>
                  ) : (
                    <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ring-1 ring-line/70">
                      {apiUrl(card.preview?.png_url ?? card.preview_png_url) ? (
                        <FullscreenImage className="h-full w-full"><img src={apiUrl(card.preview?.png_url ?? card.preview_png_url)!} alt={card.title} className="h-full w-full object-contain p-6" /></FullscreenImage>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-sm text-muted"><Box className="h-14 w-14 text-subtle" strokeWidth={1.2} />{card.preview?.status === "failed" ? t("3D-превью пока недоступно") : t("Превью готовится")}</div>
                      )}
                    </div>
                  )}

                  <Section title={t("Характеристики")} id="mp-specs">
                    <Specs card={card} />
                  </Section>

                  {card.description?.trim() && (
                    <Section title={t("Описание")} id="mp-desc">
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{card.description}</p>
                      {card.tags && card.tags.length > 0 && (
                        <ul className="mt-3 flex flex-wrap gap-1.5">
                          {card.tags.map((tag) => (
                            <li key={tag}><Link to={`/modelplace?q=${encodeURIComponent(tag)}`} className="rounded-full bg-card px-2.5 py-0.5 text-xs text-ink-2 ring-1 ring-line hover:text-accent-text">#{tag}</Link></li>
                          ))}
                        </ul>
                      )}
                    </Section>
                  )}

                  <Section title={t("Условия распространения")} id="mp-dist">
                    <ul className="space-y-1.5 text-sm text-ink-2">
                      {distributionPoints(card.distribution, card.distribution_points).map((p) => (
                        <li key={p} className="flex items-start gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                    <LicenseText card={card} />
                  </Section>
                </div>

                <aside className="min-w-0 space-y-5 lg:sticky lg:top-0 lg:self-start">
                  <BuyBox card={card} onBuy={onBuy} authed={!!token} />
                  <div className="rounded-2xl bg-panel p-4 sm:p-5">
                    <dl className="space-y-3 text-sm">
                      <div className="flex items-start gap-2.5">
                        {card.author?.is_agent ? <Bot className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} /> : <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />}
                        <div className="min-w-0"><dt className="text-xs text-muted">{t("Автор")}</dt><dd className="break-words text-ink">{authorLabel(card.author)}</dd></div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
                        <div className="min-w-0"><dt className="text-xs text-muted">{t("Опубликована")}</dt><dd className="text-ink">{fmtDate(card.published_at)}</dd></div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <Eye className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
                        <div className="min-w-0"><dt className="text-xs text-muted">{t("Просмотры")}</dt><dd className="tabular-nums text-ink">{card.views.toLocaleString(getLocale())}</dd></div>
                      </div>
                    </dl>
                    {card.versions?.length > 0 && (
                      <div className="mt-4 border-t border-line pt-3">
                        <p className="mb-1.5 text-xs text-muted">{t("Версии")}</p>
                        <ul className="space-y-1 text-sm">
                          {[...card.versions].sort((a, b) => b.version - a.version).map((ver, i) => (
                            <li key={ver.version} className="flex items-center justify-between gap-2">
                              <span className="font-medium text-ink">v{ver.version}{i === 0 && <span className="ml-1.5 text-xs font-normal text-muted">{t("текущая")}</span>}</span>
                              <span className="text-xs text-muted">{fmtDate(ver.published_at)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </main>
      {buying && card && (
        <PurchaseModal
          card={card}
          onClose={() => setBuying(false)}
          onDone={() => {
            setBuying(false);
            setNotice(t("Запрос отправлен автору. Ответ придёт в уведомления."));
          }}
        />
      )}
    </Layout>
  );
}
