/**
 * Структурированные данные schema.org в теле страницы. scripts/prerender.mjs сохраняет такие скрипты в статическом HTML
 * (остальные вставленные в рантайме скрипты он убирает). «<» экранируем, чтобы строка не закрыла тег.
 */
export default function JsonLd({ data, id }: { data: unknown; id: string }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" data-ld={id} dangerouslySetInnerHTML={{ __html: json }} />;
}
