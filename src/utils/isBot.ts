/**
 * Поисковые и превью-боты, а также автоматизированные браузеры (navigator.webdriver).
 * Для них язык по умолчанию — ru и тема light: индексироваться должна русская версия (основной рынок),
 * определение по браузеру — только для людей. Та же проверка продублирована в public/boot.js (выполняется до загрузки приложения).
 */
export const BOT_UA =
  /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|storebot-google|yandex(bot|renderresourcesbot|images|mobilebot|metrika|direct|accessibilitybot|\.com\/bots)|bingbot|bingpreview|msnbot|applebot|duckduckbot|duckassistbot|baiduspider|sogou|360spider|petalbot|yeti\/|seznambot|mail\.ru_bot|facebookexternalhit|facebookcatalog|meta-externalagent|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|skypeuripreview|vkshare|pinterestbot|redditbot|embedly|quora link preview|ahrefsbot|semrushbot|mj12bot|dotbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|claudebot|bytespider|amazonbot|ccbot|crawler|spider|(^|[^u])bot\b|bot\//i;

export function isBot(nav: { userAgent?: string; webdriver?: boolean } | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  if (!nav) return false;
  if (nav.webdriver) return true;
  return BOT_UA.test(nav.userAgent ?? "");
}
