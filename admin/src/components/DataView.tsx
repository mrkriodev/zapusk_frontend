/** Показ произвольных данных (параметры, отчёт генерации): таблица ключ — значение, вложенное — JSON. */
function Value({ v }: { v: unknown }) {
  if (v === null || v === undefined || v === "") return <span className="text-subtle">—</span>;
  if (typeof v === "boolean") return <>{v ? "да" : "нет"}</>;
  if (typeof v === "number") return <span className="tabular">{v.toLocaleString("ru-RU", { maximumFractionDigits: 6 })}</span>;
  if (typeof v === "string") return <span className="whitespace-pre-wrap break-words">{v}</span>;
  if (Array.isArray(v) && v.every((x) => ["string", "number"].includes(typeof x)) && v.length <= 12) return <span className="tabular">{v.join(", ")}</span>;
  return <pre className="thin-scroll max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-panel p-2 font-mono text-[11.5px] leading-relaxed text-ink-2">{JSON.stringify(v, null, 2)}</pre>;
}

export default function DataView({ data, empty = "Нет данных" }: { data: unknown; empty?: string }) {
  if (data === null || data === undefined || (typeof data === "object" && !Array.isArray(data) && !Object.keys(data as object).length)) {
    return <p className="text-sm text-muted">{empty}</p>;
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    return (
      <div className="text-sm text-ink">
        <Value v={data} />
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full table-fixed text-sm">
        <tbody className="divide-y divide-line">
          {Object.entries(data as Record<string, unknown>).map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="w-[38%] break-words bg-panel px-3 py-2 text-left align-top font-mono text-xs font-normal text-ink-2">
                {k}
              </th>
              <td className="min-w-0 px-3 py-2 align-top text-ink">
                <Value v={v} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
