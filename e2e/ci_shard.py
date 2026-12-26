"""Делит сценарии e2e между параллельными джобами CI так, чтобы они шли примерно одинаково по времени.

    python e2e/ci_shard.py 2/6 < список      # имена сценариев своей части, порядок списка сохраняется
    python e2e/ci_shard.py plan/6 < список   # сколько сценариев и секунд в каждой части

Секунды — в e2e/ci_mock_e2e.times. Нового сценария там может не быть: берётся медиана, в CI он всё равно попадёт.
Обновить времена по логам прогона: gh run view RUN --log | grep -oE 'PASS [^ ]+[.]py [0-9]+s' | sed -E 's/PASS (.*) ([0-9]+)s/\\1 \\2/' | LC_ALL=C sort -u
"""
import statistics
import sys
from pathlib import Path

TIMES = Path(__file__).with_name("ci_mock_e2e.times")


def split(names, times, n):
    """Самые долгие сначала, каждый — в наименее загруженную часть. Результат зависит только от списка и времён."""
    default = statistics.median(times.values()) if times else 1
    parts, load = [[] for _ in range(n)], [0] * n
    for i in sorted(range(len(names)), key=lambda i: (-times.get(names[i], default), i)):
        k = load.index(min(load))
        parts[k].append(i)
        load[k] += times.get(names[i], default)
    return [[names[i] for i in sorted(p)] for p in parts], load


def main():
    part, n = sys.argv[1].split("/")
    names = sys.stdin.read().split()
    times = {k: int(v) for k, v in (line.split() for line in TIMES.read_text().splitlines() if line and not line.startswith("#"))}
    parts, load = split(names, times, int(n))
    if part == "plan":
        for i, (p, sec) in enumerate(zip(parts, load), 1):
            print(f"{i}/{n}: {len(p)} сценариев, {sec:.0f} с")
        return
    if not 1 <= int(part) <= int(n):
        sys.exit(f"нет части {part} из {n}")
    print("\n".join(parts[int(part) - 1]))


if __name__ == "__main__":
    main()
