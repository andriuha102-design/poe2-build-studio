"""Докачивает с repoe-fork.github.io картинки предметов, у которых статья вики пока без картинки.
Собирать после этого заново: build_icons, build_data, build_ru, build_wiki.

Запуск из папки проекта: python -I -X utf8 tools/get_art.py
"""
import concurrent.futures
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

SITE, OUT = "https://repoe-fork.github.io/poe2/", "vendor/repoe/"


def get(path):
    for attempt in range(4):
        try:
            request = urllib.request.Request(SITE + urllib.parse.quote(path), headers={"User-Agent": "generic-client"})
            with urllib.request.urlopen(request, timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
        except OSError:
            pass
        time.sleep(1 + attempt * 2)
    return None


art = {}
for name in ("uniques", "base_items"):
    with open(OUT + name + ".json", encoding="utf-8") as f:
        art.update({v["name"]: (v.get("visual_identity") or {}).get("dds_file") or "" for v in json.load(f).values() if v.get("name")})
with open(OUT + "Russian/skill_gems.json", encoding="utf-8") as f:
    icons = {key.lower().replace("/gems/", "/gem/"): g.get("icon_dds_file") or "" for key, g in json.load(f).items()}
with open("ui/data/gems.json", encoding="utf-8") as f:
    art.update({g["n"]: icons.get(g["id"].lower().replace("/gems/", "/gem/")) or art.get(g["n"], "") for g in json.load(f)})
with open("ui/data/wiki-en.json", encoding="utf-8") as f:
    want = {art.get(e["n"], "") for e in json.load(f)["entries"] if "p" not in e}
have = {os.path.relpath(os.path.join(d, f), OUT).replace("\\", "/").lower() for d, _, files in os.walk(OUT + "Art") for f in files}
need = sorted({w[:-4] + ".webp" for w in want if w.endswith(".dds") and w[:-4].lower() + ".webp" not in have})
# Регистр букв в адресах отличается от регистра в данных, поэтому сверяемся со списком файлов папки.
real = {}
with concurrent.futures.ThreadPoolExecutor(8) as pool:
    folders = sorted({n.rsplit("/", 1)[0] + "/" for n in need})
    for folder, page in zip(folders, pool.map(get, folders)):
        for f in re.findall(r'href="\./([^"]+\.webp)"', (page or b"").decode("utf-8", "replace")):
            real[(folder + urllib.parse.unquote(f)).lower()] = folder + urllib.parse.unquote(f)
    paths = [real[n.lower()] for n in need if n.lower() in real]
    print(f"Картинок не хватает: {len(need)}, есть на сайте: {len(paths)}")
    size = 0
    for path, data in zip(paths, pool.map(get, paths)):
        if data and data[:4] == b"RIFF":
            os.makedirs(os.path.dirname(OUT + path), exist_ok=True)
            with open(OUT + path, "wb") as f:
                f.write(data)
            size += len(data)
print(f"Скачано {size / 1048576:.1f} МБ")
