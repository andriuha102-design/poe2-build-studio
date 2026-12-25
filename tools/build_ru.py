"""Собирает русский словарь ui/data/ru.json из текстов самой игры (vendor/repoe).

Запуск: python -I tools/build_ru.py <папка проекта>   (после tools/build_data.py)
Билд внутри программы всегда английский, как в Path of Building 2; словарь нужен только для показа.
Свойства сопоставлены по шаблонам: числа заменены на #, в переводе {0} — первое число строки и так далее.
"""
import collections
import glob
import json
import os
import re
import sys

ROOT = sys.argv[1]
NUM = re.compile(r"(?:(?<![\w)])[+-])?(?:\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)")


def load(path):
    with open(f"{ROOT}/{path}", encoding="utf-8") as f:
        return json.load(f)


def clean(s):
    s = re.sub(r"\[([^\[\]|]*)(?:\|([^\[\]]*))?\]", lambda m: m.group(2) or m.group(1), s or "")
    return re.sub(r"<[^<>{}]*>\{([^{}]*)\}", r"\1", s).replace("\r", "").strip()


def ok(name):
    return bool(name) and "DNT" not in name and re.search("[а-яё]", name, re.I)


def pairs(en, ru, field="name"):
    """Имя на английском -> на русском по общему ключу. При совпадении имён берём самый частый перевод."""
    votes = collections.defaultdict(collections.Counter)
    for k, e in en.items():
        a, b = clean((e or {}).get(field)), clean((ru.get(k) or {}).get(field))
        if a and ok(b):
            votes[a][b] += 1
    return {a: c.most_common(1)[0][0] for a, c in votes.items()}


# ---------- свойства ----------

SLOT = re.compile(r"\{(\d*)(?::[^{}]*)?\}")


def template(en, ru):
    """Пара строк описания -> (шаблон с #, перевод со ссылками на числа) или None."""
    order, auto = [], 0

    def mark(m):
        nonlocal auto
        n = m.group(1) or str(auto)
        auto += 1
        return f"\0{n}\1"

    en = SLOT.sub(mark, en)
    auto = 0
    ru = SLOT.sub(mark, ru)
    token = re.compile("[+-]?\0(\\d+)\1|" + NUM.pattern)

    def number(m):
        order.append("s" + m.group(1) if m.group(1) else m.group(0))
        return "#"

    key = token.sub(number, en)
    literals = {v for v in order if v[0] != "s"}
    bad = False

    def refer(m):
        nonlocal bad
        v = "s" + m.group(1) if m.group(1) else m.group(0)
        if v in order:
            return "{%d}" % order.index(v)
        # Число, которого нет в английской строке: перевод отстал от игры, лучше показать оригинал.
        if m.group(1) or literals:
            bad = True
        return m.group(0)

    out = token.sub(refer, ru)
    return None if bad else (key, out)


stats = {}
for name in ("passive_skill_stat_descriptions", "stat_descriptions"):
    russian = {tuple(e["ids"]): e["Russian"] for e in load(f"vendor/repoe/Russian/stat_translations/{name}.json")}
    for e in load(f"vendor/repoe/stat_translations/{name}.json"):
        for a, b in zip(e["English"], russian.get(tuple(e["ids"]), [])):
            en, ru = clean(a["string"]), clean(b["string"])
            if not ok(ru):
                continue
            both = [(en, ru)]
            if "\n" in en and en.count("\n") == ru.count("\n"):
                both += list(zip(en.split("\n"), ru.split("\n")))
            for x in both:
                t = template(*x)
                if t and t[0] and t[0] != "#":
                    stats.setdefault(*t)

# Строки, которых нет среди описаний свойств.
stats.update({
    "Corrupted": "Осквернено", "Requires Level #": "Требуется уровень {0}", "Has # Augment Sockets": "Гнёзд для усилений: {0}",
    "Grants # Passive Skill Point": "Дарует очков пассивных умений: {0}",
    "# Passive Skill Points become Weapon Set Skill Points": "Очков пассивных умений становится очками набора оружия: {0}",
    "Red: Ignite": "Красный: поджог", "Green: Shock": "Зелёный: шок", "Blue: Chill": "Синий: охлаждение",
})

# ---------- имена ----------

ru = {"stats": stats}
en_items, ru_items = load("vendor/repoe/base_items.json"), load("vendor/repoe/Russian/base_items.json")
every = pairs(en_items, ru_items)
ours = {k: load(f"ui/data/{k}.json") for k in ("gems", "bases", "uniques")}
ru["base"] = {b["n"]: every[b["n"]] for b in ours["bases"] if b["n"] in every}
ru["rune"] = {v["name"]: every[v["name"]] for v in en_items.values() if v["item_class"] == "SoulCore" and v["name"] in every}
unique = pairs(load("vendor/repoe/uniques.json"), load("vendor/repoe/Russian/uniques.json"), "name")
ru["unique"] = {u["n"]: unique[u["n"]] for u in ours["uniques"] if u["n"] in unique}
skill = {k.lower().replace("/gems/", "/gem/"): v for k, v in load("vendor/repoe/Russian/skill_gems.json").items()}
ru["gem"] = {}
for g in ours["gems"]:
    name = clean(skill.get(g["id"].lower().replace("/gems/", "/gem/"), {}).get("base_item", {}).get("display_name"))
    if ok(name):
        ru["gem"].setdefault(g["n"], name)

TREES = sorted((os.path.basename(p)[5:-5] for p in glob.glob(f"{ROOT}/vendor/pob2/tree-*.json")), key=lambda v: [int(x) for x in v.split("_")], reverse=True)
tree = load(f"vendor/pob2/tree-{TREES[0]}.json")
passives = {str(p["hash"]): clean(p["name"]) for p in load("vendor/repoe/Russian/passive_skill_trees/Default.json")["passives"].values()}
votes = collections.defaultdict(collections.Counter)
for n in tree["nodes"].values():
    options = n.get("options") or []
    for o in [n] + (list(options.values()) if isinstance(options, dict) else options):
        name = passives.get(str(o.get("skill") or o.get("id") or o.get("effectId")))
        if o.get("name") and ok(name):
            votes[o["name"]][name] += 1
ru["node"] = {a: c.most_common(1)[0][0] for a, c in votes.items()}
# В старых версиях дерева часть узлов называлась иначе: узел с тем же номером и иконкой считаем тем же.
votes.clear()
for version in TREES[1:]:
    for k, n in load(f"vendor/pob2/tree-{version}.json")["nodes"].items():
        if n["name"] not in ru["node"] and ok(passives.get(k)) and n.get("icon") == tree["nodes"].get(k, {}).get("icon"):
            votes[n["name"]][passives[k]] += 1
for a, c in votes.items():
    ru["node"][a] = c.most_common(1)[0][0]
ru["node"].setdefault("Cost Efficiency", "Эффективность затрат")

people = {c["integer_id"]: c["name"] for c in load("vendor/repoe/Russian/characters.json")}
asc = load("vendor/repoe/Russian/ascendancies.json")
ru["class"] = {}
for c in tree["classes"]:
    if ok(people.get(c["integerId"])):
        ru["class"][c["name"]] = people[c["integerId"]]
    for a in c["ascendancies"]:
        name = clean(asc.get(a["internalId"], {}).get("name"))
        if ok(name):
            ru["class"][a["name"]] = name
tags_en, tags_ru = load("vendor/repoe/gem_tags.json"), load("vendor/repoe/Russian/gem_tags.json")
ru["tag"] = {clean(v): clean(tags_ru[k]) for k, v in tags_en.items() if v and ok(clean(tags_ru.get(k)))}
# Эмоции для помазания: в дереве они названы коротко (Ire), в игре полностью (Diluted Liquid Ire).
oils = {r for n in tree["nodes"].values() for r in n.get("recipe", [])}
ru["oil"] = {o: every[n] for o in oils for n in every if n == o or n.endswith("Liquid " + o)}

path = f"{ROOT}/ui/data/ru.json"
with open(path, "w", encoding="utf-8") as f:
    json.dump(ru, f, ensure_ascii=False, separators=(",", ":"))
print("ru.json:", os.path.getsize(path) // 1024, "KB,", {k: len(v) for k, v in ru.items()})


# ---------- проверка покрытия ----------

def translated(line):
    return NUM.sub("#", line) in stats or all(NUM.sub("#", p) in stats for p in line.split("\n"))


def report(title, lines):
    missing = collections.Counter(l for l in lines if not translated(l))
    print(f"{title}: переведено {len(lines) - sum(missing.values())} из {len(lines)}", [k for k, _ in missing.most_common(45)])


for v in TREES:
    nodes = load(f"ui/data/tree-{v}.json")["nodes"].values()
    report("свойства дерева " + v, [s for n in nodes for o in [n, *n.get("attrs", []), *n.get("variants", []), *n.get("sw", {}).values()] for s in o.get("s", [])])
    names = [o["n"] for n in nodes for o in [n, *n.get("attrs", []), *n.get("variants", []), *n.get("sw", {}).values()] if o.get("n") and n["k"] != "image"]
    bad = collections.Counter(x for x in names if x not in ru["node"])
    print("  имена узлов: нет", sum(bad.values()), "из", len(names), bad.most_common(12))
report("уникальные", [s for u in ours["uniques"] for s in u["i"] + u["m"]])
report("основы", [s for b in ours["bases"] for s in b.get("i", [])])
for k in ("gems", "bases", "uniques"):
    bad = sorted({x["n"] for x in ours[k]} - set(ru[k[:-1]]))
    print(k, "без перевода", len(bad), bad[:12])
print("классы", ru["class"], [a["name"] for c in tree["classes"] for a in c["ascendancies"] if a["name"] not in ru["class"]])
print("метки", {t for g in ours["gems"] for t in g["tags"].split(", ")} - set(ru["tag"]), "типы", {b["st"] for b in ours["bases"]}, "эмоции", oils - set(ru["oil"]))
