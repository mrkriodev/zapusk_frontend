// Ссылки серии вариантов в ответах чата и подписи экрана серии, без браузера: npx jiti e2e/design_series_check.mts
import { seriesLinks as links } from "../src/designSeries/seriesLinks.ts";
import { seriesActions } from "../src/designSeries/seriesActions.ts";

// как в ленте: текст из основного чанка, действия — из чанка кнопок
const seriesLinks = (text: string) => { const r = links(text); return { text: r.text, actions: seriesActions(r.links) }; };
import { candidateName, rejectReason, templateNote } from "../src/designSeries/seriesText.ts";

const eq = (got: unknown, want: unknown, what: string) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) throw new Error(`${what}: ${g} != ${w}`);
};

const C = "11111111-2222-4333-8444-555555555555";
const S = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const URL = `/v1/conversations/${C}/cad/3/design-series/${S}`;

// 1. Итог серии (design_series.summary_text): «Сравнить» и «Подробности» — отдельными строками
{
  const text = `Варианты для версии 3\n1. Плавная — готов\n2. Гранёная — отклонён\n[Сравнить](${URL}/comparison)\nДля выбора напишите «Сохрани вариант 1».\n[Подробности](${URL})`;
  const r = seriesLinks(text);
  eq(r.text, "Варианты для версии 3\n1. Плавная — готов\n2. Гранёная — отклонён\nДля выбора напишите «Сохрани вариант 1».", "итог: текст");
  eq(r.actions, [
    { kind: "comparison", conversationId: C, version: 3, seriesId: S },
    { kind: "series", conversationId: C, version: 3, seriesId: S },
  ], "итог: действия");
  if (r.text.includes("/v1/") || r.text.includes("](")) throw new Error("итог: осталась разметка");
}

// 2. Ссылка в конце строки (worker / engine_design): «… строятся. [Серия](…)»
{
  const r = seriesLinks(`Готово.\nВарианты формы строятся. [Серия](${URL})`);
  eq(r.text, "Готово.\nВарианты формы строятся.", "в строке: текст");
  eq(r.actions.map((a) => a.kind), ["series"], "в строке: действие");
}

// 3. «Серия» и «Подробности» одной серии — одна кнопка
eq(seriesLinks(`[Серия](${URL}) и ещё [Подробности](${URL}/)`).actions.length, 1, "без повторов");

// 4. Другие /v1/-ссылки — подпись без адреса; обычные ссылки и текст без ссылок — как есть
eq(seriesLinks("См. [файл](/v1/conversations/x/files/7) выше.").text, "См. файл выше.", "чужая /v1/");
eq(seriesLinks(`[Сравнить](/v1/conversations/${C}/cad/3/design-series/not-a-uuid/comparison)`), { text: "Сравнить", actions: [] }, "неверный id");
eq(seriesLinks(`[Серия](/v1/conversations/x/cad/3/design-series/${S})`), { text: "Серия", actions: [] }, "неверный id диалога");
eq(seriesLinks("Без ссылок.\n\nВторой абзац."), { text: "Без ссылок.\n\nВторой абзац.", actions: [] }, "без ссылок");
eq(seriesLinks("[сайт](https://zapusk.io)").text, "[сайт](https://zapusk.io)", "внешняя ссылка не трогается");

// 5. Пометка «по шаблону» — только если шаблон подставлен вместо ответа модели
const base = { id: "c1", number: 1, status: "ready", files: {} };
eq(templateNote({ ...base, strategy: "template", fallback: "ModelBusyTimeout", fallback_reason: "model_busy" }),
  { note: "Собран по шаблону: модель не ответила", reason: "Модель была занята" }, "шаблон: занята");
eq(templateNote({ ...base, strategy: "template", fallback: "HTTPStatusError" }),
  { note: "Собран по шаблону: модель не ответила", reason: null }, "шаблон: старая запись без причины");
eq(templateNote({ ...base, strategy: "template" }), null, "шаблон без fallback: модель выключена");
eq(templateNote({ ...base, strategy: "template", fallback: "base_components" }), null, "старое base_components");
eq(templateNote({ ...base, strategy: "generated_plan", model: "m" } as never), null, "ответ модели");
eq(templateNote({ ...base, strategy: "bank_family", fallback: "ValueError" }), null, "банк");

// 6. Причина отказа — текстом сайта: reason точнее error; неизвестный код — общая фраза
const rej = { ...base, status: "rejected" };
eq(rejectReason({ ...rej, attempts: [{ error: "geometry_rejected" }, { error: "geometry_rejected", reason: "collision" }] }), "Детали пересекаются", "reason");
eq(rejectReason({ ...rej, attempts: [{ error: "duplicate_geometry" }] }), "Совпадает с другим вариантом серии", "error");
eq(rejectReason({ ...rej, attempts: [{ error: "Traceback: boom" }] }), "Не прошёл обязательные проверки", "неизвестный код");
eq(rejectReason({ ...rej }), "Не прошёл обязательные проверки", "без попыток");

// 7. Название: семейство — подписью сайта, иначе подпись варианта
eq(candidateName({ ...base, family: "faceted" }), { key: "Гранёная" }, "семейство");
eq(candidateName({ ...base, family: "bell", label: "Колокол · D/E" }), { raw: "Колокол · D/E" }, "двигатель");
eq(candidateName({ ...base }), { key: "Вариант" }, "без названия");

console.log("design_series_check: ok");
