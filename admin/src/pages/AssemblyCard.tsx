import { Suspense } from "react";
import { Link, useParams } from "react-router-dom";
import { lazyChunk } from "../../../src/utils/lazyChunk";
import { useApi } from "../useApi";
import type { AssemblyDetail } from "../types";
import { fmtDateTime, fmtNum, shortId } from "../format";
import BackLink from "../components/BackLink";
import { Badge, Card, Empty, ErrorBox, KV, PageHeader, Spinner, Table, td } from "../components/ui";

const StlPreview = lazyChunk(() => import("../components/StlPreview"));

const MISSING: Record<string, string> = {
  deleted: "Объект удалён",
  removed: "Исключён из проекта",
};

/** Карточка сборки: общий 3D-вид и состав. Только просмотр: менять и скачивать сборку из админки нельзя. */
export default function AssemblyCard() {
  const { id = "" } = useParams();
  const base = `/admin/assemblies/${encodeURIComponent(id)}`;
  const { data: a, error, loading, reload } = useApi<AssemblyDetail>(base);
  const back = <BackLink to="/objects?tab=assemblies" label="К сборкам" />;
  if (!a) {
    return (
      <>
        <PageHeader title="Сборка" back={back} />
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : null}
      </>
    );
  }
  return (
    <>
      <PageHeader title={a.title} subtitle={<span className="font-mono text-xs">{a.id}</span>} back={back} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="3D-вид">
          {a.parts_count > a.missing_count ? (
            <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
              <StlPreview path={`${base}/preview-mesh`} label={`3D-вид сборки «${a.title}»`} />
            </Suspense>
          ) : (
            <Empty>В сборке нет доступных деталей</Empty>
          )}
        </Card>
        <Card title="Сведения">
          <KV
            items={[
              ["Проект", a.project_title],
              ["Автор", a.author_email ?? "Аккаунт удалён"],
              ["Создана", fmtDateTime(a.created_at)],
              ["Обновлена", fmtDateTime(a.updated_at)],
              ["Описание", a.description || "—"],
            ]}
          />
        </Card>
      </div>
      <Card title={`Состав: ${fmtNum(a.parts_count)}`} bodyClassName="" className="mt-4">
        {a.parts.length === 0 ? (
          <Empty>Деталей нет</Empty>
        ) : (
          <Table head={["Объект", "Версия", "Количество", "Состояние"]} minWidth={560}>
            {a.parts.map((p) => (
              <tr key={p.part_id}>
                <td className={td}>
                  {p.object_id && p.missing_reason !== "deleted" ? (
                    <Link to={`/objects/${p.object_id}`} className="font-medium text-ink hover:text-accent-text">{p.title || `Объект ${shortId(p.object_id)}`}</Link>
                  ) : (
                    <span className="text-muted">Недоступный объект</span>
                  )}
                </td>
                <td className={`${td} tabular whitespace-nowrap`}>{p.version ? `v${p.version}` : "Последняя"}</td>
                <td className={`${td} tabular`}>{fmtNum(p.quantity)}</td>
                <td className={td}>
                  {p.status === "ok" ? <Badge tone="success">Доступен</Badge> : <Badge tone="warning">{MISSING[p.missing_reason ?? ""] ?? "Недоступен"}</Badge>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
