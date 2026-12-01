const dtf = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const df = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

const parse = (v: string | null | undefined) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const fmtDateTime = (v: string | null | undefined) => {
  const d = parse(v);
  return d ? dtf.format(d) : "—";
};
export const fmtDate = (v: string | null | undefined) => {
  const d = parse(v);
  return d ? df.format(d) : "—";
};
export const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("ru-RU"));

export function fmtDuration(s: number | null | undefined) {
  if (s === null || s === undefined || Number.isNaN(s)) return "—";
  if (s < 1) return `${Math.round(s * 1000)} мс`;
  if (s < 60) return `${s < 10 ? s.toFixed(1).replace(".", ",") : Math.round(s)} с`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} мин ${Math.round(s % 60)} с`;
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
}

export const shortId = (id: string | null | undefined) => (id ? (id.length > 10 ? `${id.slice(0, 8)}…` : id) : "—");
