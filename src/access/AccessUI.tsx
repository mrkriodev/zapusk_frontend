import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Box, CheckCircle2, Factory, Lock, Sparkles, Store, X } from "lucide-react";
import { authStore, useAuth } from "../auth/authStore";
import { getLang, t } from "../i18n/i18n";
import type { Gate } from "./gate";
import type { DialogChatOut } from "../types/apiTypes/DialogTypes";
import { useAccess, type Access, type PlanFeature } from "./trial";

// T132. Ленивый чанк пробного режима и тарифа FREE: экран-ограничение, сообщение «История перенесена»,
// счётчик гостя и плашка тарифа в Лаборатории, кнопки-CTA вместо запуска и платных функций.

const PLAN_PATH = "/account/plan";
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-panel-2 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent";

const FEATURE_TEXT: Record<string, string> = {
  generation: "На тарифе FREE доступна одна генерация модели, и она уже использована. Новые генерации — на платном тарифе.",
  retry: "Повторная генерация модели доступна на платном тарифе.",
  revise: "Доработка модели — пересборка по рекомендациям и правка размеров — доступна на платном тарифе.",
  publish: "Публикация в Моделплейсе доступна на платном тарифе.",
  factory: "Заказ изготовления на Фабрике доступен на платном тарифе.",
  download: "Скачивание файлов модели доступно на тарифах Старт, PRO и Бюро.",
  studio_edit: "На тарифе FREE Студия открывается только для просмотра.",
};
const featureText = (feature?: string) => t(FEATURE_TEXT[feature ?? ""] ?? "Эта функция доступна на платном тарифе.");

const register = () => {
  authStore.showGate(null);
  authStore.openDialog("register");
};
const login = () => {
  authStore.showGate(null);
  authStore.openDialog("login");
};

function gateCopy(gate: Gate): { title: string; text: string } {
  if (gate.code === "guest_limit") {
    const limit = gate.limit ?? 3;
    return {
      title: t("Пробные диалоги закончились"),
      text: t("Вы использовали {used} из {limit} пробных диалогов. Зарегистрируйтесь — это бесплатно: история диалогов перенесётся в аккаунт, и станет доступна генерация модели.", { used: limit, limit }),
    };
  }
  if (gate.code === "auth_required") {
    return {
      title: t("Генерация — после регистрации"),
      text: t("В пробном режиме доступны только диалоги. Зарегистрируйтесь, чтобы сгенерировать модель: черновик и история диалога сохранятся."),
    };
  }
  if (gate.code === "plan_required") return { title: t("Доступно на платном тарифе"), text: featureText(gate.feature) };
  // token_limit_reached | generation_limit_reached (решение 04.12): текст сервера — на русском интерфейсе, иначе свой перевод
  const tokens = gate.code === "token_limit_reached";
  return {
    title: tokens ? t("Лимит токенов тарифа исчерпан") : t("Лимит генераций тарифа исчерпан"),
    text: (getLang() === "ru" && gate.message) || (tokens
      ? t("Диалог остановлен: токены на текущем тарифе закончились. Расширьте тариф, чтобы продолжить.")
      : t("Генерации на текущем тарифе закончились. Расширьте тариф, чтобы продолжить.")),
  };
}

const guestGate = (gate: Gate) => gate.code === "guest_limit" || gate.code === "auth_required";

/** Действия экрана-ограничения: регистрация и вход для гостя, тариф для FREE */
function GateActions({ gate, onClose }: { gate: Gate; onClose?: () => void }) {
  if (!guestGate(gate)) {
    return (
      <>
        <Link to={PLAN_PATH} onClick={() => authStore.showGate(null)} className={primary}>{gate.code === "plan_required" ? t("Выбрать тариф") : t("Тарифный план")}</Link>
        {onClose && <button type="button" onClick={onClose} className={secondary}>{t("Закрыть")}</button>}
      </>
    );
  }
  return (
    <>
      <button type="button" onClick={register} className={primary}>
        {gate.code === "auth_required" ? t("Зарегистрируйтесь, чтобы сгенерировать") : t("Зарегистрироваться")}
      </button>
      <button type="button" onClick={login} className={secondary}>{t("Войти")}</button>
    </>
  );
}

function GateDialog({ gate }: { gate: Gate }) {
  const ref = useRef<HTMLDivElement>(null);
  const copy = gateCopy(gate);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("a, button:not([data-close])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") authStore.showGate(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4" data-testid={`gate-${gate.code}`}>
      <div className="absolute inset-0 bg-black/40" onClick={() => authStore.showGate(null)} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="gate-title" aria-describedby="gate-text"
        className="relative w-full max-w-md rounded-t-2xl bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-ink shadow-[0_24px_64px_rgb(0_0_0/0.22)] ring-1 ring-line/70 sm:rounded-2xl sm:pb-6">
        <button type="button" data-close onClick={() => authStore.showGate(null)} aria-label={t("Закрыть")} className="absolute right-3 top-3 rounded-lg p-1.5 text-ink-2 hover:bg-panel-2">
          <X className="h-5 w-5" strokeWidth={1.7} />
        </button>
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent-text">
          {!guestGate(gate) ? <Lock className="h-5 w-5" strokeWidth={1.8} /> : <Sparkles className="h-5 w-5" strokeWidth={1.8} />}
        </span>
        <h2 id="gate-title" className="pr-8 text-xl font-medium tracking-tight">{copy.title}</h2>
        <p id="gate-text" className="mt-2 text-sm leading-relaxed text-ink-2">{copy.text}</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <GateActions gate={gate} onClose={() => authStore.showGate(null)} />
        </div>
      </div>
    </div>
  );
}

/** «История перенесена»: после входа или регистрации, если объекты гостя перешли в аккаунт */
function AuthNoticeToast({ notice }: { notice: string }) {
  useEffect(() => {
    const timer = window.setTimeout(() => authStore.dismissNotice(), 10000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div role="status" data-testid="auth-notice"
      className="fixed inset-x-3 bottom-3 z-[60] flex items-start gap-3 rounded-2xl bg-card px-4 py-3 text-sm text-ink shadow-[0_12px_40px_rgb(0_0_0/0.18)] ring-1 ring-line sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px]">
      <CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-success" strokeWidth={1.8} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("История перенесена")}</p>
        <p className="mt-0.5 text-ink-2">{notice}</p>
      </div>
      <button type="button" onClick={authStore.dismissNotice} aria-label={t("Закрыть")} className="-mr-1 rounded-lg p-1 text-ink-2 hover:bg-panel-2">
        <X className="h-4 w-4" strokeWidth={1.7} />
      </button>
    </div>
  );
}

/** Рисуется в Layout, пока есть открытое ограничение или сообщение после входа */
export function AccessHost() {
  const { notice, gate } = useAuth();
  return (
    <>
      {notice && <AuthNoticeToast notice={notice} />}
      {gate && <GateDialog gate={gate} />}
    </>
  );
}

type Usage = DialogChatOut["usage_warning"];

/** Строка над полем ввода Лаборатории: счётчик пробных диалогов гостя или плашка тарифа FREE */
export function LabAccessBar({ usage }: { usage?: Usage }) {
  const access = useAccess();
  const box = "mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl px-4 py-2.5 text-[13px] ring-1";
  const g = access.guest;
  if (g) {
    const limit = g.dialogs_limit ?? 0;
    const trial = { limit, left: g.can_create_dialog === false ? 0 : Math.max(0, limit - (g.dialogs_used ?? 0)) };
    const over = trial.left === 0;
    return (
      <div role="status" data-testid="trial-bar" className={`${box} ${over ? "bg-warning-soft text-warning ring-warning/30" : "bg-panel text-ink-2 ring-line/70"}`}>
        <span className="min-w-0 flex-1">
          <span className="font-medium text-ink">
            {over ? t("Пробные диалоги закончились") : t("Пробный режим: осталось {n} из {limit} диалогов", { n: trial.left, limit: trial.limit })}
          </span>
          {" · "}{t("Генерация модели — после регистрации")}
        </span>
        <button type="button" onClick={register} className="shrink-0 font-medium text-accent-text hover:underline">{t("Зарегистрироваться")}</button>
      </div>
    );
  }
  if (access.lock !== "plan") {
    // PRO: с 80 % лимита — ненавязчивое предупреждение со ссылкой на тариф
    const pct = Math.round(Number(typeof usage === "object" ? usage?.percent : usage) || 0);
    return pct > 0 && (
      <p role="status" data-testid="usage-warning" className="mb-2 px-1 text-xs text-ink-2">
        {t("Израсходовано {n} % лимита тарифа", { n: Math.min(pct, 100) })}
        {" · "}<Link to={PLAN_PATH} className="font-medium text-accent-text hover:underline">{t("Тарифный план")}</Link>
      </p>
    );
  }
  return (
    <div role="status" data-testid="plan-bar" className={`${box} bg-accent-soft text-ink-2 ring-accent/20`}>
      <span className="min-w-0 flex-1">
        <span className="font-medium text-ink">{access.free?.plan === "FREE" ? t("Тариф FREE: бесплатная генерация использована") : t("Лимит генераций тарифа исчерпан")}</span>
        {access.free?.enforce?.free && <>{" · "}{t("Студия — только просмотр, без скачивания. Доработка, повтор, публикация и Фабрика — на платном тарифе.")}</>}
      </span>
      <Link to={PLAN_PATH} className="shrink-0 font-medium text-accent-text hover:underline">{t("Выбрать тариф")}</Link>
    </div>
  );
}

const launchCls = "flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover focus-visible:outline-2 focus-visible:outline-accent";

/** Вместо кнопки запуска генерации: регистрация для гостя или тариф для FREE; wide — во всю ширину панели */
export function LockedLaunch({ kind, wide }: { kind: "guest" | "plan"; wide?: boolean }) {
  const className = `${launchCls} ${wide ? "w-full py-2.5" : "flex-1 py-2 sm:flex-none"}`;
  if (kind === "plan") {
    return (
      <Link to={PLAN_PATH} data-testid="launch-locked" className={className}>
        <Lock aria-hidden className="h-4 w-4" />{t("Доступно на платном тарифе")}
      </Link>
    );
  }
  return (
    <button type="button" data-testid="launch-locked" onClick={register} className={className}>
      <Lock aria-hidden className="h-4 w-4" />{t("Зарегистрируйтесь, чтобы сгенерировать")}
    </button>
  );
}

/** Платная функция на FREE: ссылка на тариф с подписью «Доступно на платном тарифе» */
export function PlanLink({ feature, name, className = `${launchCls} py-1.5 text-[13px]`, children }: { feature: string; name: string; className?: string; children?: ReactNode }) {
  const label = t("{name}: доступно на платном тарифе", { name: t(name) });
  return (
    <Link to={PLAN_PATH} data-plan-locked={feature} title={label} aria-label={label} className={className}>
      <Lock aria-hidden className={children ? "h-3.5 w-3.5 shrink-0 opacity-70" : "h-4 w-4 shrink-0"} strokeWidth={1.8} />
      {children ?? <span>{t("Доступно на платном тарифе")}</span>}
    </Link>
  );
}

/** Ограничение в ленте диалога вместо ошибки с «Повторить» */
export function GateNote({ gate }: { gate: Gate }) {
  const copy = gateCopy(gate);
  return (
    <li role="alert" data-testid={`gate-note-${gate.code}`} className="mb-4 rounded-2xl bg-panel px-4 py-3 text-sm text-ink-2 ring-1 ring-line/70">
      <p className="font-medium text-ink">{copy.title}</p>
      <p className="mt-1">{copy.text}</p>
      <div className="mt-3 flex flex-wrap gap-2"><GateActions gate={gate} /></div>
    </li>
  );
}

const pill = "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent";

/** Шапка чата на FREE: «Изготовить деталь» и «Опубликовать» — ссылки на тариф, если функция закрыта */
function ModelActionsLocked({ access, factoryHref }: { access: Access; factoryHref: string }) {
  const locked = `${pill} bg-panel-2 text-ink hover:bg-panel-3`;
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {access.blocked("factory") ? (
        <PlanLink feature="factory" name="Изготовить деталь" className={locked}>
          <Factory aria-hidden className="h-4 w-4" strokeWidth={1.7} /><span className="hidden md:inline">{t("Изготовить деталь")}</span>
        </PlanLink>
      ) : (
        <Link to={factoryHref} title={t("Изготовить деталь")} className={`${pill} bg-accent-strong text-white hover:bg-accent-strong-hover`}>
          <Factory className="h-4 w-4" strokeWidth={1.7} /><span className="hidden md:inline">{t("Изготовить деталь")}</span>
        </Link>
      )}
      {access.blocked("publish") ? (
        <PlanLink feature="publish" name="Опубликовать в Моделплейсе" className={locked}>
          <Store aria-hidden className="h-4 w-4" strokeWidth={1.7} /><span className="hidden xl:inline">{t("Опубликовать в Моделплейсе")}</span>
        </PlanLink>
      ) : (
        <Link to="/modelplace" title={t("Опубликовать в Моделплейсе")} className={locked}>
          <Store className="h-4 w-4" strokeWidth={1.7} /><span className="hidden xl:inline">{t("Опубликовать в Моделплейсе")}</span>
        </Link>
      )}
      <span role="button" aria-disabled="true" tabIndex={0} title={t("Открыть в студии — скоро")} aria-label={t("Открыть в студии — скоро")} className={`${pill} cursor-not-allowed bg-panel-2 text-muted opacity-60`}>
        <Box className="h-4 w-4" strokeWidth={1.7} />
        <span className="hidden xl:inline">{t("Открыть в студии")}</span>
        <span className="hidden rounded-full bg-panel-3 px-1.5 py-px text-[11px] font-medium xl:inline">{t("скоро")}</span>
      </span>
    </div>
  );
}

/** Подписи кнопок, которые на FREE заменяет ссылка на тариф */
const PLAN_NAME: Record<PlanFeature, string> = {
  revise: "Пересобрать по рекомендациям",
  publish: "Опубликовать в Моделплейсе",
  factory: "Изготовить деталь",
  download: "Скачать",
};

type SlotProps = { children?: ReactNode } & (
  | { ui: "host" }
  | { ui: "actions"; factoryHref: string }
  | { ui: "bar"; usage?: Usage }
  | { ui: "launch"; wide?: boolean }
  | { ui: "note"; gate: Gate }
  | { ui: "plan"; feature: PlanFeature }
);

/** Точка входа ленивого чанка для основного: один lazy() на все элементы; children — исходная кнопка без ограничения */
export default function AccessSlot(props: SlotProps) {
  const access = useAccess();
  switch (props.ui) {
    case "host": return <AccessHost />;
    case "bar": return <LabAccessBar usage={props.usage} />;
    case "actions": return access.blocked("factory") || access.blocked("publish") ? <ModelActionsLocked access={access} factoryHref={props.factoryHref} /> : props.children;
    case "launch": return access.lock ? <LockedLaunch kind={access.lock} wide={props.wide} /> : props.children;
    case "note": return <GateNote gate={props.gate} />;
    default: return access.blocked(props.feature) ? <PlanLink feature={props.feature} name={PLAN_NAME[props.feature]} /> : props.children;
  }
}
