import type { DictPart } from ".";

// Студия: тариф и скачивание (ТЗ §8, T118)
const studioAccess: DictPart = {
  en: {
    // Студия в admin.zapusk.io
    "Открыть в Студии": "Open in Studio",
    "Модель не загружена": "Model not loaded",
    "STL · только просмотр": "STL · view only",
    "На тарифе FREE — только просмотр.": "FREE plan: view only.",
    "Скачивание — на MIN, PRO и MAX": "Downloads on MIN, PRO and MAX",
    "Скачивание недоступно на тарифе FREE": "Downloads are not available on the FREE plan",
    "Облегчённая сетка · версия модели v{version}": "Lightweight mesh · model version v{version}",
    "{format} · версия модели v{version}": "{format} · model version v{version}",
    "Скачать {format}": "Download {format}",
    "Формат модели": "Model format",
    "Загруженный STEP · облегчённая сетка · версия v{version}": "Uploaded STEP · lightweight mesh · version v{version}",
    "STEP · облегчённая сетка · версия модели v{version}": "STEP · lightweight mesh · model version v{version}",
    "Исходный STEP хранится как есть; показана сетка конвертера приёма": "The original STEP is stored as is; showing the intake converter mesh",
    "STEP показан по облегчённой сетке": "STEP is shown as a lightweight mesh",
    "Сетка для просмотра ещё строится": "The preview mesh is still being built",
    "Окно обновится само, когда она будет готова": "The window will refresh when it is ready",
    "Не удалось построить сетку для просмотра": "Could not build the preview mesh",
  },
  zh: {
    // Студия в admin.zapusk.io
    "Открыть в Студии": "在工作室中打开",
    "Модель не загружена": "模型未加载",
    "STL · только просмотр": "STL · 仅查看",
    "На тарифе FREE — только просмотр.": "FREE 套餐：仅可查看。",
    "Скачивание — на MIN, PRO и MAX": "MIN、PRO 和 MAX 套餐可下载",
    "Скачивание недоступно на тарифе FREE": "FREE 套餐不支持下载",
    "Облегчённая сетка · версия модели v{version}": "轻量网格 · 模型版本 v{version}",
    "{format} · версия модели v{version}": "{format} · 模型版本 v{version}",
    "Скачать {format}": "下载 {format}",
    "Формат модели": "模型格式",
    "Загруженный STEP · облегчённая сетка · версия v{version}": "已上传 STEP · 轻量网格 · 版本 v{version}",
    "STEP · облегчённая сетка · версия модели v{version}": "STEP · 轻量网格 · 模型版本 v{version}",
    "Исходный STEP хранится как есть; показана сетка конвертера приёма": "原始 STEP 按原样保存；显示的是接收转换器生成的网格",
    "STEP показан по облегчённой сетке": "STEP 以轻量网格显示",
    "Сетка для просмотра ещё строится": "预览网格仍在生成中",
    "Окно обновится само, когда она будет готова": "生成完成后窗口会自动刷新",
    "Не удалось построить сетку для просмотра": "无法生成预览网格",
  },
};

export default studioAccess;
