import { useCallback, useEffect, useState } from "react";
import { Bot, ChevronLeft, ChevronRight, X } from "lucide-react";
import { NavLink } from "react-router-dom";
import { apiBlob } from "../../api";
import { Badge } from "../../components/ui";
import { KIND, MEDIA_ROLE, STATUS, mediaPath, type UpdateKind, type UpdateMedia, type UpdateStatus } from "../../updates";

export function KindBadge({ kind }: { kind: UpdateKind }) {
  const [label, tone] = KIND[kind] ?? [kind, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function UpdateStatusBadge({ status }: { status: UpdateStatus }) {
  const [label, tone] = STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function AgentMark({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-start gap-1 rounded-lg bg-panel-2 px-2 py-0.5 text-xs text-ink-2">
      <Bot className="mt-0.5 h-3 w-3 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">Создано агентом · {name}</span>
    </span>
  );
}

/** Картинка только с Bearer: fetch → blob → object URL */
function useBlobUrl(path: string | null) {
  const [state, setState] = useState<{ path: string; url?: string; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!path) return;
    let url: string | null = null;
    let alive = true;
    apiBlob(path)
      .then(({ blob }) => {
        url = URL.createObjectURL(blob);
        if (alive) setState({ path, url });
      })
      .catch(() => alive && setState({ path, failed: true }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  const cur = state?.path === path ? state : null;
  return { url: cur?.url, failed: !!cur?.failed };
}

export function BlobImg({ path, alt, className = "" }: { path: string; alt: string; className?: string }) {
  const { url, failed } = useBlobUrl(path);
  if (url) return <img src={url} alt={alt} className={className} />;
  return <div className={`flex items-center justify-center bg-panel-2 text-xs text-muted ${className}`}>{failed ? "Картинка не загрузилась" : "Загрузка…"}</div>;
}

/** Полноэкранный просмотр: Esc, стрелки влево и вправо */
export function Lightbox({ updateId, items, index, onIndex, onClose }: { updateId: string; items: UpdateMedia[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const m = items[index];
  const go = useCallback((d: number) => onIndex((index + d + items.length) % items.length), [index, items.length, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);
  if (!m) return null;
  const btn = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20";
  return (
    <div role="dialog" aria-modal="true" aria-label="Просмотр картинки" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 sm:p-6" onClick={onClose}>
      <div className="flex items-center gap-2 text-sm text-white/80" onClick={(e) => e.stopPropagation()}>
        <span className="tabular">{index + 1} / {items.length}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs">{MEDIA_ROLE[m.role]}</span>
        <button type="button" aria-label="Закрыть" onClick={onClose} className={`${btn} ml-auto`}><X className="h-5 w-5" /></button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 py-3">
        {items.length > 1 && <button type="button" aria-label="Предыдущая" onClick={(e) => { e.stopPropagation(); go(-1); }} className={btn}><ChevronLeft className="h-5 w-5" /></button>}
        <div className="flex h-full min-w-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
          <BlobImg path={mediaPath(updateId, m)} alt={m.caption} className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
        {items.length > 1 && <button type="button" aria-label="Следующая" onClick={(e) => { e.stopPropagation(); go(1); }} className={btn}><ChevronRight className="h-5 w-5" /></button>}
      </div>
      {m.caption && <p className="mx-auto max-w-3xl text-center text-sm text-white/90 [overflow-wrap:anywhere]" onClick={(e) => e.stopPropagation()}>{m.caption}</p>}
    </div>
  );
}

function Thumb({ updateId, m, onOpen }: { updateId: string; m: UpdateMedia; onOpen: () => void }) {
  return (
    <figure className="min-w-0">
      <button type="button" onClick={onOpen} aria-label={`Открыть: ${m.caption || MEDIA_ROLE[m.role]}`} className="group relative block w-full overflow-hidden rounded-xl ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <BlobImg path={mediaPath(updateId, m, true)} alt={m.caption} className="aspect-[16/10] w-full bg-panel object-contain transition-transform group-hover:scale-[1.02]" />
        <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">{MEDIA_ROLE[m.role]}</span>
      </button>
      {m.caption && <figcaption className="mt-1.5 text-[13px] text-muted [overflow-wrap:anywhere]">{m.caption}</figcaption>}
    </figure>
  );
}

/** Пары «до» и «после» идут рядом (по порядку: «до», затем ближайшее «после»), остальные — сеткой */
function pairMedia(items: UpdateMedia[]) {
  const rest = [...items].sort((a, b) => a.sort - b.sort);
  const pairs: [UpdateMedia, UpdateMedia][] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].role !== "before") continue;
    const j = rest.findIndex((x, k) => k > i && x.role === "after");
    if (j < 0) continue;
    pairs.push([rest[i], rest[j]]);
    rest.splice(j, 1);
    rest.splice(i, 1);
    i--;
  }
  return { pairs, rest };
}

export function Gallery({ updateId, items, all }: { updateId: string; items: UpdateMedia[]; all: UpdateMedia[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const { pairs, rest } = pairMedia(items);
  const ordered = [...all].sort((a, b) => a.sort - b.sort);
  const show = (m: UpdateMedia) => setOpen(ordered.findIndex((x) => x.id === m.id));
  if (!items.length) return null;
  return (
    <div className="space-y-4" data-testid="update-gallery">
      {pairs.map(([b, a]) => (
        <div key={b.id} data-testid="before-after" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Thumb updateId={updateId} m={b} onOpen={() => show(b)} />
          <Thumb updateId={updateId} m={a} onOpen={() => show(a)} />
        </div>
      ))}
      {rest.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rest.map((m) => <Thumb key={m.id} updateId={updateId} m={m} onOpen={() => show(m)} />)}
        </div>
      )}
      {open !== null && open >= 0 && <Lightbox updateId={updateId} items={ordered} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Картинка, вставленная в текст ![подпись](media:id): по клику — полноэкранный просмотр */
export function InlineMedia({ updateId, all, id, caption }: { updateId: string; all: UpdateMedia[]; id: string; caption: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const ordered = [...all].sort((a, b) => a.sort - b.sort);
  const idx = ordered.findIndex((m) => m.id === id);
  if (idx < 0) return <div className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-xs text-muted">Картинка {caption ? `«${caption}» ` : ""}не найдена в записи</div>;
  const m = ordered[idx];
  return (
    <>
      <button type="button" onClick={() => setOpen(idx)} aria-label={`Открыть: ${caption || m.caption}`} className="block w-full overflow-hidden rounded-xl ring-1 ring-line">
        <BlobImg path={mediaPath(updateId, m)} alt={caption || m.caption} className="max-h-[480px] w-full bg-panel object-contain" />
      </button>
      {(caption || m.caption) && <figcaption className="mt-1.5 text-[13px] text-muted [overflow-wrap:anywhere]">{caption || m.caption}</figcaption>}
      {open !== null && <Lightbox updateId={updateId} items={ordered} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Вкладки раздела: лента обновлений и актуальное ТЗ (пилюли, как у «Кредитов») */
export function UpdatesTabs() {
  const tabs: [string, string, boolean][] = [
    ["/updates", "Лента", true],
    ["/updates/spec", "ТЗ", false],
  ];
  return (
    <nav aria-label="Обновления платформы" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1">
      {tabs.map(([to, label, end]) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
              isActive ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
