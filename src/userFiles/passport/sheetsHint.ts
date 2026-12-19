// D2 (zapusk#296): почему у паспорта нет листа — hint и reason из /passport (sheets_hint, sheets_reason) и /sheets ({items, hint, reason}).
// Старый сервер reason не присылает и всё, кроме quota и not_supported, отдаёт как reread — тогда показываем прежнюю подсказку.
import type { SheetsHint, SheetsReason } from "../../types/apiTypes/UserFilesTypes";

export type SheetsHintView = {
  /** Значение для data-sheets-hint: hint сервера, неизвестный — not_built */
  hint: string;
  title: string;
  body: string;
  /** Кнопка «Перечитать файл»: только когда перечитывание поможет — reread и failed/timeout */
  reread: boolean;
};

const SAFE = "Значения ниже можно проверять и без листа.";

export function sheetsHintView(hint: SheetsHint | string | null | undefined, reason: SheetsReason | string | null | undefined): SheetsHintView {
  switch (hint) {
    case "reread":
      return { hint, reread: true, title: "Перечитайте файл, чтобы увидеть лист",
        body: "Лист с рамками строится при чтении, а этот файл прочитан раньше. Значения ниже можно проверять и без листа." };
    case "quota":
      return { hint, reread: false, title: "Лист не поместился в квоту файлов",
        body: "Листы чертежей занимают место в квоте. Освободите место и перечитайте файл. Значения ниже можно проверять и без листа." };
    case "not_supported":
      return { hint, reread: false, title: "Для этого формата лист не показываем", body: "Значения паспорта — списком, со ссылкой на место в файле." };
    case "failed":
      if (reason === "timeout")
        return { hint, reread: true, title: "Лист не успел построиться",
          body: "Рисование листа не уложилось в отведённое время. Перечитайте файл позже. Значения ниже можно проверять и без листа." };
      if (reason === "limits")
        return { hint, reread: false, title: "Чертёж слишком большой для листа",
          body: "В чертеже слишком много объектов или лист получается слишком тяжёлым, поэтому лист не показываем. Значения ниже можно проверять и без листа." };
      // write_error, render_error, invalid и неизвестная причина
      return { hint, reread: false, title: "Лист не удалось построить",
        body: "При построении или сохранении листа произошёл сбой на сервере. Значения ниже можно проверять и без листа." };
    default:
      // not_built и неизвестный hint
      if (reason === "empty")
        return { hint: "not_built", reread: false, title: "На чертеже нет листа для показа",
          body: "В файле нет листов или страниц с рамкой, поэтому лист не строился. Значения ниже можно проверять и без листа." };
      if (reason === "read_error")
        return { hint: "not_built", reread: false, title: "Файл не прочитан, листа нет",
          body: "Чтение файла закончилось ошибкой, поэтому лист не строился. Значения ниже можно проверять и без листа." };
      return { hint: "not_built", reread: false, title: "Листа для этого файла нет", body: SAFE };
  }
}
