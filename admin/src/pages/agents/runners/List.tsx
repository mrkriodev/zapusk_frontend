import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useApi } from "../../../useApi";
import { type RunnerOut } from "../../../runners";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner } from "../../../components/ui";
import { AgentsTabs } from "../common";
import { NoticeBar, RunButton, RunnerSummary, type Notice } from "./parts";

/** /agents/runners — исполнители агентов этапа 1: флаг, последний запуск, действия и ошибки за сутки */
export default function RunnersList() {
  const { data, error, loading, reload } = useApi<{ items: RunnerOut[] }>("/admin/agents/runners");
  const items = data?.items;
  const [notice, setNotice] = useState<Notice | null>(null);
  const done = (text: string, tone: Notice["tone"]) => { setNotice({ text, tone }); reload(); };
  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle="Запуски исполнителей: поддержка, аналитик ядра знаний, инженер Лаборатории. Флаги включаются на сервере"
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <AgentsTabs />
      <NoticeBar n={notice} />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!items && loading && <Spinner />}
      {items && items.length === 0 && <Card><Empty>Исполнителей нет</Empty></Card>}
      {items && items.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {items.map((r) => (
            <section key={r.agent_key} data-testid="runner-card" aria-label={r.name}>
              <Card title={r.name} actions={<RunButton r={r} onDone={done} />}>
                <RunnerSummary r={r} link />
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
