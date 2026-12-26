import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { t } from "../i18n/i18n";

/** Картинка API с заголовками входа: fetch → blob-адрес; при смене пути и закрытии адрес освобождается */
export default function AuthImage({ path, alt, className, testId }: { path: string; alt: string; className?: string; testId?: string }) {
  const [state, setState] = useState<{ path: string; url: string | null; failed: boolean }>({ path, url: null, failed: false });

  useEffect(() => {
    const ctrl = new AbortController();
    let url: string | null = null;
    setState({ path, url: null, failed: false });
    void (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}${path}`, { headers: await authHeaders(), signal: ctrl.signal });
        if (!res.ok) throw new Error(`http_${res.status}`);
        const blob = await res.blob();
        if (ctrl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setState({ path, url, failed: false });
      } catch {
        if (!ctrl.signal.aborted) setState({ path, url: null, failed: true });
      }
    })();
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  const current = state.path === path ? state : { url: null, failed: false };
  if (current.url) return <img src={current.url} alt={alt} data-testid={testId} data-blob className={className} />;
  return (
    <div data-testid={testId} data-image-state={current.failed ? "failed" : "loading"} role={current.failed ? "img" : undefined}
      aria-label={current.failed ? t("Картинка недоступна") : undefined} aria-busy={current.failed ? undefined : true}
      className={`${className ?? ""} flex items-center justify-center bg-panel-2 text-muted`}>
      {current.failed
        ? <ImageOff aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
        : <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />}
    </div>
  );
}
