"use strict";
// Помощники вокруг билда: расчёт показателей, сравнение, список покупок, план прокачки, обновление данных.

// ---------- расчёт ----------

const calc = { stats: null, before: null, skill: null, minion: false, warnings: [], skills: null, group: 0, error: "", busy: false, again: false, turn: 0 };

/** Показатели: ключ, название, единица, знаков после запятой, множитель. */
const CALC_STATS = {
  "Урон": [["DPS", "Урон в секунду"], ["AverageDamage", "Урон за удар"], ["Speed", "Ударов в секунду", "", 2], ["CritChance", "Шанс крита", "%", 1], ["CritMultiplier", "Множитель крита", "%", 0, 100], ["HitChance", "Шанс попасть", "%"]],
  "Защита": [["TotalEHP", "Эффективный запас здоровья"], ["Life", "Здоровье"], ["EnergyShield", "Энергощит"], ["Ward", "Рунный щит"], ["Armour", "Броня"], ["Evasion", "Уклонение"], ["EvadeChance", "Шанс уклониться", "%"],
    ["EffectiveBlockChance", "Шанс блока", "%"], ["FireResist", "Сопротивление огню", "%"], ["ColdResist", "Сопротивление холоду", "%"], ["LightningResist", "Сопротивление молнии", "%"], ["ChaosResist", "Сопротивление хаосу", "%"]],
  "Наибольший удар, который можно пережить": [["PhysicalMaximumHitTaken", "Физический"], ["FireMaximumHitTaken", "Огонь"], ["ColdMaximumHitTaken", "Холод"], ["LightningMaximumHitTaken", "Молния"], ["ChaosMaximumHitTaken", "Хаос"]],
  "Ресурсы": [["Mana", "Мана"], ["SpiritUnreserved", "Свободный дух"], ["LifeRegenRecovery", "Восстановление здоровья в секунду"], ["ManaRegenRecovery", "Восстановление маны в секунду"], ["EffectiveMovementSpeedMod", "Скорость бега", "%", 0, 100]],
};
const CALC_LINE = [["DPS", "Урон в секунду"], ["TotalEHP", "Запас прочности"], ["Life", "Здоровье"], ["EnergyShield", "Энергощит"], ["FireResist", "Огонь", "%"], ["ColdResist", "Холод", "%"], ["LightningResist", "Молния", "%"], ["ChaosResist", "Хаос", "%"]];

/** Полное название: вне своего раздела «Огонь» непонятно. */
const statTitle = (k, name) => k.endsWith("MaximumHitTaken") ? T("Выдержит удар: {0}", T(name).toLowerCase()) : T(name);
const statText = (v, unit = "", digits = 0, scale = 1) => (v * scale).toLocaleString(lang.code, { maximumFractionDigits: digits }) + unit;
/** Разница двух значений: зелёная, если стало больше, красная, если меньше. */
function statDelta(now, was, unit, digits = 0, scale = 1) {
  const d = ((now || 0) - (was || 0)) * scale;
  if (Math.abs(d) < 0.5 / 10 ** digits) return null;
  return h("span", { class: "delta " + (d > 0 ? "up" : "down") }, (d > 0 ? "+" : "−") + statText(Math.abs(d), unit, digits));
}

/** Пересчитывает билд после правки. Пока идёт расчёт, новые правки ждут одной общей очереди. */
let calcTimer;
function recalc(fresh) {
  clearTimeout(calcTimer);
  if (fresh) {
    Object.assign(calc, { stats: null, before: null, skill: null, warnings: [], skills: null, group: 0, error: "" });
    calc.turn++;
    drawCalc();
  }
  calcTimer = setTimeout(runCalc, fresh ? 50 : 300);
}

/** Дерева самых старых версий в программе нет: такой билд считаем на старейшем из имеющихся, как его и показывает редактор. */
async function calcXml(xml) {
  const b = new Build(xml), now = b.specIndex, last = TREE_VERSIONS.at(-1);
  const old = b.specs.flatMap((s, i) => TREE_VERSIONS.includes(s.getAttribute("treeVersion")) ? [] : [i]);
  if (!old.length) return xml;
  const p = await passivesFor(last);
  for (const i of old) {
    b.specIndex = i;
    const s = b.readSpec(p);
    s.nodes = new Set([...s.nodes].filter(id => p.nodes.has(id)));
    b.writeSpec(s, last);
  }
  b.specIndex = now;
  return b.toXml();
}
const askCalc = async (op, xml, group = 0) => JSON.parse(await host(op, { xml: await calcXml(xml), group }));
const bestSkill = list => list.reduce((a, b) => b.dps > (a?.dps || 0) ? b : a, null);

async function runCalc() {
  if (calc.busy) { calc.again = true; return; }
  if (!build) return;
  calc.busy = true;
  const turn = calc.turn, xml = build.toXml();
  drawCalc();
  try {
    let r = await askCalc("calc", xml, calc.group);
    // Если порядок умений изменился или у главного нет урона, выбираем умение заново.
    const moved = calc.group && r.skill.name !== calc.skill?.name;
    if (moved || (!calc.group && !r.stats.DPS)) {
      const all = await askCalc("skills", xml), pick = (moved && all.list.find(s => s.name === calc.skill?.name)) || bestSkill(all.list);
      if (turn === calc.turn) calc.skills = all.list;
      if (pick?.dps) r = await askCalc("calc", xml, pick.i);
    }
    if (turn === calc.turn) {
      if (calc.stats && calc.skill?.name === r.skill.name) calc.before = calc.stats; else calc.before = null;
      Object.assign(calc, { stats: r.stats, skill: r.skill, group: r.skill.i, minion: r.minion, warnings: [...new Set(r.warnings)], error: "" });
    }
  } catch (e) {
    if (turn === calc.turn) Object.assign(calc, { stats: null, error: e.message });
  }
  calc.busy = false;
  if (calc.again) { calc.again = false; runCalc(); }
  drawCalc();
}

function drawCalc() {
  const s = calc.stats;
  $("calc").classList.toggle("busy", calc.busy);
  $("calc").replaceChildren(...(s ? [
    h("span", { class: "calc-skill" }, calc.skill?.name ? skillTitle(calc.skill.name) : ""),
    ...CALC_LINE.filter(([k]) => k !== "EnergyShield" || s[k]).map(([k, name, unit]) => h("span", { class: "calc-stat" }, h("small", {}, T(name)), h("b", {}, statText(s[k] || 0, unit)), calc.before ? statDelta(s[k], calc.before[k], unit) : null)),
  ] : [h("span", { class: "muted" }, calc.error || T("Считаю урон и защиту…"))]));
  if (build && tab === "info" && !$("editor").hidden) drawCalcPanel();
}

const skillTitle = name => lang.name("gem", name);

const WARNINGS = [
  [/^You do not meet the (\w+) requirement of your total \w+ support gems\.?$/, m => T("Не хватает характеристики для камней поддержки: {0}", attrName(m[1]))],
  [/^You do not meet the (\w+) requirement of (.+)$/, m => T("Не хватает характеристики «{0}»: {1}", attrName(m[1]), nameAny(m[2]))],
  [/^Your unreserved (\w+) is negative$/, m => T("Зарезервировано больше, чем есть: {0}", { Spirit: T("Дух"), Mana: T("Мана"), Life: T("Здоровье") }[m[1]] || m[1])],
  [/^You do not have enough (\w+) to use: (.+)$/, m => T(m[1] === "Life" ? "Не хватает здоровья на умение: {0}" : "Не хватает маны на умение: {0}", nameAny(m[2]))],
  [/^You have too many gem groups allocated.*You have (\d+).*$/, m => T("Слишком много умений: {0}. В игре можно носить девять.", m[1])],
  [/^You have too many passive points allocated$/, () => T("Взято больше узлов дерева, чем даёт игра.")],
  [/^You have too many ascendancy points allocated$/, () => T("Взято больше восьми узлов вознесения.")],
  [/^You have (\d+) Weapon set (\d) passives available$/, m => T("Свободные очки набора оружия {1}: {0}", m[1], m[2])],
  [/^You have allocated (\d+) too many weapon set (\d) passives$/, m => T("Лишние очки набора оружия {1}: {0}", m[1], m[2])],
];
const attrName = a => ({ Strength: T("Сила"), Dexterity: T("Ловкость"), Intelligence: T("Интеллект") })[a] || a;
const nameAny = text => text.replace(/^New Item, /, "").split(", ").map(n => ["gem", "unique", "base"].map(k => lang.name(k, n)).find(x => x !== n) || n).join(", ");
const trWarning = line => { for (const [re, fn] of WARNINGS) { const m = line.match(re); if (m) return fn(m); } return line; };

/** Узлы характеристик, у которых не выбрано, что именно они дают. */
const unsetAttributes = () => [...state.nodes].filter(id => passives.nodes.get(id)?.attrs && !state.attrs.has(id));

/** Распределяет такие узлы: сначала закрывает нехватку для вещей и камней, остальное отдаёт главной характеристике. */
const fillAttributes = guard(async () => {
  const list = unsetAttributes(), s = calc.stats || {};
  const need = [["Strength", "Str"], ["Dexterity", "Dex"], ["Intelligence", "Int"]].map(([name, k]) => ({ name, lack: (s["Req" + k] || 0) - (s[k] || 0), req: s["Req" + k] || 0 }));
  const main = [...need].sort((a, b) => b.req - a.req)[0].name, count = {};
  for (const id of list) {
    const worst = need.reduce((a, b) => b.lack > a.lack ? b : a), pick = worst.lack > 0 ? worst : need.find(n => n.name === main);
    state.attrs.set(id, pick.name);
    pick.lack -= 5;
    count[pick.name] = (count[pick.name] || 0) + 1;
  }
  treeChanged();
  toast(T("Готово: {0}. Можно отменить.", Object.entries(count).map(([k, v]) => `${attrName(k)} ${v}`).join(", ")));
  drawCalcPanel();
});

async function loadSkillList() {
  if (calc.skills || calc.loading) return;
  calc.loading = true;
  const turn = calc.turn;
  try { const all = await askCalc("skills", build.toXml()); if (turn === calc.turn) calc.skills = all.list; } catch { /* причину уже показывает основной расчёт */ }
  calc.loading = false;
  if (build && tab === "info") drawCalcPanel();
}

function drawCalcPanel() {
  const box = $("calc-panel"), s = calc.stats;
  if (!box) return;
  if (!s) return box.replaceChildren(h("p", { class: "empty" }, calc.error || T("Считаю урон и защиту…")));
  const unset = unsetAttributes().length;
  const skills = calc.skills?.length ? calc.skills : calc.skill?.name ? [{ ...calc.skill, dps: s.DPS }] : [];
  const pick = h("select", { "aria-label": T("Главное умение"), onchange: e => { calc.group = Number(e.target.value); calc.skill = skills.find(x => x.i === calc.group); build.mainGroup = calc.group; commit(); recalc(); } });
  fill(pick, skills.map(x => [x.i, skillTitle(x.name) + (x.dps ? ": " + statText(x.dps) : "")]), calc.group);
  const row = ([k, name, unit, digits, scale]) => s[k] ? [h("dt", {}, T(name)), h("dd", {}, statText(s[k], unit, digits, scale), calc.before ? statDelta(s[k], calc.before[k], unit, digits, scale) : null)] : null;
  box.replaceChildren(
    h("label", { class: "calc-pick" }, T("Главное умение"), pick),
    fightPanel(),
    calc.minion ? h("p", { class: "hint" }, T("Урон наносят приспешники.")) : "",
    s.DPS ? "" : h("div", { class: "advice-box" }, T("Урон не посчитан: в билде нет подходящего оружия или умения, которое бьёт само.")),
    unset ? h("div", { class: "advice-box" }, h("p", {}, T("У {0} узлов дерева не выбрано, что они дают: силу, ловкость или интеллект. Расчёт из‑за этого занижен.", unset)),
      h("button", { class: "primary", onclick: fillAttributes }, T("Распределить по требованиям"))) : "",
    ...Object.entries(CALC_STATS).flatMap(([title, list]) => { const rows = list.map(row).filter(Boolean); return rows.length ? [h("h3", {}, T(title)), h("dl", {}, rows)] : []; }),
    h("h3", {}, T("Характеристики")),
    h("dl", {}, [["Str", "Сила"], ["Dex", "Ловкость"], ["Int", "Интеллект"]].map(([k, name]) => [h("dt", {}, T(name)),
      h("dd", { class: s[k] < (s["Req" + k] || 0) ? "lack" : "" }, statText(s[k] || 0), s["Req" + k] ? h("small", {}, " " + T("нужно {0}", s["Req" + k])) : null)])),
    calc.warnings.length ? h("h3", {}, T("На что обратить внимание")) : "",
    calc.warnings.length ? h("ul", { class: "warnings" }, calc.warnings.map(w => h("li", {}, trWarning(w)))) : "",
    h("p", { class: "hint" }, T("Считает Path of Building 2. Противника и заряды можно выбрать в «Условиях боя». Билды с сайтов часто без редких свойств вещей, тогда числа ниже настоящих.")));
}

/** Влияние предмета, который сейчас набирают в окне, на показатели билда. */
let impactTurn = 0;
async function itemImpact(slot, raw, box) {
  const turn = ++impactTurn;
  if (!calc.stats) return box.replaceChildren();
  box.replaceChildren(h("p", { class: "hint" }, T("Считаю, что изменится…")));
  await new Promise(r => setTimeout(r, 500));
  if (turn !== impactTurn || !build) return;
  try {
    const copy = new Build(build.toXml());
    copy.setSlot(slot, raw);
    const { stats } = await askCalc("calc", copy.toXml(), calc.group);
    if (turn !== impactTurn) return;
    const rows = [...Object.values(CALC_STATS).flat(), ["Str", "Сила"], ["Dex", "Ловкость"], ["Int", "Интеллект"]]
      .map(([k, name, unit, digits, scale]) => [statTitle(k, name), statDelta(stats[k], calc.stats[k], unit, digits, scale)]).filter(r => r[1]);
    box.replaceChildren(h("h3", {}, T("Что изменится")), rows.length ? h("dl", {}, rows.map(([name, d]) => [h("dt", {}, name), h("dd", {}, d)])) : h("p", { class: "hint" }, T("Показатели не изменятся.")));
  } catch { if (turn === impactTurn) box.replaceChildren(); }
}

// ---------- сравнение ----------

const compare = { a: ["", 0], b: ["", 0], builds: new Map(), turn: 0 };

/** Этапы билда: берём тот вид наборов, которых больше. */
function stagesOf(b) {
  const sets = [b.specs, b.itemSets, b.skillSets].reduce((a, c) => c.length > a.length ? c : a);
  return sets.map((s, i) => s.getAttribute("title") || T("Набор {0}", i + 1));
}
function applyStage(b, i) {
  const pick = sets => sets[Math.min(i, sets.length - 1)], sets = [b.specs, b.itemSets, b.skillSets].reduce((a, c) => c.length > a.length ? c : a);
  const title = sets[i]?.getAttribute("title");
  b.specIndex = Math.min(i, b.specs.length - 1);
  if (b.itemSets.length) b.itemSet = pick(b.itemSets).getAttribute("id");
  if (b.skillSets.length) b.skillSet = pick(b.skillSets).getAttribute("id");
  b.followStage(title);
  return b;
}

const openCompare = guard(async () => {
  await saving;
  view("compare");
  compare.builds.clear();
  const names = (await host("list")).map(b => b.name);
  if (!names.length) return $("compare-body").replaceChildren(h("p", { class: "empty" }, T("Сначала импортируйте или создайте билд.")));
  if (!names.includes(compare.a[0]) || (build && compare.a[0] !== buildName)) compare.a = [build ? buildName : names[0], 0];
  const stages = stagesOf(await compareLoad(compare.a[0]));
  if (!names.includes(compare.b[0]) || compare.a.join() === compare.b.join()) compare.b = stages.length > 1 ? [compare.a[0], stages.length - 1] : [names.find(n => n !== compare.a[0]) || names[0], 0];
  await drawCompare(names);
});

async function compareLoad(name) {
  if (!compare.builds.has(name)) compare.builds.set(name, await host("load", { name }));
  return new Build(compare.builds.get(name));
}

async function drawCompare(names) {
  const turn = ++compare.turn, sides = [];
  for (const side of [compare.a, compare.b]) {
    const b = await compareLoad(side[0]), stages = stagesOf(b);
    side[1] = Math.min(side[1], stages.length - 1);
    applyStage(b, side[1]);
    const p = await passivesFor(TREE_VERSIONS.includes(b.spec.getAttribute("treeVersion")) ? b.spec.getAttribute("treeVersion") : TREE_VERSIONS.at(-1));
    sides.push({ side, b, stages, p, s: b.readSpec(p) });
  }
  if (turn !== compare.turn) return;
  const head = sides.map(({ side, stages }) => {
    const name = h("select", { "aria-label": T("Билд"), onchange: guard(e => { side[0] = e.target.value; side[1] = 0; return drawCompare(names); }) });
    const stage = h("select", { "aria-label": T("Этап"), onchange: guard(e => { side[1] = Number(e.target.value); return drawCompare(names); }) });
    fill(name, names.map(n => [n, n]), side[0]);
    fill(stage, stages.map((s, i) => [i, s]), side[1]);
    stage.hidden = stages.length < 2;
    return h("div", { class: "side" }, name, stage);
  });
  const table = h("div", {}, h("p", { class: "hint" }, T("Считаю урон и защиту…")));
  $("compare-body").replaceChildren(h("div", { class: "versus" }, head[0], h("button", { class: "quiet", title: T("Поменять местами"), "aria-label": T("Поменять местами"), onclick: guard(() => { [compare.a, compare.b] = [compare.b, compare.a]; return drawCompare(names); }) }, "⇄"), head[1]),
    h("h2", {}, T("Показатели")), table,
    h("h2", {}, T("Снаряжение")), compareItems(...sides), h("h2", {}, T("Умения")), compareGems(...sides), h("h2", {}, T("Дерево")), compareTree(...sides));
  try {
    const results = [];
    for (const { b } of sides) {
      const xml = b.toXml(), { list } = await askCalc("skills", xml);
      if (turn !== compare.turn) return;
      const pick = list.find(s => s.dps && s.name === results[0]?.skill.name) || list.find(s => s.dps && s.i === b.mainGroup) || bestSkill(list);
      results.push(await askCalc("calc", xml, pick?.i || 0));
    }
    if (turn !== compare.turn) return;
    const [a, b] = results, rows = Object.values(CALC_STATS).flat().filter(([k]) => a.stats[k] || b.stats[k]);
    table.replaceChildren(h("table", { class: "versus-table" },
      h("tr", {}, h("th", {}), ...results.map(r => h("th", {}, r.skill.name ? skillTitle(r.skill.name) : "")), h("th", {}, T("Разница"))),
      rows.map(([k, name, unit, digits, scale]) => h("tr", {}, h("td", {}, statTitle(k, name)), h("td", {}, statText(a.stats[k] || 0, unit, digits, scale)), h("td", {}, statText(b.stats[k] || 0, unit, digits, scale)), h("td", {}, statDelta(b.stats[k], a.stats[k], unit, digits, scale) || "—")))));
  } catch (e) { if (turn === compare.turn) table.replaceChildren(h("p", { class: "empty" }, e.message)); }
}

function compareItems(a, b) {
  const rows = SLOTS.map(([slot, title]) => {
    const [x, y] = [a, b].map(s => { const el = s.b.slotItem(slot); return el ? Build.raw(el) : ""; });
    if (x === y) return null;
    return h("div", { class: "versus-row" }, h("small", {}, T(title)), ...[x, y].map(raw => itemChip(raw)));
  }).filter(Boolean);
  return rows.length ? h("div", {}, rows) : h("p", { class: "hint" }, T("Вещи одинаковые."));
}
function itemChip(raw) {
  const item = raw && parseItem(raw, bases);
  if (!item) return h("div", { class: "chip none" }, T("Пусто"));
  const el = h("div", { class: "chip r-" + item.rarity }, itemArt(item, 44), h("span", {}, itemTitle(item), item.base && item.name !== item.base && item.name !== "New Item" ? h("small", {}, lang.name("base", item.base)) : null));
  el.onmouseenter = () => showItemTip(el, itemBody(item));
  el.onmouseleave = hideItemTip;
  return el;
}

function compareGems(a, b) {
  // Ключ связки — основное умение; внутри смотрим, какие камни поддержки отличаются.
  const read = s => { const m = new Map(); for (const g of s.b.groups) { const list = kids(g, "Gem").map(gemOf).filter(Boolean), main = list.find(x => !isSupport(x)); if (main) m.set(main.n, { main, sup: new Map([...(m.get(main.n)?.sup || []), ...list.filter(isSupport).map(x => [x.n, x])]) }); } return m; };
  const [x, y] = [read(a), read(b)], rows = [];
  const chip = g => h("div", { class: "chip" }, iconEl("gems", g.i, 34), h("span", {}, gemName(g)));
  const cell = (own, other) => !own ? h("div", { class: "chip none" }, T("Нет")) : h("div", { class: "gem-list" }, chip(own.main), [...own.sup.values()].filter(g => !other?.sup.has(g.n)).map(chip));
  for (const name of new Set([...x.keys(), ...y.keys()])) {
    const [p, q] = [x.get(name), y.get(name)];
    if (p && q && p.sup.size === q.sup.size && [...p.sup.keys()].every(k => q.sup.has(k))) continue;
    rows.push(h("div", { class: "versus-row" }, h("small", {}, p && q ? T("Разная поддержка") : p ? T("Только слева") : T("Только справа")), cell(p, q), cell(q, p)));
  }
  return rows.length ? h("div", {}, rows) : h("p", { class: "hint" }, T("Умения одинаковые."));
}

function compareTree(a, b) {
  const list = (x, y) => [...x.s.nodes].filter(id => !y.s.nodes.has(id)).map(id => x.p.nodes.get(id)).filter(n => n && !["start", "ascstart", "image"].includes(n.k));
  const column = (x, y) => {
    const own = list(x, y), big = own.filter(n => n.k !== "small" && n.k !== "attr");
    return h("div", {}, h("p", { class: "muted" }, T("Своих узлов: {0}", own.length)), h("div", { class: "gem-list" }, big.map(n => {
      const info = Passives.prototype.info.call({ s: x.s }, n), [sheet, i] = nodeSheet(info.icon ?? -1);
      const el = h("div", { class: "chip" }, iconEl(sheet, i, 34), h("span", {}, lang.name("node", info.name)));
      el.onmouseenter = () => showItemTip(el, trStats(info.stats).map(t => h("div", { class: "tip-stat" }, t)));
      el.onmouseleave = hideItemTip;
      return el;
    })));
  };
  return h("div", { class: "versus-row wide" }, column(a, b), column(b, a));
}

// ---------- покупки ----------

/** Что нужно этапу билда: вещи, камни и руны. Ключ хранится в билде, когда вещь отмечена. */
function shoppingList() {
  const items = [], runes = new Map();
  const slots = [...SLOTS.map(([slot, title]) => [slot, T(title)]), ...build.slotNames().filter(n => !SLOTS.some(s => s[0] === n)).map(n => [n, n]),
    ...[...state.nodes].filter(id => passives.nodes.get(id)?.k === "jewel" && passives.shown.has(id)).map(id => [id, T("Самоцвет в дереве")])];
  for (const [slot, title] of slots) {
    const el = build.slotItem(slot), item = el && parseItem(Build.raw(el), bases);
    if (!item) continue;
    items.push({ key: `${slot}|${item.name}|${item.base}`, item, title, level: baseOf(item)?.req.level || 0 });
    for (const r of item.runes) runes.set(r, (runes.get(r) || 0) + 1);
  }
  const skills = new Map(), supports = new Map();
  for (const g of build.groups) for (const el of kids(g, "Gem")) {
    const gem = gemOf(el);
    if (gem) (isSupport(gem) ? supports : skills).set(gem.n, gem);
  }
  return { items, runes: [...runes].map(([name, count]) => ({ key: "rune|" + name, name, count })),
    skills: [...skills.values()].map(gem => ({ key: "gem|" + gem.n, gem })), supports: [...supports.values()].map(gem => ({ key: "gem|" + gem.n, gem })) };
}

/** Статья вики о вещи: у уникальной своя, у остальных об основе. */
const itemArticle = item => wiki.ids.get(isUnique(item) ? "unique:" + item.name : "base:" + baseOf(item)?.n);
/** Монстры и локации, названные в тексте о дропе. */
const dropPlaces = e => [...new Set((e?.b || []).filter(b => b[0] === "d").flatMap(b => [...b[1].matchAll(/\{\{((?:monster|area):[^|{}]+)\|/g)].map(m => m[1])))].filter(id => wiki.ids.has(id));

let shopMissing = false;
const renderShop = guard(async () => {
  const box = $("shop"), opened = build;
  if (wiki.code !== lang.code) box.replaceChildren(h("p", { class: "empty" }, T("Загружаю…")));
  await loadWiki();
  if (build !== opened || tab !== "shop") return;
  const need = shoppingList(), all = [...need.items, ...need.skills, ...need.supports, ...need.runes], own = build.owned;
  const done = all.filter(x => own.has(x.key)).length;
  const line = (x, icon, name, note, ...acts) => {
    if (shopMissing && own.has(x.key)) return null;
    return h("div", { class: "shop-row " + (own.has(x.key) ? "have" : "") },
      h("input", { type: "checkbox", checked: own.has(x.key), "aria-label": T("Уже есть: {0}", name), onchange: e => { build.own(x.key, e.target.checked); commit(true); renderShop(); } }),
      icon, h("div", { class: "shop-name" }, h("span", {}, name), h("small", {}, note)), ...acts);
  };
  const toWiki = id => wiki.ids.has(id) ? h("button", { class: "quiet", onclick: () => openWiki(id) }, T("Вики")) : null;
  const gemLine = x => {
    const support = isSupport(x.gem), tier = x.gem.tier;
    const note = support ? (tier ? T("неогранённый камень поддержки, ступень {0}", tier) : T("особый камень поддержки"))
      : tier ? T("неогранённый камень умения {0} уровня или выше, с {1} уровня персонажа", tier, gemNeeds(x.gem)) : T("умение от вещи или вознесения");
    return line(x, iconEl("gems", x.gem.i, 44), gemName(x.gem), note, toWiki((support ? "support:" : "skill:") + x.gem.n));
  };
  const itemLine = x => {
    const e = itemArticle(x.item), places = isUnique(x.item) ? dropPlaces(e) : [];
    const el = line(x, itemArt(x.item, 52) || h("span", { class: "icon", style: "width:52px;height:52px" }), itemTitle(x.item), [x.title, x.level && T("ур. {0}", x.level), places.length ? "" : isUnique(x.item) ? T("падает с любых монстров") : T("редкая или обычная вещь: важны свойства")].filter(Boolean).join(", "),
      places.length ? h("div", { class: "shop-from" }, places.slice(0, 3).map(id => wikiLink(id, wiki.ids.get(id).n))) : null,
      baseOf(x.item) || isUnique(x.item) ? h("button", { onclick: guard(() => host("trade", { name: isUnique(x.item) ? x.item.name : "", type: baseOf(x.item)?.n || "" })) }, T("Торг")) : null, e ? toWiki(e.id) : null);
    const name = el?.querySelector(".shop-name");
    if (name) { name.onmouseenter = () => showItemTip(name, itemBody(x.item)); name.onmouseleave = hideItemTip; }
    return el;
  };
  const block = (title, list, fn) => { const rows = list.map(fn).filter(Boolean); return rows.length ? [h("h2", { class: "sub" }, T(title)), h("div", { class: "shop-list" }, rows)] : []; };
  // Сводка по местам: один босс может давать несколько вещей билда.
  const hunt = new Map();
  for (const x of need.items) if (isUnique(x.item) && !own.has(x.key)) for (const id of dropPlaces(itemArticle(x.item))) hunt.set(id, [...(hunt.get(id) || []), x.item]);
  hideItemTip();
  box.replaceChildren(
    stageTabs(build.itemSets, build.itemSet, guard(async id => { build.itemSet = id; await stageChanged(build.itemSet); renderShop(); })) || "",
    h("div", { class: "pane-head" }, h("h2", {}, T("Собрано {0} из {1}", done, all.length)), h("progress", { max: all.length || 1, value: done }), h("span", { class: "space" }),
      h("label", { class: "inline" }, h("input", { type: "checkbox", checked: shopMissing, onchange: e => { shopMissing = e.target.checked; renderShop(); } }), " " + T("Только то, чего нет"))),
    ...(all.length ? [] : [h("p", { class: "empty" }, T("В билде пока нет вещей и камней."))]),
    ...(hunt.size ? [h("h2", { class: "sub" }, T("Куда идти за уникальными")), h("div", { class: "shop-list" }, [...hunt].sort((a, b) => b[1].length - a[1].length).map(([id, list]) =>
      h("div", { class: "shop-row" }, h("div", { class: "shop-name" }, wikiLink(id, wiki.ids.get(id).n), h("small", {}, wiki.ids.get(id).c)), h("div", { class: "shop-from" }, list.map(i => h("span", {}, itemArt(i, 34), itemTitle(i)))))))] : []),
    ...block("Вещи", need.items, itemLine), ...block("Камни умений", need.skills, gemLine), ...block("Камни поддержки", need.supports, gemLine),
    ...block("Руны и усилители", need.runes, x => line(x, wikiArt(wiki.ids.get("rune:" + x.name), 44), lang.name("rune", x.name) + (x.count > 1 ? " × " + x.count : ""), "", toWiki("rune:" + x.name))));
});

// ---------- план прокачки ----------

// Уровень персонажа для камня умения 1, 2, 3… уровня и очки за задания по актам (данные Path of Building 2).
const GEM_LEVELS = [1, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90];
const gemNeeds = gem => GEM_LEVELS[Math.max(1, gem.tier) - 1] || 90;
const ACTS = [[1, 15, 4], [16, 32, 8], [33, 45, 12], [46, 53, 16], [54, 60, 20], [61, 64, 24], [65, 100, 24]];

/** Порядок узлов: от начала дерева каждый раз к ближайшему крупному узлу билда. */
function nodeOrder(s = state, p = passives) {
  const own = [...s.nodes].filter(id => p.shown.has(id)), left = new Set(own.filter(id => !p.isRoot(id))), done = new Set(own.filter(id => p.isRoot(id))), order = [];
  const big = n => n.k === "notable" || n.k === "keystone" || n.k === "jewel";
  while (left.size) {
    const prev = new Map(), queue = [...done];
    let goal = 0, last = 0;
    for (let i = 0; i < queue.length && !goal; i++) for (const to of p.neighbours(queue[i])) {
      if (!left.has(to) || prev.has(to)) continue;
      prev.set(to, done.has(queue[i]) ? 0 : queue[i]);
      queue.push(to);
      last = to;
      if (big(p.nodes.get(to))) { goal = to; break; }
    }
    goal ||= last;
    // Узлы без связи (помазания, самоцветы) очков не требуют и в план не входят.
    if (!goal) break;
    const path = [];
    for (let id = goal; id; id = prev.get(id)) path.unshift(id);
    for (const id of path) { left.delete(id); done.add(id); order.push(id); }
  }
  return order.map(id => p.nodes.get(id));
}

const renderPlan = guard(async () => {
  const box = $("plan"), opened = build;
  if (wiki.code !== lang.code) box.replaceChildren(h("p", { class: "empty" }, T("Загружаю…")));
  await loadWiki();
  if (build !== opened || tab !== "plan") return;
  const road = await roadmap(build), my = build.myLevel;
  if (build !== opened || tab !== "plan") return;
  const areas = wiki.data.entries.filter(e => e.s === "area" && !/город|town/.test(e.c)).map(e => [e, Number(e.c.match(/^\D+ (\d),/)?.[1]), Number(e.c.match(/(?:уровень|level) (\d+)/)?.[1])]);
  const node = ({ n, p }) => { const info = p.info(n), [sheet, i] = nodeSheet(info.icon ?? -1), el = h("div", { class: "chip" }, iconEl(sheet, i, 34), h("span", {}, lang.name("node", info.name)));
    el.onmouseenter = () => showItemTip(el, trStats(info.stats).map(t => h("div", { class: "tip-stat" }, t))); el.onmouseleave = hideItemTip; return el; };
  const onTree = guard(async part => {
    // Узлы акта показываем на дереве того этапа, к которому они относятся.
    const stage = road.stages[part.at(-1).at];
    if (road.staged && stage.i !== build.specIndex) { build.pickStage(stage.i); await stageChanged(build.spec); }
    showTab("tree"); $("find").value = ""; $("hits").textContent = T("Выделено узлов: {0}", part.length); treeView.found = new Set(part.map(e => e.n.id)); treeView.home(); treeView.draw();
  });
  const cards = ACTS.map(([low, high], i) => {
    const inAct = e => e.level >= low && e.level <= high, byLevel = (a, b) => a.level - b.level;
    const part = road.steps.filter(inAct), big = part.filter(e => isBig(e.n)), skills = road.skills.filter(e => e.gem.tier && inAct(e)).sort(byLevel), items = road.items.filter(inAct).sort(byLevel);
    const drops = road.stages.filter(s => s.dropped.length && s.low >= low && s.low <= high);
    const places = i < 6 ? areas.filter(([, act, level]) => act === i + 1 && level >= low - 1 && level <= high).sort((a, b) => a[2] - b[2]) : [];
    if (!part.length && !skills.length && !items.length && !places.length) return null;
    const now = my >= low && my <= high;
    return h("section", { class: "frame act " + (now ? "now" : "") },
      h("header", {}, h("h2", {}, i < 6 ? T("Акт {0}", i + 1) : T("Эндгейм")), h("span", { class: "muted" }, T("уровни {0}–{1}", low, high)), now ? h("b", {}, T("вы здесь")) : null, h("span", { class: "space" }),
        part.length ? h("button", { onclick: () => onTree(part) }, T("Показать на дереве: {0}", part.length)) : null),
      big.length ? [h("h3", {}, T("Узлы дерева, по порядку")), h("div", { class: "gem-list" }, big.map(node))] : part.length ? h("p", { class: "hint" }, T("Мелкие узлы по пути: {0}", part.length)) : null,
      drops.map(s => { const names = s.dropped.filter(e => isBig(e.n)).map(e => lang.name("node", e.p.info(e.n).name)); return h("p", { class: "hint" }, T("На {0} уровне автор меняет дерево, сбросьте узлов: {1}.", s.low, s.dropped.length), names.length ? " " + T("Среди них: {0}.", names.join(", ")) : ""); }),
      skills.length ? [h("h3", {}, T("Открываются умения")), h("div", { class: "gem-list" }, skills.map(x => h("div", { class: "chip" }, iconEl("gems", x.gem.i, 34), h("span", {}, gemName(x.gem), h("small", {}, T("с {0} уровня", x.level))))))] : null,
      items.length ? [h("h3", {}, T("Уже можно надеть")), h("div", { class: "gem-list" }, items.map(x => itemChip(x.raw)))] : null,
      places.length ? [h("h3", {}, T("Локации")), h("p", { class: "route" }, places.flatMap(([e, , level], k) => [k ? " · " : "", wikiLink(e.id, e.n), h("small", {}, " " + level)]))] : null);
  });
  const next = my ? stepsAhead(road, my).filter(e => isBig(e.n)).slice(0, 4) : [];
  hideItemTip();
  box.replaceChildren(
    !road.staged && stageTabs(build.itemSets, build.itemSet, guard(async id => { build.itemSet = id; await stageChanged(build.itemSet); renderPlan(); })) || "",
    h("div", { class: "pane-head" }, h("label", { class: "inline" }, T("Мой уровень в игре") + " ", h("input", { type: "number", min: 1, max: 100, value: my || "", onchange: e => { build.myLevel = clampLevel(e.target.value); commit(true); renderPlan().then(() => box.querySelector(".act.now")?.scrollIntoView({ behavior: "smooth", block: "start" })); } })),
      h("button", { class: "primary", onclick: () => sendToGame(build, buildName) }, T("Показать билд на дереве в игре")),
      next.length ? [h("span", { class: "muted" }, T("Ближайшие цели:")), h("div", { class: "gem-list" }, next.map(node))] : null),
    h("p", { class: "hint" }, road.staged ? T("План собран из всех этапов билда: {0}. Порядок узлов внутри этапа составила программа.", road.stages.map(s => s.title).join(", "))
      : T("План составлен программой: от начала дерева к ближайшим крупным узлам этого билда. Если у автора есть этапы для разных уровней, выберите нужный сверху.")),
    ...cards.filter(Boolean),
    road.asc.length ? h("section", { class: "frame act" }, h("header", {}, h("h2", {}, T("Вознесение")), h("span", { class: "muted" }, T("по два очка за каждое испытание"))), h("div", { class: "gem-list" }, road.asc.filter(e => e.n.k !== "small").map(node))) : "");
});

// ---------- обновление данных ----------

const openUpdate = guard(async () => {
  const box = h("div", {}, h("p", {}, T("Проверяю, есть ли новые данные игры…"))), acts = h("div", { class: "actions" });
  const shown = dialog(close => { acts.append(h("button", { onclick: () => close(null) }, T("Закрыть"))); return [h("h2", {}, T("Обновление")), box, acts]; });
  const own = h("div", {});
  box.before(own);
  host("program").then(p => {
    own.append(h("p", {}, p.newer ? T("Вышла версия программы {0}, у вас {1}.", p.latest, p.current) : T("Программа версии {0}, новее пока нет.", p.current)));
    if (!p.newer) return;
    own.append(p.can ? h("p", {}, T("Программа скачает установщик (около 45 МБ), закроется и откроется уже новой. Билды сохранятся.")) : "",
      h("button", { class: "primary", onclick: guard(async e => {
        if (!p.can) return host("releases");
        e.target.disabled = true;
        e.target.textContent = T("Скачиваю…");
        try { await saving; await host("program-update"); } finally { e.target.disabled = false; e.target.textContent = T("Обновить программу"); }
      }) }, p.can ? T("Обновить программу") : T("Открыть страницу программы")));
  }).catch(e => own.append(h("p", { class: "hint" }, e.message)));
  let v;
  try { v = await host("version"); } catch (e) { box.replaceChildren(h("p", {}, e.message)); return shown; }
  const fresh = v.latest === v.current;
  box.replaceChildren(h("p", {}, T("В программе данные версии {0}, последняя версия {1}.", v.current, v.latest)),
    h("p", {}, fresh ? T("Обновлять нечего: предметы, умения и дерево свежие.") : v.can
      ? T("Программа закроется, в отдельном окне скачает новые данные (до 100 МБ), пересоберёт себя и откроется снова. Билды не изменятся. Если что-то пойдёт не так, останется прежняя версия.")
      : T("Эта копия обновляется установщиком. Новый появляется на странице программы, билды при установке сохраняются.")));
  if (!fresh && v.can) acts.append(h("button", { class: "primary", onclick: guard(async () => { await saving; await host("update"); }) }, T("Обновить")));
  if (!fresh && !v.can) acts.append(h("button", { class: "primary", onclick: guard(() => host("releases")) }, T("Открыть страницу программы")));
  return shown;
});
