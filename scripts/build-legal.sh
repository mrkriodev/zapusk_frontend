#!/usr/bin/env bash
# Пересборка HTML-версий юридических документов из DOCX (pandoc).
# Использование: scripts/build-legal.sh [папка_с_docx]
# По умолчанию папка — ./legal-src. Результат — фрагменты HTML без <html>/<body> в public/legal-docs/.
# Строка-водяной знак «ПРОЕКТ. Редакция от …» удаляется.
set -euo pipefail

SRC="${1:-legal-src}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/legal-docs"
mkdir -p "$OUT"

command -v pandoc >/dev/null || { echo "Нужен pandoc: https://pandoc.org/installing.html" >&2; exit 1; }

declare -A DOCS=(
  [terms]="Пользовательское_соглашение_v1_ЗАПУСК.docx"
  [license]="Лицензионные_условия_v1_ЗАПУСК.docx"
  [aup]="Политика_допустимого_использования_v1_ЗАПУСК.docx"
  [privacy]="Политика_обработки_персональных_данных_v1.docx"
  [consent]="Согласие_на_обработку_персональных_данных_v1.docx"
)

for slug in "${!DOCS[@]}"; do
  in="$SRC/${DOCS[$slug]}"
  [ -f "$in" ] || { echo "Нет файла: $in" >&2; exit 1; }
  # Фрагмент без обёртки; картинки и стили Word не переносим
  pandoc "$in" -f docx -t html5 --wrap=none \
    | perl -0pe 's{<p[^>]*>(?:(?!</p>).)*?ПРОЕКТ\.\s*Редакция от(?:(?!</p>).)*?</p>\s*}{}gs' \
    > "$OUT/$slug.html"
  if grep -q "ПРОЕКТ. Редакция от" "$OUT/$slug.html"; then
    echo "Внимание: водяной знак остался в $slug.html" >&2
  fi
  echo "OK $slug.html <- ${DOCS[$slug]}"
done
