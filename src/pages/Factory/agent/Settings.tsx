import { useState } from "react";
import { Bot, Lock, Power, Send } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { errorDetail } from "../../../api/repository/FactoryApi";
import { usePutFabAgentSettingsMutation } from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent } from "../../../types/apiTypes/FactoryAgentTypes";
import { fmtDate } from "../util";
import { Btn, Dialog, Notice, Panel, Pill, TextInput } from "../ui";
import { agentCan, agentErrorText } from "./agent";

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
  const canToggle = agentCan(agent, org.my_role, "toggle") && org.status === "approved";
  const [save, { isLoading }] = usePutFabAgentSettingsMutation();
  const [ask, setAsk] = useState<null | { enabled: boolean; password: boolean }>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const apply = async (enabled: boolean, pwd?: string) => {
    setError(null);
    try {
      await save({ org: org.id, enabled, ...(pwd ? { password: pwd } : {}) }).unwrap();
      setAsk(null);
      setPassword("");
    } catch (e) {
      const code = errorDetail(e).code;
      if (code === "password_required" || code === "invalid_password") {
        setAsk({ enabled, password: true });
        if (code === "invalid_password") setError(agentErrorText(code));
      } else setError(agentErrorText(code));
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
                ? t("Агент изучает источники и паспорт и обновляет ядро знаний. Включён {date}.", { date: fmtDate(agent.enabled_at) })
                : t("Пока агент выключен, источники можно загружать, но они не обрабатываются.")}
            </p>
            {!agentCan(agent, org.my_role, "toggle") && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" />{t("Включает и выключает агента владелец организации.")}</p>}
          </div>
          <Switch
            checked={agent.enabled}
            disabled={!canToggle || isLoading}
            label={t("Агент включён")}
            onChange={() => (agent.enabled ? setAsk({ enabled: false, password: false }) : void apply(true))}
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

      {ask && (
        <Dialog
          title={ask.enabled ? t("Подтвердите действие") : t("Выключить агента?")}
          onClose={() => { setAsk(null); setError(null); setPassword(""); }}
          footer={
            <>
              <Btn variant="ghost" onClick={() => { setAsk(null); setError(null); setPassword(""); }}>{t("Отмена")}</Btn>
              <Btn variant={ask.enabled ? "primary" : "danger"} disabled={isLoading || (ask.password && !password)} onClick={() => apply(ask.enabled, ask.password ? password : undefined)}>
                {ask.enabled ? t("Включить") : t("Выключить")}
              </Btn>
            </>
          }
        >
          <div className="space-y-3">
            {!ask.enabled && <p className="text-sm text-ink-2">{t("Агент перестанет обрабатывать источники. Загруженные файлы и факты сохранятся — включить агента можно в любой момент.")}</p>}
            {ask.password && (
              <TextInput label={t("Пароль от аккаунта")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={t("Изменение настроек агента подтверждается паролем.")} />
            )}
            {error && <Notice tone="danger">{error}</Notice>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
