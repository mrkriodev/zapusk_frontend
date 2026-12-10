// Английские тексты справочника: <раздел>/<slug>.md — те же адреса, что у русских страниц в ../content.
// Во frontmatter только тексты (title, description, h1, lab_prompt, lab_note, ask); order, reviewed, calculator, updated —
// из русского файла. Отдельный чанк: грузится только на en (src/spravochnik/translations.ts).
export default import.meta.glob("./*/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
