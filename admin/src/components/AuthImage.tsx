import { useEffect, useState } from "react";
import { apiBlob } from "../api";

/** Картинка с админ-токеном: грузим blob и показываем через object URL. */
export default function AuthImage({ path, alt = "" }: { path: string; alt?: string }) {
  const [state, setState] = useState<{ path: string; url?: string; failed?: boolean } | null>(null);
  useEffect(() => {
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
  if (cur?.url) return <img src={cur.url} alt={alt} className="aspect-[4/3] w-full rounded-xl bg-panel object-contain ring-1 ring-line" />;
  return <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-panel text-xs text-muted">{cur?.failed ? "Картинка не загрузилась" : "Загрузка…"}</div>;
}
