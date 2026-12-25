"""Скачивает таблицы о монстрах и дропе с poe2wiki.net (публичный API, CC BY-NC-SA).

Запуск из папки проекта: python -I -X utf8 tools/get_wiki.py
Готовые таблицы кладёт в vendor/poe2wiki и повторно не качает.
"""
import concurrent.futures
import json
import os
import time
import urllib.parse
import urllib.request

API = "https://www.poe2wiki.net/w/api.php?"
OUT = "vendor/poe2wiki"
TABLES = {
    "items": ("name,class_id,rarity,metadata_id,drop_enabled,drop_level,drop_level_maximum,drop_areas,drop_monsters,drop_text,acquisition_tags",
              "drop_text IS NOT NULL OR drop_areas__full IS NOT NULL OR drop_monsters__full IS NOT NULL"),
}
PAGE = 500


def ask(**query):
    url = API + urllib.parse.urlencode({**query, "format": "json"})
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "PoE2BuildStudio-build-tool/1.0"})
            data = json.load(urllib.request.urlopen(request, timeout=40))
            if "error" not in data:
                return data
            problem = data["error"]
        except OSError as error:
            problem = error
        time.sleep(2 * (attempt + 1))
    raise SystemExit(f"{query}: {problem}")


def table(name):
    path = f"{OUT}/{name}.json"
    if os.path.exists(path):
        return name, "уже есть"
    fields, where = TABLES[name]
    rows = []
    while True:
        query = {"action": "cargoquery", "tables": name, "limit": PAGE, "offset": len(rows), "order_by": "_ID",
                 "fields": ",".join(f"{name}.{f}={f}" for f in fields.split(","))}
        if where:
            query["where"] = where
        part = [r["title"] for r in ask(**query)["cargoquery"]]
        rows += part
        if len(part) < PAGE:
            break
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False)
    return name, len(rows)


def monsters():
    """Таблица monsters на сайте пустая, поэтому берём исходный текст страниц монстров."""
    path = f"{OUT}/monster_pages.json"
    if os.path.exists(path):
        return "monster_pages", "уже есть"
    pages = {}
    for category in ("Category:Monsters", "Category:Unique monsters"):
        more = {}
        while more is not None:
            data = ask(action="query", generator="categorymembers", gcmtitle=category, gcmtype="page", gcmlimit=50,
                       prop="revisions", rvprop="content", rvslots="main", **more)
            for page in data.get("query", {}).get("pages", {}).values():
                if page.get("revisions"):
                    pages[page["title"]] = page["revisions"][0]["slots"]["main"]["*"]
            more = data.get("continue")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False)
    return "monster_pages", len(pages)


os.makedirs(OUT, exist_ok=True)
print(*monsters())
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    for result in pool.map(table, TABLES):
        print(*result)
