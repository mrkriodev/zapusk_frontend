import type { DictPart } from ".";

// Скачивание файлов модели (STL, STEP, 3MF): ход, ошибка и «Повторить»
const cadDownload: DictPart = {
  en: {
    "Готовим файл…": "Preparing file…",
    "Скачиваем… {pct} %": "Downloading… {pct}%",
    "Скачиваем… {mb} МБ": "Downloading… {mb} MB",
    "Связь прервалась, файл не скачан.": "The connection was lost. The file was not downloaded.",
    "Войдите снова, чтобы скачать файл.": "Sign in again to download the file.",
    "Файла этой версии нет на сервере.": "This version's file is not on the server.",
    "Нет доступа к этому файлу.": "You don't have access to this file.",
    "Не удалось подготовить файл.": "Couldn't prepare the file.",
    "Не удалось скачать файл.": "Couldn't download the file.",
    "Скачать {format} версии {version}": "Download {format} of version {version}",
  },
  zh: {
    "Готовим файл…": "正在准备文件…",
    "Скачиваем… {pct} %": "正在下载… {pct}%",
    "Скачиваем… {mb} МБ": "正在下载… {mb} MB",
    "Связь прервалась, файл не скачан.": "连接中断，文件未下载。",
    "Войдите снова, чтобы скачать файл.": "请重新登录以下载文件。",
    "Файла этой версии нет на сервере.": "服务器上没有该版本的文件。",
    "Нет доступа к этому файлу.": "您无权访问此文件。",
    "Не удалось подготовить файл.": "文件准备失败。",
    "Не удалось скачать файл.": "文件下载失败。",
    "Скачать {format} версии {version}": "下载版本 {version} 的 {format}",
  },
};

export default cadDownload;
