"""Скачивает файлы Path of Building 2 (MIT), нужные для расчёта урона.

Запуск из папки проекта: python -I -X utf8 tools/get_pob.py [версия, например v0.28.0]
Кладёт их в vendor/pob, а данные для дерева, камней и предметов — ещё и в vendor/pob2; каждый файл сверяется с контрольной суммой git, готовые повторно не качаются.
"""
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request

REPO = "PathOfBuildingCommunity/PathOfBuilding-PoE2"
OUT = "vendor/pob"
NEED = re.compile(r"src/(Modules|Classes|Data)/.*\.lua|src/[^/]+\.lua|runtime/lua/.*\.lua|runtime/(lua51|lua-utf8)\.dll|LICENSE\.md")
TREE = re.compile(r"src/TreeData/(\d+)_(\d+)/(tree\.(?:lua|json)|skills_\d+_\d+_BC\d\.dds\.zst)")
OLDEST = (0, 4)  # более старые деревья программа не показывает


def get(url):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "generic-client"}), timeout=60) as r:
                return r.read()
        except OSError:
            if attempt == 4:
                raise
            time.sleep(1 + attempt * 2)


def sha(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def fetch(tag, item):
    path = os.path.join(OUT, item["path"])
    if os.path.exists(path):
        with open(path, "rb") as f:
            if sha(f.read()) == item["sha"]:
                return 0
    data = get(f"https://raw.githubusercontent.com/{REPO}/{tag}/{urllib.parse.quote(item['path'])}")
    if sha(data) != item["sha"]:
        raise SystemExit("Файл скачан с ошибкой: " + item["path"])
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return len(data)


tag = sys.argv[1] if len(sys.argv) > 1 else json.loads(get(f"https://api.github.com/repos/{REPO}/releases/latest"))["tag_name"]
tree = json.loads(get(f"https://api.github.com/repos/{REPO}/git/trees/{tag}?recursive=1"))["tree"]
blobs = [x for x in tree if x["type"] == "blob"]
trees = {}
for x in blobs:
    m = TREE.fullmatch(x["path"])
    if m and (int(m[1]), int(m[2])) >= OLDEST:
        trees.setdefault((int(m[1]), int(m[2])), {})[m[3]] = x
trees = {v: files for v, files in trees.items() if "tree.json" in files and "tree.lua" in files}
newest = max(trees)
# Листы иконок нужны только от новейшей версии.
items = [x for x in blobs if NEED.fullmatch(x["path"])] + [x for v, files in trees.items() for name, x in files.items() if v == newest or name.startswith("tree.")]
with concurrent.futures.ThreadPoolExecutor(16) as pool:
    total = sum(pool.map(lambda x: fetch(tag, x), items))

# Папка vendor/pob2 — вход для build_icons, build_data и build_ru.
FLAT = "vendor/pob2"
for folder in ("Bases", "Uniques"):
    os.makedirs(f"{FLAT}/{folder}", exist_ok=True)
    for x in items:
        if re.fullmatch(f"src/Data/{folder}/[^/]+\\.lua", x["path"]):
            shutil.copy(f"{OUT}/{x['path']}", f"{FLAT}/{folder}")
shutil.copy(f"{OUT}/src/Data/Gems.lua", FLAT)
shutil.copy(f"{OUT}/LICENSE.md", FLAT)
for (a, b) in trees:
    shutil.copy(f"{OUT}/src/TreeData/{a}_{b}/tree.json", f"{FLAT}/tree-{a}_{b}.json")
sheets = [name for name in trees[newest] if name.startswith("skills_")]
for name in os.listdir(FLAT):
    if name.startswith("skills_") and name not in sheets:
        os.remove(f"{FLAT}/{name}")
for name in sheets:
    shutil.copy(f"{OUT}/src/TreeData/{newest[0]}_{newest[1]}/{name}", FLAT)
with open(os.path.join(OUT, "version.txt"), "w") as f:
    f.write(tag)
print(f"{tag}: файлов {len(items)}, скачано {total / 1048576:.1f} МБ")
