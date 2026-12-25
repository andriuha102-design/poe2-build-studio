"use strict";
// Дерево пассивных умений: правила распределения (Passives) и рисование (TreeView).

class Passives {
  constructor(data) {
    this.version = data.version;
    this.classes = data.classes;
    this.edges = data.edges;
    this.nodes = new Map(Object.entries(data.nodes).map(([id, n]) => [Number(id), Object.assign(n, { id: Number(id) })]));
    this.links = new Map([...this.nodes.keys()].map(id => [id, []]));
    for (const [a, b] of data.edges) { this.links.get(a).push(b); this.links.get(b).push(a); }
  }

  bind(state) {
    this.s = state;
    const asc = state.asc?.name;
    // Некоторые вознесения (Abyssal Lich) используют узлы другого с заменой текста.
    this.ascKey = asc && ([...this.nodes.values()].some(n => n.a === asc) ? asc
      : [...this.nodes.values()].find(n => n.a && n.sw?.[asc])?.a);
    this.start = [...this.nodes.values()].find(n => n.cs?.includes(state.cls.name))?.id;
    this.ascStart = [...this.nodes.values()].find(n => n.k === "ascstart" && n.a === this.ascKey)?.id;
    this.visible = [...this.nodes.values()].filter(n => this.isVisible(n));
    this.shown = new Set(this.visible.map(n => n.id));
    for (const id of [this.start, this.ascStart]) if (id) state.nodes.add(id);
  }

  isVisible(n) {
    if (n.a) return n.a === this.ascKey;
    return !n.lock?.a || n.lock.a === this.s.asc?.name;
  }
  isRoot(id) { return id === this.start || id === this.ascStart; }
  has(id) { return this.s.nodes.has(id); }
  mode(id) { return this.s.ws.get(id) || 0; }

  /** Действующее имя и свойства узла с учётом класса, вознесения и выбранного варианта. */
  info(n) {
    const pick = n.sw?.[this.s.asc?.name] || n.sw?.[this.s.cls.name]
      || n.attrs?.find(a => a.n === this.s.attrs.get(n.id))
      || n.variants?.find(v => v.e === this.s.variants.get(n.id));
    return { name: pick?.n || n.n, stats: pick?.s || n.s || [], icon: pick?.i ?? n.i };
  }

  neighbours(id) {
    const a = this.nodes.get(id);
    return this.links.get(id).filter(to => {
      const b = this.nodes.get(to);
      if (!this.shown.has(to) || b.k === "image") return false;
      if (b.k === "start" && to !== this.start) return false;
      return (a.a || "") === (b.a || "") || id === this.start || to === this.start;
    });
  }

  blocked(n) {
    if (n.k === "image" || n.k === "start" || n.k === "ascstart") return "";
    if (n.lock && !n.lock.n.every(id => this.has(id)))
      return T("Сначала возьмите: {0}", n.lock.n.map(id => lang.name("node", this.nodes.get(id)?.n || id)).join(", "));
    if (n.need) {
      const [id, effect] = n.need, picked = this.s.variants.get(id);
      if (!this.has(id) || (effect && picked !== effect)) return T("Требуется другой выбор в узле «{0}»", lang.name("node", this.nodes.get(id)?.n));
    }
    return "";
  }

  /** Кратчайший путь новых узлов до target; ws — набор оружия, за чьи очки берём. */
  path(target, ws) {
    const n = this.nodes.get(target);
    if (this.has(target) || n.k === "image" || n.k === "start" || n.k === "ascstart" || this.blocked(n)) return null;
    if (n.free) return [target];
    if (n.a) ws = 0;
    const owned = id => this.has(id) && (!this.mode(id) || this.mode(id) === ws);
    const prev = new Map([[target, 0]]), queue = [target];
    for (let i = 0; i < queue.length; i++) {
      for (const to of this.neighbours(queue[i])) {
        if (prev.has(to)) continue;
        if (owned(to)) {
          const path = [];
          for (let id = queue[i]; id; id = prev.get(id)) path.push(id);
          return path;
        }
        if (this.has(to) || this.blocked(this.nodes.get(to))) continue;
        prev.set(to, queue[i]);
        queue.push(to);
      }
    }
    return null;
  }

  reachable() {
    const flood = ok => {
      // Бесплатные узлы доступны сами по себе и тоже служат началом пути.
      const seen = new Set([this.start, this.ascStart, ...[...this.s.nodes].filter(id => this.nodes.get(id)?.free)].filter(Boolean)), queue = [...seen];
      for (let i = 0; i < queue.length; i++)
        for (const to of this.neighbours(queue[i])) if (!seen.has(to) && this.has(to) && ok(to)) { seen.add(to); queue.push(to); }
      return seen;
    };
    const all = flood(id => !this.mode(id));
    for (const ws of [1, 2]) flood(id => !this.mode(id) || this.mode(id) === ws).forEach(id => all.add(id));
    return all;
  }

  allocate(target, ws, attr) {
    const path = this.path(target, ws);
    if (!path) return false;
    for (const id of path) {
      const n = this.nodes.get(id);
      this.s.nodes.add(id);
      if (ws && !n.a && !n.free) this.s.ws.set(id, ws);
      if (n.attrs) this.s.attrs.set(id, attr);
      if (n.variants && !this.s.variants.has(id)) this.s.variants.set(id, n.variants[0].e);
      if (n.choice) for (const parent of this.links.get(id)) for (const other of this.links.get(parent))
        if (other !== id && this.nodes.get(other).choice) this.drop(other);
    }
    return true;
  }

  drop(id) { this.s.nodes.delete(id); this.s.ws.delete(id); this.s.attrs.delete(id); this.s.variants.delete(id); }

  /** Узлы, которые уйдут вместе с target. Уже оторванные в импортированном билде не трогаем. */
  losses(target) {
    const before = this.reachable();
    this.s.nodes.delete(target);
    const after = this.reachable();
    this.s.nodes.add(target);
    return [target, ...[...before].filter(id => id !== target && !after.has(id))];
  }

  remove(target) {
    if (!this.has(target) || this.isRoot(target)) return false;
    this.losses(target).forEach(id => this.drop(id));
    return true;
  }

  /** Следующий вариант для узла характеристики или узла с выбором. */
  cycle(id) {
    const n = this.nodes.get(id);
    if (!this.has(id)) return false;
    if (n.attrs) {
      const list = n.attrs.filter(a => !a.u || a.u.some(u => this.has(u))).map(a => a.n);
      this.s.attrs.set(id, list[(list.indexOf(this.s.attrs.get(id)) + 1) % list.length]);
    } else if (n.variants) {
      const list = n.variants.map(v => v.e);
      this.s.variants.set(id, list[(list.indexOf(this.s.variants.get(id)) + 1) % list.length]);
      for (const m of this.nodes.values()) if (m.need?.[0] === id && this.has(m.id) && this.blocked(m)) this.remove(m.id);
    } else return false;
    return true;
  }

  /** Взятые узлы без связи с началом: помазания, самоцветы или путь, исчезнувший в новой версии. */
  detached() {
    const ok = this.reachable();
    return [...this.s.nodes].filter(id => this.shown.has(id) && !ok.has(id)).length;
  }

  counts() {
    const c = { main: 0, asc: 0, ws1: 0, ws2: 0, missing: 0 };
    for (const id of this.s.nodes) {
      const n = this.nodes.get(id);
      if (!n) { c.missing++; continue; }
      if (n.k === "start" || n.k === "ascstart" || n.free || n.choice) continue;
      if (n.a) c.asc++;
      else c[["main", "ws1", "ws2"][this.mode(id)]]++;
    }
    return c;
  }
}

// ---------- рисование ----------

const SIZE = { small: 34, attr: 34, notable: 56, keystone: 84, jewel: 54, start: 130, ascstart: 60, image: 0 };
// Наименьший радиус на экране в пикселях и наибольший в единицах дерева.
const GROW = { small: [9, 72], attr: [9, 72], notable: [12, 100], keystone: [15, 130], jewel: [11, 84], ascstart: [9, 72] };
const INK = {
  line: "#39464a", dot: "#4a5a5f", fill: "#1b2224", main: "#e0a83e", ws1: "#6cbf6a", ws2: "#b58be8",
  path: "#f4e3b5", lose: "#e2604f", found: "#4fd0e0", keystone: "#b9c4c3", text: "#14181a",
};
const ICON_PART = 0.86, MINI = 32;

/** Лист иконок, где каждая уже вырезана кругом: обрезать тысячи узлов при каждой перерисовке слишком долго. */
async function roundSheet([src, cell]) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = img.width;
  c.height = img.height;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = "destination-in";
  x.beginPath();
  for (let cy = cell / 2; cy < c.height; cy += cell) for (let cx = cell / 2; cx < c.width; cx += cell) {
    x.moveTo(cx + cell / 2, cy);
    x.arc(cx, cy, cell / 2 - 0.5, 0, 7);
  }
  x.fill();
  // Уменьшенная копия для общего плана: рисуется быстрее и чище.
  const m = document.createElement("canvas"), y = m.getContext("2d");
  m.width = c.width * MINI / cell;
  m.height = c.height * MINI / cell;
  y.imageSmoothingQuality = "high";
  y.drawImage(c, 0, 0, m.width, m.height);
  return { full: await createImageBitmap(c), mini: await createImageBitmap(m), cell };
}

class TreeView {
  constructor(canvas, tip, onChange) {
    this.canvas = canvas;
    this.tip = tip;
    this.onChange = onChange;
    this.ctx = canvas.getContext("2d");
    this.view = { x: 0, y: 0, k: 0.03 };
    this.ws = 0;
    this.attr = "Strength";
    this.found = new Set();
    this.hover = null;
    this.preview = new Set();
    this.sheets = {};
    for (const name of ["small", "large"]) roundSheet(SHEETS[name]).then(pic => { this.sheets[name] = pic; this.draw(); }).catch(console.error);
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 0.0014), e.offsetX, e.offsetY);
    }, { passive: false });
    canvas.addEventListener("pointerdown", e => {
      if (e.button === 2) return;
      this.drag = { x: e.offsetX, y: e.offsetY, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", e => this.move(e));
    canvas.addEventListener("pointerup", e => {
      const click = this.drag && !this.drag.moved;
      this.drag = null;
      if (click) this.click(this.pick(e.offsetX, e.offsetY));
    });
    canvas.addEventListener("pointerleave", () => this.setHover(null));
    canvas.addEventListener("contextmenu", e => {
      e.preventDefault();
      const n = this.pick(e.offsetX, e.offsetY);
      if (n && this.passives.cycle(n.id)) this.changed(n);
    });
  }

  show(passives, keepView) {
    this.passives = passives;
    this.setHover(null);
    if (!keepView) this.home();
    this.draw();
  }

  home() {
    const p = this.passives, pts = [...p.s.nodes].map(id => p.nodes.get(id)).filter(n => n && p.shown.has(n.id));
    const box = pts.length > 5 ? pts : p.visible;
    const xs = box.map(n => n.x), ys = box.map(n => n.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const w = this.canvas.clientWidth || 1000, h = this.canvas.clientHeight || 700;
    this.view = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.min(w / (x1 - x0 + 1600), h / (y1 - y0 + 1600), 0.2) };
  }

  resize() {
    const r = window.devicePixelRatio || 1, c = this.canvas;
    if (!c.clientWidth) return;
    c.width = c.clientWidth * r;
    c.height = c.clientHeight * r;
    this.draw();
  }

  zoom(f, sx = this.canvas.clientWidth / 2, sy = this.canvas.clientHeight / 2) {
    const v = this.view, k = Math.min(0.6, Math.max(0.012, v.k * f));
    const dx = sx - this.canvas.clientWidth / 2, dy = sy - this.canvas.clientHeight / 2;
    v.x += dx / v.k - dx / k;
    v.y += dy / v.k - dy / k;
    v.k = k;
    this.draw();
  }

  /** При отдалении узлы крупнее настоящих, чтобы иконки были видны; предел не даёт соседям слипаться. */
  radius(n) {
    const size = SIZE[n.k], [least, limit] = GROW[n.k] || [0, size];
    return Math.max(size, Math.min(limit, least / this.view.k));
  }

  pick(sx, sy) {
    const v = this.view;
    const x = (sx - this.canvas.clientWidth / 2) / v.k + v.x, y = (sy - this.canvas.clientHeight / 2) / v.k + v.y;
    let best = null, dist = Infinity;
    for (const n of this.passives.visible) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < Math.max(this.radius(n), 7 / v.k) && d < dist && n.k !== "image") { best = n; dist = d; }
    }
    return best;
  }

  move(e) {
    if (this.drag) {
      const dx = e.offsetX - this.drag.x, dy = e.offsetY - this.drag.y;
      if (this.drag.moved || Math.hypot(dx, dy) > 4) {
        this.view.x -= dx / this.view.k;
        this.view.y -= dy / this.view.k;
        this.drag = { x: e.offsetX, y: e.offsetY, moved: true };
        this.setHover(null);
        this.draw();
      }
      return;
    }
    this.setHover(this.pick(e.offsetX, e.offsetY), e.offsetX, e.offsetY);
  }

  setHover(n, x, y) {
    this.canvas.style.cursor = n ? "pointer" : "grab";
    if (n !== this.hover) {
      this.hover = n;
      const p = this.passives;
      this.preview = new Set(!n ? [] : p.has(n.id) ? (p.isRoot(n.id) ? [] : p.losses(n.id)) : p.path(n.id, this.ws) || []);
      this.renderTip(n);
      this.draw();
    }
    if (n) {
      const box = this.canvas.getBoundingClientRect(), t = this.tip;
      t.style.left = Math.min(x + 18, box.width - t.offsetWidth - 8) + "px";
      t.style.top = Math.max(8, Math.min(y + 18, box.height - t.offsetHeight - 8)) + "px";
    }
  }

  renderTip(n) {
    this.tip.hidden = !n;
    if (!n) return;
    const p = this.passives, info = p.info(n), own = p.has(n.id);
    const line = (cls, text) => Object.assign(document.createElement("div"), { className: cls, textContent: text });
    const title = line("tip-name " + n.k, n.k === "start" ? this.classTitle(n) : lang.name("node", info.name));
    if (info.icon !== undefined && n.k !== "start") { const [sheet, i] = nodeSheet(info.icon); title.prepend(iconEl(sheet, i, 40)); }
    const rows = [title];
    const jewel = n.k === "jewel" && this.jewelName?.(n.id);
    if (jewel) rows.push(line("tip-jewel", jewel));
    trStats(info.stats).forEach(s => rows.push(line("tip-stat", s)));
    if (n.r) rows.push(line("tip-note", T("Помазание: {0}", n.r.map(o => lang.name("oil", o)).join(", "))));
    if (p.isRoot(n.id) || n.k === "start") { /* начальные узлы не берутся и не снимаются */ }
    else if (own) {
      rows.push(line("tip-act", this.preview.size > 1 ? T("Клик снимет {0} узл. (−{0})", this.preview.size) : T("Клик снимет узел")));
      if (n.attrs || n.variants) rows.push(line("tip-act", T("Правая кнопка: другой вариант")));
    } else {
      const why = p.blocked(n);
      rows.push(line("tip-act", why || (this.preview.size ? T("Клик возьмёт: +{0}", this.preview.size)
        : p.links.get(n.id).length ? T("Пути к узлу нет") : n.sinister ? T("Открывается особым предметом, не очками") : T("Берётся помазанием, не очками"))));
    }
    this.tip.replaceChildren(...rows);
  }

  click(n) {
    if (!n) return;
    const p = this.passives;
    if (p.has(n.id) ? p.remove(n.id) : p.allocate(n.id, this.ws, this.attr)) this.changed(n);
  }

  changed(n) {
    this.onChange();
    this.hover = null;
    this.preview = new Set();
    this.renderTip(n);
    this.hover = n;
    this.draw();
  }

  search(text) {
    const q = text.trim().toLowerCase();
    this.found = new Set(q.length < 2 ? [] : this.passives.visible.filter(n => {
      if (n.k === "image") return false;
      const i = this.passives.info(n);
      return [i.name, lang.name("node", i.name), ...i.stats, ...trStats(i.stats)].some(s => s.toLowerCase().includes(q));
    }).map(n => n.id));
    this.draw();
    return this.found.size;
  }

  icon(at, x, y, half, alpha) {
    if (at === undefined) return;
    const [name, i] = nodeSheet(at), sheet = this.sheets[name];
    if (!sheet) return;
    const mini = half * 2 * this.view.k * (window.devicePixelRatio || 1) <= MINI, cell = mini ? MINI : sheet.cell, { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.drawImage(mini ? sheet.mini : sheet.full, i % SHEET_COLS * cell, Math.floor(i / SHEET_COLS) * cell, cell, cell, x - half, y - half, half * 2, half * 2);
    ctx.globalAlpha = 1;
  }

  /** Начало класса: символы его главных характеристик. Своих картинок у этих узлов в игре нет. */
  emblem(n, size, own) {
    const p = this.passives, { ctx } = this, cls = p.classes.find(c => n.cs.includes(c.name));
    const icons = p.attrIcons ||= Object.fromEntries([...p.nodes.values()].find(a => a.attrs).attrs.map(a => [a.n, a.i]));
    const best = Math.max(cls.str, cls.dex, cls.int);
    const list = [["Strength", cls.str], ["Dexterity", cls.dex], ["Intelligence", cls.int]].filter(a => a[1] === best).map(a => icons[a[0]]);
    const half = size * ICON_PART;
    list.forEach((at, i) => {
      ctx.save();
      if (list.length > 1) { ctx.beginPath(); ctx.rect(n.x - half + i * half * 2 / list.length, n.y - half, half * 2 / list.length, half * 2); ctx.clip(); }
      this.icon(at, n.x, n.y, half, own ? 1 : 0.75);
      ctx.restore();
    });
  }

  classTitle(n) {
    const p = this.passives, names = n.id === p.start ? [p.s.cls.name] : p.classes.map(c => c.name).filter(c => n.cs.includes(c));
    return names.map(c => lang.name("class", c)).join(" / ");
  }

  /** Названия классов пишем поверх узлов и ближе к пустому центру дерева. */
  classNames() {
    const { ctx, view: v, passives: p } = this;
    if (v.k < 0.06) return;
    ctx.font = `600 ${Math.max(44, 13 / v.k)}px 'Segoe UI'`;
    for (const n of p.visible) {
      if (n.k !== "start") continue;
      const own = n.id === p.start;
      const up = n.y > 0, y = n.y + (up ? -1 : 1) * (SIZE.start + 18);
      ctx.textBaseline = up ? "bottom" : "top";
      ctx.fillStyle = own ? "#f3d58f" : "#a9b5b4";
      ctx.fillText(this.classTitle(n), n.x, y);
    }
  }

  draw() {
    if (this.pending || !this.passives) return;
    this.pending = requestAnimationFrame(() => { this.pending = 0; this.paint(); });
  }

  paint() {
    const { ctx, canvas, view: v, passives: p } = this, r = window.devicePixelRatio || 1;
    const w = canvas.width / r, h = canvas.height / r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(v.k, v.k);
    ctx.translate(-v.x, -v.y);
    const mx = w / 2 / v.k + 300, my = h / 2 / v.k + 300;
    const inside = n => Math.abs(n.x - v.x) < mx && Math.abs(n.y - v.y) < my;
    const colour = id => INK[["main", "ws1", "ws2"][p.mode(id)]];

    // Связи группируем по цвету: один stroke на группу.
    const layers = new Map();
    for (const e of p.edges) {
      const a = p.nodes.get(e[0]), b = p.nodes.get(e[1]);
      if (!p.shown.has(a.id) || !p.shown.has(b.id) || a.k === "start" || b.k === "start" || a.k === "image" || b.k === "image") continue;
      if (!inside(a) && !inside(b)) continue;
      const own = p.has(a.id) && p.has(b.id);
      const near = id => this.preview.has(id) || p.has(id);
      const hot = (this.preview.has(a.id) && near(b.id)) || (this.preview.has(b.id) && near(a.id));
      const c = hot ? (own ? INK.lose : INK.path) : own ? colour(p.mode(a.id) ? a.id : b.id) : INK.line;
      if (!layers.has(c)) layers.set(c, []);
      layers.get(c).push([e, a, b]);
    }
    for (const [c, list] of [...layers].sort((a, b) => (b[0] === INK.line) - (a[0] === INK.line))) {
      ctx.beginPath();
      for (const [e, a, b] of list) {
        if (e.length > 2) {
          ctx.moveTo(e[2] + Math.cos(e[5]) * e[4], e[3] + Math.sin(e[5]) * e[4]);
          ctx.arc(e[2], e[3], e[4], e[5], e[6]);
        } else { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      }
      ctx.strokeStyle = c;
      ctx.lineWidth = c === INK.line ? Math.max(8, 0.8 / v.k) : Math.max(16, 2 / v.k);
      ctx.stroke();
    }

    ctx.imageSmoothingQuality = "medium";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const n of p.visible) {
      if (n.k === "image" || !inside(n)) continue;
      const own = p.has(n.id), size = this.radius(n), hot = this.preview.has(n.id);
      ctx.beginPath();
      if (n.k === "jewel") {
        ctx.moveTo(n.x, n.y - size); ctx.lineTo(n.x + size, n.y); ctx.lineTo(n.x, n.y + size); ctx.lineTo(n.x - size, n.y); ctx.closePath();
      } else if (n.k === "keystone") {
        for (let i = 0; i < 6; i++) ctx.lineTo(n.x + Math.sin(i * Math.PI / 3) * size, n.y - Math.cos(i * Math.PI / 3) * size);
        ctx.closePath();
      } else ctx.arc(n.x, n.y, size, 0, 7);
      ctx.fillStyle = own ? colour(n.id) : INK.fill;
      ctx.fill();
      ctx.strokeStyle = hot ? (own ? INK.lose : INK.path) : own ? "#fff3d2" : n.k === "keystone" || n.k === "notable" ? INK.keystone : INK.dot;
      ctx.lineWidth = hot ? Math.max(16, 2 / v.k) : n.k === "notable" || n.k === "keystone" ? 9 : 7;
      ctx.stroke();
      if (n.k === "start") this.emblem(n, size, own);
      else if (n.k !== "ascstart" && size * v.k > 2.5)
        this.icon(p.info(n).icon, n.x, n.y, size * (n.k === "jewel" ? 0.6 : ICON_PART), own || hot || n.free ? 1 : 0.6);
      if (this.found.has(n.id)) {
        ctx.beginPath(); ctx.arc(n.x, n.y, Math.max(size + 34, 7 / v.k), 0, 7);
        ctx.strokeStyle = INK.found; ctx.lineWidth = Math.max(14, 2.2 / v.k); ctx.stroke();
      }
      if (v.k > 0.24 && (n.k === "notable" || n.k === "keystone")) {
        ctx.fillStyle = own ? "#f3d58f" : "#a9b5b4"; ctx.font = `${Math.max(30, 11 / v.k)}px 'Segoe UI'`; ctx.fillText(lang.name("node", p.info(n).name), n.x, n.y + size + 34);
      }
    }
    this.classNames();
  }
}
