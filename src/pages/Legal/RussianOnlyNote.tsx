import { Languages } from "lucide-react";
import { getLang, t } from "../../i18n/i18n";

/** На en/zh поясняет, что юридические документы опубликованы только на русском */
export default function RussianOnlyNote({ className = "" }: { className?: string }) {
  if (getLang() === "ru") return null;
  return (
    <p className={`flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-ink-2 ${className}`}>
      <Languages className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
      {t("Документы доступны на русском языке.")}
    </p>
  );
}
