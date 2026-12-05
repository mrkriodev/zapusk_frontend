import { t } from '../../../../../i18n/i18n';
import { parseViolation, SEVERITY_LABELS, violationPart, violationTitle } from './violations';

/** Одно замечание: строка as_note() — разобранной, иначе текст как есть. */
export default function ViolationText({ text, className = '' }: { text: string; className?: string }) {
  const v = parseViolation(text);
  if (!v) return <span className={`whitespace-pre-wrap break-words ${className}`}>{text}</span>;
  const part = violationPart(v.address);
  const tone = v.severity === 'error' ? 'text-danger' : v.severity === 'warn' ? 'text-warning' : 'text-muted';
  return <span className={`break-words ${className}`} data-violation={v.code} data-severity={v.severity} title={v.code}>
    <strong className={`font-semibold ${tone}`}>{t(SEVERITY_LABELS[v.severity])}: {violationTitle(v.code)}</strong>
    {part && <span className="text-muted"> · {part}</span>}
    {v.message && <span className="whitespace-pre-wrap text-ink-2"> — {v.message}</span>}
  </span>;
}
