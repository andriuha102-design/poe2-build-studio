"""Ступени свойств предметов для помощника по дропу: vendor/repoe -> ui/data/tiers.json.

Запуск из папки проекта: python -I -X utf8 tools/build_tiers.py
Формат: chains — цепочки [строки свойства, [[уровень, наименьшие значения], ...]], groups — номера цепочек, bases — группа каждой основы.
"""
import json
import os
import re

NUMBER = re.compile(r"(?:(?<![\w)])[+-])?(?:\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)")
OUT = "ui/data/tiers.json"


def load(name):
    with open(f"vendor/repoe/{name}.json", encoding="utf-8") as f:
        return json.load(f)


def plain(text):
    return re.sub(r"\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]", r"\1", text)


def low(number):
    """Наименьшее значение разброса, по модулю: «(12-10)» у уменьшений идёт наоборот."""
    values = [float(v) for v in re.findall(r"\d+(?:\.\d+)?", number)]
    value = min(values)
    return int(value) if value == int(value) else value


mods, items = load("mods"), load("base_items")
chains, groups, bases, seen_chain, seen_group = [], [], {}, {}, {}
for tags in load("mods_by_base").values():
    for entry in tags.values():
        names = [items[b]["name"] for b in entry["bases"] if b in items and items[b].get("name")]
        group = set()
        for kind in ("prefix", "suffix"):
            for family in entry["mods"].get(kind, {}).values():
                # В одном семействе бывают свойства с разным текстом: каждому своя цепочка.
                by_text = {}
                for key in family:
                    mod = mods.get(key)
                    if not mod or not mod.get("text"):
                        continue
                    lines = plain(mod["text"]).split("\n")
                    text = tuple(NUMBER.sub("#", line) for line in lines)
                    by_text.setdefault(text, []).append([mod["required_level"], [low(n) for line in lines for n in NUMBER.findall(line)]])
                for text, tiers in by_text.items():
                    tiers.sort(key=lambda t: (t[0], t[1]))
                    chain = json.dumps([text, tiers], ensure_ascii=False)
                    if chain not in seen_chain:
                        seen_chain[chain] = len(chains)
                        chains.append([text, tiers])
                    group.add(seen_chain[chain])
        if not group:
            continue
        key = tuple(sorted(group))
        if key not in seen_group:
            seen_group[key] = len(groups)
            groups.append(key)
        for name in names:
            bases[name] = seen_group[key]
with open(OUT, "w", encoding="utf-8") as f:
    json.dump({"chains": chains, "groups": groups, "bases": bases}, f, ensure_ascii=False, separators=(",", ":"))
print(f"tiers.json: {os.path.getsize(OUT) // 1024} КБ, цепочек {len(chains)}, групп {len(groups)}, основ {len(bases)}")
if len(bases) < 500:
    raise SystemExit("Слишком мало основ со свойствами: формат данных изменился.")