import type { DictPart } from ".";

// Студия: тариф и скачивание (ТЗ §8, T118)
const studioAccess: DictPart = {
  en: {
    "На тарифе FREE — только просмотр.": "FREE plan: view only.",
    "Скачивание — на MIN, PRO и MAX": "Downloads on MIN, PRO and MAX",
    "Скачивание недоступно на тарифе FREE": "Downloads are not available on the FREE plan",
    "Облегчённая сетка · версия модели v{version}": "Lightweight mesh · model version v{version}",
  },
  zh: {
    "На тарифе FREE — только просмотр.": "FREE 套餐：仅可查看。",
    "Скачивание — на MIN, PRO и MAX": "MIN、PRO 和 MAX 套餐可下载",
    "Скачивание недоступно на тарифе FREE": "FREE 套餐不支持下载",
    "Облегчённая сетка · версия модели v{version}": "轻量网格 · 模型版本 v{version}",
  },
};

export default studioAccess;
