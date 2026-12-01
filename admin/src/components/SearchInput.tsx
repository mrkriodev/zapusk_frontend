import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { inputCls } from "./ui";

/** Поле поиска: значение отдаётся наружу с задержкой 350 мс. */
export default function SearchInput({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text), 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
      <input type="search" aria-label={placeholder} className={`${inputCls} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
      {text && (
        <button type="button" aria-label="Очистить" onClick={() => { setText(""); onChange(""); }} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-panel-2">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
