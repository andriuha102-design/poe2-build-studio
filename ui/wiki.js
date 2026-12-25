"use strict";
// Вики: статьи лежат в data/wiki-ru.json и data/wiki-en.json, их собирает tools/build_wiki.py (там же описан формат).

const wiki = { code: "", data: null, ids: new Map(), section: "skill", group: "", id: "", past: [], text: null };
const WIKI_PAGE = 120;
/** Статьи, чьи картинки стоят у разделов в меню. */
const WIKI_FACES = { skill: "skill:Lightning Arrow", support: "support:Chain I", unique: "unique:Headhunter", base: "base:Warbow", mods: "currency:Chaos Orb", rune: "rune:Desert Rune",
  currency: "currency:Divine Orb", maps: "maps:Waystone (Tier 15)", area: "maps:Simulacrum", monster: "unique:Mjölner", node: "class:Deadeye", class: "class:Titan", quest: "maps:Breachstone", term: "currency:Scroll of Wisdom" };

async function loadWiki() {
  if (wiki.code === lang.code) return;
  const code = lang.code, data = await loadJson(`wiki-${code}.json`);
  Object.assign(wiki, { code, data, ids: new Map(data.entries.map(e => [e.id, e])), text: null });
}

/** Закладки пользователя: номера статей в порядке добавления. */
const marks = { list: () => { try { return JSON.parse(localStorage.getItem("wiki-marks")) || []; } catch { return []; } },
  toggle(id) { const l = this.list(); localStorage.setItem("wiki-marks", JSON.stringify(l.includes(id) ? l.filter(x => x !== id) : [...l, id])); } };
/** Переход к статье с любого экрана. */
const goArticle = id => $("wiki").hidden ? guard(openWiki)(id) : showArticle(id);

/** Открывает вики: на статье, если id задан и такая есть, иначе там, где остановились. */
async function openWiki(id) {
  view("wiki");
  if (wiki.code !== lang.code) $("wiki-list").replaceChildren(h("p", { class: "hint pad" }, T("Загружаю…")));
  await loadWiki();
  if (!wiki.ids.has(wiki.id)) wiki.id = "";
  if (id && wiki.ids.has(id) && id !== wiki.id) {
    if (wiki.id) wiki.past.push(wiki.id);
    Object.assign(wiki, { id, section: wiki.ids.get(id).s, group: "" });
    $("wiki-find").value = "";
  }
  renderWiki();
}

const wikiArt = (e, size) => e?.p ? iconEl(e.p[0], e.p[1], size) : null;

function renderWiki() {
  renderSections();
  renderWikiList();
  renderArticle();
}

function renderSections() {
  const searching = $("wiki-find").value.trim().length > 1;
  const saved = marks.list().filter(id => wiki.ids.has(id)).length;
  $("wiki-sections").replaceChildren(...[...(saved || wiki.section === "marks" ? [["marks", T("Закладки"), saved]] : []), ...wiki.data.sections].map(([key, name, count]) => {
    const face = (key === "marks" ? h("span", { class: "star" }, "★") : wikiArt(wiki.ids.get(WIKI_FACES[key]), 34)) || h("span", { class: "icon", style: "width:34px;height:34px;background:none" });
    return h("button", { "aria-pressed": String(!searching && key === wiki.section), onclick: () => {
      $("wiki-find").value = "";
      wiki.section = key;
      wiki.group = "";
      renderSections();
      renderWikiList();
    } }, face, h("span", {}, name), h("small", {}, count.toLocaleString(lang.code)));
  }), h("p", { class: "hint" }, T("Данные игры версии {0}. Монстры и дроп: poe2wiki.net, лицензия CC BY-NC-SA.", versionName(TREE_VERSIONS[0]))));
}

// ---------- поиск и список ----------

/** Весь текст статей для поиска по содержимому: собирается при первом поиске. */
function wikiText() {
  return wiki.text ||= new Map(wiki.data.entries.map(e => {
    const parts = [];
    for (const b of e.b) {
      if (b[0] === "x") parts.push(...b[1], ...trStats(b[1]));
      else if (b[0] === "m") for (const tiers of b[2]) parts.push(wiki.data.mods[tiers[0][0]]?.[1]);
      else if (b[0] === "lv") parts.push(...b[1].t.flatMap(([, lines]) => lines.map(l => typeof l === "string" ? l : l[0])));
      else if (b[0] !== "e") parts.push(JSON.stringify(b[1]));
    }
    return [e.id, parts.join(" ").replace(/\[[^\[\]|]*\|([^\[\]]*)\]/g, "$1").replace(/\{\{[^|{}]*\|/g, "").toLowerCase()];
  }));
}

/** Отбрасывает русское окончание: «молния» находит и «молнии», и «молнией». */
const stem = w => /^[а-яё]{5,}$/.test(w) ? w.replace(/(ами|ями|ого|его|ыми|ими|[аеёиоуыэюяйьъ]{1,2})$/, "") : w;

function searchWiki(query) {
  const raw = query.toLowerCase().split(/\s+/).filter(Boolean), whole = raw.join(" "), words = raw.map(stem), text = wikiText(), found = [];
  for (const e of wiki.data.entries) {
    const names = [e.n.toLowerCase(), (e.e || "").toLowerCase()], both = names.join(" ");
    let rank = names.includes(whole) ? 0 : names.some(n => n.startsWith(whole)) ? 1 : names.some(n => words.every(w => n.includes(w))) ? 2 : 0;
    if (!rank && !names.includes(whole)) {
      const all = both + " " + e.c.toLowerCase() + " " + text.get(e.id);
      if (!words.every(w => all.includes(w))) continue;
      rank = words.every(w => (both + " " + e.c.toLowerCase()).includes(w)) ? 3 : 4;
    }
    found.push([rank, e]);
  }
  return found.sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length).map(x => x[1]);
}

const groupsOf = e => ["skill", "support"].includes(e.s) ? e.c.split(", ") : e.s === "mods" ? [] : [e.c.split(", ")[0]];

function renderWikiList() {
  const query = $("wiki-find").value.trim(), searching = query.length > 1, box = $("wiki-list");
  let found = searching ? searchWiki(query) : wiki.section === "marks" ? marks.list().map(id => wiki.ids.get(id)).filter(Boolean) : wiki.data.entries.filter(e => e.s === wiki.section);
  const select = $("wiki-group");
  select.hidden = true;
  if (!searching && wiki.section !== "marks") {
    const groups = [...new Set(found.flatMap(groupsOf))].filter(Boolean).sort((a, b) => a.localeCompare(b, lang.code));
    if (groups.length > 1) {
      select.hidden = false;
      fill(select, [["", T("Все")], ...groups.map(g => [g, g[0].toUpperCase() + g.slice(1)])], groups.includes(wiki.group) ? wiki.group : "");
    }
    if (select.value && !select.hidden) found = found.filter(e => groupsOf(e).includes(select.value));
    // Локации идут по порядку прохождения, остальное по алфавиту.
    if (wiki.section !== "area" && wiki.section !== "class") found.sort((a, b) => a.n.localeCompare(b.n, lang.code, { numeric: true }));
  }
  $("wiki-count").textContent = searching ? T("Найдено: {0}", found.length.toLocaleString(lang.code)) : "";
  const names = new Map(wiki.data.sections.map(s => [s[0], s[1]]));
  const row = e => h("button", { "data-id": e.id, "aria-current": String(e.id === wiki.id), title: e.e || e.n, onclick: () => showArticle(e.id) },
    wikiArt(e, 40), h("span", {}, e.n, h("small", {}, searching ? [names.get(e.s), e.c].filter(Boolean).join(": ") : e.c)));
  let shown = 0;
  const more = () => { box.append(...found.slice(shown, shown + WIKI_PAGE).map(row)); shown += WIKI_PAGE; };
  box.replaceChildren(found.length ? "" : h("p", { class: "hint pad" }, T("Ничего не найдено")));
  box.scrollTop = 0;
  more();
  const at = found.findIndex(e => e.id === wiki.id);
  if (at >= 0 && !searching) {
    while (shown <= at) more();
    box.children[at + 1 > box.childElementCount - 1 ? box.childElementCount - 1 : at].scrollIntoView({ block: "center" });
  }
  box.onscroll = () => { if (shown < found.length && box.scrollTop + box.clientHeight > box.scrollHeight - 600) more(); };
}

// ---------- статья ----------

function showArticle(id, back) {
  hideItemTip();
  if (!back && wiki.id && wiki.id !== id) wiki.past.push(wiki.id);
  wiki.id = id;
  const e = wiki.ids.get(id);
  if (e.s !== wiki.section && !(wiki.section === "marks" && marks.list().includes(id)) && $("wiki-find").value.trim().length < 2) { wiki.section = e.s; wiki.group = ""; renderSections(); renderWikiList(); }
  if (!$("wiki-list").childElementCount) renderWiki();
  document.querySelectorAll("#wiki-list button").forEach(b => b.setAttribute("aria-current", String(b.dataset.id === id)));
  renderArticle();
}

/** Текст игры: [Ключ|слово] — термин, {{id|слово}} — статья. */
function wikiRich(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(/\[([^\[\]|]*)(?:\|([^\[\]]*))?\]|\{\{([^|{}]+)\|([^{}]*)\}\}/g)) {
    out.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    const id = m[3] || "term:" + m[1], word = m[4] ?? m[2] ?? m[1];
    out.push(wiki.ids.has(id) && id !== wiki.id ? wikiLink(id, word) : word);
  }
  out.push(text.slice(at));
  return out;
}

function wikiLink(id, word) {
  const e = wiki.ids.get(id), a = h("button", { class: "link", onclick: () => goArticle(id) }, word);
  a.onmouseenter = () => showItemTip(a, [h("div", { class: "tip-name" }, wikiArt(e, 40), e.n), e.c ? h("div", { class: "tip-note" }, e.c) : null,
    e.s === "term" ? h("div", {}, e.b[0][1].replace(/\[[^\[\]|]*\|([^\[\]]*)\]/g, "$1").replace(/[\[\]]/g, "")) : null]);
  a.onmouseleave = hideItemTip;
  return a;
}

function wikiLinks(title, ids) {
  const LIMIT = 24, box = h("div", { class: "wiki-links" });
  const chip = id => {
    const e = wiki.ids.get(id);
    return h("button", { title: e.c, onclick: () => showArticle(id) }, wikiArt(e, 38), h("span", {}, e.n, e.s === "monster" || e.s === "area" ? h("small", {}, e.c) : null));
  };
  const draw = all => box.replaceChildren(...(all ? ids : ids.slice(0, LIMIT)).map(chip),
    !all && ids.length > LIMIT ? h("button", { class: "more", onclick: () => draw(true) }, T("Показать все: {0}", ids.length)) : "");
  draw(ids.length <= LIMIT + 6);
  return [h("h2", {}, title), box];
}

/** Характеристики умения на выбранном уровне камня. */
function wikiLevels({ n, r, t }) {
  const at = (v, i) => Array.isArray(v) ? v[i] : v, body = h("div", {});
  const line = (l, i) => {
    if (typeof l === "string") return l;
    let k = 0;
    return l[0] ? l[0].replace(/\0/g, () => at(l[1][k++], i)) : l[1][0][i];
  };
  const draw = i => body.replaceChildren(
    r.length ? h("dl", { class: "wiki-kv" }, r.map(([name, v]) => at(v, i) ? [h("dt", {}, name), h("dd", {}, at(v, i))] : null)) : "",
    ...t.flatMap(([name, lines]) => [name ? h("h3", {}, name) : "", ...lines.map(l => line(l, i)).filter(Boolean).map(s => h("div", { class: "item-mod" }, wikiRich(s)))]));
  if (n.length < 2) { draw(0); return [body]; }
  const start = Math.max(0, n.indexOf(20)), label = h("b", {}, String(n[start]));
  const slider = h("input", { type: "range", min: 0, max: n.length - 1, value: start, "aria-label": T("Уровень камня"), oninput: e => { label.textContent = n[e.target.value]; draw(Number(e.target.value)); } });
  draw(start);
  return [h("label", { class: "wiki-level" }, h("span", {}, T("Уровень камня") + " ", label), slider), body];
}

/** Список свойств: у каждого вида показываем лучшее, внутри все ступени. */
function wikiMods(title, groups) {
  return [h("h2", {}, title), h("div", { class: "wiki-mods" }, groups.map(tiers => {
    const mod = id => wiki.data.mods[id] || ["", id];
    return h("details", {}, h("summary", {}, h("span", {}, mod(tiers[0][0])[1].replace(/\[[^\[\]|]*\|([^\[\]]*)\]/g, "$1").replace(/[\[\]]/g, "")), h("small", {}, tiers.length > 1 ? T("ступеней: {0}", tiers.length) : T("ур. {0}", tiers[0][1]))),
      h("table", {}, h("tr", {}, h("th", {}, T("Уровень предмета")), h("th", {}, T("Название")), h("th", {}, T("Свойство"))),
        tiers.map(([id, level]) => h("tr", {}, h("td", {}, String(level)), h("td", {}, mod(id)[0]), h("td", {}, wikiRich(mod(id)[1]))))));
  }))];
}

const WIKI_BLOCKS = {
  p: b => h("p", {}, wikiRich(b[1])),
  i: b => h("p", { class: "legend" }, wikiRich(b[1])),
  h: b => h("h3", {}, b[1]),
  d: b => h("p", { class: "wiki-drop" }, h("b", {}, T("Где взять") + ". "), wikiRich(b[1])),
  kv: b => h("dl", { class: "wiki-kv" }, b[1].map(([k, v]) => [h("dt", {}, k), h("dd", {}, wikiRich(v))])),
  l: b => h("div", { class: "wiki-lines" }, b[1].map(s => h("div", {}, wikiRich(s)))),
  x: b => h("div", { class: "wiki-stats" }, statLines(b[1], "item-mod")),
  lv: b => h("div", { class: "wiki-lv" }, wikiLevels(b[1])),
  e: b => wikiLinks(b[1], b[2]),
  m: b => wikiMods(b[1], b[2]),
};

function renderArticle() {
  const box = $("wiki-article"), e = wiki.ids.get(wiki.id);
  box.scrollTop = 0;
  if (!e) {
    box.replaceChildren(h("div", { class: "wiki-start" }, h("h1", {}, T("Вики по Path of Exile 2")),
      h("p", {}, T("Предметы, умения, камни, локации, монстры и дроп. Выберите раздел слева или начните вводить название в поиске: он ищет по всем разделам, на русском и английском."))));
    return;
  }
  const section = wiki.data.sections.find(s => s[0] === e.s)[1];
  const big = e.p?.[0] === "items" ? h("div", { class: "wiki-art" }, bigArt(e.p[1])) : wikiArt(e, 88);
  box.replaceChildren(
    h("header", {}, big, h("div", {}, h("div", { class: "crumb" }, wiki.past.length ? [h("button", { class: "link", onclick: () => showArticle(wiki.past.pop(), true) }, T("Назад")), " · "] : null, section), h("h1", {}, e.n), h("p", {}, [e.e, e.c].filter(Boolean).join(" · "))),
      h("button", { class: "star", "aria-pressed": String(marks.list().includes(e.id)), title: T("Закладка"), "aria-label": T("Закладка"), onclick: () => { marks.toggle(e.id); renderSections(); if (wiki.section === "marks") renderWikiList(); renderArticle(); } }, marks.list().includes(e.id) ? "★" : "☆")),
    ...e.b.flatMap(b => WIKI_BLOCKS[b[0]](b)));
}
