// Выполняется до загрузки приложения (подключён обычным <script> в <head>, без inline-кода — работает при CSP script-src 'self').
// 1) Тема — без белой вспышки в тёмной теме.
// 2) Язык и название платформы: на en/zh — lang и заголовок Zapusk до старта React.
(function () {
  try {
    if (localStorage.getItem("zapusk.theme") === "dark") document.documentElement.dataset.theme = "dark";
  } catch (e) { /* localStorage недоступен */ }
  try {
    var l = localStorage.getItem("zapusk.lang");
    if (l === "en" || l === "zh") { document.documentElement.lang = l; document.title = "Zapusk"; }
  } catch (e) { /* localStorage недоступен */ }
})();
