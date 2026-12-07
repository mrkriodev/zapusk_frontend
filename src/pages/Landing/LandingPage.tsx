import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Atom, Bot, Brain, Building2, Factory, GraduationCap, Microscope,
  PackageCheck, Printer, Rocket, Store, Timer, Wallet, type LucideIcon,
} from "lucide-react";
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
import { HeroArt, OrbitArt, SlmArt, StepGlyph } from "./art";
import "./landing.css";

// «/» — лендинг платформы (решение Игоря 07.12). Лаборатория переехала на /lab.
// Тексты — marketing-bd/drafts/growth/zapusk_home_landing_ru.md, дословно. Цен, сроков Фабрики и ставки вознаграждения здесь нет:
// тарифы — ссылкой на /pricing. Редизайн 07.12: вместо кадров интерфейса — собственная графика (art.tsx), кадр Лаборатории один. Вошедший пользователь видит ту же страницу, меняется только главная кнопка.

const HOME = seo.pages.find((p) => p.path === "/")!;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-[15px] font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3";
const card = "rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:p-6";
const h2 = "text-balance text-[26px] font-medium leading-tight tracking-[-0.015em] text-ink sm:text-[34px]";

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

/** Единственный снимок интерфейса на странице — Лаборатория в блоке «Как это работает». Показывается вариант под тему
 *  сайта (data-theme на <html>); оба с loading="lazy": скрытый браузер не загружает, а первый экран — текст и SVG. */
function LabShot() {
  const alt = t("Лаборатория ZAPUSK: диалог с ИИ-инженером, CAD-модель детали с проверками и спецификация");
  return (
    <div data-testid="landing-shot" className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70 shadow-[0_24px_64px_rgb(0_0_0/0.14)]">
      <img src="/landing/lab-light.webp" width={1600} height={1000} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full [[data-theme=dark]_&]:hidden" />
      <img src="/landing/lab-dark.webp" width={1600} height={1000} alt={alt} loading="lazy" decoding="async" className="hidden h-auto w-full [[data-theme=dark]_&]:block" />
    </div>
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

type Item = { icon: LucideIcon; title: string; text: string };

const BENEFITS: Item[] = [
  { icon: Timer, title: "Быстрее, чем с нуля в CAD", text: "Описание задачи вместо недель эскизов. Платформа предлагает геометрию и параметры, вы правите и уточняете." },
  { icon: Microscope, title: "Инженерная основа, а не картинка", text: "Решения опираются на ядро знаний: стандарты, марки материалов, расчётные методики. Источники видны." },
  { icon: Wallet, title: "Без лицензий и штатного расчётчика", text: "Всё работает в браузере. Подходит небольшому бюро, стартапу и студенту." },
  { icon: PackageCheck, title: "От модели к изготовлению", text: "Готовую модель можно скачать в STL/STEP, а через Фабрику — передать производителю металлической печати. Фабрика в раннем доступе." },
];

// Шаги — со своими SVG-значками (art.tsx); кадр интерфейса один, рядом со списком
const STEPS: { title: string; text: string }[] = [
  { title: "Опишите", text: "деталь, условия работы, ограничения по габаритам и материалу." },
  { title: "Уточните", text: "Лаборатория задаёт вопросы и собирает спецификацию." },
  { title: "Получите", text: "3D-модель, параметры и проверочный расчёт; просмотр в Студии." },
  { title: "Изготовьте", text: "скачайте STL/STEP или отправьте заявку на Фабрику." },
];

const AUDIENCE: (Item & { join?: boolean })[] = [
  { icon: Building2, title: "Инженерам-конструкторам предприятий", text: "Быстрые варианты конструкции и проверка идей до загрузки CAD-отдела. Командный доступ на тарифе «Бюро»." },
  { icon: Printer, title: "Аддитивным бюро", text: "Готовые к печати модели и заказы, которые приходят с технологией, материалом и габаритом.", join: true },
  { icon: Rocket, title: "Аэрокосмическим стартапам", text: "Сложная геометрия под SLM: каналы охлаждения, теплообменники, узлы двигателей." },
  { icon: GraduationCap, title: "Студентам технических вузов", text: "Учебные и конкурсные проекты: от идеи до модели с расчётом, бесплатно для старта." },
  { icon: Bot, title: "Разработчикам ИИ-агентов", text: "Инженерные инструменты платформы доступны агентам через MCP." },
];

const MODULES: (Item & { path: string })[] = [
  { path: "/lab", icon: Atom, title: "Лаборатория", text: "генерация технического решения" },
  { path: "/knowledge", icon: Brain, title: "Ядро знаний", text: "инженерный справочник и база стандартов" },
  { path: "/modelplace", icon: Store, title: "Моделплейс", text: "готовые модели" },
  { path: "/factory", icon: Factory, title: "Фабрика", text: "изготовление и доставка деталей (ранний доступ)" },
];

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

function Section({ id, title, children, testId, kicker }: { id: string; title: string; children: ReactNode; testId: string; kicker?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={testId} className="mt-20 scroll-mt-20 sm:mt-28">
      {kicker && <p className={eyebrow}>{kicker}</p>}
      <h2 id={`${id}-title`} className={h2}>{title}</h2>
      {children}
    </section>
  );
}

function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
      <Icon className="h-5 w-5" strokeWidth={1.7} />
    </span>
  );
}

const eyebrow = "mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-accent-text sm:text-[12px] sm:tracking-[0.14em]";

export default function LandingPage() {
  const { token } = useAuth();
  return (
    <Layout>
      <JsonLd id="organization" data={organizationLd()} />
      <JsonLd id="software" data={softwareLd()} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div data-testid="landing-page" className={`mx-auto max-w-6xl ${PAGE_HERO_TOP}`}>
          {/* 1. Первый экран: предложение, поле «Опишите деталь» и иллюстрация сопла (SVG, без растров) */}
          <section data-testid="landing-hero" className="grid items-center gap-8 pt-2 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12 lg:pt-8">
            <div className="min-w-0">
              <p className={eyebrow}>{t("Инженерная платформа для людей и ИИ-агентов")}</p>
              <h1 className="text-balance text-[34px] font-medium leading-[1.06] tracking-[-0.02em] text-ink sm:text-[48px] xl:text-[56px]">
                {t("Опишите деталь — получите инженерное решение")}
              </h1>
              <p className="mt-5 max-w-[34rem] text-[16px] leading-relaxed text-ink-2 sm:text-[18px]">
                {t("Лаборатория ZAPUSK превращает задачу, сформулированную словами, в геометрию STL/STEP, параметры и расчёт. Опора — ядро инженерных знаний: ГОСТы, материалы, справочные данные.")}
              </p>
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
            <div data-testid="landing-hero-art" className="lp-panel relative mx-auto w-full max-w-[560px] overflow-hidden rounded-3xl ring-1 ring-line/70">
              <HeroArt />
            </div>
          </section>

          {/* 2. Что вы получаете */}
          <Section id="benefits" title={t("Что вы получаете")} testId="landing-benefits">
            <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {BENEFITS.map((b, i) => (
                <li key={b.title} className="min-w-0 border-t border-line-strong pt-5">
                  <div className="flex items-center justify-between">
                    <IconBox icon={b.icon} />
                    <span className="font-mono text-xs tabular-nums text-muted">0{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-[17px] font-semibold leading-snug tracking-tight text-ink">{t(b.title)}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{t(b.text)}</p>
                </li>
              ))}
            </ul>
          </Section>

          {/* 3. Как это работает: шаги + один кадр Лаборатории */}
          <Section id="how" title={t("Как это работает")} testId="landing-how">
            <div className="mt-8 grid items-center gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
              <ol className="relative grid gap-6">
                <span aria-hidden="true" className="lp-step-line absolute bottom-6 left-6 top-6 w-px" />
                {STEPS.map((s, i) => (
                  <li key={s.title} className="relative flex items-start gap-4">
                    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-accent-text ring-1 ring-line-strong">
                      <StepGlyph step={i} />
                    </span>
                    <p className="min-w-0 pt-1 text-[15px] leading-relaxed text-ink-2">
                      <span className="mr-2 font-mono text-xs tabular-nums text-muted">{i + 1}</span>
                      <span className="font-semibold text-ink">{t(s.title)}</span> — {t(s.text)}
                    </p>
                  </li>
                ))}
              </ol>
              <LabShot />
            </div>
          </Section>

          {/* 4. Для кого */}
          <Section id="audience" title={t("Для кого")} testId="landing-audience">
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AUDIENCE.map((a) => (
                <li key={a.title} className={`${card} flex items-start gap-4`}>
                  <IconBox icon={a.icon} />
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-semibold leading-snug tracking-tight text-ink">{t(a.title)}</h3>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{t(a.text)}</p>
                    {a.join && (
                      <Link to="/factory/join" data-testid="landing-join-audience" onClick={factoryClick("landing_audience")}
                        className="mt-2 inline-flex items-center gap-1 text-[15px] font-medium text-accent-text hover:underline">
                        {t("Станьте фабрикантом")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
              {/* Шестая ячейка сетки — переход в Лабораторию с графикой, чтобы ряд не обрывался на 1440 */}
              <li className="hidden lg:block">
                <Link to="/lab" data-testid="landing-audience-lab"
                  className="lp-panel group flex h-full flex-col justify-between gap-6 rounded-2xl p-5 ring-1 ring-line/70 transition-shadow hover:ring-accent sm:p-6">
                  <span className="flex gap-2" aria-hidden="true">{[0, 1, 2, 3].map((i) => <StepGlyph key={i} step={i} />)}</span>
                  <span className="inline-flex items-center gap-1 text-[15px] font-medium text-accent-text group-hover:underline">
                    {token ? t("Перейти в Лабораторию") : t("Открыть Лабораторию")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                  </span>
                </Link>
              </li>
            </ul>
          </Section>

          {/* 5. Из чего состоит платформа */}
          <Section id="modules" title={t("Из чего состоит платформа")} testId="landing-modules">
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {MODULES.map((m, i) => (
                <li key={m.path}>
                  <Link to={m.path} className="lp-panel group flex h-full flex-col rounded-2xl p-5 ring-1 ring-line/70 transition-shadow hover:ring-accent focus-visible:ring-2 focus-visible:ring-accent sm:p-6">
                    <span className="flex items-center justify-between">
                      <m.icon className="h-7 w-7" strokeWidth={1.4} aria-hidden="true" />
                      <span className="font-mono text-xs tabular-nums text-muted">0{i + 1}</span>
                    </span>
                    <span className="mt-5 flex items-center gap-1.5 text-[17px] sm:mt-8 font-semibold tracking-tight text-ink">
                      {t(m.title)}
                      <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                    </span>
                    <span className="mt-1 text-[15px] leading-snug text-ink-2">{t(m.text)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>

          {/* 6. Производителям: иллюстрация SLM + форма; 7. Тарифы — отдельной строкой (не тянется по высоте формы) */}
          <section aria-labelledby="landing-vendors-title" data-testid="landing-vendors"
            className="mt-20 grid gap-8 rounded-3xl bg-panel p-5 ring-1 ring-line/70 sm:mt-28 sm:p-8 lg:grid-cols-2 lg:gap-12 lg:p-10">
            <div className="min-w-0">
              <p className={eyebrow}>
                {t("Производителям")} <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 normal-case tracking-normal">{t("Ранний доступ")}</span>
              </p>
              <h2 id="landing-vendors-title" className={h2}>{t("Заказы без затрат на поиск клиентов")}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-2 sm:text-[16px]">
                {t("Подключите производство металлической 3D-печати или ЧПУ. Заказ приходит в личный кабинет с технологией, материалом и габаритом.")}
              </p>
              <VendorForm />
            </div>
            <div className="lp-panel hidden items-center justify-center overflow-hidden rounded-2xl p-8 ring-1 ring-line/70 lg:flex">
              <SlmArt />
            </div>
          </section>

          <section aria-labelledby="landing-pricing-title" data-testid="landing-pricing"
            className="mt-3 flex flex-col items-start gap-4 self-start rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex min-w-0 items-start gap-4">
              <IconBox icon={Wallet} />
              <div className="min-w-0">
                <h2 id="landing-pricing-title" className="text-[17px] font-semibold tracking-tight text-ink">{t("Тарифы")}</h2>
                <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{t("Начните бесплатно. Для регулярной работы — тарифы «Старт», PRO и «Бюро» для команд.")}</p>
              </div>
            </div>
            <Link to="/pricing" data-testid="landing-pricing-link" className={`${secondary} shrink-0`}>
              {t("Посмотреть тарифы")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </Link>
          </section>

          {/* 8. Частые вопросы */}
          <Section id="faq" title={t("Частые вопросы")} testId="landing-faq">
            <dl className="mt-8 grid gap-x-12 md:grid-cols-2">
              {FAQ.map((f) => (
                <div key={f.q} className="min-w-0 border-t border-line-strong py-5">
                  <dt className="text-[16px] font-semibold tracking-tight text-ink">{t(f.q)}</dt>
                  <dd className="mt-1.5 text-[15px] leading-relaxed text-ink-2"><FaqAnswer {...f} /></dd>
                </div>
              ))}
            </dl>
          </Section>

          {/* 9. Финальный призыв: тёмный в обеих темах, орбитальная графика SVG; логотип — marketing-bd/brand */}
          <section aria-labelledby="landing-final-title" data-testid="landing-final"
            className="lp-final relative mt-20 overflow-hidden rounded-3xl px-5 py-14 text-center sm:mt-28 sm:px-8 sm:py-20">
            <OrbitArt />
            <div className="relative">
              <img src="/landing/logo-circle-white.webp" alt="" width={56} height={56} loading="lazy" className="mx-auto h-14 w-14" />
              <h2 id="landing-final-title" className="mt-5 text-balance text-[26px] font-medium tracking-tight text-white sm:text-[36px]">{t("Начните с описания детали")}</h2>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <StartButton testId="landing-start-final" />
                {!token && (
                  <Link to="/lab" className="inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-[15px] font-medium text-white ring-1 ring-white/40 transition-colors hover:bg-white/10">
                    {t("Открыть Лабораторию")}
                  </Link>
                )}
              </div>
              <p className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[15px]">
                <Link to="/help" className="text-white/85 underline-offset-2 hover:text-white hover:underline">{t("Инструкция")}</Link>
                <Link to="/about" className="text-white/85 underline-offset-2 hover:text-white hover:underline">{t("О компании")}</Link>
              </p>
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
}
