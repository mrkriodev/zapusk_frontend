import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import { getThumbnail } from "./thumbnailStore";
import { useTheme } from "../theme/theme";
import { t } from "../i18n/i18n";

/** mesh — по облегчённой сетке (там, где версия неизвестна заранее и может быть из PicoGK, T175) */
type Props = { conversationId: string; version: number | null; title: string; mesh?: boolean };

/** Внешний вид модели на карточке объекта. Пока миниатюры нет — значок куба. */
export default function ModelThumbnail({ conversationId, version, title, mesh = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<{ key: string; url?: string; failed?: boolean } | null>(null);
  const theme = useTheme();
  const key = `${conversationId}:${version}:${theme}`;

  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: "200px" });
    io.observe(node);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || version == null) return;
    let alive = true;
    getThumbnail(conversationId, version, mesh)
      .then((url) => alive && setState({ key, url }))
      .catch(() => alive && setState({ key, failed: true }));
    return () => {
      alive = false;
    };
  }, [visible, conversationId, version, key, mesh]);

  const current = state?.key === key ? state : null;
  const loading = version != null && !current;

  return (
    <div ref={ref} className="relative flex h-full w-full items-center justify-center">
      {current?.url ? (
        <img src={current.url} alt={title} className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105" draggable={false} />
      ) : mesh && current?.failed ? (
        // Облегчённая сетка не пришла (5xx, обрыв сети): полный STL не качаем — заглушка
        <div role="img" aria-label={t("Превью недоступно")} className="flex flex-col items-center gap-2 text-subtle">
          <Box className="h-12 w-12" strokeWidth={1.2} />
          <span className="text-xs">{t("Превью недоступно")}</span>
        </div>
      ) : (
        <Box className={`h-16 w-16 text-subtle transition-transform group-hover:scale-110 ${loading ? "animate-pulse" : ""}`} strokeWidth={1.2} />
      )}
    </div>
  );
}
