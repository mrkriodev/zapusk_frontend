#!/usr/bin/env bash
# Ревью PR агентом (T140, вариант A): комментарий-отчёт + commit status context=review/agent.
# Использование:
#   scripts/review_status.sh <owner/repo> <pr> success|failure "<краткая причина>" --sha <head-sha> --report <файл.md> [--dry-run]
# Коды выхода: 0 ок; 2 неверные аргументы; 3 sha PR изменился; 4 ревьюер = автор или отчёт неполный; 5 ошибка GitHub API.
# Процедура и чек-лист: docs/review/agent-review.md. Мерж и защиту веток скрипт не трогает.
set -euo pipefail

CONTEXT="review/agent"
FOOTER='<sub>Created with [Perplexity](https://www.perplexity.ai/computer/tasks/a5fee198-2433-4959-a4dd-1526858c07ac)</sub>'

usage() {
  sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

[ $# -ge 4 ] || usage
REPO=$1; PR=$2; STATE=$3; REASON=$4; shift 4
SHA=""; REPORT=""; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --sha) SHA=${2:-}; shift 2 ;;
    --report) REPORT=${2:-}; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) usage ;;
    *) echo "неизвестный аргумент: $1" >&2; usage ;;
  esac
done

[[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "owner/repo: '$REPO'" >&2; exit 2; }
[[ "$PR" =~ ^[0-9]+$ ]] || { echo "номер PR: '$PR'" >&2; exit 2; }
case "$STATE" in success|failure) ;; *) echo "state: success|failure, получено '$STATE'" >&2; exit 2 ;; esac
[ -n "$REASON" ] || { echo "нужна краткая причина" >&2; exit 2; }
[[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || { echo "нужен --sha <head sha, по которому делалось ревью>" >&2; exit 2; }
[ -n "$REPORT" ] && [ -f "$REPORT" ] || { echo "нужен --report <файл.md>" >&2; exit 2; }

# описание статуса — до 140 символов (по символам, не байтам)
DESC=$(printf '%s' "$REASON" | tr '\n' ' ' | python3 -c 'import sys; s=sys.stdin.read().strip(); print(s if len(s)<=140 else s[:139]+"…")')

# автор ≠ ревьюер, итог в отчёте совпадает со state
field() { sed -n "s/^$1:[[:space:]]*//p" "$REPORT" | head -1 | sed 's/[[:space:]]*$//'; }
AUTHOR=$(field "Автор"); REVIEWER=$(field "Ревьюер")
[ -n "$AUTHOR" ] && [ -n "$REVIEWER" ] || { echo "в отчёте нет строк 'Автор:' и 'Ревьюер:'" >&2; exit 4; }
if [ "$(printf '%s' "$AUTHOR" | tr '[:upper:]' '[:lower:]')" = "$(printf '%s' "$REVIEWER" | tr '[:upper:]' '[:lower:]')" ]; then
  echo "ревьюер совпадает с автором PR ('$AUTHOR') — ревью не засчитывается" >&2; exit 4
fi
grep -qiE "^## .*— *$STATE\b" "$REPORT" || { echo "заголовок отчёта должен заканчиваться итогом '— $STATE'" >&2; exit 4; }

head_sha() { gh api "repos/$REPO/pulls/$PR" --jq .head.sha; }
HEAD=$(head_sha) || { echo "не удалось получить PR $REPO#$PR" >&2; exit 5; }
match() { [[ "$HEAD" == "$SHA"* ]]; }
match || { echo "head sha PR изменился: ревью по $SHA, сейчас $HEAD — нужно новое ревью" >&2; exit 3; }
grep -q "$SHA" "$REPORT" || { echo "в отчёте нет head sha $SHA" >&2; exit 4; }

BODY=$(mktemp); trap 'rm -f "$BODY"' EXIT
cat "$REPORT" > "$BODY"
grep -qF "$FOOTER" "$BODY" || printf '\n%s\n' "$FOOTER" >> "$BODY"

if [ "$DRY" = 1 ]; then
  echo "[dry-run] $REPO#$PR sha=$HEAD state=$STATE context=$CONTEXT"
  echo "[dry-run] description: $DESC"
  echo "[dry-run] комментарий: $(wc -c < "$BODY") байт, автор '$AUTHOR', ревьюер '$REVIEWER'"
  exit 0
fi

URL=$(gh api -X POST "repos/$REPO/issues/$PR/comments" -F "body=@$BODY" --jq .html_url) || { echo "не удалось опубликовать отчёт" >&2; exit 5; }
echo "отчёт: $URL"

HEAD=$(head_sha) || exit 5
match || { echo "head sha изменился во время ревью ($HEAD); отчёт опубликован, статус НЕ поставлен" >&2; exit 3; }

gh api -X POST "repos/$REPO/statuses/$HEAD" -f state="$STATE" -f context="$CONTEXT" \
  -f description="$DESC" -f target_url="$URL" --jq '"статус: \(.context)=\(.state) на \(.url | split("/") | last)"' \
  || { echo "не удалось поставить статус" >&2; exit 5; }
