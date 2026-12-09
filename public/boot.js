// Выполняется до загрузки приложения (подключён обычным <script> в <head>, без inline-кода — работает при CSP script-src 'self').
// 0) Поисковые и превью-боты и автоматизированные браузеры: язык ru и светлая тема (src/utils/isBot.ts — та же проверка).
// 1) Тема — без вспышки. Явный выбор ("light"/"dark") главнее, иначе — как в системе (src/theme/theme.ts).
// 2) Язык и название платформы: ?lang= в адресе, затем явный выбор, иначе первый поддерживаемый из navigator.languages
//    (detectBrowserLang в src/i18n/i18n.ts); на en/zh — lang и заголовок ZAPUSK до старта React.
(function () {
  var bot = false;
  try {
    bot = !!navigator.webdriver || /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|storebot-google|yandex(bot|renderresourcesbot|images|mobilebot|metrika|direct|accessibilitybot|\.com\/bots)|bingbot|bingpreview|msnbot|applebot|duckduckbot|duckassistbot|baiduspider|sogou|360spider|petalbot|yeti\/|seznambot|mail\.ru_bot|facebookexternalhit|facebookcatalog|meta-externalagent|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|skypeuripreview|vkshare|pinterestbot|redditbot|embedly|quora link preview|ahrefsbot|semrushbot|mj12bot|dotbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|claudebot|bytespider|amazonbot|ccbot|crawler|spider|(^|[^u])bot\b|bot\//i.test(navigator.userAgent || "");
  } catch (e) { bot = false; }
  window.__zapuskBot = bot;

  var t = null;
  try { t = localStorage.getItem("zapusk.theme"); } catch (e) { /* localStorage недоступен */ }
  if (t !== "light" && t !== "dark") {
    try { t = !bot && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (e) { t = "light"; }
  }
  document.documentElement.dataset.theme = t;
  if (t === "dark") { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", "#121212"); }

  var ok = { ru: 1, en: 1, zh: 1 }, l = null;
  // ?lang= в адресе главнее (ссылки hreflang справочника; src/i18n/i18n.ts — readStored)
  try { l = (/[?&]lang=(ru|en|zh)(&|$)/.exec(location.search) || [])[1] || null; } catch (e) { l = null; }
  if (!l) { try { l = localStorage.getItem("zapusk.lang"); } catch (e) { /* localStorage недоступен */ } }
  if (!ok[l]) {
    l = "ru";
    // боты — всегда ru; люди — по браузеру
    var list = bot ? [] : (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
    for (var i = 0; i < list.length; i++) { var b = String(list[i] || "").toLowerCase().split(/[-_]/)[0]; if (ok[b]) { l = b; break; } }
  }
  document.documentElement.lang = l;
  if (l !== "ru") document.title = "ZAPUSK";
})();
