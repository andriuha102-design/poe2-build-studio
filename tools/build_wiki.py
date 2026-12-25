"""Собирает вики ui/data/wiki-ru.json и ui/data/wiki-en.json.

Запуск: python -I -X utf8 tools/build_wiki.py <папка проекта>   (после build_icons, build_data и build_ru)
Источники: файлы игры (vendor/repoe), Path of Building 2 (ui/data), дроп и монстры (vendor/poe2wiki, CC BY-NC-SA).

Статья: {id, s раздел, n название, e английское название, c подпись, p [лист, номер картинки], b [блоки]}.
Блоки: ["p", текст], ["i", легенда], ["h", заголовок], ["kv", [[имя, значение]]], ["l", [строки]],
["x", [английские строки свойств, их переводит программа]], ["lv", данные по уровням], ["e", заголовок, [id статей]],
["m", заголовок, [[название группы, [[свойство, уровень]]]]]. В текстах [Ключ|слово] — ссылка на термин, {{id|слово}} — на статью.
"""
import collections
import html
import json
import os
import re
import sys

ROOT = sys.argv[1]
NUM = re.compile(r"\d+(?:[.,]\d+)?")


def load(path):
    with open(f"{ROOT}/{path}", encoding="utf-8") as f:
        return json.load(f)


ICONS = load("vendor/icons.json")
RU = load("ui/data/ru.json")
GEMS, BASES, UNIQUES = (load(f"ui/data/{n}.json") for n in ("gems", "bases", "uniques"))
TREE = load(f"ui/data/tree-{load('ui/data/versions.json')[0]}.json")
PAGES = load("vendor/poe2wiki/monster_pages.json")
WIKI = load("vendor/poe2wiki/items.json")
TRADE = {e["text"] for g in load("vendor/trade_static.json")["result"] for e in g["entries"] if e.get("text")}
MODS_BY_BASE = load("vendor/repoe/mods_by_base.json")
NAMES = ("base_items", "skills", "skill_gems", "mods", "keywords", "flavour", "world_areas", "augments", "item_classes", "ascendancies", "characters", "uniques")
EN = {n: load(f"vendor/repoe/{n}.json") for n in NAMES if n not in ("skill_gems", "ascendancies", "characters")}
RUS = {n: load(f"vendor/repoe/Russian/{n}.json") for n in NAMES}
EN["skill_gems"] = None


def plain(s):
    """Название без разметки игры."""
    s = re.sub(r"\[([^\[\]|]*)(?:\|([^\[\]]*))?\]", lambda m: m.group(2) or m.group(1), s or "")
    return re.sub(r"<[^<>{}]*>\{([^{}]*)\}", r"\1", s).replace("\r", "").strip()


def rich(s):
    """Текст игры: ссылки на термины оставляем, оформление убираем."""
    s = re.sub(r"<[^<>{}]*>\{([^{}]*)\}", r"\1", (s or "").replace("\r", ""))
    return re.sub(r"<[^<>]*>|<>|\{\{|\}\}", "", re.sub(r"<[^<>]*>", "", s)).strip()


def usable(name):
    return bool(name) and not re.search(r"DNT|UNUSED|\[|TEMP|^\W*$|NULL", name)


# ---------- дроп ----------

# Самые частые формулировки фанатской вики. @ — ссылка.
DROP = [
    (r"It can be obtained by @ an @\.?", "Получается гравировкой из предмета: {1}."),
    (r"Drops? from @ in @\.?", "Падает с: {0}. Место: {1}."),
    (r"Drops by defeating @ in @\.?", "Падает после победы над: {0}. Место: {1}."),
    (r"Drops from @ at (?:the|a) @\.?", "Падает с: {0}. Место: {1}."),
    (r"Drops from @\.?", "Падает с: {0}."),
    (r"Drops from @ \(first time\)\.?", "Падает с: {0} (при первой победе)."),
    (r"Drops from @ (?:encounters|monsters)\.?", "Падает в событиях: {0}."),
    (r"Drops from endgame @ encounters\.?", "Падает в эндгейме в событиях: {0}."),
    (r"Drops? from @ encounters while @ is allocated\.?", "Падает в событиях: {0}, если взят узел Атласа {1}."),
    (r"Drops (?:randomly )?(?:in|on)(?: the)? @\.?", "Падает в локации: {0}."),
    (r"Drops randomly from any monster in @\.?", "Падает с любых монстров в локации: {0}."),
    (r"Drops? from monsters frozen in essences\.?", "Падает с монстров, заключённых в сущности."),
    (r"Drops from @ in @\. It is an instance-local item and is removed from your inventory upon exiting the instance\.",
     "Падает с: {0}. Место: {1}. Предмет исчезает при выходе из локации."),
    (r"Obtained during a @ in @\. It is an instance-local item and is removed from your inventory upon exiting the instance\.",
     "Встречается во время: {0}. Место: {1}. Предмет исчезает при выходе из локации."),
    (r"(?:It c|C)an be obtained by completing a @ with a specific runeshape combination\.?", "Даётся за: {0} с определённым сочетанием рун."),
    (r"Can be obtained by completing a @ with a specific runeshape combination or as a bonus reward\.?", "Даётся за: {0} с определённым сочетанием рун или как дополнительная награда."),
    (r"Can be obtained by completing a @ with a specific 10-word runeshape combination\.?", "Даётся за: {0} с особым сочетанием из десяти рун."),
    (r"Can appear as a reward in @\.?", "Может быть наградой: {0}."),
    (r"Exclusively obtained as a reward in @\.?", "Даётся только как награда: {0}."),
    (r"Obtained as a reward in an? @\.?", "Награда: {0}."),
    (r"Obtained by socketing an? @ into @\.?", "Получается, если вставить {0} в {1}."),
    (r"Obtained by upgrading a @ with a @\.?", "Получается улучшением: {0} с помощью {1}."),
    (r"(?:Obtained|Can be obtained) from @(?: encounters)?\.?", "Можно получить: {0}."),
    (r"Obtained by completing @\.?", "Даётся за прохождение: {0}."),
    (r"Obtainable from @s due to a bug\.?", "Из-за ошибки игры падает с: {0}."),
    (r"Obtainable due to a bug\.?", "Получается только из-за ошибки игры."),
    (r"Acquired by birthing a @ at the @\.?", "Получается из {0} у {1}."),
    (r"Obtained from Castle treasury rooms in @\.?", "Лежит в сокровищницах замка: {0}."),
    (r"Can be obtained from a Fragmented Mirror in @\.?", "Можно получить из расколотого зеркала: {0}."),
    (r"Granted by the @ ascendancy notable @\.?", "Даётся узлом вознесения {1} ({0})."),
    (r"Granted by the @ @ notable @\.?", "Даётся узлом вознесения {2} ({0})."),
    (r"Can be found in the @ from monsters or purchased for Sacred Water\.?", "Падает с монстров или покупается за святую воду: {0}."),
    (r"Cannot be obtained due to runeshape level restrictions\.?", "Сейчас получить нельзя."),
    (r"Can drop from Atziri's Vault in @ after defeating @\.?", "Может выпасть в хранилище Атзири: {0}, после победы над {1}."),
    (r"Can drop from Royal Trove in @ after defeating @\.?", "Может выпасть из королевской сокровищницы: {0}, после победы над {1}."),
    (r"Can drop from @-possessed monsters that are Hunted by (\w+) spirits\.?", "Может выпасть с монстров, одержимых духом: {0}."),
    (r"Drops from monsters empowered by @s and @ bosses\.?", "Падает с монстров, усиленных: {0}, и с боссов: {1}."),
    (r"Can drop exclusively from Omen Altars found in @ encounters\.?", "Падает только с алтарей предзнаменований: {0}."),
    (r"Obtained from @ as a possible quest reward for completing @\.?", "Награда за задание {1}, выдаёт {0}."),
    (r"Drops after completing a @ encounter that is part of the Ritual questline\.?", "Падает после события {0} в цепочке заданий Ритуала."),
    (r"Can randomly be obtained by @ a Perfect @\.?", "Может случайно получиться при гравировке совершенного камня: {1}."),
    (r"Can be only acquired in Early access standard league from other players\.?", "Больше не падает: только у других игроков в стандартной лиге раннего доступа."),
    (r"Can be (?:obtained|created) (?:from|by) the @ using an? @ while .+ is allocated\.?", "Можно получить из предмета {1} у: {0}, если взят нужный узел."),
    (r"Drops from @ @ and @ in @\.?", "Падает с: {1} и {2} ({0}). Место: {3}."),
    (r"Drops from @ @ in @\.?", "Падает с: {1} ({0}). Место: {2}."),
    (r"Drops from @ @ in @ and @\.?", "Падает с: {1} ({0}). Места: {2} и {3}."),
    (r"Obtained by @ an? @\.?", "Получается рунной ковкой из предмета: {1}."),
    (r"Drops from rare @s with the .* @s?\..*", "Падает с редких монстров Бездны с особыми свойствами Lichborn: Amanamu's Void, Kurgal's Final Gasp или Ulaman's Legion."),
    (r"Drops from @ when completing a run using @\.?", "Падает с: {0}, если пройти испытание с реликвией {1}."),
    (r"Granted by Bows|Granted by .*(?:Maces|Shields|Swords|Bucklers|Daggers|Traps|Spears).*", "Умение даётся оружием или щитом этого вида."),
    (r"Can be obtained from the Genesis Tree using an? @ while (.+) is allocated\.?", "Можно получить у Древа сотворения из предмета: {0}, если взят нужный узел Древа."),
    (r"Can be created by the Genesis Tree using an? @ while (.+) is allocated\.?", "Можно получить у Древа сотворения из предмета: {0}, если взят нужный узел Древа."),
    (r"Drops from Anomaly bosses @ and @ in @\.?", "Падает с боссов аномалии: {0} и {1}. Место: {2}."),
    (r"Drops from Anomaly boss @ in @\.?", "Падает с босса аномалии: {0}. Место: {1}."),
    (r"Drops from Anomaly boss @ in @ and @\.?", "Падает с босса аномалии: {0}. Места: {1} и {2}."),
    (r"Drops from Atziri's Vault in @ after defeating @\.?", "Падает в хранилище Атзири: {0}, после победы над {1}."),
    (r"Obtained in the vault of @ after defeating @\.?", "Лежит в хранилище: {0}, после победы над {1}."),
    (r"Obtained by Runeforging an? @\.?", "Получается рунной ковкой из предмета: {0}."),
    (r"Has a chance to drop from @\. This item's drop rate .*", "Может выпасть с: {0}."),
    (r"Drops from @/@\.?", "Падает с: {0} и {1}."), (r"Drops from @ and @\.?", "Падает с: {0} и {1}."),
    (r"Granted as a potential inherent weapon skill from @\.?", "Может быть умением оружия: {0}."),
    (r"Can sometimes be obtained by modifying an? @ with an? @\.?", "Иногда получается, если применить {1} к предмету: {0}."),
    (r"Can be taken instead of using the crafting bench .* in @\. Can also drop from Royal Trove in @ after defeating @\.", "Можно взять вместо использования верстака: {0}. Ещё может выпасть из королевской сокровищницы после победы над {2}."),
    (r"Drops from Large Abyssal Troves at the end of an @\.?", "Падает из больших тайников Бездны в конце локации: {0}."),
    (r"Drops in the @ from a \"Time-Lost Cache\"\.?", "Лежит в «Time-Lost Cache». Место: {0}."),
    (r"Can also be exchanged with Dannig for @\.?", "Ещё можно выменять у Даннига на: {0}."),
    (r"Drops by defeating @ in @ with ten points .*", "Падает с: {0}, место: {1}, если в дереве Атласа боссам карт отдано десять очков."),
    (r"Drops from @ in last round of a 10-round @\.?", "Падает с: {0} в последнем раунде десятираундового испытания: {1}."),
    (r"Found as an interactable object in @\.?", "Лежит в локации: {0}."), (r"Granted by @\.?", "Умение даёт: {0}."), (r"Granted by (?:dual|two|bows|dag|buck|arm|trap|spear).*", "Умение даётся оружием или щитом."),
    (r"Guaranteed to drop from @\.?", "Всегда падает с: {0}."), (r"Obtained by salvaging .* with @\.?", "Получается при разборе вещей с помощью: {0}."),
    (r"Granted as an? @ (?:from|by)(?: an?)? .*", "Умение даётся предметом экипировки."),
    (r"Granted as an? @ .*", "Умение даётся предметом экипировки."),
]
DROP = [(re.compile("^" + r.replace("@", "\0") + "$", re.I), t) for r, t in DROP]
# Остальные фразы лежат в drop_ru.txt: они сравниваются целиком, без шаблонов.
EXACT = {}
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "drop_ru.txt"), encoding="utf-8") as f:
    for row in f:
        if " => " in row and row[0] != "#":
            left, right = row.strip().split(" => ")
            EXACT[left.replace("@", "\0")] = right
# Приписки в конце фразы переводятся отдельно.
TAILS = {" It is an instance-local item and is removed from your inventory upon exiting the instance.": " Предмет исчезает при выходе из локации.",
         " This item's drop rate updates dynamically depending on the rarity of submitted Foil unique items.": " " + EXACT["This item's drop rate updates dynamically depending on the rarity of submitted Foil unique items."]}
LINK = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]*))?\]\]")


def drop_popups(t):
    """Убирает всплывающие карточки предметов: внутри них лежит весь текст предмета, нужна только ссылка."""
    while True:
        start = re.search(r"<span class=\"[^\"]*hoverbox__display", t)
        if not start:
            return t
        depth, end = 0, len(t)
        for m in re.finditer(r"<(/?)span\b[^>]*>", t[start.start():]):
            depth += -1 if m.group(1) else 1
            if depth == 0:
                end = start.start() + m.end()
                break
        t = t[:start.start()] + t[end:]


def unmark(t):
    """Вики-разметка -> обычный текст, ссылки остаются как [[…]]."""
    t = html.unescape(html.unescape(t or ""))
    t = drop_popups(t)
    t = re.sub(r"<ref[^>]*>.*?</ref>|<!--.*?-->", "", t, flags=re.S)
    t = re.sub(r"\[\[(?:File|Category):[^\]]*\]\]", "", t)
    for _ in range(3):
        t = re.sub(r"\{\{\s*c\s*\|[^|{}]*\|([^{}]*)\}\}", r"\1", t)
        t = re.sub(r"\{\{\s*(?:il|sl|ml|gl|al|nl|ll|item link|skill link)\s*\|\s*([^|{}]+)[^{}]*\}\}", r"[[\1]]", t, flags=re.I)
        t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    t = re.sub(r"<br\s*/?>", "\n", t)
    return re.sub(r"[ \t]+", " ", re.sub(r"<[^>]*>|'''?", "", t)).strip()


def field(page, key):
    m = re.search(r"^\s*\|\s*" + key + r"\s*=[ \t]*(.*)$", page, re.M)
    return m.group(1).strip() if m else ""


drops = {x["name"] and html.unescape(x["name"]): unmark(x["drop_text"]) for x in WIKI}
drop_ids = {x["metadata_id"]: html.unescape(x["name"]) for x in WIKI if x.get("metadata_id")}

ELEMENTS = {"fire": ("огонь", "fire"), "cold": ("холод", "cold"), "ice": ("холод", "cold"), "light": ("молния", "lightning"), "phys": ("физический", "physical"), "chaos": ("хаос", "chaos")}
WEAPON_IDS = {"Bow": "Bow", "Crossbow": "Crossbow", "Warstaff": "Warstaff", "Spear": "Spear"}

# ---------- одинаковое для обоих языков ----------

gem_ids = {g["id"].lower().replace("/gems/", "/gem/"): g["n"] for g in GEMS}
gem_pic = {g["n"]: ["gems", g["i"]] for g in GEMS}
ART = ICONS["art"]


def art_of(item):
    key = ((item.get("visual_identity") or {}).get("dds_file") or "")[:-4].lower()
    return ["items", ART[key]] if key in ART else None


OTHER = {  # раздел: виды предметов
    "currency": "StackableCurrency Omen UncutSkillGemStackable UncutSupportGemStackable UncutReservationGemStackable BrequelFruit",
    "maps": "Map TowerAugmentation PinnacleKeyStackable MapFragment Breachstone VaultKey UltimatumKey Relic SanctumSpecialRelic Expedition2Logbooks ExpeditionLogbook AtlasCurrency",
    "quest": "QuestItem InstanceLocalItem",
}
CLASS_OF = {"Flask": "LifeFlask", "Charm": "UtilityFlask", "Quarterstaff": "Warstaff", "Tower Shield": "TowerShield", "Crest Shield": "CrestShield", "Trap": "TrapTool",
            "Fishing Rod": "FishingRod", "Prospero's Coin": "AssassinCoin", "Transcendent Limb": "IncursionArm"}


def build(code):
    ru = code == "ru"
    D = RUS if ru else {**EN, "skill_gems": RUS["skill_gems"], "ascendancies": RUS["ascendancies"], "characters": RUS["characters"]}
    say = (lambda a, b: a) if ru else (lambda a, b: b)
    word = lambda kind, name: RU[kind].get(name, name) if ru else name
    entries, by_name, reverse = [], {}, collections.defaultdict(list)

    def add(section, key, name, english, sub="", pic=None, blocks=()):
        entry = {"id": f"{section}:{key}", "s": section, "n": name, "e": english, "c": sub, "b": [b for b in blocks if b and b[-1]]}
        if english == name:
            del entry["e"]
        if pic and pic[1] is not None:
            entry["p"] = pic
        entries.append(entry)
        by_name.setdefault(english.lower(), entry["id"])
        return entry

    # ----- термины
    terms = {}
    for key, v in D["keywords"].items():
        name = plain(v["term"])
        if usable(name) and v["definition"]:
            terms[key] = add("term", key, name, plain(EN["keywords"].get(key, v)["term"]), "", None, [["p", rich(v["definition"])]])

    # ----- локации
    areas, monsters_in = {}, collections.defaultdict(set)
    act_name = lambda a: say("эндгейм", "endgame") if a >= 10 else say(f"акт {a}", f"act {a}")
    for key, v in EN["world_areas"].items():
        name = v["name"]
        if not usable(name) or "Hideout" in key or v["act"] not in (1, 2, 3, 4, 5, 6, 10) or RUS["world_areas"].get(key, v)["name"] == name \
                or re.search(r"Character|Design|Programming|Login|^Act \d|Test\b", name + " " + key):
            continue
        if name in areas:
            areas[name]["keys"].append(key)
            continue
        local = plain(D["world_areas"].get(key, v)["name"]) or name
        areas[name] = {"keys": [key], "act": v["act"], "level": v["area_level"], "entry": add("area", name, local, name, f"{act_name(v['act'])}, {say('уровень', 'level')} {v['area_level']}")}
        areas[name]["town"] = v["is_town"]
        areas[name]["way"] = v["has_waypoint"]
    area_of_key = {k: n for n, a in areas.items() for k in a["keys"]}

    # ----- монстры
    kinds = {"Normal": say("обычный монстр", "normal monster"), "Rare": say("редкий монстр", "rare monster"), "Unique": say("босс или уникальный монстр", "boss or unique monster"), "Boss": say("босс", "boss")}
    monsters = {}

    def element_list(text):
        found = []
        for m in re.finditer(r"\{\{[Rr]es\|(\w+)[^}]*\}\}\s*(-?\d+%)?|\b(Fire|Cold|Ice|Lightning|Physical|Chaos)\b", text):
            k = (m.group(1) or m.group(3)).lower()
            k = {"lightning": "light", "physical": "phys"}.get(k, k)
            if k in ELEMENTS:
                found.append(ELEMENTS[k][0 if ru else 1] + (f" {m.group(2)}" if m.group(2) else ""))
        return ", ".join(dict.fromkeys(found))

    for title, page in sorted(PAGES.items()):
        rarity = field(page, "rarity")
        if rarity not in kinds:
            continue
        places = [p for p, _ in LINK.findall(field(page, "location"))]
        known = [p for p in places if p in areas]
        for p in known:
            monsters_in[p].add("monster:" + title)
        level = re.sub(r"\(quest\)", say("(задание)", "(quest)"), unmark(field(page, "level")).replace("\n", ", "))
        body = re.search(r"==+ *(?:Abilities|Skills|Encounter|Attacks) *==+\n(.*?)(?=\n==[^=]|\Z)", page, re.S)
        moves = []
        for line in (body.group(1).split("\n") if body else []):
            line = LINK.sub(lambda m: m.group(2) or m.group(1), unmark(line))
            head = re.match(r"^=+ *(.*?) *=+$", line)
            text = head.group(1) + ":" if head else re.sub(r"^[*#:]+ *", "", line)
            if len(text) > 3 and not text.startswith(("|", "{", "}")):
                moves.append(text)
        lead = [act_name(areas[p]["act"]) for p in known]
        monsters[title] = add("monster", title, title, title, ", ".join([kinds[rarity], *dict.fromkeys(lead)][:3]), None, [
            ["kv", [r for r in ([say("Уровень", "Level"), level], [say("Стойкость", "Resistant to"), element_list(field(page, "resistance"))],
                                [say("Уязвимость", "Weak to"), element_list(field(page, "weakness"))], [say("Урон", "Damage"), element_list(field(page, "damage"))]) if r[1]]],
            ["e", say("Где встречается", "Found in"), ["area:" + p for p in dict.fromkeys(known)]],
            ["DROPS", title],
            ["h", say("Приёмы (описание на английском)", "Abilities") if moves else ""], ["l", moves]])

    # ----- камни
    class_words = {k: plain(v["name"]) for k, v in D["item_classes"].items()}
    handlers = {"": 1, "/divide_by_ten_1dp_if_required": .1, "/milliseconds_to_seconds_2dp_if_required": .001, "/milliseconds_to_seconds": .001, "/milliseconds_to_seconds_1dp": .001,
                "/negate": -1, "/divide_by_one_hundred_2dp_if_required": .01, "/per_minute_to_per_second_2dp_if_required": 1 / 60, "/per_minute_to_per_second": 1 / 60}

    def quality(stats):
        out = []
        for q in stats:
            good = True

            def value(m):
                nonlocal good
                name, _, how = m.group(1).partition("/")
                factor = handlers.get("/" + how if how else "")
                if factor is None or name not in q["stats"]:
                    good = False
                    return ""
                return f"{round(q['stats'][name] * 20 / 1000 * factor, 2):g}"

            text = re.sub(r"\{([^{}]+)\}", value, q["stat"])
            if good:
                out.append(rich(text))
        return out

    def fold(rows):
        """Строка на каждый уровень -> [шаблон с \\0, числа по столбцам] или одна неизменная строка."""
        texts = [t for t in rows if t]
        shapes = {NUM.sub("\0", t) for t in texts}
        if len(set(texts)) == 1 and len(texts) == len(rows):
            return texts[0]
        if len(shapes) == 1 and len(texts) == len(rows):
            columns = list(zip(*[NUM.findall(t) for t in rows]))
            return [shapes.pop(), [c[0] if len(set(c)) == 1 else list(c) for c in columns]]
        return ["", [[t or "" for t in rows]]]

    seconds = lambda ms: f"{ms / 1000:g} {say('сек.', 's')}"
    costs_ru = {"Mana": "маны", "ManaPerMinute": "маны в минуту", "Life": "здоровья", "ES": "энергощита", "Rage": "ярости", "ManaPercent": "% маны", "LifePercent": "% здоровья", "LifePerMinute": "здоровья в минуту"}
    price = lambda c: ", ".join(f"{v} {costs_ru.get(k, k) if ru else k}" for k, v in c.items() if v)
    recommended, recommended_names = {}, set()
    for g in GEMS:
        if not usable(g["n"]) or g["n"] in recommended_names:
            continue
        recommended_names.add(g["n"])
        support = g["t"] == "Support"
        info = RUS["skill_gems"].get(g["id"]) or next((v for k, v in RUS["skill_gems"].items() if k.lower().replace("/gems/", "/gem/") == g["id"].lower().replace("/gems/", "/gem/")), {})
        skill = D["skills"][g["e"]]
        active, blocks = skill.get("active_skill") or {}, []
        blocks.append(["p", rich(active.get("description")) or (rich(info.get("support_text")) if ru else "")])
        fixed, weights = skill.get("static") or {}, info.get("requirement_weights") or {}
        needs = [n for k, n in (("strength", say("сила", "strength")), ("dexterity", say("ловкость", "dexterity")), ("intelligence", say("интеллект", "intelligence"))) if weights.get(k)]
        arms = [class_words.get(w, "") for w in active.get("weapon_restrictions", [])]
        first = skill["stat_sets"][0]["static"] if skill["stat_sets"] else {}
        rows = [[say("Характеристики", "Attributes"), ", ".join(needs)], [say("Оружие", "Weapon"), ", ".join(dict.fromkeys(a for a in arms if a))]]
        if "Attack" not in active.get("types", []) and skill.get("cast_time"):
            rows.append([say("Время применения", "Cast time"), seconds(skill["cast_time"])])
        if fixed.get("cooldown"):
            rows.append([say("Перезарядка", "Cooldown"), seconds(fixed["cooldown"])])
        if fixed.get("reservations", {}).get("spirit"):
            rows.append([say("Удерживает духа", "Spirit"), str(fixed["reservations"]["spirit"])])
        if first.get("crit_chance"):
            rows.append([say("Шанс критического удара", "Critical hit chance"), f"{first['crit_chance'] / 100:g}%"])
        if support and fixed.get("cost_multiplier", 100) != 100:
            rows.append([say("Стоимость умения", "Skill cost"), f"{fixed['cost_multiplier']}%"])
        blocks.append(["kv", [r for r in rows if r[1]]])
        top = 1 if support else 40
        levels = [str(n) for n in range(1, top + 1) if str(n) in skill["per_level"]] or ["1"]
        table = {"n": [int(n) for n in levels], "r": [], "t": []}
        per = [skill["per_level"].get(n, {}) for n in levels]
        for label, values in ((say("Стоимость", "Cost"), [price(p.get("costs", {})) for p in per]),
                              (say("Перезарядка", "Cooldown"), [seconds(p["cooldown"]) if p.get("cooldown") else "" for p in per]),
                              (say("Удерживает духа", "Spirit"), [str(p.get("reservations", {}).get("spirit") or "") for p in per])):
            if any(values):
                table["r"].append([label, values[0] if len(set(values)) == 1 else values])
        for part in skill["stat_sets"]:
            lines, own = [], [part["per_level"].get(n, {}) for n in levels]
            strike = [p.get("damage_multiplier") or part["static"].get("damage_multiplier") for p in own]
            if any(strike) and "Attack" in active.get("types", []):
                lines.append(fold([say(f"Урон атаки: {s or 100}% от базового", f"Attack damage: {s or 100}% of base") for s in strike]))
            order = part["static"].get("tooltip_order") or []
            keys = list(dict.fromkeys([k for k in order] + [k for p in own for k in p.get("stat_text") or {}] + list(part["static"].get("stat_text") or {})))
            for k in keys:
                texts = [rich((p.get("stat_text") or {}).get(k) or (part["static"].get("stat_text") or {}).get(k)) for p in own]
                if any(texts):
                    lines.append(fold(texts))
            if lines:
                label = plain((part.get("label") or ["", ""])[1]) if len(skill["stat_sets"]) > 1 else ""
                table["t"].append([label, lines])
        if table["r"] or table["t"]:
            blocks.append(["lv", table])
        bonus = [x for part in skill["stat_sets"] for x in quality(part["static"].get("quality_stats") or [])]
        if bonus:
            blocks += [["h", say("Качество 20%", "20% quality")], ["l", list(dict.fromkeys(bonus))]]
        blocks.append(["DROP", g["n"]])
        entry = add("support" if support else "skill", g["n"], word("gem", g["n"]), g["n"], "", gem_pic[g["n"]], blocks)
        entry["c"] = ", ".join(word("tag", t) for t in g["tags"].split(", ") if t)
        recommended[entry["id"]] = [gem_ids.get(i.lower().replace("/gems/", "/gem/")) for i in info.get("recommended_supports") or []]
    known_ids = {e["id"] for e in entries}
    helps = collections.defaultdict(list)
    for entry in entries:
        links = [f"support:{n}" for n in dict.fromkeys(recommended.get(entry["id"], [])) if n and f"support:{n}" in known_ids]
        if links:
            entry["b"].append(["e", say("Подходящие камни поддержки", "Recommended supports"), links])
            for l in links:
                helps[l].append(entry["id"])
    for entry in entries:
        if entry["id"] in helps:
            entry["b"].append(["e", say("Подходит к умениям", "Recommended for"), helps[entry["id"]]])

    # ----- свойства предметов: один список на вид предмета
    KEEP = [c for c in MODS_BY_BASE if c in {
        "Rings", "Amulets", "Belts", "Helmets", "Body Armours", "Gloves", "Boots", "Tower Shields", "Crest Shields", "Targes", "Bucklers", "Foci", "Quivers", "Bows", "Crossbows", "Spears", "Quarterstaves",
        "One Hand Maces", "Two Hand Maces", "One Hand Swords", "Two Hand Swords", "One Hand Axes", "Two Hand Axes", "Daggers", "Claws", "Flails", "Wands", "Staves", "Sceptres", "Traps", "Talismans",
        "Jewels", "Waystones", "Charms", "Life Flasks", "Mana Flasks", "Tablet", "Relics"}]
    class_id = {plain(v["name"]): k for k, v in reversed(EN["item_classes"].items())}
    base_class = {v["name"]: v["item_class"] for v in EN["base_items"].values() if v.get("release_state") != "legacy"}
    shape = [("str_dex_int_armour", "броня, уклонение и энергощит", "armour, evasion and energy shield"), ("str_dex_armour", "броня и уклонение", "armour and evasion"), ("str_int_armour", "броня и энергощит", "armour and energy shield"),
             ("dex_int_armour", "уклонение и энергощит", "evasion and energy shield"), ("str_armour", "броня", "armour"), ("dex_armour", "уклонение", "evasion"), ("int_armour", "энергощит", "energy shield"),
             ("tower_augment_breach", "Разлом", "Breach"), ("tower_augment_expedition", "Экспедиция", "Expedition"), ("tower_augment_delirium", "Делириум", "Delirium"), ("tower_augment_ritual", "Ритуал", "Ritual"),
             ("tower_augment_map_boss", "боссы", "bosses"), ("tower_augment_abyss", "Бездна", "Abyss"), ("tower_augment_incursion", "Вмешательство", "Incursion"), ("tower_augment_generic", "общая", "generic"),
             ("str_radius_jewel,dex_radius_jewel", "с радиусом, все", "radius, all"), ("str_radius_jewel", "с радиусом, сила", "radius, strength"), ("dex_radius_jewel", "с радиусом, ловкость", "radius, dexterity"), ("int_radius_jewel", "с радиусом, интеллект", "radius, intelligence"),
             ("intjewel,dexjewel,strjewel", "все", "all"), ("strjewel", "сила", "strength"), ("dexjewel", "ловкость", "dexterity"), ("intjewel", "интеллект", "intelligence"),
             ("map_key_low", "низкий уровень", "low tier"), ("map_key_medium", "средний уровень", "mid tier"), ("map_key_highest", "высший уровень", "top tier"), ("map_key_high", "высокий уровень", "high tier"),
             ("small_sanctum_relic", "малая", "small"), ("medium_sanctum_relic", "средняя", "medium"), ("large_sanctum_relic", "большая", "large")]
    mod_page, used_mods = {}, {}
    titles = {"prefix": say("Префиксы", "Prefixes"), "suffix": say("Суффиксы", "Suffixes"), "corrupted": say("Осквернение", "Corruption")}

    def mod(key):
        if key not in used_mods:
            m = D["mods"].get(key)
            text = rich(m["text"]) if m and m.get("text") else ""
            name = re.search(r"<if:MS>\{([^}]*)\}", (m or {}).get("name") or "")
            used_mods[key] = [plain(name.group(1) if name else (m or {}).get("name")), text]
        return used_mods[key][1]

    for cls in KEEP:
        sets = {}
        for tags, v in MODS_BY_BASE[cls].items():
            groups = {k: x for k, x in v["mods"].items() if k in titles and x}
            if groups:
                sets.setdefault(json.dumps(groups, sort_keys=True), [tags, groups, []])[2].extend(v["bases"])
        local = class_words.get(class_id.get(cls, ""), cls)
        for tags, groups, ids in sets.values():
            # Набор только для уникальных основ повторяет обычные: пропускаем, если есть другие.
            if len(sets) > 1 and all((EN["base_items"].get(i) or {}).get("release_state") != "released" for i in ids):
                continue
            kind = next(((a, b) for t, a, b in shape if t in tags), None) if len(sets) > 1 else None
            suffix = f" ({kind[0 if ru else 1]})" if kind else ""
            blocks, count = [], 0
            for gen in titles:
                rows = []
                for tiers in groups.get(gen, {}).values():
                    tiers = [[k, lvl] for k, lvl in sorted(tiers.items(), key=lambda t: -t[1]) if mod(k)]
                    if tiers:
                        rows.append(tiers)
                        count += len(tiers)
                if rows:
                    blocks.append(["m", titles[gen], rows])
            english = cls + (f" ({kind[1]})" if kind else "")
            if blocks and f"mods:{english}" not in {e["id"] for e in entries[-90:]}:
                entry = add("mods", english, local + suffix, english, say(f"свойств: {count}", f"modifiers: {count}"), None, blocks)
                for i in ids:
                    mod_page[i] = entry["id"]

    # ----- основы
    LOCAL = {"armour": ("Броня", "Armour"), "evasion": ("Уклонение", "Evasion"), "energy_shield": ("Энергощит", "Energy shield"), "block": ("Шанс блока", "Block chance"), "range": None}
    campaign = sorted(((a["level"], n) for n, a in areas.items() if a["act"] < 7 and not a["town"]), key=lambda x: x[0])

    def common_drop(level):
        """Обычный предмет падает с любого монстра: показываем, с какого уровня областей и где это впервые возможно."""
        spots = [n for l, n in campaign if l >= level][:3]
        text = say(f"С любых монстров и из сундуков в областях от {level} уровня.", f"Any monster or chest in areas of level {level} and above.")
        if spots:
            text += say(" Впервые возможно: ", " First possible in: ") + ", ".join(f"{{{{area:{n}|{areas[n]['entry']['n']}}}}}" for n in spots) + "."
        elif level > 1:
            text += say(" Это уровень эндгейма.", " That is endgame level.")
        return text

    raw = {}
    for key, v in EN["base_items"].items():
        if v.get("release_state") == "released" or v["name"] not in raw:
            raw.setdefault(v["name"], (key, v)) if v.get("release_state") != "released" else raw.update({v["name"]: (key, v)})
    base_ids = set()
    for b in BASES:
        if b["n"] not in raw or f"base:{b['n']}" in base_ids or not usable(b["n"]):
            continue
        key, v = raw[b["n"]]
        base_ids.add(f"base:{b['n']}")
        p, rows = v["properties"], []
        if p.get("physical_damage_max"):
            rows.append([say("Физический урон", "Physical damage"), f"{p['physical_damage_min']}-{p['physical_damage_max']}"])
        if p.get("critical_strike_chance"):
            rows.append([say("Шанс критического удара", "Critical hit chance"), f"{p['critical_strike_chance'] / 100:g}%"])
        if p.get("attack_time"):
            rows.append([say("Атак в секунду", "Attacks per second"), f"{1000 / p['attack_time']:.2f}"])
        for k, label in LOCAL.items():
            value = p.get(k)
            if label and value:
                rows.append([label[0 if ru else 1], str(value["max"] if isinstance(value, dict) else value) + ("%" if k == "block" else "")])
        if p.get("life_per_use") or p.get("mana_per_use"):
            rows.append([say("Восстанавливает", "Recovers"), str(p.get("life_per_use") or p.get("mana_per_use"))])
        if p.get("charges_max"):
            rows.append([say("Заряды", "Charges"), say(f"{p['charges_per_use']} из {p['charges_max']} за применение", f"{p['charges_per_use']} of {p['charges_max']} per use")])
        if p.get("duration"):
            rows.append([say("Длительность", "Duration"), f"{p['duration'] / 10:g} {say('сек.', 's')}"])
        req = b["req"]
        needs = [f"{n} {req[k]}" for k, n in (("level", say("уровень", "level")), ("str", say("сила", "strength")), ("dex", say("ловкость", "dexterity")), ("int", say("интеллект", "intelligence"))) if req.get(k)]
        rows.append([say("Требуется", "Requires"), ", ".join(needs)])
        rows.append([say("Размер в сумке", "Inventory size"), f"{v['inventory_width']}×{v['inventory_height']}"])
        only = v.get("release_state") == "unique_only"
        drop = ["DROP", b["n"]] if b["n"] in drops else ["d", say("Только в виде уникального предмета.", "Only as a unique item.") if only else common_drop(v["drop_level"])]
        add("base", b["n"], word("base", b["n"]), b["n"], class_words.get(v["item_class"], ""), ["items", b.get("p")], [
            ["x", b.get("i", [])], ["kv", [r for r in rows if r[1]]], drop, ["UNIQUES", b["n"]],
            ["e", say("Какие свойства могут выпасть", "Possible modifiers"), [mod_page[key]] if key in mod_page else []]])

    # ----- уникальные
    flavour_id = {u["id"]: u["visual_identity"]["id"] for u in EN["uniques"].values() if u.get("visual_identity") and not u.get("is_alternate_art")}
    flavour_id.update({u["name"]: u["visual_identity"]["id"] for u in EN["uniques"].values() if u.get("visual_identity") and not u.get("is_alternate_art")})
    groups = collections.OrderedDict()
    for u in UNIQUES:
        groups.setdefault(u["n"], []).append(u)
    with_unique = collections.defaultdict(list)
    for name, forms in groups.items():
        u = forms[0]
        with_unique[u["b"]].append("unique:" + name)
        legend = rich(D["flavour"].get(flavour_id.get(name, ""), ""))
        blocks = [["kv", [[say("Основа", "Base"), f"{{{{base:{u['b']}|{word('base', u['b'])}}}}}" if f"base:{u['b']}" in base_ids else word("base", u["b"])]]]]
        for form in forms[:12]:
            if len(forms) > 1 and form["l"]:
                blocks.append(["h", form["l"].strip(" ()")])
            blocks += [["x", form["i"]], ["x", form["m"]]]
        blocks += [["i", legend], ["DROP", name] if name in drops else ["d", say("Особого места не указано. Обычно такие предметы падают с любых монстров и из сундуков, если уровень области достаточный.",
                                                                                   "No special source is listed. Such items usually drop from any monster or chest if the area level is high enough.")]]
        add("unique", name, word("unique", name), name, f"{class_words.get(base_class.get(u['b'], ''), '')}, {word('base', u['b'])}".strip(", "), ["items", u.get("p")], blocks)

    # ----- валюта, карты, вещи для заданий, руны
    for section, classes in OTHER.items():
        for key, v in EN["base_items"].items():
            name = v["name"]
            if v["item_class"] not in classes.split() or not usable(name) or name.lower() in by_name and by_name[name.lower()].split(":")[0] in OTHER:
                continue
            shown = plain(D["base_items"].get(key, v)["name"])
            if not usable(shown) or (section == "currency" and name not in TRADE and key not in drop_ids and name not in drops):
                continue
            if v["item_class"] in ("Relic", "QuestItem", "InstanceLocalItem", "MapFragment", "VaultKey") and not (key in drop_ids or name in drops or name in TRADE or (section == "quest" and art_of(v) and D["base_items"].get(key, v)["properties"].get("description"))) \
                    and v["item_class"] != "Relic":
                continue
            p = D["base_items"].get(key, v)["properties"]
            rows = [[say("В стопке", "Stack size"), str(p["stack_size"]) if p.get("stack_size", 1) > 1 else ""]]
            source = ["DROP", name] if name in drops else ["d", common_drop(v["drop_level"])] if section == "currency" or v["item_class"] in ("Map", "TowerAugmentation") else None
            add(section, name, shown, name, class_words.get(v["item_class"], ""), art_of(v), [
                ["p", rich(p.get("description"))], ["p", rich(p.get("directions"))],
                ["kv", [r for r in rows if r[1]]], source, ["e", say("Какие свойства могут выпасть", "Possible modifiers"), [mod_page[key]] if key in mod_page else []]])
    for key, v in EN["base_items"].items():
        aug = D["augments"].get(key)
        if not aug or not usable(v["name"]) or v["name"].lower() in by_name and by_name[v["name"].lower()].startswith("rune:"):
            continue
        shown = plain(D["base_items"].get(key, v)["name"])
        blocks = [["kv", [r for r in ([say("Вид", "Type"), rich(aug.get("type_name"))], [say("Требуется уровень", "Requires level"), str(aug["required_level"]) if aug.get("required_level") else ""],
                                      [say("Ограничение", "Limit"), rich(aug.get("limit"))]) if r[1]]]]
        merged = collections.OrderedDict()
        for c in aug["categories"].values():
            merged.setdefault("\n".join(rich(s) for s in c.get("stat_text") or []), []).extend([c["target"]] if isinstance(c["target"], str) else c["target"])
        for text, where in merged.items():
            blocks += [["h", ", ".join(dict.fromkeys(plain(w) for w in where))], ["l", text.split("\n")]]
        blocks.append(["DROP", v["name"]] if v["name"] in drops else ["d", common_drop(v["drop_level"])])
        if usable(shown):
            add("rune", v["name"], shown, v["name"], plain(aug.get("type_name")), art_of(v), blocks)

    # ----- пассивные узлы
    seen, in_asc = set(), collections.defaultdict(list)
    for n in TREE["nodes"].values():
        if n["k"] not in ("notable", "keystone") or not usable(n["n"]) or not n.get("s"):
            continue
        ident = n["n"] if n["n"] not in seen else f"{n['n']} ({n.get('a') or n['sid']})"
        if n["n"] in seen and not n.get("a"):
            continue
        seen.add(n["n"])
        kind = say("ключевой узел", "keystone") if n["k"] == "keystone" else say("значимый узел", "notable")
        if n.get("a"):
            kind = say("вознесение: ", "ascendancy: ") + word("class", n["a"])
            in_asc[n["a"]].append("node:" + ident)
        oils = [word("oil", o) for o in n.get("r", [])]
        i = n.get("i", -1)
        add("node", ident, word("node", n["n"]), n["n"], kind, ["large", i - 1000] if i >= 1000 else ["small", i] if i >= 0 else None, [
            ["x", n["s"]], ["kv", [[say("Помазание", "Anoint"), ", ".join(oils)]] if oils else []]])

    # ----- классы
    people = {c["integer_id"]: c for c in RUS["characters"]}
    for c in TREE["classes"]:
        who = people.get(c["id"], {})
        links = ["class:" + a["name"] for a in c["asc"]]
        add("class", c["name"], word("class", c["name"]), c["name"], say("класс", "class"), None, [
            ["p", rich(who.get("description")) if ru else ""],
            ["kv", [[say("Сила", "Strength"), str(c["str"])], [say("Ловкость", "Dexterity"), str(c["dex"])], [say("Интеллект", "Intelligence"), str(c["int"])]]],
            ["e", say("Вознесения", "Ascendancies"), links]])
        for a in c["asc"]:
            info = RUS["ascendancies"].get(a["iid"], {})
            nodes = in_asc.get(a["name"], [])
            pic = next((e["p"] for e in entries if nodes and e["id"] == nodes[0] and "p" in e), None)
            add("class", a["name"], word("class", a["name"]), a["name"], say("вознесение, ", "ascendancy, ") + word("class", c["name"]), pic, [
                ["i", rich(info.get("flavour_text")) if ru else ""], ["e", say("Класс", "Class"), ["class:" + c["name"]]],
                ["e", say("Значимые узлы", "Notables"), nodes]])

    # ----- ссылки между статьями: дроп, локации
    ids = {e["id"]: e for e in entries}
    alias = {}
    for e in entries:
        alias.setdefault(e.get("e", e["n"]).lower(), e["id"])
    for e in entries:
        if e["s"] in ("monster", "area"):
            alias[e.get("e", e["n"]).lower()] = e["id"]
    for old, new in (("The Trial of Chaos", "Trial of Chaos"), ("Doryani", "Doryani, Royal Thaumaturge"), ("Count Geonor", "Count Geonor, the Putrid Wolf"), ("Vaal Foundry", "Molten Vault")):
        if new.lower() in alias:
            alias.setdefault(old.lower(), alias[new.lower()])
    game = {  # механики, у которых нет своей статьи
        "abyss": "Бездна", "ritual": "Ритуал", "delirium": "Делириум", "breach": "Разлом", "expedition": "Экспедиция", "essence (encounter)": "сущности", "trial of chaos": "Испытание хаоса",
        "trial of the sekhemas": "Испытание Сехем", "rogue exile": "изгнанники-отступники", "map": "карты", "simulacrum (encounter)": "Симулякр", "azmeri spirit": "дух Азмери", "azmerian wisp": "дух Азмери",
        "ascendancy": "вознесение", "honour": "честь", "atziri's temple": "Храм Атзири", "gemcutting": "гравировка", "anomaly boss": "боссы аномалий", "abyssal monster": "монстры Бездны", "genesis tree": "Древо сотворения",
        "strongbox": "ларцы", "conquerors mission": "задание лиги", "act 1": "акт 1", "act 2": "акт 2", "act 3": "акт 3", "act 4": "акт 4", "act 5": "акт 5",
        "wand": "жезлы", "sceptre": "скипетры", "staff": "посохи", "martial weapon": "оружие ближнего и дальнего боя", "two hand sword": "двуручный меч", "buckler": "баклер", "targe": "тарч",
        "abyssal boss": "боссы Бездны", "ancient beacon": "древний маяк", "encounter (ancient beacon)": "древний маяк", "ancient beacon (encounter)": "древний маяк", "uncut skill gem": "Неогранённый камень умения", "uncut support gem": "Неогранённый камень поддержки", "uncut spirit gem": "Неогранённый камень духа"}

    def target(title):
        t = title.strip().split("#")[0].lower()
        return alias.get(t) or alias.get("the " + t) or (alias.get(t[4:]) if t.startswith("the ") else None) or (alias.get(t[:-1]) if t.endswith("s") else None)

    def original(m):
        """Непереведённая фраза остаётся английской целиком, но со ссылками."""
        i = target(m.group(1))
        return f"{{{{{i}|{(m.group(2) or m.group(1)).strip()}}}}}" if i else m.group(2) or m.group(1)

    def show(m):
        """Вики-ссылка -> ссылка на статью с русским названием или просто слово."""
        i = target(m.group(1))
        if i:
            return f"{{{{{i}|{ids[i]['n']}}}}}"
        t = m.group(1).strip()
        return (game.get(t.lower()) if ru else None) or m.group(2) or t

    def drop_block(name):
        text, out = drops[name], []
        for line in filter(None, text.split("\n")):
            links = list(LINK.finditer(line))
            bare = LINK.sub("\0", line).strip()
            done = None
            if ru:
                found = EXACT.get(bare) or next((phrase for pattern, phrase in DROP if pattern.match(bare)), None)
                for tail, words in TAILS.items():
                    if not found and bare.endswith(tail):
                        head = bare[:-len(tail)]
                        found = EXACT.get(head) or next((phrase for pattern, phrase in DROP if pattern.match(head)), None)
                        found = found and found + words
                done = found and re.sub(r"\{(\d)\}", lambda m: show(links[int(m.group(1))]) if int(m.group(1)) < len(links) else "", found)
            out.append(done or LINK.sub(original, line))
            if re.search(r"[Dd]rop|defeat|[Oo]btained|reward", bare):
                for l in links:
                    i = target(l.group(1))
                    if i and i.split(":")[0] in ("monster", "area"):
                        reverse[i].append(name)
        return out

    for e in entries:
        fixed = []
        for b in e["b"]:
            if b[0] == "DROP":
                fixed += [["d", t] for t in drop_block(b[1])] if b[1] in drops else []
                for i in [i for i, names in reverse.items() if names and names[-1] == b[1]]:
                    reverse[i][-1] = e["id"]
            elif b[0] == "UNIQUES":
                if with_unique.get(b[1]):
                    fixed.append(["e", say("Уникальные предметы на этой основе", "Uniques on this base"), with_unique[b[1]]])
            else:
                fixed.append(b)
        e["b"] = fixed
    for e in entries:
        fixed = []
        for b in e["b"]:
            if b[0] != "DROPS":
                fixed.append(b)
                continue
            loot = [i for i in dict.fromkeys(reverse.get(e["id"], [])) if i in ids]
            if loot:
                fixed.append(["e", say("Что падает", "Drops"), loot])
            fixed.append(["p", say("Кроме особых предметов, с любого монстра может выпасть обычный дроп: снаряжение, валюта, камни и руны, доступные на уровне этой области. Шансы разработчики не раскрывают.",
                                   "Besides special items, any monster can drop common loot available at the area's level: gear, currency, gems and runes. The developers do not publish drop chances.")])
        e["b"] = fixed
    for name, a in areas.items():
        v = EN["world_areas"][a["keys"][0]]
        near = [area_of_key[c] for k in a["keys"] for c in EN["world_areas"][k]["connections"] if c in area_of_key]
        near += [n for n, o in areas.items() if any(k in EN["world_areas"][ok]["connections"] for ok in o["keys"] for k in a["keys"])]
        yes, no = say("есть", "yes"), say("нет", "no")
        # Боссы идут первыми.
        folk = sorted(monsters_in.get(name, ()), key=lambda i: (not re.search("босс|boss", ids[i]["c"]), i))
        a["entry"]["b"] = [b for b in (
            ["kv", [[say("Где", "Where"), act_name(a["act"])], [say("Уровень области", "Area level"), str(a["level"])], [say("Путевая точка", "Waypoint"), yes if a["way"] else no]]],
            ["e", say("Соседние локации", "Connected areas"), ["area:" + n for n in dict.fromkeys(near) if n != name]],
            ["e", say("Боссы и монстры", "Bosses and monsters"), folk],
            ["e", say("Особый дроп", "Special drops"), [i for i in dict.fromkeys(reverse.get(a["entry"]["id"], [])) if i in ids]]) if b[-1]]
        if a["town"]:
            a["entry"]["c"] += say(", город", ", town")

    sections = [("skill", "Умения", "Skills"), ("support", "Камни поддержки", "Support gems"), ("unique", "Уникальные предметы", "Unique items"), ("base", "Основы предметов", "Item bases"), ("mods", "Свойства предметов", "Item modifiers"),
                ("rune", "Руны и усилители", "Runes and augments"), ("currency", "Валюта и сущности", "Currency and essences"), ("maps", "Карты, ключи, реликвии", "Maps, keys, relics"), ("area", "Локации", "Areas"),
                ("monster", "Монстры и боссы", "Monsters and bosses"), ("node", "Пассивные узлы", "Passive nodes"), ("class", "Классы и вознесения", "Classes and ascendancies"), ("quest", "Вещи для заданий", "Quest items"), ("term", "Словарь терминов", "Glossary")]
    count = collections.Counter(e["s"] for e in entries)
    for e in entries:
        if not e["b"]:
            e["b"] = [["p", say("В данных игры описания нет.", "The game data has no description.")]]
    entries[:] = [e for e in entries if e["id"] != "area:Atlas"] + [e for e in entries if e["id"] == "area:Atlas"]
    out = {"sections": [[k, a if ru else b, count[k]] for k, a, b in sections], "mods": {k: v for k, v in used_mods.items() if v[1]}, "entries": entries}
    path = f"{ROOT}/ui/data/wiki-{code}.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    # Проверка: каждая ссылка должна вести на существующую статью.
    lost = collections.Counter(i for e in entries for b in e["b"] if b[0] == "e" for i in b[2] if i not in ids)
    lost.update(i for e in entries for b in e["b"] for i in re.findall(r"\{\{([^|{}]+)\|", json.dumps(b, ensure_ascii=False)) if i not in ids)
    double = [i for i, n in collections.Counter(e["id"] for e in entries).items() if n > 1]
    print(f"wiki-{code}.json: {os.path.getsize(path) // 1024} КБ, статей {len(entries)}", dict(count), "битых ссылок", len(lost), list(lost)[:6], "повторов", len(double), double[:5])
    foreign = [b[1] for e in entries for b in e["b"] if b[0] == "d" and not re.search("[а-яё]", re.sub(r"\{\{[^}]*\}\}", "", b[1]), re.I)]
    if ru:
        total = sum(1 for e in entries for b in e["b"] if b[0] == "d")
        print("  дроп: строк", total, "на английском", len(foreign), foreign[:4])
        print("  без картинки:", dict(collections.Counter(e["s"] for e in entries if "p" not in e)), "пустые:", dict(collections.Counter(e["s"] for e in entries if not e["b"])))


for language in ("ru", "en"):
    build(language)
