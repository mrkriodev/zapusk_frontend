import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown } from "lucide-react";
import SiteFooter from "../../components/SiteFooter";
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
import SelectBox from "../../components/SelectBox";

// «/» — лендинг платформы (решение Игоря 07.12). Лаборатория переехала на /lab.
// Тексты — marketing-bd/drafts/growth/zapusk_home_landing_ru.md, сокращены до сути: блок = заголовок, одна фраза, действие.
// Правки текста Игоря 08.12 (ZAPUSK_glavnaya_tekst-2.docx): блоки «Тарифы» и финальный призыв убраны, метки «Ранний доступ» нет
// (решение Игоря), на ru бренд в текстах — «ЗАПУСК». Цен, сроков Фабрики и ставки вознаграждения здесь нет.
// Редизайн 07.12 (вечер): графика — сгенерированные ЖРД и решётка из Inconel 718 (public/landing/engine-*, lattice-*), кадров интерфейса нет.
// Вошедший пользователь видит ту же страницу, меняется только главная кнопка.

const HOME = seo.pages.find((p) => p.path === "/")!;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const h2 = "text-balance text-[32px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[48px]";


/** Иллюстрации — собственные сгенерированные изображения (public/landing, AVIF + WebP, прозрачный фон у двигателя; материал — Inconel 718 после SLM).
 *  Двигатель — главный кадр первого экрана: загружается сразу и с высоким приоритетом, остальное — лениво. */
function EngineArt() {
  return (
    <picture>
      {/* Телефон и планшет: кадр головки, форсунок, камеры и горла — так разрез читается на узком экране */}
      <source media="(max-width: 1023.98px)" type="image/avif" srcSet="/landing/engine-crop-480.avif 480w, /landing/engine-crop-727.avif 727w" sizes="(min-width: 640px) 400px, 320px" width={727} height={943} />
      <source media="(max-width: 1023.98px)" type="image/webp" srcSet="/landing/engine-crop-480.webp 480w, /landing/engine-crop-727.webp 727w" sizes="(min-width: 640px) 400px, 320px" width={727} height={943} />
      <source type="image/avif" srcSet="/landing/engine-360.avif 360w, /landing/engine-700.avif 700w" sizes="320px" />
      <img src="/landing/engine-700.webp" srcSet="/landing/engine-360.webp 360w, /landing/engine-700.webp 700w" sizes="320px"
        width={700} height={1465} alt={t("Иллюстрация: ЖРД из Inconel 718 после SLM в четвертном разрезе — каналы охлаждения и форсунки")} loading="eager" fetchPriority="high" decoding="async"
        className="relative mx-auto block h-auto w-[min(82vw,320px)] sm:w-[400px] lg:h-[min(72vh,660px)] lg:w-auto" />
    </picture>
  );
}

/** Первый экран: «Опишите деталь» → НОВЫЙ объект в Лаборатории с этим текстом в поле ввода (09.12, Игорь).
 *  Вошедший: /lab с state.newProject — Лаборатория создаёт объект, как «Новый объект», и подставляет текст (не отправляет).
 *  Гость: окно регистрации, после входа то же самое через отложенное действие lab_new (T180). Пустой ввод — тоже новый объект.
 *  Поле компактное, как строка запроса ИИ-сервисов (09.12): одна строка, растёт по тексту до ~7 строк, кнопка внутри справа.
 *  Высоту задаёт невидимая копия текста в той же ячейке сетки (только CSS — без inline-стилей и замеров). Пока поле пустое,
 *  копия и есть видимая подсказка. Пороги — по ширине самой формы (container query), а не окна:
 *  от 656 px полная подсказка, уже — короткая (иначе рядом с кнопкой три строки, ревью #221: 1280 и 640) (у textarea свой placeholder прозрачный — для чтения с экрана). */
function PromptForm() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  // Прокрутка внутри поля — только когда копия упёрлась в предел ~7 строк (иначе полоса прокрутки в пустом поле, 09.12)
  const copyRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(false);
  // Подсказка всегда держит высоту: с первым символом поле и кнопка не сжимаются (22.12)
  const hintRef = useRef<HTMLDivElement>(null);
  // Кнопка во всю высоту поля, пока текст не выше подсказки (две строки, на телефоне три) (22.12, Игорь); текст длиннее — кнопка у нижнего края, высотой в две строки.
  // Две строки — 2 × 24 px + поля 20 px = 68 px; до замера (пререндер) — во всю высоту
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const copy = copyRef.current;
    if (!copy) return;
    const check = () => { setScroll(copy.scrollHeight > copy.clientHeight + 1); setTall(copy.offsetHeight > Math.max(70, hintRef.current?.offsetHeight ?? 0)); };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(copy);
    return () => observer.disconnect();
  }, [text]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // В Лаборатории поле ввода однострочное — переносы строк становятся пробелами, слова не слипаются
    const prompt = text.replace(/\s*\n\s*/g, " ").trim();
    if (token) {
      navigate("/lab", { state: { newProject: true, prefill: prompt } });
      return;
    }
    saveIntent("lab_new", prompt, "/lab");
    authStore.openDialog("register");
  };
  const label = token ? t("Перейти в Лабораторию") : t("Попробовать бесплатно");
  const hint = t("Выбери тягу и топливо ЖРД, получи расчёт цифрового двойника");
  return (
    <form onSubmit={submit} data-testid="landing-prompt-form" data-tall={tall ? "" : undefined} className="@container group/prompt mt-7 flex items-stretch gap-2 data-tall:items-end rounded-[26px] bg-card p-1.5 pl-4 shadow-[0_8px_28px_rgb(10_116_214/0.09)] ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-accent sm:mt-8">
      <label htmlFor="landing-prompt" className="sr-only">{hint}</label>
      <div className="lp-grow grid min-w-0 flex-1 self-center">
        <div ref={hintRef} aria-hidden="true" data-testid="landing-prompt-hint" className={`lp-grow-copy self-start text-balance text-subtle ${text ? "invisible" : ""}`}>{hint}</div>
        <div ref={copyRef} aria-hidden="true" className="lp-grow-copy invisible self-start">{`${text} `}</div>
        <textarea id="landing-prompt" data-testid="landing-prompt" value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={3000}
          placeholder={hint} data-scroll={scroll ? "" : undefined}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }}
          className="lp-grow-field thin-scroll resize-none bg-transparent text-ink placeholder:text-transparent focus:outline-none" />
      </div>
      {/* Ссылки «Как это работает» в поле ввода нет (08.12, Игорь): блок «Как это работает» — ниже на странице.
          Форма уже 464 px (телефон, колонка рядом с двигателем на 1024–1150) — кнопка-стрелка 56 px, подпись остаётся для чтения с экрана и в title */}
      <button type="submit" data-testid="landing-start" title={label}
        className={`${primary} h-auto min-h-11 shrink-0 rounded-[20px]! group-data-tall/prompt:h-17 @max-[29rem]:w-14 @max-[29rem]:px-0`}>
        <span className="@max-[29rem]:sr-only">{label}</span><ArrowRight className="h-4 w-4 @max-[29rem]:h-5 @max-[29rem]:w-5" strokeWidth={1.8} aria-hidden="true" />
      </button>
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
        <SelectBox data-testid="vendor-technology" value={technology} onChange={(e) => setTechnology(e.target.value)} wrapperClassName="mt-1">
          {TECHNOLOGIES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
        </SelectBox>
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
        {/* Синяя, как «Попробовать бесплатно» (08.12, Игорь) */}
        <button type="submit" data-testid="landing-join" className={primary}>
          {t("Стать фабрикантом")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>
    </form>
  );
}

const STEPS = ["Опишите идеи детали", "Уточните параметры системы", "Получите цифровой образ", "Изготовьте физический образец"];

const MODULES: { path: string; title: string; text: string }[] = [
  { path: "/lab", title: "Лаборатория", text: "генерация и расчёт технического решения" },
  { path: "/knowledge", title: "Ядро знаний", text: "инженерный справочник законов техники и база стандартов" },
  { path: "/modelplace", title: "Моделплейс", text: "каталог готовых моделей" },
  { path: "/factory", title: "Фабрика", text: "изготовление и доставка деталей" },
];

const AUDIENCE = ["Инженеры-конструкторы предприятий", "Аддитивные бюро", "Аэрокосмические стартапы", "Студенты и школьники технического профиля", "Разработчики ИИ-агентов"];

// link: фраза ответа становится ссылкой (ищется в переводе ответа; если не нашлась — ссылка ставится после ответа).
// «Оставьте заявку» ведёт на /factory — там заявку оставляет заказчик; форма производителя на лендинге — другое.
const FAQ: { q: string; a: string; link?: { to: string; text: string; testId: string } }[] = [
  { q: "Нужен ли CAD, чтобы начать?", a: "Нет. Достаточно описать задачу словами; модель можно скачать и доработать в своём CAD." },
  { q: "В каких форматах модель?", a: "STL и STEP." },
  { q: "Можно ли заказать изготовление?", a: "Оставьте заявку, и мы свяжемся, когда Фабрика начнёт принимать заказы.",
    link: { to: "/factory", text: "Оставьте заявку", testId: "landing-faq-factory" } },
  { q: "Откуда берутся инженерные данные?", a: "Из ядра знаний ЗАПУСК: стандарты, справочники, научно-технические источники." },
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
// Надзаголовок первого экрана — вдвое крупнее обычного eyebrow (11/12 px → 22/24 px), по просьбе Игоря 08.12.
// В «ИИ-агентов» дефис при выводе заменяется неразрывным (U+2011, ключи словаря прежние), text-balance выравнивает строки
const eyebrowHero = "mb-5 text-balance font-mono text-[22px] font-medium uppercase leading-tight tracking-[0.04em] text-accent-text sm:text-[24px] sm:tracking-[0.08em]";
/** «ИИ-агент» не рвётся по дефису: «ИИ-» / «агентов» на разных строках читается плохо */
const nbHyphen = (s: string) => s.replace(/ИИ-/g, "ИИ\u2011");
const lead = "mt-4 max-w-[40rem] text-pretty text-[17px] leading-relaxed text-ink-2 sm:text-[19px]";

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
  return (
    <Layout>
      <JsonLd id="organization" data={organizationLd()} />
      <JsonLd id="software" data={softwareLd()} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-16 sm:px-8">
        <div data-testid="landing-page" className={`mx-auto max-w-6xl ${PAGE_HERO_TOP}`}>
          {/* 1. Первый экран: предложение, «Опишите деталь» и двигатель */}
          {/* Верх текста — на той же высоте, что h1 на других страницах (PAGE_HERO_TOP, без своего pt и min-h); двигатель с lg ниже на 40 px — под кнопками прозрачной шапки (с 1820 px колонка до кнопок не доходит) */}
          {/* С lg первый экран — по центру видимой области (отступ сверху 30 px, столько же снизу): на высоком экране не прижат к верху
              (замечание дизайнера 22.12). Не помещается — растёт и начинается сверху, как раньше. На телефоне без изменений */}
          <section data-testid="landing-hero" className="grid items-start gap-6 lg:min-h-[calc(var(--app-h,100dvh)-60px)] lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:content-center lg:gap-10">
            <div className="min-w-0">
              <p data-testid="landing-eyebrow" className={eyebrowHero}>{nbHyphen(t("Генеративно-вычислительная платформа для инженеров и ИИ-агентов"))}</p>
              {/* 22.12 (дизайнер): h1 меньше — 36/52/60 px вместо 38/56/68, всё ещё крупнее h2 разделов (32/48) */}
              <h1 className="text-balance text-[36px] font-medium leading-[1.04] tracking-[-0.025em] text-ink sm:text-[52px] xl:text-[60px]">
                {t("Опишите свою идею — получите инженерное решение")}
              </h1>
              <p className={lead}>{t("Лаборатория ЗАПУСК превращает задачу, сформулированную словами, в геометрию, параметры и расчёт.")}</p>
              <PromptForm />
            </div>
            <div data-testid="landing-hero-art" className="lp-glow relative py-2 lg:mt-10 lg:py-0 min-[1820px]:mt-0">
              <EngineArt />
            </div>
          </section>

          {/* 2. Как это работает: четыре шага крупным словом */}
          <Section id="how" title={t("Как это работает")} testId="landing-how"
            text={t("Платформа предлагает геометрию и параметры, вы правите и уточняете.")}>
            <ol className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s} className="min-w-0">
                  {/* С lg — линия со стрелкой к следующему шагу (22.12, дизайнер); на телефоне сетка 2×2, стрелок нет */}
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs tabular-nums text-muted">0{i + 1}</span>
                    {i < STEPS.length - 1 && (
                      <span aria-hidden="true" data-testid="landing-how-arrow" className="hidden min-w-0 flex-1 items-center text-subtle lg:-mr-3 lg:flex">
                        <span className="h-px flex-1 bg-line-strong" />
                        <ArrowRight className="-ml-2 h-4 w-4 shrink-0" strokeWidth={1.6} />
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-balance text-[20px] font-medium leading-[1.15] tracking-[-0.015em] text-ink sm:text-[26px] xl:text-[28px]">{t(s)}</p>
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
              <h2 id="benefits-title" className={`${h2} text-white`}>{t("Инженерная основа — большая вычислительная модель")}</h2>
              <p className="mt-4 text-pretty text-[17px] leading-relaxed text-white/80 sm:text-[19px]">{t("Решения опираются на ядро знаний: законы физики и математики, технические стандарты, марки материалов, расчётные методики.")}</p>
              <Link to="/knowledge" className="mt-8 inline-flex items-center gap-1.5 text-[15px] font-medium text-white underline-offset-4 hover:underline">
                {t("Ядро знаний")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </Link>
            </div>
          </section>

          {/* 4. Из чего состоит платформа: строки с крупным названием, без карточек */}
          <Section id="modules" title={t("Модули платформы")} testId="landing-modules">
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

          {/* 5. Пользователи платформы — одной строкой крупным текстом */}
          <Section id="audience" title={t("Пользователи платформы")} testId="landing-audience">
            <ul className="mt-8 flex flex-wrap gap-x-3 gap-y-2 text-[22px] font-medium leading-snug tracking-[-0.015em] text-ink-2 sm:text-[30px]">
              {AUDIENCE.map((a, i) => (
                <li key={a} className="min-w-0">{t(a)}{i < AUDIENCE.length - 1 && <span aria-hidden="true" className="ml-3 text-subtle">/</span>}</li>
              ))}
            </ul>
          </Section>

          {/* 6. Производителям */}
          <section id="vendors" aria-labelledby="landing-vendors-title" data-testid="landing-vendors"
            className="mt-28 grid scroll-mt-20 gap-10 border-t border-line pt-12 sm:mt-40 sm:pt-16 lg:grid-cols-2 lg:gap-16">
            <div className="min-w-0">
              <p className={eyebrow}>
                {t("Производителям")}
              </p>
              <h2 id="landing-vendors-title" className={h2}>{t("Новые заказы без затрат на поиск клиентов")}</h2>
              <p className={lead}>{nbHyphen(t("Подключите ваше технологическое производство и получите своего промышленного ИИ-агента"))}</p>
            </div>
            <VendorForm />
          </section>

          {/* 7. Частые вопросы */}
          <Section id="faq" title={t("Частые вопросы")} testId="landing-faq">
            {/* Раскрывающийся список (22.12, дизайнер): <details> — с клавиатуры (Tab, Enter/пробел) без скриптов, ответы остаются
                в HTML пререндера для поиска */}
            <div className="mt-8 max-w-4xl divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} data-testid="landing-faq-item" className="group min-w-0">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[18px] font-medium tracking-tight text-ink transition-colors hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">{t(f.q)}</span>
                    <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-subtle transition-transform group-open:rotate-180" strokeWidth={1.6} />
                  </summary>
                  <div data-testid="landing-faq-answer" className="pb-5 pr-9 text-[16px] leading-relaxed text-ink-2"><FaqAnswer {...f} /></div>
                </details>
              ))}
            </div>
          </Section>

          {/* 8. Футер: ссылки из нижнего угла сайдбара и © АО «ЗАПУСК» */}
          <SiteFooter />
        </div>
      </main>
    </Layout>
  );
}
