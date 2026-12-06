import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Layout from "../../components/Layout";
import { t } from "../../i18n/i18n";
import { LEGAL_DOCS } from "../../constants/legal";
import RussianOnlyNote from "./RussianOnlyNote";
import DraftNote from "./DraftNote";

type State = { slug: string; status: "ok" | "error"; html: string };

/**
 * Текст документа выравнивается по ширине (index.css, .legal-doc). Помечаем то, что остаётся по левому краю:
 * заголовки — абзац целиком из <strong> («1. Предмет», «ПУБЛИЧНАЯ ОФЕРТА»), строки шапки («Редакция от …», «г. Москва …»)
 * и реквизиты — абзацы после заголовка «Реквизиты».
 * Шапка — первые HEAD_PARAGRAPHS абзацев до первого раздела «1. …»; строка шапки короче HEAD_MAX_CHARS.
 * Абзац основного текста, начинающийся с «г. », остаётся по ширине.
 * В исходных DOCX город и даты стоят в одной строке через табуляцию, pandoc превращает её в пробел —
 * в строке шапки «г. Москва Дата размещения … Дата вступления …» ставим перенос перед каждым «Дата».
 */
const HEAD_PARAGRAPHS = 5;
const HEAD_MAX_CHARS = 160;
const HEAD_LINE = /^\s*(г\.\s|Редакция от\s)/;
const CITY_LINE = /^\s*г\.\s/;
const DATE_BREAK = /\s+(?=Дата\s)/;

/** Перенос строки перед каждым «Дата …» в строке шапки (только в тексте самого абзаца, не во вложенных тегах) */
function breakCityLine(p: Element) {
  for (const node of Array.from(p.childNodes)) {
    if (node.nodeType !== 3 || !DATE_BREAK.test(node.textContent ?? "")) continue;
    const parts = (node.textContent ?? "").split(DATE_BREAK);
    const frag = p.ownerDocument.createDocumentFragment();
    parts.forEach((part, i) => {
      if (i > 0) frag.append(p.ownerDocument.createElement("br"));
      if (part) frag.append(part);
    });
    node.replaceWith(frag);
  }
}

function markLegalLayout(html: string): string {
  if (typeof DOMParser === "undefined") return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  let requisites = false;
  let head = true;
  let index = 0;
  for (const p of Array.from(doc.body.children)) {
    if (p.tagName !== "P") continue;
    const text = p.textContent ?? "";
    if (index++ >= HEAD_PARAGRAPHS || /^\s*\d+\.\s/.test(text)) head = false;
    const strong = p.children.length === 1 && p.firstElementChild?.tagName === "STRONG" ? p.firstElementChild : null;
    const heading = Boolean(strong && strong.textContent?.trim() === p.textContent?.trim());
    if (heading) {
      p.classList.add("legal-heading");
      requisites = /реквизит/i.test(text);
    } else if (requisites) p.classList.add("legal-requisites");
    else if (head && text.trim().length <= HEAD_MAX_CHARS && HEAD_LINE.test(text)) {
      p.classList.add("legal-requisites");
      if (CITY_LINE.test(text)) breakCityLine(p);
    }
  }
  return doc.body.innerHTML;
}

export default function LegalDoc() {
  const { doc: slug = "" } = useParams();
  const doc = LEGAL_DOCS.find((d) => d.slug === slug);
  const [loaded, setLoaded] = useState<State | null>(null);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    fetch(`/legal-docs/${doc.slug}.html`)
      .then(async (res) => {
        const html = await res.text();
        // Если файла нет, сервер отдаёт index.html приложения — это ошибка, а не документ
        if (!res.ok || /<!doctype html|<html[\s>]/i.test(html.slice(0, 500))) throw new Error("not found");
        if (!cancelled) setLoaded({ slug: doc.slug, status: "ok", html: markLegalLayout(html) });
      })
      .catch(() => { if (!cancelled) setLoaded({ slug: doc.slug, status: "error", html: "" }); });
    return () => { cancelled = true; };
  }, [doc]);

  const state = loaded && loaded.slug === slug ? loaded : null;
  // Якорь (/legal/offer#autorenewal): текст подгружается после рендера — прокручиваем, когда он на месте
  const { hash } = useLocation();
  useEffect(() => {
    if (state?.status !== "ok" || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "start" });
  }, [state, hash]);

  return (
    <Layout title={doc ? t(doc.title) : t("Документы")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
          <Link to="/legal" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.7} />
            {t("Все документы")}
          </Link>
          {/* Название документа уже стоит в шапке и первой строкой текста; <h1> нужен поисковикам и скринридерам (SEO этап 1) */}
          <h1 className="sr-only">{doc ? t(doc.title) : t("Документы")}</h1>
          {doc && !doc.final && <DraftNote className="mt-4" />}
          <RussianOnlyNote className="mt-4" />
          {!doc ? (
            <p className="mt-6 text-[15px] text-muted">{t("Такого документа нет.")}</p>
          ) : !state ? (
            <p className="mt-6 text-[15px] text-muted">{t("Загрузка…")}</p>
          ) : state.status === "error" ? (
            <p role="alert" className="mt-6 text-[15px] text-danger">{t("Не удалось загрузить документ. Попробуйте обновить страницу.")}</p>
          ) : (
            // HTML собран из DOCX нашим скриптом scripts/build-legal.sh и лежит в public/legal-docs — источник доверенный
            // Тексты документов только на русском (на en/zh — RussianOnlyNote), поэтому lang="ru": по нему работают переносы
            <article lang="ru" data-testid="legal-doc" className="legal-doc mt-6 rounded-2xl bg-card p-5 ring-1 ring-line/70 sm:p-8" dangerouslySetInnerHTML={{ __html: state.html }} />
          )}
        </div>
      </main>
    </Layout>
  );
}
