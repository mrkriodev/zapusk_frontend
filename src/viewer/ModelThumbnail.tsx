import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import { getThumbnail } from "./thumbnailStore";
import { useTheme } from "../theme/theme";
import { t } from "../i18n/i18n";

/** mesh — по облегчённой сетке (там, где версия неизвестна заранее и может быть из PicoGK, T175) */
type Props = { conversationId: string; version: number | null; title: string; mesh?: boolean };

const RETRY_MS = [2000, 6000];

/** Внешний вид модели на карточке объекта. Пока миниатюра строится — пульсирующий куб, не построилась — «Превью недоступно». */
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Сбой бывает разовым (сеть, файл ещё пишется, потерян WebGL-контекст): две повторные попытки, потом заглушка
    const attempt = (n: number) => {
      getThumbnail(conversationId, version, mesh)
        .then((url) => alive && setState({ key, url }))
        .catch(() => {
          if (!alive) return;
          if (n < RETRY_MS.length) timer = setTimeout(() => attempt(n + 1), RETRY_MS[n]);
          else setState({ key, failed: true });
        });
    };
    attempt(0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [visible, conversationId, version, key, mesh]);

  const current = state?.key === key ? state : null;
  const loading = version != null && !current;

  return (
    <div ref={ref} data-thumb={current?.url ? "ready" : current?.failed ? "failed" : loading ? "loading" : "none"} className="relative flex h-full w-full items-center justify-center">
      {current?.url ? (
        <img src={current.url} alt={title} className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105" draggable={false} />
      ) : current?.failed ? (
        // Сетка не пришла или картинка не построилась и после повторов: заглушка с надписью, а не «пустой» куб.
        // У облегчённой сетки (5xx, обрыв сети) полный STL не качаем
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
