"use strict";

const $ = id => document.getElementById(id);

/** Создаёт элемент. Текст всегда вставляется как текст: данные билдов приходят с чужих сайтов. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on") || k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

// ---------- связь с программой ----------

const host = (() => {
  const wv = window.chrome?.webview;
  if (wv) {
    const waiting = new Map();
    let next = 1;
    wv.addEventListener("message", e => {
      if (e.data.files) return importFiles(e.data.files);
      if (e.data.drop) return onDrop(e.data.drop);
      if (e.data.worn) return onWorn(e.data.worn);
      if (e.data.nocopy) return onNoCopy();
      if (e.data.overlay) return cardAction(e.data.overlay);
      if (e.data.game) return onGame(e.data.game);
      if (e.data.step) return toggleStep(false);
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) w?.reject(new Error(e.data.error)); else w?.resolve(e.data.result);
    });
    return (op, args = {}) => new Promise((resolve, reject) => {
      waiting.set(next, { resolve, reject });
      wv.postMessage({ id: next++, op, ...args });
    });
  }
  // Интерфейс открыт в обычном браузере (для разработки): билды лежат в localStorage.
  const key = n => "build:" + n, ls = localStorage;
  const ops = {
    list: () => Object.keys(ls).filter(k => k.startsWith("build:")).map(k => ({ name: k.slice(6), time: "", head: ls[k].slice(0, 1500) })),
    load: a => ls[key(a.name)],
    exists: a => key(a.name) in ls,
    save: a => { ls[key(a.name)] = a.xml; },
    rename: a => { if (key(a.to) in ls) throw new Error(T("Билд с таким именем уже есть.")); ls[key(a.to)] = ls[key(a.name)]; delete ls[key(a.name)]; },
    delete: a => { delete ls[key(a.name)]; },
    folder: () => { throw new Error(T("Папка доступна только в программе.")); },
    lang: () => true,
    helper: () => true,
    overlay: () => true,
    step: () => true,
    "step-card": () => true,
    planner: () => { throw new Error(T("Отправить билд в игру можно только из программы.")); },
    nodes: () => { throw new Error(T("Расчёт доступен только в программе.")); },
    supports: () => { throw new Error(T("Расчёт доступен только в программе.")); },
    program: () => { throw new Error(T("Обновление доступно только в программе.")); },
    trade: () => { throw new Error(T("Сайт торговли открывается только из программы.")); },
    calc: () => { throw new Error(T("Расчёт доступен только в программе.")); },
    skills: () => { throw new Error(T("Расчёт доступен только в программе.")); },
    version: () => { throw new Error(T("Обновление доступно только в программе.")); },
    site: () => { throw new Error(T("Окно Mobalytics доступно только в программе.")); },
    fetch: () => { throw new Error(T("Импорт по ссылке доступен только в программе.")); },
  };
  return async (op, args = {}) => ops[op](args);
})();

let toastTimer;
function toast(text, bad) {
  const t = $("toast");
  t.textContent = text;
  t.className = bad ? "bad" : "";
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 3500);
}

// ---------- данные игры ----------

const cache = {};
const loadJson = name => cache[name] ||= fetch("data/" + name).then(r => r.json()).catch(e => { delete cache[name]; throw e; });
const passivesFor = async version => cache["p" + version] ||= new Passives(await loadJson(`tree-${version}.json`));

let gems = [], bases = new Map(), uniques = [];
const gemOf = el => gems.find(g => g.v === el.getAttribute("variantId")) || gems.find(g => g.id === el.getAttribute("gemId"))
  || gems.find(g => g.n === el.getAttribute("nameSpec"));

// ---------- диалоги ----------

function dialog(build, cls = "") {
  return new Promise(resolve => {
    const d = h("dialog", { class: cls });
    let result = null;
    const close = value => { result = value; d.close(); };
    d.append(...build(close));
    d.addEventListener("close", () => { d.remove(); resolve(result); });
    document.body.append(d);
    d.showModal();
  });
}

const confirmBox = (title, text, yes) => dialog(close => [
  h("h2", {}, title), h("p", {}, text),
  h("div", { class: "actions" }, h("button", { onclick: () => close(false) }, T("Отмена")), h("button", { class: "primary", onclick: () => close(true) }, yes)),
]);

/** Выбор из длинного списка с поиском по обоим языкам. filters: [[название, условие], ...] */
const pickBox = (title, all, label, note, filters = [], icon = null) => dialog(close => {
  all = [...all].sort((a, b) => label(a).localeCompare(label(b), lang.code));
  let filter = filters[0]?.[1] || (() => true);
  const list = h("div", { class: "list" });
  const search = h("input", { type: "search", placeholder: T("Начните вводить название"), "aria-label": T("Поиск"), autofocus: true });
  const render = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const found = all.filter(x => filter(x) && words.every(w => (label(x) + " " + x.n + " " + note(x)).toLowerCase().includes(w)));
    // Совпадения в названии важнее совпадений в описании.
    const rank = x => { const names = [label(x).toLowerCase(), x.n.toLowerCase()]; return names.some(n => n.startsWith(words[0])) ? 0 : names.some(n => words.every(w => n.includes(w))) ? 1 : 2; };
    if (words.length) found.sort((a, b) => rank(a) - rank(b));
    list.replaceChildren(...found.slice(0, 200).map(x => h("button", { title: x.n, onclick: () => close(x) }, icon ? icon(x) : null, h("span", {}, label(x)), h("small", {}, note(x)))),
      found.length > 200 ? h("p", { class: "hint", style: "padding:8px 12px" }, T("Ещё {0}: уточните поиск", found.length - 200)) : "",
      found.length ? "" : h("p", { class: "hint", style: "padding:8px 12px" }, T("Ничего не найдено")));
  };
  search.oninput = render;
  search.onkeydown = e => { if (e.key === "Enter") list.querySelector("button")?.click(); };
  const seg = segment(filters.map(([name, fn]) => [name, fn]), () => filter, fn => { filter = fn; render(); });
  render();
  return [h("h2", {}, title), h("div", { class: "row" }, search, filters.length > 1 ? seg : null), list,
    h("div", { class: "actions" }, h("button", { onclick: () => close(null) }, T("Отмена")))];
});

function segment(options, get, set, el = h("div", { class: "seg" })) {
  const draw = () => el.replaceChildren(...options.map(([name, value]) =>
    h("button", { type: "button", "aria-pressed": String(get() === value), onclick: () => { set(value); draw(); } }, name)));
  draw();
  return el;
}

const fill = (select, options, value) => {
  select.replaceChildren(...options.map(([v, text]) => h("option", { value: v }, text)));
  select.value = value;
};

// ---------- библиотека ----------

function brief(head) {
  const tag = head.match(/<Build\b[^>]*>/)?.[0] || "";
  const at = name => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] || "";
  const asc = at("ascendClassName");
  return [lang.name("class", asc && asc !== "None" ? asc : at("className")), at("level") && T("{0} уровень", at("level"))].filter(Boolean).join(", ");
}

/** Показывает один из экранов: home, editor или wiki. */
function view(name) {
  hideItemTip();
  for (const id of ["home", "editor", "compare", "helper", "wiki"]) $(id).hidden = id !== name;
  $("nav-build").hidden = !build;
  for (const [id, screen] of [["nav-builds", "home"], ["nav-build", "editor"], ["nav-compare", "compare"], ["nav-helper", "helper"], ["nav-wiki", "wiki"]]) $(id).setAttribute("aria-current", String(screen === name));
}

/** Лицо билда: оружие (или другая вещь с картинкой) и основные умения. */
function buildFace(b) {
  const arts = ["Weapon 1", "Weapon 2", "Body Armour", "Helmet"].map(slot => { const el = b.slotItem(slot), i = el && parseItem(Build.raw(el), bases); return i ? artOf(i) : undefined; });
  const main = b.groups.map(g => kids(g, "Gem").map(gemOf).find(g => g && !isSupport(g))).filter(Boolean);
  const [s, d, i] = main[0]?.req || [0, 0, 0];
  return { art: arts.find(a => a >= 0), gems: [...new Set(main)].slice(0, 6), tint: s > d && s > i ? "str" : d >= i && d ? "dex" : i ? "int" : "", stages: Math.max(b.itemSets.length, b.specs.length) };
}

let homeTurn = 0;
async function showHome() {
  const turn = ++homeTurn;
  await saving;
  build = null;
  view("home");
  const list = await host("list");
  const cards = list.map(b => {
    const face = h("div", { class: "face" }), gemsRow = h("div", { class: "gems" }), info = h("p", {}, brief(b.head));
    const el = h("li", { class: "frame" },
      h("button", { class: "open", onclick: guard(async () => openBuild(b.name, new Build(await host("load", { name: b.name })))) },
        face, h("div", { class: "about" }, h("h2", { title: b.name }, b.name), info, gemsRow)),
      h("button", { class: "quiet danger", "aria-label": T("Удалить {0}", b.name), onclick: guard(async () => {
        if (!await confirmBox(T("Удалить билд?"), T("«{0}» переместится в корзину Windows.", b.name), T("Удалить"))) return;
        await host("delete", { name: b.name });
        await showHome();
      }) }, T("Удалить")));
    return { b, el, face, gemsRow, info };
  });
  $("builds").replaceChildren(...cards.map(c => c.el),
    h("li", { class: "frame new" }, h("button", { id: "create", onclick: createBuild }, h("span", { class: "plus" }, "+"), h("h2", {}, T("Новый билд")), h("p", {}, T("Создать с нуля")))));
  // Картинки требуют полного файла билда, поэтому появляются следом за списком.
  for (const c of cards) {
    if (turn !== homeTurn) return;
    try {
      const f = buildFace(new Build(await host("load", { name: c.b.name })));
      c.face.className = "face " + f.tint;
      c.face.append(f.art >= 0 ? bigArt(f.art) : f.gems[0] ? iconEl("gems", f.gems[0].i, 128) : "");
      c.gemsRow.append(...f.gems.map(g => { const i = iconEl("gems", g.i, 40); i.title = gemName(g); return i; }));
      if (f.stages > 1) c.info.append(", " + T("этапов: {0}", f.stages));
    } catch (e) { console.warn(c.b.name, e.message); }
  }
}

const cleanName = s => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim().slice(0, 100);
async function freeName(base) {
  base = cleanName(base) || T("Билд");
  let name = base;
  for (let i = 2; await host("exists", { name }); i++) name = `${base} (${i})`;
  return name;
}

/** Открывает содержимое файла: планировщик PoE 2 (.build), XML или код Path of Building 2. */
const importText = (text, site) => importFiles([{ name: "", text }], site);
const importFiles = guard(async (files, site = "") => {
  let b, name, unknown = 0;
  const text = files[0].text;
  if (isPlanner(text)) {
    ({ build: b, name, unknown } = readPlanner(files, await passivesFor(TREE_VERSIONS[0])));
  } else {
    b = new Build(await decodeBuild(text));
    name = [b.ascName || b.className || T("Билд"), b.level, site].filter(Boolean).join(" ");
  }
  await saving;
  name = await freeName(name);
  await host("save", { name, xml: b.toXml() });
  await openBuild(name, b);
  toast(T("Билд импортирован и сохранён как «{0}».", name) + (unknown ? " " + T("Не распознано записей: {0}.", unknown) : ""));
  return true;
});

const readFile = guard(async file => {
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) throw new Error(T("Файл слишком большой для билда."));
  await importText(await file.text());
});

const importBuild = guard(async () => {
  const text = $("source").value.trim();
  if (!text) { $("source").focus(); throw new Error(T("Вставьте ссылку или код билда.")); }
  if (/^(https?:\/\/)?(www\.)?mobalytics\.gg\//i.test(text)) { await host("site", { url: text }); $("source").value = ""; return; }
  const btn = $("import");
  btn.disabled = true;
  btn.firstChild.data = T("Загружаю…");
  try {
    const isLink = !isPlanner(text) && text.length < 400 && /^(https?:\/\/|[\w-]+\.[a-z]{2,}\/)/i.test(text);
    const [code, site] = isLink ? await host("fetch", { url: text }) : [text, ""];
    if (await importText(code, site)) $("source").value = "";
  } finally {
    btn.disabled = false;
    btn.firstChild.data = T("Импортировать");
  }
});

const createBuild = guard(async () => {
  const p = await passivesFor(TREE_VERSIONS[0]);
  const picked = await dialog(close => {
    const cls = h("select", {}), asc = h("select", {}), level = h("input", { type: "number", min: 1, max: 100, value: 1 });
    const name = h("input", { type: "text", maxLength: 100, placeholder: T("Например, Ice Shot Deadeye") });
    fill(cls, p.classes.map(c => [c.name, lang.name("class", c.name)]), p.classes[0].name);
    const sync = () => fill(asc, [["", T("Без вознесения")], ...p.classes.find(c => c.name === cls.value).asc.map(a => [a.name, lang.name("class", a.name)])], "");
    cls.onchange = sync;
    sync();
    const row = (text, el) => h("label", { style: "display:grid;gap:4px" }, text, el);
    return [h("h2", {}, T("Новый билд")), row(T("Название"), name), row(T("Класс"), cls), row(T("Вознесение"), asc), row(T("Уровень"), level),
      h("div", { class: "actions" }, h("button", { onclick: () => close(null) }, T("Отмена")),
        h("button", { class: "primary", onclick: () => close({ name: name.value, cls: cls.value, asc: asc.value, level: clampLevel(level.value) }) }, T("Создать")))];
  });
  if (!picked) return;
  const b = Build.create(picked.cls, picked.asc, picked.level);
  const s = b.readSpec(p);
  p.bind(s);
  b.writeSpec(s, p.version);
  const name = await freeName(picked.name || picked.asc || picked.cls);
  await host("save", { name, xml: b.toXml() });
  await openBuild(name, b);
});

const clampLevel = v => Math.min(100, Math.max(1, Math.round(Number(v)) || 1));

// ---------- редактор ----------

let build = null, buildName = "", tab = "tree", passives = null, state = null, history = [], snapshot = "", saving = Promise.resolve();
let treeView;

async function openBuild(name, b) {
  build = b;
  buildName = name;
  history = [];
  snapshot = b.toXml();
  await loadTree();
  homeTurn++;
  view("editor");
  showTab("tree");
  renderBar();
  treeView.resize();
  treeView.show(passives);
  $("find").value = "";
  runSearch();
  recalc(true);
}

/** Сохраняет билд после каждой правки и запоминает прежнее состояние для отмены. quiet — правка не меняет расчёт. */
function commit(quiet) {
  const xml = build.toXml();
  if (xml === snapshot) return;
  history.push(snapshot);
  if (history.length > 60) history.shift();
  snapshot = xml;
  save();
  if (quiet !== true) { calc.skills = null; recalc(); }
}
function save() {
  const name = buildName, xml = snapshot;
  saving = saving.then(() => host("save", { name, xml })).catch(e => toast(T("Не удалось сохранить билд: {0}", e.message), true));
  $("undo").disabled = !history.length;
}

const undo = guard(async () => {
  if (!history.length) return;
  snapshot = history.pop();
  build = new Build(snapshot);
  save();
  await loadTree();
  renderBar();
  showTab(tab);
  treeView.show(passives, true);
  runSearch();
  calc.skills = null;
  recalc();
});

function showTab(name) {
  tab = name;
  hideItemTip();
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  for (const id of ["tree", "skills", "items", "plan", "shop", "info"]) $(id).hidden = id !== name;
  if (name === "tree") { treeView.resize(); renderTreeBar(); }
  if (name === "skills") renderSkills();
  if (name === "items") renderItems();
  if (name === "plan") renderPlan();
  if (name === "shop") renderShop();
  if (name === "info") renderInfo();
}

async function loadTree() {
  const v = build.spec.getAttribute("treeVersion");
  passives = await passivesFor(TREE_VERSIONS.includes(v) ? v : TREE_VERSIONS.at(-1));
  state = build.readSpec(passives);
  passives.bind(state);
}

function renderBar() {
  $("name").value = buildName;
  $("level").value = build.level;
  fill($("class"), passives.classes.map(c => [c.name, lang.name("class", c.name)]), state.cls.name);
  fill($("asc"), [["", T("Без вознесения")], ...state.cls.asc.map(a => [a.name, lang.name("class", a.name)])], state.asc?.name || "");
  $("undo").disabled = !history.length;
}

const versionName = v => v.replace("_", ".");

function renderTreeBar() {
  const version = build.spec.getAttribute("treeVersion") || "0_1";
  $("spec").hidden = build.specs.length < 2;
  fill($("spec"), build.specs.map((s, i) => [i, s.getAttribute("title") || T("Дерево {0}", i + 1)]), build.specIndex);
  fill($("version"), [...new Set([...TREE_VERSIONS, version])].map(v => [v, T("Версия {0}", versionName(v))]), version);
  const c = passives.counts();
  const point = (label, n) => h("span", {}, label + " ", h("b", {}, String(n)));
  $("points").replaceChildren(point(T("Пассивки"), c.main), ...(c.ws1 || c.ws2 ? [point(T("Набор 1"), c.ws1), point(T("Набор 2"), c.ws2)] : []), point(T("Вознесение"), c.asc));
  const notes = [];
  if (version !== passives.version) notes.push(T("Дерево версии {0} показано по данным {1}.", versionName(version), versionName(passives.version)));
  const loose = passives.detached();
  if (loose) notes.push(T("Узлов без связи с началом: {0}. Их могли дать помазание или самоцвет, либо путь изменился в новой версии.", loose));
  if (c.missing) notes.push(T("Не найдено узлов: {0}. Они сохранены в билде, но не видны.", c.missing));
  $("warn").textContent = notes.join(" ");
  $("warn").hidden = !notes.length;
}

function treeChanged() {
  build.writeSpec(state, passives.version);
  commit();
  renderTreeBar();
}

async function changeClass(clsName, ascName) {
  const cls = passives.classes.find(c => c.name === clsName);
  const newClass = cls !== state.cls, own = [...state.nodes].filter(id => passives.nodes.get(id) && !passives.isRoot(id));
  const lost = newClass ? own.length : own.filter(id => passives.nodes.get(id).a).length;
  if (lost && !await confirmBox(newClass ? T("Сменить класс?") : T("Сменить вознесение?"),
    T("Будет сброшено узлов дерева: {0}. Действие можно отменить.", lost), T("Сменить"))) return renderBar();
  if (newClass) { state.nodes.clear(); state.ws.clear(); state.attrs.clear(); state.variants.clear(); }
  else for (const id of [...state.nodes]) if (passives.nodes.get(id)?.a) passives.drop(id);
  state.nodes.delete(passives.start);
  state.cls = cls;
  state.asc = cls.asc.find(a => a.name === ascName) || null;
  passives.bind(state);
  // Узлы, открытые прежним вознесением, могли стать недоступны.
  for (const id of [...state.nodes]) if (passives.nodes.get(id) && !passives.shown.has(id)) passives.drop(id);
  treeChanged();
  renderBar();
  treeView.show(passives, true);
}

async function changeVersion(version) {
  const next = await passivesFor(version);
  const lost = [...state.nodes].filter(id => !next.nodes.has(id)).length;
  if (lost && !await confirmBox(T("Перенести билд на версию {0}?", versionName(version)),
    T("В этой версии нет {0} узлов билда, они будут удалены. Связанные с ними узлы могут остаться без пути. Действие можно отменить.", lost), T("Перенести"))) return renderTreeBar();
  const old = state;
  passives = next;
  state = { ...old, cls: next.classes.find(c => c.id === old.cls.id) || next.classes[0], asc: null };
  state.asc = state.cls.asc.find(a => a.iid === old.asc?.iid) || null;
  for (const id of [...state.nodes]) if (!next.nodes.has(id)) for (const m of [state.ws, state.attrs, state.variants]) m.delete(id);
  state.nodes = new Set([...state.nodes].filter(id => next.nodes.has(id)));
  passives.bind(state);
  treeChanged();
  renderBar();
  treeView.show(passives, true);
  runSearch();
}

/** После выбора набора включает дерево, умения и предметы того же этапа. */
async function stageChanged(set) {
  build.followStage(set.getAttribute("title"));
  await loadTree();
  build.nameClass(state.cls.name, state.asc?.name);
  commit();
  renderBar();
  renderTreeBar();
  treeView.show(passives);
  runSearch();
}

function runSearch() {
  const text = $("find").value, n = treeView.search(text);
  $("hits").textContent = text.trim().length < 2 ? "" : n ? T("Найдено: {0}", n) : T("Не найдено");
}

// ---------- умения ----------

/** Вкладки этапов (наборов) со стрелками. onPick получает id набора. */
function stageTabs(sets, active, onPick) {
  if (sets.length < 2) return null;
  const at = sets.indexOf(active), id = s => s.getAttribute("id");
  const step = (d, label, sign) => h("button", { class: "step", "aria-label": T(label), disabled: !sets[at + d], onclick: () => onPick(id(sets[at + d])) }, sign);
  return h("div", { class: "stages" },
    h("div", { class: "stage-list" }, sets.map((s, i) => h("button", { "aria-pressed": String(i === at), onclick: () => i !== at && onPick(id(s)) }, s.getAttribute("title") || T("Набор {0}", i + 1)))),
    step(-1, "Предыдущий этап", "‹"), step(1, "Следующий этап", "›"));
}

const gemName = g => lang.name("gem", g.n);
const gemIcon = g => iconEl("gems", g.i, 34);
const isSupport = g => g?.t === "Support";

function gemRow(el) {
  const gem = gemOf(el), attr = (k, d) => el.getAttribute(k) ?? d;
  const [s, d, i] = gem?.req || [0, 0, 0], tint = !gem ? "" : s >= d && s >= i && s ? "str" : d >= i && d ? "dex" : i ? "int" : "";
  const number = (key, max, label) => h("label", {}, h("span", {}, label), h("input", {
    type: "number", min: 0, max, value: attr(key, 0), "aria-label": label,
    onchange: e => { e.target.value = Math.min(max, Math.max(0, Math.round(Number(e.target.value)) || 0)); el.setAttribute(key, e.target.value); commit(); },
  }));
  const on = attr("enabled", "true") === "true";
  return h("div", { class: `gem ${isSupport(gem) ? "support" : ""} ${on ? "" : "off"}` },
    h("input", { type: "checkbox", checked: on, title: T("Включён"), "aria-label": T("Включён"), onchange: e => { el.setAttribute("enabled", e.target.checked); commit(); renderSkills(); } }),
    gem ? h("button", { class: "to-wiki", title: T("Открыть в вики"), "aria-label": T("Открыть в вики"), onclick: guard(() => openWiki((isSupport(gem) ? "support:" : "skill:") + gem.n)) }, iconEl("gems", gem.i, 36)) : iconEl("gems", -1, 36),
    h("div", { class: "gem-name" }, h("span", { class: tint, title: gem?.n || "" }, gem ? gemName(gem) : attr("nameSpec", T("Неизвестный камень"))), h("small", { title: trTags(gem?.tags) }, trTags(gem?.tags))),
    // У камней поддержки нет ни уровней, ни качества.
    isSupport(gem) ? h("span") : number("level", 40, T("Уровень")), isSupport(gem) ? h("span") : number("quality", 100, T("Качество")),
    h("button", { class: "quiet danger x", "aria-label": T("Убрать камень"), onclick: () => { el.remove(); commit(); renderSkills(); } }, "×"));
}

async function addGem(group) {
  const hasActive = kids(group, "Gem").some(g => !isSupport(gemOf(g)));
  const filters = [[T("Умения"), g => !isSupport(g)], [T("Поддержка"), isSupport]];
  const gem = await pickBox(T("Добавить камень"), gems, gemName, g => trTags(g.tags), hasActive ? filters.reverse() : filters, gemIcon);
  if (!gem) return;
  build.addGem(group, gem);
  commit();
  renderSkills();
}

function renderSkills() {
  const groups = build.groups;
  $("skills").replaceChildren(
    stageTabs(build.skillSets, build.skillSet, guard(async id => { build.skillSet = id; await stageChanged(build.skillSet); renderSkills(); })) || "",
    h("div", { class: "pane-head" },
      h("button", { class: "primary", onclick: guard(async () => {
        const gem = await pickBox(T("Новое умение"), gems.filter(g => !isSupport(g)), gemName, g => trTags(g.tags), [], gemIcon);
        if (!gem) return;
        build.addGem(build.addGroup(), gem);
        commit();
        renderSkills();
      }) }, T("Добавить умение"))),
    groups.length ? h("div", { class: "groups" }, groups.map(g => {
      const list = kids(g, "Gem"), first = list.map(gemOf).find(x => x && !isSupport(x));
      return h("article", { class: "group" },
        h("header", {},
          h("input", { type: "checkbox", checked: g.getAttribute("enabled") !== "false", title: T("Группа включена"), "aria-label": T("Группа включена"),
            onchange: e => { g.setAttribute("enabled", e.target.checked); commit(); } }),
          first ? iconEl("gems", first.i, 28) : null,
          h("input", { type: "text", value: (g.getAttribute("label") || "").replace(/\^(x[0-9a-f]{6}|\d)/gi, ""), placeholder: first ? gemName(first) : T("Название группы"), "aria-label": T("Название группы"),
            onchange: e => { g.setAttribute("label", e.target.value); commit(); } }),
          h("button", { class: "quiet danger", onclick: () => { g.remove(); commit(); renderSkills(); } }, T("Удалить"))),
        list.map(gemRow),
        h("footer", {}, h("button", { onclick: guard(() => addGem(g)) }, T("Добавить камень"))));
    })) : h("p", { class: "empty" }, T("Умений пока нет. Добавьте основное умение, затем камни поддержки к нему.")));
}

// ---------- снаряжение ----------

const HANDS = ["Bow", "Crossbow", "Quarterstaff", "Spear", "Talisman", "One Hand Mace", "Two Hand Mace", "One Hand Sword", "Two Hand Sword", "One Hand Axe", "Two Hand Axe",
  "Dagger", "Claw", "Flail", "Wand", "Staff", "Sceptre", "Trap", "Fishing Rod"];
const OFFHAND = ["Tower Shield", "Crest Shield", "Targe", "Buckler", "Focus", "Quiver"];
// Место слота в раскладке: x, y, ширина и высота в клетках инвентаря (клетка — 64 точки с шагом 72).
const SLOTS = [
  ["Weapon 1", "Оружие", HANDS, "", [12, 8, 2, 4]], ["Weapon 2", "Вторая рука", [...OFFHAND, ...HANDS], "", [428, 8, 2, 4]],
  ["Weapon 1 Swap", "Оружие, набор 2", HANDS, "", [12, 8, 2, 4]], ["Weapon 2 Swap", "Вторая рука, набор 2", [...OFFHAND, ...HANDS], "", [428, 8, 2, 4]],
  ["Helmet", "Шлем", ["Helmet"], "", [220, 0, 2, 2]], ["Body Armour", "Нагрудник", ["Body Armour"], "", [220, 136, 2, 3]],
  ["Gloves", "Перчатки", ["Gloves"], "", [84, 272, 2, 2]], ["Boots", "Сапоги", ["Boots"], "", [356, 272, 2, 2]],
  ["Amulet", "Амулет", ["Amulet"], "", [356, 128, 1, 1]], ["Ring 1", "Кольцо 1", ["Ring"], "", [148, 200, 1, 1]], ["Ring 2", "Кольцо 2", ["Ring"], "", [356, 200, 1, 1]],
  ["Belt", "Пояс", ["Belt"], "", [220, 336, 2, 1]],
  ["Flask 1", "Флакон здоровья", ["Flask"], "Life", [72, 408, 1, 2]], ["Flask 2", "Флакон маны", ["Flask"], "Mana", [432, 408, 1, 2]],
  ["Charm 1", "Оберег 1", ["Charm"], "", [180, 440, 1, 1]], ["Charm 2", "Оберег 2", ["Charm"], "", [252, 440, 1, 1]], ["Charm 3", "Оберег 3", ["Charm"], "", [324, 440, 1, 1]],
];

const BASE_KINDS = { Armour: "Броня", Evasion: "Уклонение", "Energy Shield": "Энергощит", Life: "Здоровье", Mana: "Мана" };
const uniqueRaw = u => ["Rarity: UNIQUE", u.n, u.b, ...u.h, "Implicits: " + u.i.length, ...u.i, ...u.m].join("\n");

const itemTitle = item => item.name === "New Item" || item.name === item.base ? lang.name("base", item.base)
  : bases.has(item.name) ? lang.name("base", item.name) : lang.name("unique", item.name);

const baseOf = item => bases.get((item.base || item.name).replace(/^(Superior|Exceptional) /, ""));
const isUnique = item => /^(UNIQUE|RELIC)$/.test(item.rarity);
/** Номер картинки: у уникального своя, у остальных по основе. */
const artOf = item => (isUnique(item) ? uniques.find(u => u.n === item.name)?.p : undefined) ?? baseOf(item)?.p;
const itemArt = (item, size) => artOf(item) >= 0 ? iconEl("items", artOf(item), size) : null;
const bigArt = (at, cls = "") => h("img", { src: `img/items/${at}.webp`, alt: "", draggable: false, class: "art " + cls });
const pickIcon = x => iconEl("items", x.p, 44);
/** Номер картинки для бледного силуэта в пустом слоте. */
function emptyArt(types, sub) {
  for (const t of types || []) for (const b of bases.values()) if (b.t === t && (!sub || b.st === sub) && b.p >= 0) return b.p;
}

/** Строки свойств; у дарованного умения показываем его иконку. */
const statLines = (lines, cls) => {
  const icons = lines.map(l => l.match(GRANTS)).filter(Boolean).map(m => gems.find(g => g.n === m[2]));
  return trStats(lines).map(text => {
    const gem = /^(Grants Skill|Дарует умение): /.test(text) && icons.shift();
    return h("div", { class: cls }, gem ? iconEl("gems", gem.i, 22) : null, text);
  });
};

function itemBody(item) {
  return [
    h("div", { class: "item-name " + item.rarity, title: item.name === "New Item" ? item.base : item.name }, itemTitle(item)),
    item.base && item.base !== item.name && item.name !== "New Item" ? h("div", { class: "item-base", title: item.base }, lang.name("base", item.base)) : null,
    item.props.map(p => h("div", { class: "item-prop" }, trProp(p))),
    item.implicits.length ? h("div", { class: "item-imp" }, statLines(item.implicits, "")) : null,
    statLines(item.mods, "item-mod"),
  ];
}

/** Подсказка со всеми свойствами предмета рядом с его слотом. */
function showItemTip(cell, content) {
  const tip = $("item-tip"), box = cell.getBoundingClientRect();
  tip.replaceChildren(...content.flat(Infinity).filter(Boolean));
  tip.hidden = false;
  const right = box.right + 10, left = box.left - tip.offsetWidth - 10;
  tip.style.left = (right + tip.offsetWidth < innerWidth - 8 ? right : Math.max(8, left)) + "px";
  tip.style.top = Math.max(8, Math.min(box.top, innerHeight - tip.offsetHeight - 8)) + "px";
}
const hideItemTip = () => { $("item-tip").hidden = true; };

/** Слот раскладки: картинка, рамка по редкости, гнёзда, требуемый уровень и поиск на сайте торговли. */
function slotCell(slot, title, types, sub, place) {
  const note = typeof slot === "string" && build.slotNote(slot);
  const el = build.slotItem(slot), raw = el && Build.raw(el), item = raw && parseItem(raw, bases);
  const at = item ? artOf(item) : emptyArt(types, sub), level = item && baseOf(item)?.req.level;
  const tip = () => [h("div", { class: "where" }, T(title)), item ? itemBody(item) : h("div", {}, el ? T("Предмет без описания") : note ? "" : T("Пусто")),
    item && item.runes.length ? h("div", { class: "item-prop" }, T("Руны: {0}", item.runes.map(r => lang.name("rune", r)).join(", "))) : null,
    note ? h("div", { class: "slot-note" }, note) : null, h("div", { class: "tip-act" }, T(el ? "Клик: изменить предмет" : "Клик: выбрать предмет"))];
  const name = item ? itemTitle(item) : T("Пусто");
  const cell = h("div", { class: `cell ${item ? "r-" + item.rarity : "vacant"} ${note && !item ? "advice" : ""}` },
    h("button", { class: "cell-open", "aria-label": `${T(title)}: ${name}`, onclick: guard(() => { hideItemTip(); return editItem(slot, title, types, sub); }) },
      at >= 0 ? bigArt(at) : item ? h("span", { class: "cell-name" }, name) : null,
      item && item.sockets ? h("span", { class: "sockets" }, Array.from({ length: Math.min(6, item.sockets) }, (_, i) => h("i", { class: item.runes[i] ? "full" : "" }))) : null),
    item && (isUnique(item) || baseOf(item)) ? h("button", { class: "trade", title: T("Найти на сайте торговли PoE 2"), "aria-label": T("Найти на сайте торговли PoE 2"),
      onclick: guard(() => host("trade", { name: isUnique(item) ? item.name : "", type: baseOf(item)?.n || "" })) }, scales(), h("span", {}, T("Торг"))) : null,
    level ? h("span", { class: "badge", title: T("Требуется уровень {0}", level) }, String(level)) : note && !item ? h("span", { class: "badge" }, "i") : null);
  if (place) {
    const [x, y, w, ht] = place;
    for (const [k, v] of Object.entries({ "--x": x, "--y": y, "--w": w * 64, "--h": ht * 64 })) cell.style.setProperty(k, v);
  }
  cell.onmouseenter = cell.onfocusin = () => showItemTip(cell, tip());
  cell.onmouseleave = cell.onfocusout = hideItemTip;
  return cell;
}

function scales() {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 20 20");
  path.setAttribute("d", "M10 2v15M6 17h8M3 5h14M4.500 5 2 11h5zM15.500 5 13 11h5zM2 11a2.500 2 0 0 0 5 0M13 11a2.500 2 0 0 0 5 0");
  svg.append(path);
  return svg;
}

async function editItem(slot, title, types, sub) {
  const fits = x => (!types || types.includes(x.t)) && (!sub || x.st === sub);
  const old = build.slotItem(slot);
  const result = await dialog(close => {
    const start = old ? Build.raw(old) : "", text = h("textarea", { spellcheck: false, value: start, "aria-label": T("Описание предмета") });
    const preview = h("div", { class: "preview" }), impact = h("div", { class: "impact" });
    const show = () => {
      const item = parseItem(text.value, bases);
      preview.replaceChildren(...(item ? [itemArt(item, 96), ...itemBody(item)].flat(Infinity).filter(Boolean) : [h("p", { class: "hint" }, text.value.trim()
        ? T("Не найдена строка Rarity. Скопируйте предмет из английской версии игры или выберите основу.")
        : T("Выберите основу или уникальный предмет. Можно вставить предмет, скопированный в игре через Ctrl+C."))]), impact);
      if (item && text.value !== start) itemImpact(slot, text.value, impact); else { impactTurn++; impact.replaceChildren(); }
    };
    const put = v => { text.value = v; show(); };
    text.oninput = show;
    show();
    return [h("h2", {}, T(title)),
      h("div", { class: "row" },
        h("button", { onclick: guard(async () => {
          const b = await pickBox(T("Основа предмета"), [...bases.values()].filter(fits), x => lang.name("base", x.n), x => [x.st.split("/").map(s => T(BASE_KINDS[s] || s)).join(", "), x.req.level && T("ур. {0}", x.req.level)].filter(Boolean).join(", "), [], pickIcon);
          if (b) put(["Rarity: RARE", "New Item", b.n, "Implicits: " + (b.i?.length || 0), ...(b.i || [])].join("\n") + "\n");
        }) }, T("Выбрать основу")),
        h("button", { onclick: guard(async () => {
          const u = await pickBox(T("Уникальный предмет"), uniques.filter(fits), x => lang.name("unique", x.n) + x.l, x => lang.name("base", x.b), [], pickIcon);
          if (u) put(uniqueRaw(u));
        }) }, T("Выбрать уникальный")),
        h("span", { class: "space" }),
        h("button", { class: "quiet", onclick: guard(async () => {
          const item = parseItem(text.value, bases);
          if (!item) return;
          close(null);
          await openWiki(isUnique(item) ? "unique:" + item.name : "base:" + baseOf(item)?.n);
        }) }, T("Открыть в вики"))),
      h("div", { class: "edit" }, text, preview),
      h("p", { class: "hint" }, T("Свойства пишите по одному в строке на английском, как в игре: +90 to maximum Life.")),
      h("div", { class: "actions" },
        old ? h("button", { class: "danger", onclick: () => close({ raw: "" }) }, T("Снять предмет")) : null, h("span", { class: "space" }),
        h("button", { onclick: () => close(null) }, T("Отмена")),
        h("button", { class: "primary", onclick: () => {
          if (!parseItem(text.value, bases)) return toast(T("Предмет не распознан: нужна строка Rarity."), true);
          close({ raw: text.value.split("\n").map(l => l.trim()).filter(Boolean).join("\n") });
        } }, T("Сохранить предмет")))];
  }, "wide");
  if (!result || (old && result.raw === Build.raw(old))) return;
  build.setSlot(slot, result.raw);
  commit();
  renderItems();
}

let weaponSet = 1;

function renderItems() {
  hideItemTip();
  const known = new Set(SLOTS.map(s => s[0]));
  const extra = build.slotNames().filter(n => !known.has(n)).map(n => [n, n, null]);
  const sockets = [...state.nodes].map(id => passives.nodes.get(id)).filter(n => n?.k === "jewel" && passives.shown.has(n.id));
  const shown = SLOTS.filter(([id]) => !id.startsWith("Weapon") || id.endsWith("Swap") === (weaponSet === 2));
  $("items").replaceChildren(
    stageTabs(build.itemSets, build.itemSet, guard(async id => { build.itemSet = id; await stageChanged(build.itemSet); renderItems(); })) || "",
    segment([[T("Набор 1"), 1], [T("Набор 2"), 2]], () => weaponSet, v => { weaponSet = v; renderItems(); }, h("div", { class: "seg sets", role: "group", "aria-label": T("Набор оружия") })),
    h("div", { class: "doll" }, shown.map(s => slotCell(...s))),
    extra.length ? h("h2", { class: "sub" }, T("Другие слоты")) : "",
    extra.length ? h("div", { class: "cells" }, extra.map(s => slotCell(...s))) : "",
    h("h2", { class: "sub" }, T("Самоцветы в дереве")),
    sockets.length ? h("div", { class: "cells" }, sockets.map((n, i) => slotCell(n.id, `${lang.name("node", passives.info(n).name)} ${i + 1}`, ["Jewel"])))
      : h("p", { class: "empty" }, T("Возьмите гнездо для самоцвета на дереве, и оно появится здесь.")));
}

// ---------- обзор ----------

function renderInfo() {
  $("info").replaceChildren(h("div", { class: "info" }, h("section", { id: "calc-panel" }),
    h("section", { class: "notes" }, h("div", { id: "advice" }), h("h2", {}, T("Заметки")),
      h("textarea", { value: build.notes, "aria-label": T("Заметки"), placeholder: T("Порядок прокачки, ротация, что купить первым"),
        oninput: debounce(e => { build.notes = e.target.value; commit(true); }) }))));
  drawCalcPanel();
  drawAdvice();
  loadSkillList();
}

function debounce(fn) {
  let t;
  const target = { run: null };
  const flush = () => { clearTimeout(t); target.run?.(); target.run = null; };
  const wrapped = e => { clearTimeout(t); target.run = () => fn(e); t = setTimeout(flush, 250); };
  // Уход с поля сохраняет последнюю правку сразу.
  document.addEventListener("focusout", flush);
  return wrapped;
}

/** Поиск не мешает печатать: запускается после короткой паузы. */
function debounceInput(fn) { let t; return () => { clearTimeout(t); t = setTimeout(guard(fn), 160); }; }

// ---------- запуск ----------

treeView = new TreeView($("canvas"), $("tip"), treeChanged);
treeView.jewelName = id => { const el = build.slotItem(id), i = el && parseItem(Build.raw(el), bases); return i && itemTitle(i); };
function renderSegments() {
  segment([[T("Общие очки"), 0], [T("Набор 1"), 1], [T("Набор 2"), 2]], () => treeView.ws, v => { treeView.ws = v; }, $("ws"));
  segment([[T("Сила"), "Strength"], [T("Ловкость"), "Dexterity"], [T("Интеллект"), "Intelligence"]], () => treeView.attr, v => { treeView.attr = v; }, $("attr"));
}

/** Меняет язык сразу, не закрывая билд. */
async function applyLanguage() {
  await host("lang", { value: lang.code });
  translatePage();
  renderSegments();
  const screen = ["home", "editor", "compare", "helper", "wiki"].find(id => !$(id).hidden) || "home";
  if (screen === "wiki") await openWiki(wiki.id);
  if (screen === "compare") await openCompare();
  if (screen === "helper") await openHelper();
  if (!build) return screen === "home" ? showHome() : undefined;
  renderBar();
  renderTreeBar();
  showTab(tab);
  drawCalc();
  treeView.show(passives, true);
  runSearch();
}
document.querySelectorAll("select.lang").forEach(s => { s.onchange = guard(async () => { lang.set(s.value); await applyLanguage(); }); });

$("import").onclick = importBuild;
$("source").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); importBuild(); } };
$("mobalytics").onclick = guard(() => host("site", { url: "" }));
$("open-file").onclick = () => $("file").click();
$("file").onchange = async e => { await readFile(e.target.files[0]); e.target.value = ""; };
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", e => { e.preventDefault(); if (e.dataTransfer.files.length) readFile(e.dataTransfer.files[0]); });
$("folder").onclick = guard(() => host("folder"));
$("nav-builds").onclick = guard(showHome);
$("nav-build").onclick = () => { view("editor"); showTab(tab); };
$("nav-compare").onclick = openCompare;
$("nav-helper").onclick = openHelper;
$("nav-update").onclick = openUpdate;
$("calc").onclick = () => showTab("info");
$("nav-wiki").onclick = guard(() => openWiki());
$("wiki-find").oninput = debounceInput(() => { renderSections(); renderWikiList(); });
$("wiki-find").onkeydown = e => { if (e.key === "Enter") document.querySelector("#wiki-list button")?.click(); };
$("wiki-group").onchange = e => { wiki.group = e.target.value; renderWikiList(); };
$("undo").onclick = undo;
$("export").onclick = guard(async () => {
  await navigator.clipboard.writeText(await encodeBuild(build.toXml()));
  toast(T("Код скопирован. Его можно вставить в Path of Building 2 или на pobb.in."));
});
$("name").onchange = guard(async e => {
  const to = cleanName(e.target.value), from = buildName;
  if (!to || to === from) { e.target.value = from; return; }
  await saving;
  try { await host("rename", { name: from, to }); buildName = to; } finally { e.target.value = buildName; }
});
$("level").onchange = e => { build.level = e.target.value = clampLevel(e.target.value); commit(); };
$("class").onchange = guard(() => changeClass($("class").value, ""));
$("asc").onchange = guard(() => changeClass(state.cls.name, $("asc").value));
$("spec").onchange = guard(async e => {
  build.specIndex = Number(e.target.value);
  await stageChanged(build.spec);
});
$("version").onchange = guard(e => changeVersion(e.target.value));
$("find").oninput = runSearch;
$("fit").onclick = () => { treeView.home(); treeView.draw(); };
document.querySelectorAll("[data-tab]").forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.code === "KeyZ" && build && !$("editor").hidden && !e.target.matches("textarea, input:not([type=checkbox])") && !document.querySelector("dialog")) { e.preventDefault(); undo(); }
});

guard(async () => {
  collectPage();
  const [g, b, u, words, versions] = await Promise.all(["gems.json", "bases.json", "uniques.json", "ru.json", "versions.json"].map(loadJson));
  TREE_VERSIONS.splice(0, TREE_VERSIONS.length, ...versions);
  lang.words = words;
  gems = g;
  bases = new Map(b.map(x => [x.n, x]));
  uniques = u;
  await applyLanguage();
  if (helper.on) await tellHelper();
  if (step.on || helper.on) await tellStep().catch(e => { step.on = false; toast(e.message, true); });
  // Новая версия программы: тихо отмечаем кнопку, ничего не скачивая.
  host("program").then(p => { if (p.newer) $("nav-update").classList.add("fresh"); }).catch(() => {});
})();
