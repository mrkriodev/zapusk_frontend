import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Atom, Bot, Brain, Building2, Factory, FileCheck2, GraduationCap, MessageSquareText, Microscope,
  PackageCheck, Printer, Rocket, Ruler, Store, Timer, Wallet, Wrench, type LucideIcon,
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

// «/» — лендинг платформы (решение Игоря 07.12). Лаборатория переехала на /lab.
// Тексты — marketing-bd/drafts/growth/zapusk_home_landing_ru.md, дословно. Цен, сроков Фабрики и ставки вознаграждения здесь нет:
// тарифы — ссылкой на /pricing. Вошедший пользователь видит ту же страницу, меняется только главная кнопка.

const HOME = seo.pages.find((p) => p.path === "/")!;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-[15px] font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3";
const card = "rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:p-6";
const h2 = "text-[22px] font-medium tracking-tight text-ink sm:text-[26px]";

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

/** Снимок интерфейса в светлой и тёмной теме: показывается тот, что совпадает с темой сайта (data-theme на <html>).
 *  Скрытый вариант с loading="lazy" браузер не загружает. */
function ThemedShot({ name, alt, width, height, eager = false }: { name: string; alt: string; width: number; height: number; eager?: boolean }) {
  return (
    <>
      <img src={`/landing/${name}-light.webp`} width={width} height={height} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async"
        fetchPriority={eager ? "high" : undefined} className="block h-auto w-full [[data-theme=dark]_&]:hidden" />
      <img src={`/landing/${name}-dark.webp`} width={width} height={height} alt={alt} loading="lazy" decoding="async"
        className="hidden h-auto w-full [[data-theme=dark]_&]:block" />
    </>
  );
}

/** Первый экран: настоящий снимок Лаборатории (диалог слева, 3D-модель справа) */
function LabShot() {
  return (
    <div data-testid="landing-shot" className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70 shadow-[0_24px_64px_rgb(0_0_0/0.12)]">
      <ThemedShot name="lab" width={1600} height={1000} eager alt={t("Лаборатория ZAPUSK: диалог с ИИ-инженером, CAD-модель детали с проверками и спецификация")} />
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
    <form onSubmit={submit} data-testid="landing-prompt-form" className="mt-6 rounded-2xl bg-panel p-2 ring-1 ring-line/70 focus-within:ring-line-strong">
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
    <form onSubmit={submit} noValidate data-testid="landing-vendor-form" className="mt-4 grid gap-3 sm:grid-cols-2">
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

// Иллюстрации шагов — реальные кадры интерфейса (public/landing/step-*.webp, снимаются e2e/landing_shots.py на мок-API)
const STEPS: (Item & { shot: string; alt: string })[] = [
  { icon: MessageSquareText, title: "Опишите", text: "деталь, условия работы, ограничения по габаритам и материалу.", shot: "step-describe", alt: "Выбор изделия и описание детали в поле ввода Лаборатории" },
  { icon: Ruler, title: "Уточните", text: "Лаборатория задаёт вопросы и собирает спецификацию.", shot: "step-clarify", alt: "Вопрос ИИ-инженера с вариантами ответа и спецификация детали" },
  { icon: FileCheck2, title: "Получите", text: "3D-модель, параметры и проверочный расчёт; просмотр в Студии.", shot: "step-studio", alt: "3D-модель детали и её свойства в Студии" },
  { icon: Wrench, title: "Изготовьте", text: "скачайте STL/STEP или отправьте заявку на Фабрику.", shot: "step-factory", alt: "Объект для заказа на Фабрике" },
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

const FAQ: { q: string; a: string }[] = [
  { q: "Нужен ли CAD, чтобы начать?", a: "Нет. Достаточно описать задачу словами; модель можно скачать и доработать в своём CAD." },
  { q: "В каких форматах модель?", a: "STL и STEP." },
  { q: "Можно ли заказать изготовление?", a: "Фабрика в раннем доступе: оставьте заявку, и мы свяжемся, когда она будет принимать заказы." },
  { q: "Откуда берутся инженерные данные?", a: "Из ядра знаний ZAPUSK: стандарты, справочники, научно-технические источники." },
];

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

function Section({ id, title, children, testId }: { id: string; title: string; children: ReactNode; testId: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={testId} className="mt-14 scroll-mt-20 sm:mt-16">
      <h2 id={`${id}-title`} className={h2}>{title}</h2>
      {children}
    </section>
  );
}

function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-accent ring-1 ring-line/70">
      <Icon className="h-5 w-5" strokeWidth={1.7} />
    </span>
  );
}

export default function LandingPage() {
  return (
    <Layout>
      <JsonLd id="organization" data={organizationLd()} />
      <JsonLd id="software" data={softwareLd()} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div data-testid="landing-page" className={`mx-auto max-w-6xl ${PAGE_HERO_TOP}`}>
          {/* 1. Первый экран */}
          <section data-testid="landing-hero" className="grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
            <div className="min-w-0">
              <p className="text-sm font-medium text-accent-text">{t("Инженерная платформа для людей и ИИ-агентов")}</p>
              <h1 className="mt-2 text-balance text-[30px] font-medium leading-[1.12] tracking-tight text-ink sm:text-[40px] xl:text-[44px]">
                {t("Опишите деталь — получите инженерное решение")}
              </h1>
              <p className="mt-4 text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">
                {t("Лаборатория ZAPUSK превращает задачу, сформулированную словами, в геометрию STL/STEP, параметры и расчёт. Опора — ядро инженерных знаний: ГОСТы, материалы, справочные данные.")}
              </p>
              <PromptForm />
              <p className="mt-3 text-sm text-muted">{t("Бесплатный тариф — без карты.")}</p>
            </div>
            <LabShot />
          </section>

          {/* 2. Что вы получаете */}
          <Section id="benefits" title={t("Что вы получаете")} testId="landing-benefits">
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {BENEFITS.map((b) => (
                <li key={b.title} className={`${card} flex flex-col`}>
                  <IconBox icon={b.icon} />
                  <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-ink">{t(b.title)}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{t(b.text)}</p>
                </li>
              ))}
            </ul>
          </Section>

          {/* 3. Как это работает */}
          <Section id="how" title={t("Как это работает")} testId="landing-how">
            <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className={`${card} flex flex-col`}>
                  <div className="-mx-1 -mt-1 mb-4 overflow-hidden rounded-xl bg-card ring-1 ring-line/70 sm:-mx-2 sm:-mt-2">
                    <ThemedShot name={s.shot} width={800} height={560} alt={t(s.alt)} />
                  </div>
                  <div className="flex items-center gap-3">
                    <IconBox icon={s.icon} />
                    <span className="text-sm font-medium tabular-nums text-muted">{i + 1}</span>
                  </div>
                  <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
                    <span className="font-semibold text-ink">{t(s.title)}</span> — {t(s.text)}
                  </p>
                </li>
              ))}
            </ol>
          </Section>

          {/* 4. Для кого */}
          <Section id="audience" title={t("Для кого")} testId="landing-audience">
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AUDIENCE.map((a) => (
                <li key={a.title} className={`${card} flex items-start gap-3.5`}>
                  <IconBox icon={a.icon} />
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-semibold tracking-tight text-ink">{t(a.title)}</h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{t(a.text)}</p>
                    {a.join && (
                      <Link to="/factory/join" data-testid="landing-join-audience" onClick={factoryClick("landing_audience")}
                        className="mt-2 inline-flex items-center gap-1 text-[15px] font-medium text-accent-text hover:underline">
                        {t("Станьте фабрикантом")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          {/* 5. Из чего состоит платформа */}
          <Section id="modules" title={t("Из чего состоит платформа")} testId="landing-modules">
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {MODULES.map((m) => (
                <li key={m.path}>
                  <Link to={m.path} className="group flex h-full items-center gap-3.5 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 sm:p-5">
                    <IconBox icon={m.icon} />
                    <span className="min-w-0 flex-1 text-[15px] leading-snug text-ink-2">
                      <span className="font-medium text-ink">{t(m.title)}</span> — {t(m.text)}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>

          {/* 6. Производителям и 7. Тарифы */}
          <div className="mt-14 grid gap-3 sm:mt-16 md:grid-cols-2">
            <section aria-labelledby="landing-vendors-title" data-testid="landing-vendors" className={`${card} flex flex-col`}>
              <IconBox icon={Factory} />
              <p className="mt-4 text-sm font-medium text-accent-text">{t("Производителям")}</p>
              <h2 id="landing-vendors-title" className="mt-1 text-lg font-semibold tracking-tight text-ink">{t("Заказы без затрат на поиск клиентов")}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">
                {t("Подключите производство металлической 3D-печати или ЧПУ. Заказ приходит в личный кабинет с технологией, материалом, габаритом и сроком; оплата идёт через платформу.")}
              </p>
              <VendorForm />
            </section>
            <section aria-labelledby="landing-pricing-title" data-testid="landing-pricing" className={`${card} flex flex-col`}>
              <IconBox icon={Wallet} />
              <h2 id="landing-pricing-title" className="mt-4 text-lg font-semibold tracking-tight text-ink">{t("Тарифы")}</h2>
              <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-ink-2">
                {t("Начните бесплатно. Для регулярной работы — тарифы «Старт», PRO и «Бюро» для команд.")}
              </p>
              <div className="mt-4">
                <Link to="/pricing" data-testid="landing-pricing-link" className={secondary}>
                  {t("Посмотреть тарифы")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                </Link>
              </div>
            </section>
          </div>

          {/* 8. Частые вопросы */}
          <Section id="faq" title={t("Частые вопросы")} testId="landing-faq">
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {FAQ.map((f) => (
                <article key={f.q} className="min-w-0 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
                  <h3 className="text-[15px] font-medium text-ink">{t(f.q)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{t(f.a)}</p>
                </article>
              ))}
            </div>
          </Section>

          {/* 9. Финальный призыв */}
          {/* Фон и логотип — фирменный стиль (marketing-bd/brand: bg-cover, logo-circle-white); блок тёмный в обеих темах */}
          <section aria-labelledby="landing-final-title" data-testid="landing-final"
            className="mt-14 overflow-hidden rounded-2xl bg-[#0d1626] bg-cover bg-center px-5 py-10 text-center sm:mt-16 sm:px-8 sm:py-12"
            style={{ backgroundImage: "url(/landing/bg-cover.webp)" }}>
            <img src="/landing/logo-circle-white.webp" alt="" width={56} height={56} loading="lazy" className="mx-auto h-14 w-14" />
            <h2 id="landing-final-title" className="mt-4 text-[22px] font-medium tracking-tight text-white sm:text-[26px]">{t("Начните с описания детали")}</h2>
            <div className="mt-5 flex justify-center">
              <StartButton testId="landing-start-final" />
            </div>
            <p className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[15px]">
              <Link to="/help" className="text-white/85 underline-offset-2 hover:text-white hover:underline">{t("Инструкция")}</Link>
              <Link to="/about" className="text-white/85 underline-offset-2 hover:text-white hover:underline">{t("О компании")}</Link>
            </p>
          </section>
        </div>
      </main>
    </Layout>
  );
}
