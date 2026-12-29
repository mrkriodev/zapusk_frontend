// Страницы справочника для пререндера и sitemap: читаем frontmatter src/spravochnik/content/<раздел>/<slug>.md.
// Разбор frontmatter — тот же, что в src/spravochnik/frontmatter.ts; заголовок — как у <Seo> на странице.
// indexable (по умолчанию true, только в русском оригинале): false — статья закрыта noindex и не идёт в sitemap.
// reviewed — служебная отметка проверки, на странице не показывается, на индексацию не влияет.
// Главная справочника индексируется всегда; разделы — «noindex, follow», в sitemap не идут.
import { access, readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentDir = path.join(root, "src/spravochnik/content");
// Бренд в заголовках вкладок на ru — один на весь сайт: src/seo/pages.json
const BRAND = JSON.parse(await readFile(path.join(root, "src/seo/pages.json"), "utf8")).brand;
// Совпадает с src/spravochnik/sections.ts
const SECTIONS = { raschety: "Расчёты и калькуляторы", svoystva: "Свойства и параметры", formuly: "Законы и формулы", materialy: "Материалы" };

function frontmatter(raw) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  const data = {};
  if (!m) return data;
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const value = line.slice(i + 1).trim();
    data[line.slice(0, i).trim()] = value.startsWith('"') ? JSON.parse(value) : value;
  }
  return data;
}

export const hubTitle = `Инженерный справочник: расчёты, свойства, формулы, материалы | ${BRAND}`;
export const sectionTitle = (name) => `${name} — инженерный справочник | ${BRAND}`;

// Переводы статей: src/spravochnik/content-<lang>/<раздел>/<slug>.md (главная и разделы переведены всегда — словарь интерфейса)
const OTHER_LANGS = ["en", "zh"];
const exists = (file) => access(file).then(() => true, () => false);

/** [{ path, title, reviewed, updated, indexable, langs }] — главная, разделы и все страницы; langs — языки, кроме ru, с переводом */
export async function spravochnikPages() {
  const pages = [];
  for (const section of Object.keys(SECTIONS)) {
    const files = (await readdir(path.join(contentDir, section)).catch(() => [])).filter((f) => f.endsWith(".md")).sort();
    for (const f of files) {
      const data = frontmatter(await readFile(path.join(contentDir, section, f), "utf8"));
      const slug = f.replace(/\.md$/, "");
      const langs = [];
      for (const l of OTHER_LANGS) if (await exists(path.join(root, `src/spravochnik/content-${l}`, section, f))) langs.push(l);
      pages.push({ path: `/spravochnik/${section}/${slug}`, section, title: `${data.title} | ${BRAND}`, reviewed: data.reviewed === "true", updated: data.updated || "", indexable: data.indexable !== "false", langs });
    }
  }
  // lastmod главной и раздела — самая свежая дата updated их индексируемых статей
  const latest = (list) => list.filter((p) => p.indexable).map((p) => p.updated).sort().pop() || "";
  const hub = { path: "/spravochnik", title: hubTitle, reviewed: pages.some((p) => p.reviewed), updated: latest(pages), indexable: true, langs: OTHER_LANGS };
  // Разделы — служебные списки (хлебные крошки), в sitemap не идут: на главной справочника те же ссылки
  const sections = Object.entries(SECTIONS).map(([id, name]) => {
    const own = pages.filter((p) => p.section === id);
    return { path: `/spravochnik/${id}`, title: sectionTitle(name), reviewed: own.some((p) => p.reviewed), updated: latest(own), indexable: false, langs: OTHER_LANGS };
  });
  return [hub, ...sections, ...pages];
}
