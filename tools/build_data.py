"""Преобразует данные Path of Building 2 (vendor/pob2) в компактные JSON для ui/data.

Запуск: python -I tools/build_data.py <папка vendor/pob2> <папка ui/data>   (после tools/build_icons.py)
"""
import glob
import json
import math
import os
import re
import sys

SRC, OUT = sys.argv[1], sys.argv[2]
NO_RADIUS = 2147483647
with open(os.path.join(SRC, "..", "icons.json"), encoding="utf-8") as f:
    ICONS = json.load(f)


def dump(name, value):
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(path) // 1024} КБ")


# ---------- дерево ----------

def arc(cx, cy, r, a, b):
    """Короткая дуга между точками a и b вокруг центра: углы для canvas.arc."""
    t1 = math.atan2(a[1] - cy, a[0] - cx)
    t2 = math.atan2(b[1] - cy, b[0] - cx)
    if (t2 - t1) % (2 * math.pi) > math.pi:
        t1, t2 = t2, t1
    return [round(cx), round(cy), round(r), round(t1, 4), round(t2, 4)]


def edge_shape(n1, n2, orbit, groups, radii, pos):
    p1, p2 = pos[n1["skill"]], pos[n2["skill"]]
    if orbit and abs(orbit) < len(radii):
        r = radii[abs(orbit)]
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        dist = math.hypot(dx, dy)
        if 0 < dist < r * 2:
            perp = math.sqrt(r * r - dist * dist / 4) * (1 if orbit > 0 else -1)
            cx = p1[0] + dx / 2 + perp * dy / dist
            cy = p1[1] + dy / 2 - perp * dx / dist
            return arc(cx, cy, r, p1, p2)
    elif orbit == 0 and n1["group"] == n2["group"] and n1["orbit"] == n2["orbit"] and n1["orbit"]:
        g = groups[n1["group"] - 1]
        return arc(g["x"], g["y"], radii[n1["orbit"]], p1, p2)
    return []


def icon(o):
    """Номер иконки на листе: до 1000 — tree-small, с 1000 — tree-large."""
    return ICONS["tree"].get((o.get("icon") or "").lower())


def option(o):
    r = {"n": o.get("name"), "s": o.get("stats"), "i": icon(o)}
    if "effectId" in o:
        r["e"] = o["effectId"]
    if "unlockedBy" in o:
        r["u"] = o["unlockedBy"]
    return {k: v for k, v in r.items() if v is not None}


def build_tree(version):
    with open(f"{SRC}/tree-{version}.json", encoding="utf-8") as f:
        t = json.load(f)
    groups, nodes = t["groups"], t["nodes"]
    radii = t["constants"]["orbitRadii"]
    angles = t["constants"]["orbitAnglesByOrbit"]
    pos, out = {}, {}
    for n in nodes.values():
        g = groups[n["group"] - 1]
        a, r = angles[n["orbit"]][n["orbitIndex"]], radii[n["orbit"]]
        pos[n["skill"]] = (g["x"] + math.sin(a) * r, g["y"] - math.cos(a) * r)
    for n in nodes.values():
        x, y = pos[n["skill"]]
        kind = ("start" if n.get("classesStart") else
                "ascstart" if n.get("isAscendancyStart") else
                "image" if n.get("isOnlyImage") else
                "jewel" if n.get("isJewelSocket") or n.get("containJewelSocket") else
                "keystone" if n.get("isKeystone") else
                "notable" if n.get("isNotable") else
                "attr" if n.get("isAttribute") else "small")
        o = {"x": round(x), "y": round(y), "n": n["name"], "k": kind}
        if n.get("stringId"):
            o["sid"] = n["stringId"]
        if icon(n) is not None:
            o["i"] = icon(n)
        if n["stats"]:
            o["s"] = n["stats"]
        if n.get("ascendancyName"):
            o["a"] = n["ascendancyName"]
        if n.get("classesStart"):
            o["cs"] = n["classesStart"]
        if n.get("recipe"):
            o["r"] = n["recipe"]
        if n.get("sinister"):
            o["sinister"] = 1
        if n.get("isFreeAllocate"):
            o["free"] = 1
        if n.get("isQuestReward"):
            o["quest"] = 1
        if n.get("isMultipleChoiceOption"):
            o["choice"] = 1
        if n.get("isMultipleChoiceVariant"):
            o["variants"] = [option(v) for v in n["options"]]
        if n.get("isAttribute"):
            o["attrs"] = [option(v) for v in n["options"]]
        if n.get("isSwitchable"):
            o["sw"] = {k: option(v) for k, v in n["options"].items()}
        if n.get("unlockConstraint"):
            o["lock"] = {"a": n["unlockConstraint"].get("ascendancy"), "n": n["unlockConstraint"]["nodes"]}
        if n.get("variantRequirement"):
            o["need"] = [n["variantRequirement"]["nodeId"], n["variantRequirement"].get("effectId")]
        out[n["skill"]] = o
    edges, seen = [], set()
    for n in nodes.values():
        for c in n["connections"]:
            m = nodes.get(str(c["id"]))
            key = (min(n["skill"], c["id"]), max(n["skill"], c["id"]))
            if m is None or key in seen:
                continue
            seen.add(key)
            shape = edge_shape(n, m, c["orbit"], groups, radii, pos)
            edges.append([n["skill"], c["id"]] + shape)
    classes = [{
        "name": c["name"], "id": c["integerId"],
        "str": c["base_str"], "dex": c["base_dex"], "int": c["base_int"],
        "asc": [{"name": a["name"], "id": a["id"], "iid": a["internalId"]} for a in c["ascendancies"]],
    } for c in t["classes"]]
    dump(f"tree-{version}.json", {"version": version, "classes": classes, "nodes": out, "edges": edges})
    print(f"  узлов {len(out)}, связей {len(edges)}, классов {len(classes)}")


# ---------- камни ----------

def build_gems():
    with open(f"{SRC}/Gems.lua", encoding="utf-8") as f:
        text = f.read()
    gems = []
    for block in re.split(r'\n\t\["', text)[1:]:
        s = dict(re.findall(r'\n\t\t(\w+) = "((?:[^"\\]|\\.)*)"', block))
        num = dict(re.findall(r"\n\t\t(\w+) = (\d+)", block))
        gems.append({
            "n": s["name"].replace('\\"', '"'), "id": s["gameId"], "v": s["variantId"], "e": s["grantedEffectId"],
            "t": s.get("gemType", ""), "tags": s.get("tagString", ""),
            "req": [int(num.get(k, 0)) for k in ("reqStr", "reqDex", "reqInt")],
            "w": s.get("weaponRequirements", ""), "tier": int(num.get("Tier", 0)),
            "max": int(num.get("naturalMaxLevel", 20)),
            "i": ICONS["gems"].get(s["gameId"].lower().replace("/gems/", "/gem/"), -1),
        })
    gems.sort(key=lambda g: g["n"])
    dump("gems.json", gems)
    print(f"  камней {len(gems)}, из них поддержки {sum(g['t'] == 'Support' for g in gems)}, без иконки {sum(g['i'] < 0 for g in gems)}")


# ---------- предметы ----------

def build_bases():
    bases = []
    for path in sorted(glob.glob(f"{SRC}/Bases/*.lua")):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        for block in re.split(r"\nitemBases\[", text)[1:]:
            s = dict(re.findall(r'\n\t(\w+) = "((?:[^"\\]|\\.)*)"', block))
            if "name" not in s or "type" not in s:
                continue
            req = re.search(r"\n\treq = \{(.*?)\}", block)
            req = {k: int(v) for k, v in re.findall(r"(\w+) = (\d+)", req.group(1))} if req else {}
            b = {"n": s["name"], "t": s["type"], "st": s.get("subType", ""), "req": req}
            if b["n"] in ICONS["bases"]:
                b["p"] = ICONS["bases"][b["n"]]
            if s.get("implicit"):
                b["i"] = s["implicit"].replace('\\"', '"').split("\\n")
            bases.append(b)
    dump("bases.json", bases)
    print(f"  основ {len(bases)}")
    return {b["n"]: b for b in bases}


HEADER = re.compile(r"^(Version|Variant|League|Source|Limited to|Sockets|LevelReq|Radius|Implicits|Crafted|"
                    r"Selected [A-Za-z ]+|Has Alt Variant[A-Za-z ]*|Allow Duplicate Variants|Base Type Id|Item Level|Quality)(?:: ?(.*))?$")
KEEP = ("Limited to", "Sockets", "LevelReq", "Radius")


def tag_values(line, name):
    m = re.search(r"\{" + name + r":([\d,]+)\}", line)
    return {int(v) for v in m.group(1).split(",")} if m else None


def parse_unique(raw):
    """Раскладывает запись уникального предмета на актуальные варианты с чистым текстом."""
    lines = [l.strip() for l in raw.strip().split("\n") if l.strip()]
    title, rest = lines[0], lines[1:]
    head, versions, variants, body, base_lines = {}, [], [], [], []
    implicits = 0
    for line in rest:
        m = HEADER.match(line)
        if m:
            k, v = m.group(1), m.group(2) or ""
            if k == "Version":
                versions.append(v)
            elif k == "Variant":
                variants.append(v)
            elif k == "Implicits":
                implicits = int(v)
                body.append(None)
            else:
                head[k] = v
        elif not body and not base_lines:
            base_lines.append(line)
        else:
            body.append(line)
    if None in body:
        i = body.index(None)
        pre, body = body[:i], body[i + 1:]
        body = body[:implicits] + pre + body[implicits:]
    # «Current» — действующая версия; иначе PoB берёт последнюю в списке.
    version = versions.index("Current") + 1 if "Current" in versions else len(versions)
    live = [i for i, v in enumerate(variants, 1) if not re.match(r"Pre \d", v)]
    if "Current" in variants:
        live = [variants.index("Current") + 1]
    result = []
    for var in live or [0]:
        imp, exp = [], []
        for i, line in enumerate(body):
            vs, vr = tag_values(line, "version"), tag_values(line, "variant")
            if (vs and version and version not in vs) or (vr and var and var not in vr):
                continue
            clean = re.sub(r"\{[^{}]*\}", "", line).strip()
            if clean:
                (imp if i < implicits else exp).append(clean)
        label = f" ({variants[var - 1]})" if var and len(live) > 1 else ""
        result.append({"n": title, "l": label, "b": base_lines[0] if base_lines else "",
                       "h": [f"{k}: {head[k]}" for k in KEEP if head.get(k)], "i": imp, "m": exp})
    return result


def build_uniques(bases):
    items, no_base = [], []
    for path in sorted(glob.glob(f"{SRC}/Uniques/*.lua")):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        for raw in re.findall(r"\[\[(.*?)\]\]", text, re.S):
            if not raw.strip():
                continue
            for u in parse_unique(raw):
                base = bases.get(re.sub(r"^\{[^{}]*\}", "", u["b"]))
                if base is None:
                    no_base.append(f"{u['n']} / {u['b']}")
                    continue
                u["b"], u["t"], u["st"] = base["n"], base["t"], base["st"]
                if u["n"] in ICONS["uniques"]:
                    u["p"] = ICONS["uniques"][u["n"]]
                items.append(u)
    dump("uniques.json", items)
    print(f"  уникальных {len(items)}; без известной основы {len(no_base)}: {no_base[:8]}")


os.makedirs(OUT, exist_ok=True)
versions = sorted((os.path.basename(p)[5:-5] for p in glob.glob(f"{SRC}/tree-*.json")), key=lambda v: [int(x) for x in v.split("_")], reverse=True)
dump("versions.json", versions)
for v in versions:
    build_tree(v)
build_gems()
build_uniques(build_bases())
