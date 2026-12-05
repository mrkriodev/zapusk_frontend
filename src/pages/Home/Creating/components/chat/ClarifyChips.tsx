import { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { t } from "../../../../../i18n/i18n";
import ParamLabel from "../../../../../glossary/ParamLabel";
import ClarifyOptions from "./ClarifyOptions";
import type { ClarifyParams } from "./MessageItem";

/** Чипы «Нужно уточнить» с вариантами (T128). Отдельный чанк вместе со списком вариантов. */
export default function ClarifyChips({ clarify }: { clarify: ClarifyParams }) {
    const [open, setOpen] = useState<string | null>(null);
    const [picked, setPicked] = useState<Record<string, string>>({});
    const anchors = useRef<Record<string, HTMLButtonElement | null>>({});
    // Ответ пришёл: снятые поля исчезнут из списка, оставшиеся снова доступны для выбора
    const [seenPending, setSeenPending] = useState(clarify.pending);
    if (seenPending !== clarify.pending) {
        setSeenPending(clarify.pending);
        if (!clarify.pending) setPicked({});
    }

    const item = clarify.items.find((entry) => entry.key === open);
    const close = () => setOpen(null);

    return (
        <div className="mt-3 rounded-2xl bg-panel px-4 py-3" data-testid="clarify-block">
            <p className="text-xs font-medium text-ink-2">{t("Нужно уточнить")}</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
                {clarify.items.map((entry) => {
                    const value = picked[entry.key];
                    const name = entry.title ?? t(entry.label);
                    const label = <ParamLabel label={name} suffix={entry.unit ? `, ${entry.unitTitle ?? t(entry.unit)}` : ""} glossaryKey={entry.key} product={clarify.product} unit={entry.unit} nameTap={false} />;
                    const expanded = open === entry.key;
                    return (
                        <li key={entry.key} data-clarify-chip={entry.key} className={`relative rounded-full text-[13px] ring-1 transition-colors ${value ? "bg-accent/10 text-ink ring-accent/50" : expanded ? "bg-card text-ink ring-accent" : "bg-card text-ink ring-line hover:ring-line-strong"}`}>
                            {/* Весь чип — кнопка списка; «i» глоссария лежит поверх и остаётся отдельной кнопкой */}
                            <button
                                ref={(node) => { anchors.current[entry.key] = node; }}
                                type="button"
                                disabled={Boolean(value)}
                                aria-haspopup="listbox"
                                aria-expanded={expanded}
                                aria-label={value ? t("{name}: выбрано «{value}»", { name, value }) : t("Выбрать значение: {name}", { name })}
                                                                onClick={() => setOpen(expanded ? null : entry.key)}
                                className="absolute inset-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default"
                            />
                            <span className="pointer-events-none relative flex items-center gap-1 px-3 py-1 [&_button]:pointer-events-auto">
                                {value && <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2.2} aria-hidden="true" />}
                                {label}
                                {value ? <span className="text-ink-2">: {value}</span> : <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded ? "rotate-180" : ""}`} strokeWidth={1.8} aria-hidden="true" />}
                            </span>
                            {expanded && item && (
                                                                    <ClarifyOptions
                                        item={item}
                                        onClose={close}
                                        onOther={(prefix) => { close(); clarify.onOther?.(prefix); }}
                                        onPick={(text, option) => {
                                            close();
                                            if (clarify.onPick?.(text)) setPicked((state) => ({ ...state, [entry.key]: option.label }));
                                            else anchors.current[entry.key]?.focus();
                                        }}
                                    />
                                                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
