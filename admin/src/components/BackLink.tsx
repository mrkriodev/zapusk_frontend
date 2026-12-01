import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

/** «Назад к списку»: возвращаемся в историю (с фильтрами), иначе — на список. */
export default function BackLink({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(to))}
      className="-ml-1 mb-2 inline-flex items-center gap-1 rounded-full px-1 text-sm text-muted hover:text-ink"
    >
      <ArrowLeft className="h-4 w-4" /> {label}
    </button>
  );
}
