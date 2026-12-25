"""Скачивает свежие данные игры: таблицы repoe-fork.github.io и список сайта торговли.

Запуск из папки проекта: python -I -X utf8 tools/get_repoe.py
Кладёт таблицы в vendor/repoe и vendor/trade_static.json.
"""
import concurrent.futures
import gzip
import json
import os
import time
import urllib.request

SITE, OUT = "https://repoe-fork.github.io/poe2/", "vendor/repoe"
ENGLISH = [
    "augments", "base_items", "flavour", "gem_tags", "item_classes", "keywords", "mods", "mods_by_base", "skills",
    "stat_translations/passive_skill_stat_descriptions", "stat_translations/stat_descriptions", "tags", "uniques", "world_areas",
]
RUSSIAN = [
    "ascendancies", "augments", "base_items", "characters", "flavour", "gem_tags", "item_classes", "keywords", "mods", "mods_by_base",
    "passive_skill_trees/Default", "skill_gems", "skills", "stat_translations/passive_skill_stat_descriptions", "stat_translations/stat_descriptions",
    "tags", "uniques", "world_areas",
]


def get(url):
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "generic-client", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(request, timeout=90) as r:
                data = r.read()
                return gzip.decompress(data) if r.headers.get("Content-Encoding") == "gzip" else data
        except OSError as error:
            problem = error
            time.sleep(1 + attempt * 3)
    raise SystemExit(f"Не удалось скачать {url}: {problem}")


def table(name):
    data = get(SITE + name + ".min.json")
    json.loads(data)
    os.makedirs(os.path.dirname(f"{OUT}/{name}"), exist_ok=True)
    with open(f"{OUT}/{name}.json", "wb") as f:
        f.write(data)
    return len(data)


names = ENGLISH + ["Russian/" + n for n in RUSSIAN]
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    print(f"Таблиц игры: {len(names)}, {sum(pool.map(table, names)) / 1048576:.0f} МБ")

# Список торговли нужен только вики, поэтому при сбое остаётся прежний.
try:
    fresh = get("https://www.pathofexile.com/api/trade2/data/static")
    if json.loads(fresh)["result"]:
        with open("vendor/trade_static.json", "wb") as f:
            f.write(fresh)
except (SystemExit, ValueError, KeyError) as error:
    print("Список торговли остался прежним:", error)
