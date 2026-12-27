import { useState } from "react";
import { Bot, Hand, Lock, Power, Send, Trash2 } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { errorDetail } from "../../../api/repository/FactoryApi";
import { usePurgeFabAgentMutation, usePutFabAgentSettingsMutation, useStopFabAgentMutation } from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent } from "../../../types/apiTypes/FactoryAgentTypes";
import { Btn, Dialog, Notice, Panel, Pill, TextInput } from "../ui";
import { fmtDate } from "../util";
import { agentCan, agentErrorText } from "./agent";

/** Слово подтверждения удаления — сервер сравнивает его буквально (factory_agent.CONFIRM_WORD), не переводится */
export const CONFIRM_WORD = "УДАЛИТЬ";

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${checked ? "bg-accent" : "bg-line-strong"}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

export default function AgentSettings({ org, agent }: { org: Org; agent: Agent }) {
  const owner = agentCan(agent, org.my_role, "settings");
  const canToggle = owner && org.status === "approved" && agent.status !== "purging";
  const [save, { isLoading }] = usePutFabAgentSettingsMutation();
  // Любое изменение настроек сервер принимает только с паролем — спрашиваем его и при включении, и при выключении
  const [ask, setAsk] = useState<null | { enabled: boolean }>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => { setAsk(null); setError(null); setPassword(""); };

  // Остановка автоответа: владелец и менеджер, без пароля
  const canStop = agentCan(agent, org.my_role, "stop");
  // Останавливать есть что, только если автоответ доступен и включён; в режиме подсказки кнопка неактивна
  const autoOn = agent.auto_available === true && agent.mode === "auto";
  const stopAvailable = autoOn && (agent.available_actions ? agent.available_actions.includes("stop") : canStop && agent.enabled);
  const [stop, { isLoading: stopping }] = useStopFabAgentMutation();
  const [askStop, setAskStop] = useState(false);
  const [stopDone, setStopDone] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const doStop = async () => {
    setStopError(null);
    try {
      await stop({ org: org.id }).unwrap();
      setAskStop(false);
      setStopDone(true);
    } catch (e) {
      const d = errorDetail(e);
      setStopError(agentErrorText(d.code, d.message));
    }
  };

  // Удаление данных агента: только владелец, пароль и слово подтверждения
  const canPurge = agentCan(agent, org.my_role, "purge");
  const purgeAvailable = canPurge && (agent.available_actions ? agent.available_actions.includes("purge") : !["purging", "purged"].includes(agent.status));
  const [purge, { isLoading: purging }] = usePurgeFabAgentMutation();
  const [askPurge, setAskPurge] = useState(false);
  const [word, setWord] = useState("");
  const [purgePwd, setPurgePwd] = useState("");
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [purgeStarted, setPurgeStarted] = useState(false);
  const closePurge = () => { setAskPurge(false); setWord(""); setPurgePwd(""); setPurgeError(null); };
  const wordOk = word.trim() === CONFIRM_WORD;
  const doPurge = async () => {
    setPurgeError(null);
    try {
      await purge({ org: org.id, password: purgePwd, confirm: word.trim() }).unwrap();
      closePurge();
      setPurgeStarted(true);
    } catch (e) {
      const d = errorDetail(e);
      setPurgeError(agentErrorText(d.code, d.message));
      setPurgePwd("");
    }
  };
  const apply = async (enabled: boolean, pwd: string) => {
    setError(null);
    try {
      await save({ org: org.id, enabled, password: pwd }).unwrap();
      close();
    } catch (e) {
      const d = errorDetail(e);
      setError(agentErrorText(d.code, d.message));
    }
  };

  return (
    <div className="space-y-4">
      <Panel title={t("Агент")}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium text-ink"><Power className="h-4 w-4 shrink-0 text-muted" />{agent.enabled ? t("Агент включён") : t("Агент выключен")}</p>
            <p className="mt-1 text-sm text-ink-2">
              {agent.enabled
                ? t("Агент изучает источники и паспорт и обновляет ядро знаний.")
                : t("Пока агент выключен, источники можно загружать, но они не обрабатываются.")}
            </p>
            {!owner && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" />{t("Включает и выключает агента владелец организации.")}</p>}
          </div>
          <Switch
            checked={agent.enabled}
            disabled={!canToggle || isLoading}
            label={t("Агент включён")}
            onChange={() => setAsk({ enabled: !agent.enabled })}
          />
        </div>
        {error && !ask && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </Panel>

      <Panel title={t("Режим работы")}>
        <div className="space-y-2">
          <div className="flex items-start gap-3 rounded-2xl bg-accent-soft p-3 ring-1 ring-accent/40">
            <Bot className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">{t("Подсказка менеджеру")}<Pill tone="bg-card text-accent ring-1 ring-accent/30">{t("по умолчанию")}</Pill></p>
              <p className="mt-0.5 text-sm text-ink-2">{t("Агент оценивает запрос и готовит черновик предложения. Отправляет предложение менеджер.")}</p>
            </div>
          </div>
          <div aria-disabled="true" className="flex items-start gap-3 rounded-2xl bg-card p-3 opacity-70 ring-1 ring-line">
            <Send className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.7} />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">{t("Автоответ в пределах лимита")}<Pill tone="bg-panel-2 text-muted">{t("скоро")}</Pill></p>
              <p className="mt-0.5 text-sm text-ink-2">{t("Агент сам отправит предложение, если цена в пределах лимита, который задаст владелец. Появится после запуска заказов и нескольких недель работы в режиме подсказки.")}</p>
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">{t("Агент только предлагает цену и срок. Выбирает исполнителя клиент; отказаться от заказа или сменить реквизиты агент не может.")}</p>
      </Panel>


      <Panel title={t("Остановить автоответ")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm text-ink-2"><Hand className="h-4 w-4 shrink-0 text-muted" />{t("Сразу выключает автоответ: агент перестаёт отправлять предложения сам и только готовит подсказку менеджеру. Пароль не нужен.")}</p>
            <p className="mt-1 text-xs text-muted">{t("Ядро, источники и факты сохраняются. Остановить могут владелец и менеджер.")}</p>
            {!canStop && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" />{t("Остановить автоответ могут владелец и менеджер организации.")}</p>}
            {canStop && !stopAvailable && <p className="mt-2 text-xs text-muted">{t(!agent.enabled ? "Агент выключен — останавливать нечего." : "Автоответ не включён — агент работает в режиме подсказки.")}</p>}
          </div>
          {canStop && <Btn variant="secondary" disabled={!stopAvailable || stopping} onClick={() => { setStopError(null); setAskStop(true); }}>{t("Остановить")}</Btn>}
        </div>
        {stopDone && <div className="mt-3"><Notice tone="success">{t("Автоответ остановлен. Агент работает в режиме «Подсказка менеджеру».")}</Notice></div>}
        {stopError && !askStop && <p role="alert" className="mt-3 text-sm text-danger">{stopError}</p>}
      </Panel>

      <Panel title={t("Данные агента")}>
        {agent.status === "purging" || purgeStarted ? (
          <Notice tone="warning" title={t("Удаляем данные агента")}>{t("Удаление идёт в фоне и занимает до нескольких минут. Когда закончится, владельцу придёт уведомление.")}</Notice>
        ) : agent.status === "purged" ? (
          <Notice tone="info" title={t("Данные агента удалены {date}", { date: fmtDate(agent.purged_at) })}>{t("Паспорт возможностей и журнал действий сохранены. Чтобы собрать ядро заново, включите агента и загрузите источники.")}</Notice>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm text-ink-2"><Trash2 className="h-4 w-4 shrink-0 text-muted" />{t("Удалить все загруженные источники, факты и ядро знаний агента. Паспорт возможностей и данные компании останутся.")}</p>
              {!canPurge && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" />{t("Удалить данные агента может только владелец организации.")}</p>}
            </div>
            {canPurge && <Btn variant="danger" disabled={!purgeAvailable} onClick={() => setAskPurge(true)}>{t("Удалить данные агента")}</Btn>}
          </div>
        )}
      </Panel>

      {ask && (
        <Dialog
          title={ask.enabled ? t("Включить агента?") : t("Выключить агента?")}
          onClose={close}
          footer={
            <>
              <Btn variant="ghost" onClick={close}>{t("Отмена")}</Btn>
              <Btn variant={ask.enabled ? "primary" : "danger"} disabled={isLoading || !password} onClick={() => apply(ask.enabled, password)}>
                {ask.enabled ? t("Включить") : t("Выключить")}
              </Btn>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-ink-2">
              {ask.enabled
                ? t("Агент начнёт обрабатывать загруженные источники и паспорт возможностей.")
                : t("Агент перестанет обрабатывать источники. Загруженные файлы и факты сохранятся — включить агента можно в любой момент.")}
            </p>
            <TextInput label={t("Пароль от аккаунта")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={t("Изменение настроек агента подтверждается паролем.")} />
            {error && <Notice tone="danger">{error}</Notice>}
          </div>
        </Dialog>
      )}
      {askStop && (
        <Dialog
          title={t("Остановить автоответ?")}
          onClose={() => setAskStop(false)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setAskStop(false)}>{t("Отмена")}</Btn>
              <Btn variant="danger" disabled={stopping} onClick={doStop}>{t("Остановить")}</Btn>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-ink-2">{t("Агент сразу перестанет отправлять предложения сам и перейдёт в режим «Подсказка менеджеру». Ядро, источники и факты сохранятся, агент продолжит обрабатывать источники.")}</p>
            {stopError && <Notice tone="danger">{stopError}</Notice>}
          </div>
        </Dialog>
      )}

      {askPurge && (
        <Dialog
          wide
          title={t("Удалить данные агента?")}
          onClose={() => { if (!purging) closePurge(); }}
          footer={
            <>
              <Btn variant="ghost" disabled={purging} onClick={closePurge}>{t("Отмена")}</Btn>
              <Btn variant="danger" disabled={purging || !wordOk || !purgePwd} onClick={doPurge}>{t("Удалить навсегда")}</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Notice tone="danger">{t("Удаление сразу и без возможности восстановить. Отменить его нельзя.")}</Notice>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{t("Что удалится")}</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-2">
                  <li>{t("все загруженные источники: файлы, их текст и фрагменты в поиске ядра;")}</li>
                  <li>{t("все факты агента — подтверждённые, ожидающие подтверждения и ставки;")}</li>
                  <li>{t("текст «О производстве» и проверочные вопросы;")}</li>
                  <li>{t("тексты и итоги заданий обработки.")}</li>
                </ul>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{t("Что останется")}</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-2">
                  <li>{t("паспорт возможностей — раздел «Паспорт»;")}</li>
                  <li>{t("данные компании, документы организации и сотрудники — разделы «Компания» и «Сотрудники»;")}</li>
                  <li>{t("журнал действий агента — без текстов документов и значений ставок.")}</li>
                </ul>
              </div>
            </div>
            <p className="text-sm text-ink-2">{t("Агент выключится. Чтобы собрать ядро заново, включите его: факты из паспорта появятся сами, файлы нужно будет загрузить снова.")}</p>
            <TextInput
              label={t("Чтобы подтвердить, введите слово {word}", { word: CONFIRM_WORD })}
              value={word}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setWord(e.target.value)}
              error={word && !wordOk ? t("Введите {word} заглавными буквами", { word: CONFIRM_WORD }) : null}
            />
            <TextInput label={t("Пароль от аккаунта")} type="password" autoComplete="current-password" value={purgePwd} onChange={(e) => setPurgePwd(e.target.value)} />
            {purgeError && <Notice tone="danger">{purgeError}</Notice>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
