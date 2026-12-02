import { useLocation } from "react-router-dom";
import { Card } from "../../components/ui";
import { InfraHeader, InfraTabs } from "./common";
import { TABS } from "./hooks";

const ABOUT: Record<string, string> = {
  queues: "Генерация, загрузка в ядро, ядро фабриканта и прочность: ждут, идут, сбои за 24 ч и возраст самого старого задания. Нажатие ведёт в «Очередь заданий» с фильтром.",
  data: "PostgreSQL: размер, соединения, медленные запросы. Qdrant: коллекции, точки, объём. Файлы и их рост за 7 дн. Бэкапы: pg_dump, снимок Qdrant, копия вне сервера, проверка восстановления.",
  security: "Неудачные входы в админку, заблокированные IP, служебные токены и их сроки, обновления безопасности ОС, сверка открытых портов с эталоном (80, 443, 22), всплески 4xx.",
  deploys: "Лента выкаток: репозиторий, коммит, миграции, кто выкатил.",
  incidents: "Журнал инцидентов: начало, конец, длительность. Открываются и закрываются автоматически по правилам оповещений.",
  "alert-rules": "Пороги из §4: сайты, CPU, память, диск, сервисы, пульс воркеров, очереди, 5xx, TLS, бэкап, входы в админку. Правит superadmin, каждая правка пишется в «Журнал».",
};

export default function InfraLater() {
  const { pathname } = useLocation();
  const key = pathname.replace(/^\/infra\/?/, "");
  const tab = TABS.find((t) => t.path === key);
  return (
    <>
      <InfraHeader updatedAt={null} loading={false} showRange={false} />
      <InfraTabs />
      <Card title={tab?.label ?? "Раздел"}>
        <p className="text-sm text-ink-2">{ABOUT[key]}</p>
        <p className="mt-2 text-sm text-muted">Вкладка появится во второй выкатке. Таблицы и API под неё уже заложены.</p>
      </Card>
    </>
  );
}
