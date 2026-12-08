import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Layout from "../../components/Layout";
import { PAGE_HERO_TOP } from "../../components/pageLayout";
import { authStore, useAuth } from "../../auth/authStore";
import { saveIntent } from "../../auth/guard";
import { reachGoal } from "../../analytics/metrika";
import { t } from "../../i18n/i18n";
import JsonLd from "../../seo/JsonLd";
import seo from "../../seo/pages.json";
import { COMPANY, organizationLd } from "../../company/company";
import { saveLead } from "../Factory/lead";
import "./landing.css";

// «/» — лендинг платформы (решение Игоря 07.12). Лаборатория переехала на /lab.
// Тексты — marketing-bd/drafts/growth/zapusk_home_landing_ru.md, сокращены до сути: блок = заголовок, одна фраза, действие.
// Цен, сроков Фабрики и ставки вознаграждения здесь нет: тарифы — ссылкой на /pricing; Фабрика — «Ранний доступ».
// Редизайн 07.12 (вечер): графика — сгенерированные ЖРД и решётка из Inconel 718 (public/landing/engine-*, lattice-*), кадров интерфейса нет.
// Вошедший пользователь видит ту же страницу, меняется только главная кнопка.

const HOME = seo.pages.find((p) => p.path === "/")!;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-[15px] font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3";
const h2 = "text-balance text-[32px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[48px]";

/** Гость: окно регистрации (цель signup_start ставит authStore.openDialog), после входа — в Лабораторию. Вошедший: сразу в /lab */
function StartButton({ testId }: { testId: string }) {
  const { token } = useAuth();
  if (token) {
    return (
      <Link to="/lab" data-testid={testId} className={primary}>
        {t("Перейти в Лабораторию")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
      </Link>
    );
  }
  const start = () => {
    saveIntent("landing", null, "/lab");
    authStore.openDialog("register");
  };
  return (
    <button type="button" data-testid={testId} onClick={start} className={primary}>
      {t("Попробовать бесплатно")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
    </button>
  );
}

const factoryClick = (from: string) => () => reachGoal("factory_join_click", { from });

/** Иллюстрации — собственные сгенерированные изображения (public/landing, AVIF + WebP, прозрачный фон у двигателя; материал — Inconel 718 после SLM).
 *  Двигатель — главный кадр первого экрана: загружается сразу и с высоким приоритетом, остальное — лениво. */
function EngineArt() {
  return (
    <picture>
      <source type="image/avif" srcSet="/landing/engine-360.avif 360w, /landing/engine-700.avif 660w" sizes="(min-width: 1024px) 300px, 180px" />
      <img src="/landing/engine-700.webp" srcSet="/landing/engine-360.webp 360w, /landing/engine-700.webp 660w" sizes="(min-width: 1024px) 300px, 180px"
        width={660} height={1529} alt={t("Иллюстрация: ЖРД из Inconel 718 после SLM с каналами охлаждения")} loading="eager" fetchPriority="high" decoding="async"
        className="relative mx-auto block h-[260px] w-auto sm:h-[400px] lg:h-[min(72vh,660px)]" />
    </picture>
  );
}

/** Первый экран: «Опишите деталь» → Лаборатория с этим текстом в поле ввода.
 *  Гость: окно регистрации (signup_start ставит authStore.openDialog), текст ждёт в отложенном действии lab_prompt (T180) и
 *  подставляется в /lab после входа. Вошедший: сразу /lab с текстом (state.prefill, как переход из справочника). */
function PromptForm() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const prompt = text.trim();
    if (token) {
      navigate("/lab", prompt ? { state: { prefill: prompt } } : undefined);
      return;
    }
    if (prompt) saveIntent("lab_prompt", [null, prompt], "/lab");
    else saveIntent("landing", null, "/lab");
    authStore.openDialog("register");
  };
  return (
    <form onSubmit={submit} data-testid="landing-prompt-form" className="mt-8 rounded-2xl bg-card p-2 shadow-[0_12px_40px_rgb(10_116_214/0.10)] ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-accent">
      <label htmlFor="landing-prompt" className="sr-only">{t("Опишите деталь")}</label>
      <textarea id="landing-prompt" data-testid="landing-prompt" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={3000}
        placeholder={t("Опишите деталь: например, кронштейн из Д16Т под нагрузку 2 кН, габарит 120 × 60 мм")}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }}
        className="block w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed text-ink placeholder:text-subtle focus:outline-none" />
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
        <a href="#how" data-testid="landing-how-link" className="px-2 text-sm font-medium text-accent-text hover:underline">{t("Как это работает")}</a>
        <button type="submit" data-testid="landing-start" className={primary}>
          {token ? t("Перейти в Лабораторию") : t("Попробовать бесплатно")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>
    </form>
  );
}

const TECHNOLOGIES = ["SLM", "DMLS", "EBM", "DED", "ЧПУ-обработка", "Другое"];
const field = "mt-1 block w-full rounded-xl bg-card px-3 py-2.5 text-[15px] text-ink ring-1 ring-line-strong placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent";

/** «Производителям»: компания, почта, технология и согласие на обработку ПДн. Публичной ручки для лидов нет —
 *  данные остаются в sessionStorage и подставляются в заявку /factory/join после входа (src/pages/Factory/lead.ts) */
function VendorForm() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const id = useId();
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [technology, setTechnology] = useState("SLM");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!company.trim()) return setError(t("Укажите компанию"));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError(t("Проверьте почту."));
    if (!consent) return setError(t("Нужно согласие на обработку персональных данных"));
    setError(null);
    reachGoal("factory_join_click", { from: "landing_form" });
    saveLead({ company: company.trim(), email: email.trim(), technology });
    if (token) {
      navigate("/factory/join");
      return;
    }
    saveIntent("factory", null, "/factory/join");
    authStore.openDialog("register");
  };
  return (
    <form onSubmit={submit} noValidate data-testid="landing-vendor-form" className="mt-6 grid gap-3 sm:grid-cols-2">
      <label className="block text-sm text-ink-2">
        {t("Компания")}
        <input data-testid="vendor-company" value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" required maxLength={300} className={field} />
      </label>
      <label className="block text-sm text-ink-2">
        {t("Почта")}
        <input data-testid="vendor-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={254} className={field} />
      </label>
      <label className="block text-sm text-ink-2 sm:col-span-2">
        {t("Технология")}
        <select data-testid="vendor-technology" value={technology} onChange={(e) => setTechnology(e.target.value)} className={field}>
          {TECHNOLOGIES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
        </select>
      </label>
      <div className="flex items-start gap-2.5 text-sm text-ink-2 sm:col-span-2">
        <input id={`${id}-consent`} data-testid="vendor-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent-strong" />
        <span>
          <label htmlFor={`${id}-consent`}>{t("Даю согласие на обработку персональных данных")}</label>{" "}
          (<Link to="/legal/consent" className="text-accent-text hover:underline">{t("документы")}</Link>)
        </span>
      </div>
      {error && <p role="alert" data-testid="vendor-error" className="text-sm text-danger sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" data-testid="landing-join" className={secondary}>
          {t("Стать фабрикантом")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
        </button>
        <p className="mt-2 text-xs text-muted">{t("После входа или регистрации данные подставятся в заявку фабриканта. До этого они никуда не отправляются.")}</p>
      </div>
    </form>
  );
}

const STEPS = ["Опишите", "Уточните", "Получите", "Изготовьте"];

const MODULES: { path: string; title: string; text: string }[] = [
  { path: "/lab", title: "Лаборатория", text: "генерация технического решения" },
  { path: "/knowledge", title: "Ядро знаний", text: "инженерный справочник и база стандартов" },
  { path: "/modelplace", title: "Моделплейс", text: "готовые модели" },
  { path: "/factory", title: "Фабрика", text: "изготовление и доставка деталей (ранний доступ)" },
];

const AUDIENCE = ["Инженерам-конструкторам предприятий", "Аддитивным бюро", "Аэрокосмическим стартапам", "Студентам технических вузов", "Разработчикам ИИ-агентов"];

// link: фраза ответа становится ссылкой (ищется в переводе ответа; если не нашлась — ссылка ставится после ответа).
// «Оставьте заявку» ведёт на /factory — там заявку оставляет заказчик; форма производителя на лендинге — другое.
const FAQ: { q: string; a: string; link?: { to: string; text: string; testId: string } }[] = [
  { q: "Нужен ли CAD, чтобы начать?", a: "Нет. Достаточно описать задачу словами; модель можно скачать и доработать в своём CAD." },
  { q: "В каких форматах модель?", a: "STL и STEP." },
  { q: "Можно ли заказать изготовление?", a: "Фабрика в раннем доступе: оставьте заявку, и мы свяжемся, когда она будет принимать заказы.",
    link: { to: "/factory", text: "оставьте заявку", testId: "landing-faq-factory" } },
  { q: "Откуда берутся инженерные данные?", a: "Из ядра знаний ZAPUSK: стандарты, справочники, научно-технические источники." },
];

function FaqAnswer({ a, link }: { a: string; link?: { to: string; text: string; testId: string } }) {
  const text = t(a);
  if (!link) return <>{text}</>;
  const label = t(link.text);
  const at = text.indexOf(label);
  const anchor = (children: string) => (
    <Link to={link.to} data-testid={link.testId} className="font-medium text-accent-text underline underline-offset-2 hover:text-accent-text-hover">{children}</Link>
  );
  if (at < 0) return <>{text} {anchor(label)}</>;
  return <>{text.slice(0, at)}{anchor(text.slice(at, at + label.length))}{text.slice(at + label.length)}</>;
}

function softwareLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: COMPANY.name,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web",
    url: `${seo.origin}/`,
    description: HOME.description,
    inLanguage: "ru",
    publisher: { "@type": "Organization", name: COMPANY.legalName, url: COMPANY.url },
  };
}

const eyebrow = "mb-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-accent-text sm:text-[12px] sm:tracking-[0.14em]";
// Надзаголовок первого экрана — вдвое крупнее обычного eyebrow (11/12 px → 22/24 px), по просьбе Игоря 08.12
const eyebrowHero = "mb-5 font-mono text-[22px] font-medium uppercase leading-tight tracking-[0.04em] text-accent-text sm:text-[24px] sm:tracking-[0.08em]";
const lead = "mt-4 max-w-[40rem] text-pretty text-[17px] leading-relaxed text-ink-2 sm:text-[19px]";
const more = "inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-text hover:underline";

/** Блок лендинга: крупный заголовок, одна фраза, одно действие. Без карточек и рамок — ритм задают отступы и тонкая линия */
function Section({ id, title, text, action, children, testId }: { id: string; title: string; text?: string; action?: ReactNode; children?: ReactNode; testId: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={testId} className="mt-28 scroll-mt-20 border-t border-line pt-12 sm:mt-40 sm:pt-16">
      <h2 id={`${id}-title`} className={h2}>{title}</h2>
      {text && <p className={lead}>{text}</p>}
      {children}
      {action && <div className="mt-8">{action}</div>}
    </section>
  );
}

export default function LandingPage() {
  const { token } = useAuth();
  return (
    <Layout>
      <JsonLd id="organization" data={organizationLd()} />
      <JsonLd id="software" data={softwareLd()} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-16 sm:px-8">
        <div data-testid="landing-page" className={`mx-auto max-w-6xl ${PAGE_HERO_TOP}`}>
          {/* 1. Первый экран: предложение, «Опишите деталь» и двигатель */}
          <section data-testid="landing-hero" className="grid items-center gap-6 pt-2 lg:min-h-[min(78vh,720px)] lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-10 lg:pt-6">
            <div className="min-w-0">
              <p data-testid="landing-eyebrow" className={eyebrowHero}>{t("Инженерная платформа для людей и ИИ-агентов")}</p>
              <h1 className="text-balance text-[38px] font-medium leading-[1.04] tracking-[-0.025em] text-ink sm:text-[56px] xl:text-[68px]">
                {t("Опишите деталь — получите инженерное решение")}
              </h1>
              <p className={lead}>{t("Лаборатория ZAPUSK превращает задачу, сформулированную словами, в геометрию, параметры и расчёт.")}</p>
              <PromptForm />
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                {!token && (
                  <Link to="/lab" data-testid="landing-open-lab" className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline">
                    {t("Открыть Лабораторию")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                  </Link>
                )}
                <span className="text-muted">{t("Бесплатный тариф — без карты.")}</span>
              </div>
            </div>
            <div data-testid="landing-hero-art" className="lp-glow relative py-2 lg:py-0">
              <EngineArt />
            </div>
          </section>

          {/* 2. Как это работает: четыре шага крупным словом */}
          <Section id="how" title={t("Как это работает")} testId="landing-how"
            text={t("Платформа предлагает геометрию и параметры, вы правите и уточняете.")}
            action={<Link to="/help" className={more}>{t("Инструкция")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} /></Link>}>
            <ol className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s} className="min-w-0">
                  <span className="font-mono text-xs tabular-nums text-muted">0{i + 1}</span>
                  <p className="mt-2 text-[26px] font-medium leading-tight tracking-[-0.02em] text-ink sm:text-[34px]">{t(s)}</p>
                </li>
              ))}
            </ol>
          </Section>

          {/* 3. Инженерная основа: тёмная полоса с макро-кадром решётки (тёмная в обеих темах) */}
          <section id="benefits" aria-labelledby="benefits-title" data-testid="landing-benefits"
            className="lp-dark relative mt-28 scroll-mt-20 overflow-hidden rounded-[28px] sm:mt-40">
            <picture>
              <source type="image/avif" srcSet="/landing/lattice-720.avif 720w, /landing/lattice-1440.avif 1440w" sizes="(min-width: 1024px) 1100px, 100vw" />
              <img src="/landing/lattice-1440.webp" srcSet="/landing/lattice-720.webp 720w, /landing/lattice-1440.webp 1440w" sizes="(min-width: 1024px) 1100px, 100vw"
                width={1440} height={810} alt={t("Иллюстрация: решётка и каналы охлаждения на стенке камеры из Inconel 718")} loading="lazy" decoding="async"
                className="block aspect-[16/9] h-auto w-full object-cover object-right lg:absolute lg:inset-0 lg:aspect-auto lg:h-full" />
            </picture>
            <div className="relative px-6 pb-10 pt-2 sm:px-10 sm:pb-14 lg:max-w-[46%] lg:px-14 lg:py-28">
              <h2 id="benefits-title" className={`${h2} text-white`}>{t("Инженерная основа, а не картинка")}</h2>
              <p className="mt-4 text-pretty text-[17px] leading-relaxed text-white/80 sm:text-[19px]">{t("Решения опираются на ядро знаний: стандарты, марки материалов, расчётные методики.")}</p>
              <Link to="/knowledge" className="mt-8 inline-flex items-center gap-1.5 text-[15px] font-medium text-white underline-offset-4 hover:underline">
                {t("Ядро знаний")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </Link>
            </div>
          </section>

          {/* 4. Из чего состоит платформа: строки с крупным названием, без карточек */}
          <Section id="modules" title={t("Из чего состоит платформа")} testId="landing-modules">
            <ul className="mt-8 divide-y divide-line">
              {MODULES.map((m) => (
                <li key={m.path}>
                  <Link to={m.path} className="group flex flex-col gap-1 py-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex-row sm:items-baseline sm:gap-8 sm:py-6">
                    <span className="flex items-center gap-2 text-[22px] font-medium tracking-[-0.015em] text-ink sm:w-72 sm:shrink-0 sm:text-[28px]">
                      {t(m.title)}
                      <ArrowRight className="h-5 w-5 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-accent" strokeWidth={1.6} />
                    </span>
                    <span className="text-[16px] leading-snug text-ink-2 sm:text-[17px]">{t(m.text)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>

          {/* 5. Для кого — одной строкой крупным текстом */}
          <Section id="audience" title={t("Для кого")} testId="landing-audience"
            action={
              <Link to="/factory/join" data-testid="landing-join-audience" onClick={factoryClick("landing_audience")} className={more}>
                {t("Станьте фабрикантом")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </Link>
            }>
            <ul className="mt-8 flex flex-wrap gap-x-3 gap-y-2 text-[22px] font-medium leading-snug tracking-[-0.015em] text-ink-2 sm:text-[30px]">
              {AUDIENCE.map((a, i) => (
                <li key={a} className="min-w-0">{t(a)}{i < AUDIENCE.length - 1 && <span aria-hidden="true" className="ml-3 text-subtle">/</span>}</li>
              ))}
            </ul>
          </Section>

          {/* 6. Производителям (ранний доступ) */}
          <section id="vendors" aria-labelledby="landing-vendors-title" data-testid="landing-vendors"
            className="mt-28 grid scroll-mt-20 gap-10 border-t border-line pt-12 sm:mt-40 sm:pt-16 lg:grid-cols-2 lg:gap-16">
            <div className="min-w-0">
              <p className={eyebrow}>
                {t("Производителям")} <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 normal-case tracking-normal">{t("Ранний доступ")}</span>
              </p>
              <h2 id="landing-vendors-title" className={h2}>{t("Заказы без затрат на поиск клиентов")}</h2>
              <p className={lead}>{t("Подключите производство металлической 3D-печати или ЧПУ.")}</p>
            </div>
            <VendorForm />
          </section>

          {/* 7. Тарифы — одна строка со ссылкой, без цен */}
          <section aria-labelledby="landing-pricing-title" data-testid="landing-pricing"
            className="mt-28 flex flex-col items-start gap-5 self-start border-t border-line pt-12 sm:mt-40 sm:flex-row sm:items-end sm:justify-between sm:pt-16">
            <div className="min-w-0">
              <h2 id="landing-pricing-title" className={h2}>{t("Тарифы")}</h2>
              <p className={lead}>{t("Начните бесплатно.")}</p>
            </div>
            <Link to="/pricing" data-testid="landing-pricing-link" className={`${secondary} shrink-0`}>
              {t("Посмотреть тарифы")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </Link>
          </section>

          {/* 8. Частые вопросы */}
          <Section id="faq" title={t("Частые вопросы")} testId="landing-faq">
            <dl className="mt-8 grid gap-x-12 md:grid-cols-2">
              {FAQ.map((f) => (
                <div key={f.q} className="min-w-0 py-5">
                  <dt className="text-[18px] font-medium tracking-tight text-ink">{t(f.q)}</dt>
                  <dd className="mt-1.5 text-[16px] leading-relaxed text-ink-2"><FaqAnswer {...f} /></dd>
                </div>
              ))}
            </dl>
          </Section>

          {/* 9. Финальный призыв: в тон странице в обеих темах, без отдельной плашки; логотип — marketing-bd/brand */}
          <section aria-labelledby="landing-final-title" data-testid="landing-final"
            className="mt-28 border-t border-line pb-8 pt-16 text-center sm:mt-40 sm:pt-24">
            <img src="/landing/logo-circle-white.webp" alt="" width={56} height={56} loading="lazy" className="mx-auto h-14 w-14 rounded-full ring-1 ring-line-strong" />
            <h2 id="landing-final-title" className={`mt-6 ${h2}`}>{t("Начните с описания детали")}</h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <StartButton testId="landing-start-final" />
              {!token && (
                <Link to="/lab" className={secondary}>{t("Открыть Лабораторию")}</Link>
              )}
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
}
