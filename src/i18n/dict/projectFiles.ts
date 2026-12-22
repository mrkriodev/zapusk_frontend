import type { DictPart } from ".";

// Вкладка «Файлы» проекта (за флагами «Проекты» и «Мои файлы»)
const projectFiles: DictPart = {
  en: {
    "Файлы проекта": "Project files",
    "Или перетащите файлы сюда.": "Or drag files here.",
    "{list} — до {size} каждый": "{list}, up to {size} each",
    "В проекте пока нет файлов": "No files in the project yet",
    "Расчётные записки, чертежи, таблицы и модели видят все участники проекта. Перетащите файлы сюда или выберите их.": "Calculation notes, drawings, tables and models are visible to all project members. Drag files here or choose them.",
    "Когда участники загрузят файлы, они появятся здесь.": "Files will appear here once members upload them.",
    "Проект в архиве: файлы можно только открыть.": "The project is archived: files can only be opened.",
    "У вас доступ только для чтения: загружать файлы могут владелец, архитекторы и инженеры проекта.": "You have read-only access: the project owner, architects and engineers can upload files.",
    "Удалить можно любой файл проекта.": "You can delete any file in the project.",
    "Удалить можно только файлы, которые загрузили вы.": "You can delete only the files you uploaded.",
    "Файл «{name}» будет удалён из проекта безвозвратно, у всех участников. Удалятся и фрагменты из поиска, и подтверждённые значения.": "The file “{name}” will be permanently deleted from the project for all members. Its search fragments and confirmed values will be deleted too.",
    "загрузили вы, {date}": "uploaded by you, {date}",
    "загрузил(а) @{handle}, {date}": "uploaded by @{handle}, {date}",
    "загрузил(а) бывший участник, {date}": "uploaded by a former member, {date}",
  },
  zh: {
    "Файлы проекта": "项目文件",
    "Или перетащите файлы сюда.": "或将文件拖到此处。",
    "{list} — до {size} каждый": "{list}，每个不超过 {size}",
    "В проекте пока нет файлов": "项目中还没有文件",
    "Расчётные записки, чертежи, таблицы и модели видят все участники проекта. Перетащите файлы сюда или выберите их.": "计算说明、图纸、表格和模型对所有项目成员可见。将文件拖到此处或选择文件。",
    "Когда участники загрузят файлы, они появятся здесь.": "成员上传文件后，文件会显示在这里。",
    "Проект в архиве: файлы можно только открыть.": "项目已归档：文件只能打开查看。",
    "У вас доступ только для чтения: загружать файлы могут владелец, архитекторы и инженеры проекта.": "您只有只读权限：项目所有者、架构师和工程师可以上传文件。",
    "Удалить можно любой файл проекта.": "您可以删除项目中的任何文件。",
    "Удалить можно только файлы, которые загрузили вы.": "您只能删除自己上传的文件。",
    "Файл «{name}» будет удалён из проекта безвозвратно, у всех участников. Удалятся и фрагменты из поиска, и подтверждённые значения.": "文件“{name}”将从项目中永久删除，所有成员都将无法再看到。其搜索片段和已确认的值也会一并删除。",
    "загрузили вы, {date}": "由您上传，{date}",
    "загрузил(а) @{handle}, {date}": "由 @{handle} 上传，{date}",
    "загрузил(а) бывший участник, {date}": "由前成员上传，{date}",
  },
};

export default projectFiles;
