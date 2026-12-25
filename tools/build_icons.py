"""Собирает иконки дерева и камней в листы ui/img/*.webp и указатель vendor/icons.json.

Запуск: python -I tools/build_icons.py <папка проекта>
Распаковку zstd и сжатых текстур (BC1, BC7) выполняет установленный Microsoft Edge без окна:
страница получает файлы с этого же компьютера, рисует листы и возвращает их обратно.
Запускать до tools/build_data.py.
"""
import glob
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.abspath(sys.argv[1])
POB, REPOE, IMG = (os.path.join(ROOT, *p) for p in (("vendor", "pob2"), ("vendor", "repoe"), ("ui", "img")))
# Листы новейшей версии дерева: мелкие иконки и крупные.
SHEETS = sorted(os.path.basename(p) for p in glob.glob(f"{POB}/skills_*.dds.zst"))
SMALL = [s for s in SHEETS if s.startswith("skills_64_")]
LARGE = [s for s in SHEETS if s not in SMALL]
TREES = sorted((os.path.basename(p)[5:-5] for p in glob.glob(f"{POB}/tree-*.json")), key=lambda v: [int(x) for x in v.split("_")], reverse=True)
COLS = 32

with open(f"{POB}/tree-{TREES[0]}.json", encoding="utf-8") as f:
    coords = json.load(f)["ddsCoords"]
index, sheets = {"cols": COLS, "tree": {}, "gems": {}}, {}
for name, files, cell, base in (("tree-small", SMALL, 64, 0), ("tree-large", LARGE, 128, 1000)):
    cells = []
    for file in files:
        for icon, at in coords[file].items():
            index["tree"][icon.lower()] = base + len(cells)
            # Место иконки: номер слоя или [x0, y0, x1, y1, номер слоя].
            cells.append([file, at[4] - 1, at[:4]] if isinstance(at, list) else [file, at - 1])
    sheets[name] = {"cell": cell, "cells": cells}
    assert base or len(cells) < 1000, "мелких иконок больше тысячи"
with open(f"{REPOE}/Russian/skill_gems.json", encoding="utf-8") as f:
    gems = json.load(f)
with open(f"{REPOE}/base_items.json", encoding="utf-8") as f:
    items = json.load(f)
found = [os.path.relpath(p, REPOE).replace(os.sep, "/") for p in glob.glob(f"{REPOE}/Art/**/*.webp", recursive=True)]
files = {p[:-5].lower(): p for p in found}
cells, place = [], {}
for gem, info in sorted(gems.items()):
    # У родовых камней нет иконки умения, для них берём рисунок самого камня.
    for art in (info.get("icon_dds_file"), items.get(gem, {}).get("visual_identity", {}).get("dds_file")):
        key = (art or "")[:-4].lower()
        if key in files:
            if key not in place:
                place[key] = len(cells)
                cells.append([files[key], -1])
            index["gems"][gem.lower().replace("/gems/", "/gem/")] = place[key]
            break
sheets["gems"] = {"cell": 64, "cells": cells}

# Предметы: картинки разной формы вписываем в квадрат целиком.
with open(f"{REPOE}/uniques.json", encoding="utf-8") as f:
    uniques = [u for u in json.load(f).values() if not u.get("is_alternate_art")]
pictures, place = [], {}
index["bases"], index["uniques"] = {}, {}
for section, entries in (("bases", sorted(items.values(), key=lambda i: i.get("release_state") != "released")), ("uniques", uniques)):
    for entry in entries:
        key = ((entry.get("visual_identity") or {}).get("dds_file") or "")[:-4].lower()
        if key not in files or "/gems/" in key or entry["name"] in index[section]:
            continue
        if key not in place:
            place[key] = len(pictures)
            pictures.append([files[key], -1])
        index[section][entry["name"]] = place[key]
# Остальные предметы (валюта, руны, карты, ключи) нужны только вики: номер картинки по её пути в игре.
for item in items.values():
    key = ((item.get("visual_identity") or {}).get("dds_file") or "")[:-4].lower()
    if key in files and ("/gems/" not in key or "/gems/uncut" in key) and "/skillicons/" not in key and key not in place:
        place[key] = len(pictures)
        pictures.append([files[key], -1])
index["art"] = place
sheets["items"] = {"cell": 96, "cells": pictures, "fit": True}
# Для крупных слотов нужны исходные картинки: они лежат отдельными файлами с тем же номером.
shutil.rmtree(f"{IMG}/items", ignore_errors=True)
os.makedirs(f"{IMG}/items")
for number, (file, _) in enumerate(pictures):
    shutil.copyfile(f"{REPOE}/{file}", f"{IMG}/items/{number}.webp")

PAGE = """<!doctype html><script>
const send = (path, body) => fetch(path, { method: "POST", body });
(async () => {
  const COLS = %d, sheets = %s, files = {};
  const gl = document.createElement("canvas").getContext("webgl2", { premultipliedAlpha: false, preserveDrawingBuffer: true });
  const bc1 = gl.getExtension("WEBGL_compressed_texture_s3tc"), bc7 = gl.getExtension("EXT_texture_compression_bptc");
  const prog = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, "#version 300 es\\nout vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=vec4(p*2.-1.,0,1);}"],
    [gl.FRAGMENT_SHADER, "#version 300 es\\nprecision highp float;in vec2 p;uniform sampler2D t;out vec4 c;void main(){c=texture(t,vec2(p.x,1.-p.y));}"]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  async function layer(file, i) {
    const f = files[file] ||= new DataView(await (await fetch("/pob/" + file)).arrayBuffer());
    const h = f.getUint32(12, true), w = f.getUint32(16, true), mips = Math.max(1, f.getUint32(28, true)), seven = file.includes("BC7");
    const size = m => Math.max(1, Math.ceil((w >> m) / 4)) * Math.max(1, Math.ceil((h >> m) / 4)) * (seven ? 16 : 8);
    let all = 0; for (let m = 0; m < mips; m++) all += size(m);
    if (148 + all * f.getUint32(140, true) !== f.byteLength) throw new Error("размер " + file);
    gl.canvas.width = w; gl.canvas.height = h; gl.viewport(0, 0, w, h);
    gl.compressedTexImage2D(gl.TEXTURE_2D, 0, seven ? bc7.COMPRESSED_RGBA_BPTC_UNORM_EXT : bc1.COMPRESSED_RGBA_S3TC_DXT1_EXT, w, h, 0, new Uint8Array(f.buffer, 148 + all * i, size(0)));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (gl.getError()) throw new Error("WebGL " + file + " " + i);
    return gl.canvas;
  }
  for (const [name, s] of Object.entries(sheets)) {
    const c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = COLS * s.cell; c.height = Math.ceil(s.cells.length / COLS) * s.cell;
    x.imageSmoothingQuality = "high";
    for (let i = 0; i < s.cells.length; i++) {
      const [file, n, box] = s.cells[i];
      const pic = n < 0 ? await createImageBitmap(await (await fetch("/repoe/" + encodeURI(file))).blob()) : await layer(file, n);
      const [x0, y0, x1, y1] = box || [0, 0, pic.width, pic.height];
      const k = s.fit ? Math.min(1, s.cell / pic.width, s.cell / pic.height) : 0, w = k ? pic.width * k : s.cell, h = k ? pic.height * k : s.cell;
      x.drawImage(pic, x0, y0, x1 - x0, y1 - y0, i %% COLS * s.cell + (s.cell - w) / 2, Math.floor(i / COLS) * s.cell + (s.cell - h) / 2, w, h);
    }
    await send("/out/" + name, await new Promise(r => c.toBlob(r, "image/webp", 0.86)));
  }
  await send("/done", "");
})().catch(e => send("/done", String(e)));
</script>""" % (COLS, json.dumps(sheets))
done, error = threading.Event(), []


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body=b"", kind="application/octet-stream", encoding=None):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        if encoding:
            self.send_header("Content-Encoding", encoding)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            return self.reply(PAGE.encode(), "text/html; charset=utf-8")
        known = {f"/pob/{f}": f"{POB}/{f}" for f in SMALL + LARGE}
        known.update({"/repoe/" + c[0].replace(" ", "%20"): f"{REPOE}/{c[0]}" for c in cells + pictures} if self.path.startswith("/repoe/") else {})
        if self.path not in known:
            return self.send_error(404)
        with open(known[self.path], "rb") as f:
            self.reply(f.read(), encoding="zstd" if self.path.startswith("/pob/") else None)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        name = self.path[5:]
        if self.path.startswith("/out/") and name in sheets:
            with open(f"{IMG}/{name}.webp", "wb") as f:
                f.write(body)
            print(f"{name}.webp: {len(sheets[name]['cells'])} иконок, {len(body) // 1024} КБ")
        elif self.path == "/done":
            if body:
                error.append(body.decode())
            done.set()
        self.reply()


os.makedirs(IMG, exist_ok=True)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
edge = next(p for p in (os.path.join(os.environ[v], r"Microsoft\Edge\Application\msedge.exe") for v in ("ProgramFiles(x86)", "ProgramFiles")) if os.path.exists(p))
profile = tempfile.mkdtemp(prefix="poe2-icons-")
browser = subprocess.Popen([edge, "--headless=new", "--no-first-run", f"--user-data-dir={profile}", f"http://127.0.0.1:{server.server_port}/"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ok = done.wait(80)
browser.terminate()
browser.wait()
shutil.rmtree(profile, ignore_errors=True)
if error or not ok:
    sys.exit("Не удалось собрать иконки: " + (error[0] if error else "время вышло"))
with open(f"{ROOT}/vendor/icons.json", "w", encoding="utf-8") as f:
    json.dump(index, f, separators=(",", ":"))
