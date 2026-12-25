"use strict";
// Подсказки по прокачке: файл для планировщика внутри игры, окно с текущим шагом, подбор улучшений и условия боя.

// ---------- порядок и уровни ----------

/** Очки за задания, которые уже есть к этому уровню: внутри акта набираются постепенно. */
function questPoints(level) {
  const i = ACTS.findIndex(([, high]) => level <= high), [low, high, all] = ACTS[i], before = i ? ACTS[i - 1][2] : 0;
  return before + Math.floor((all - before) * (level - low + 1) / (high - low + 1));
}
function levelForPoints(points) {
  for (let l = 1; l < 100; l++) if (l - 1 + questPoints(l) >= points) return l;
  return 100;
}

/** Очки наборов оружия общие: узлы первого и второго набора тратят их параллельно. */
function nodeCosts(tree, p) {
  const used = [0, 0, 0];
  return tree.map(n => { if (!n.free && !n.choice) used[p.mode(n.id)]++; return used[0] + Math.max(used[1], used[2]); });
}

/** План билда независимо от того, открыт ли он в редакторе. */
async function planOf(b) {
  const v = b.spec.getAttribute("treeVersion"), p = new Passives(structuredClone(await loadJson(`tree-${TREE_VERSIONS.includes(v) ? v : TREE_VERSIONS.at(-1)}.json`))), s = b.readSpec(p);
  p.bind(s);
  const order = nodeOrder(s, p), tree = order.filter(n => !n.a), costs = nodeCosts(tree, p);
  return { b, p, s, asc: order.filter(n => n.a), steps: tree.map((n, i) => ({ n, points: costs[i], level: levelForPoints(costs[i]) })) };
}

/** Уровни этапов из их названий: «lvl 15-27», «53+», «Level 9» (билд к этому уровню), последний может быть просто «Endgame». null — этапы не про уровни, например варианты билда. */
function stageRanges(b) {
  const list = b.specs.map((s, i) => {
    const title = s.getAttribute("title") || "", range = title.match(/(\d+)\s*[-–—]\s*(\d+)/), from = title.match(/(\d+)\s*\+/), to = title.match(/(?:lvl|level|lv|уровень|ур)\.?\s*(\d+)/i);
    return { i, title, low: Number((range || from)?.[1]) || 0, high: range ? Number(range[2]) : from || !to ? 100 : Number(to[1]) };
  });
  // Без единого числа допустим только один этап: он последний.
  if (list.length < 2 || list.filter(s => !s.low && s.high === 100).length > 1) return null;
  list.sort((a, c) => a.high - c.high || (a.low || 101) - (c.low || 101));
  if (list.some((s, i) => i && !s.low && s.high === list[i - 1].high && s.high < 100)) return null;
  list.forEach((s, i) => { s.low = i ? s.low || list[i - 1].high + 1 : 1; });
  if (list.some((s, i) => s.low > 100 || (i && s.low <= list[i - 1].low))) return null;
  list.forEach((s, i) => { s.high = i + 1 < list.length ? list[i + 1].low - 1 : 100; });
  return list;
}

/**
 * Весь путь прокачки. Если у автора этапы по уровням, каждый уровень берёт свой: узлы, умения и вещи идут подряд,
 * у каждого записано, с какого (level) и до какого уровня (until) он нужен. Иначе это план одного открытого этапа.
 */
async function roadmap(b) {
  const ranges = stageRanges(b), xml = ranges && b.toXml(), stages = ranges || [{ i: b.specIndex, title: "", low: 1, high: 100 }];
  const steps = [], asc = [], skills = [], items = [], nodes = new Map(), ascNodes = new Map(), gemsNow = new Map(), slotsNow = new Map();
  for (const [at, stage] of stages.entries()) {
    let copy = b;
    if (ranges) { copy = new Build(xml); copy.pickStage(stage.i); }
    const plan = stage.plan = await planOf(copy), { low, high } = stage, p = plan.p;
    const kind = n => p.mode(n.id) + "|" + (plan.s.attrs.get(n.id) || "");
    const add = (list, now, e) => { list.push(e); now.set(e.n.id, e); };
    const close = (now, keep) => [...now].filter(([id]) => !keep.has(id)).map(([id, e]) => { e.until = low - 1; now.delete(id); return e; });
    // Сначала то, что уже взято в прошлом этапе, затем новое: столько очков и нужно.
    const tree = plan.steps.map(s => s.n), old = tree.filter(n => nodes.has(n.id)), fresh = tree.filter(n => !nodes.has(n.id));
    stage.dropped = close(nodes, new Set(tree.map(n => n.id)));
    const costs = nodeCosts([...old, ...fresh], p);
    for (const n of old) if (nodes.get(n.id).kind !== kind(n)) Object.assign(nodes.get(n.id), { kind: kind(n), p, s: plan.s });
    fresh.forEach((n, i) => add(steps, nodes, { n, p, s: plan.s, at, kind: kind(n), level: Math.min(high, Math.max(low, levelForPoints(costs[old.length + i]))), until: 100 }));
    close(ascNodes, new Set(plan.asc.map(n => n.id)));
    for (const n of plan.asc) if (!ascNodes.has(n.id)) add(asc, ascNodes, { n, p, s: plan.s, at, level: low, until: 100 });

    const used = new Set();
    for (const g of copy.groups) {
      const list = kids(g, "Gem").map(gemOf).filter(Boolean), sup = list.filter(isSupport);
      for (const gem of list.filter(x => !isSupport(x))) {
        let key = gem.n;
        while (used.has(key)) key += "'";
        used.add(key);
        let e = gemsNow.get(key);
        if (!e) { e = { gem, level: gem.tier ? Math.max(low, gemNeeds(gem)) : low, until: 100, sup: new Map() }; skills.push(e); gemsNow.set(key, e); }
        for (const [id, x] of e.sup) if (x.until === 100 && !sup.some(s => s.id === id)) x.until = low - 1;
        for (const s of sup) { const x = e.sup.get(s.id); if (x) x.until = 100; else e.sup.set(s.id, { level: low, until: 100 }); }
      }
    }
    for (const [key, e] of gemsNow) if (!used.has(key)) { e.until = low - 1; gemsNow.delete(key); }

    const own = [...copy.slotNames(), ...[...plan.s.nodes].filter(id => p.nodes.get(id)?.k === "jewel" && p.shown.has(id))], worn = new Set();
    for (const slot of new Set(own)) {
      const el = copy.slotItem(slot), raw = el && Build.raw(el), item = raw && parseItem(raw, bases);
      if (!item) continue;
      worn.add(slot);
      const name = item.name + "|" + item.base, was = slotsNow.get(slot);
      if (was?.name === name) continue;
      const e = { slot, name, raw, item, level: Math.max(low, baseOf(item)?.req.level || 1), until: 100 };
      if (was) was.until = Math.max(was.level, e.level - 1);
      items.push(e);
      slotsNow.set(slot, e);
    }
    for (const [slot, e] of slotsNow) if (!worn.has(slot)) { e.until = Math.max(e.level, low - 1); slotsNow.delete(slot); }
  }
  // Умение, которое сменили раньше, чем его можно взять, не нужно.
  return { staged: !!ranges, stages, steps, asc, skills: skills.filter(e => e.level <= e.until), items, cls: stages.at(-1).plan.s };
}

/** Что ещё предстоит взять на этом уровне и дальше. */
function stepsAhead(road, level) {
  const now = road.stages.findIndex(s => level <= s.high);
  return road.steps.filter(s => s.at > now || (s.at === now && s.level >= level));
}

// ---------- планировщик внутри игры ----------

const ATTR_TINT = { Strength: "200,103,110", Dexterity: "134,189,163", Intelligence: "162,207,251" };
const isBig = n => n.k === "notable" || n.k === "keystone" || n.k === "jewel";

/** Собирает файл .build. Игра сама отмечает его узлы на своём дереве, у каждого указан уровень. Узлы ищем в нынешнем дереве: старых в игре уже нет. */
async function writePlanner(b, name) {
  const road = await roadmap(b), now = (await loadJson(`tree-${TREE_VERSIONS[0]}.json`)).nodes, text = s => s.replace(/[{}<>]/g, "");
  const extra = ({ n, p, s }) => { const a = s.attrs.get(n.id), v = n.variants && p.info(n); return a ? `\n<rgb(${ATTR_TINT[a]})>{${attrName(a)}}` : v ? "\n" + text(lang.name("node", v.name)) : ""; };
  const all = new Map();
  const passive = (e, i, note) => {
    // Узел, который сбросили и взяли снова, остаётся одной записью.
    const was = all.get(e.n.id), mode = e.kind ? Number(e.kind[0]) : 0;
    if (was) { was.level_interval[1] = e.until; return; }
    all.set(e.n.id, { id: now[e.n.id]?.sid, level_interval: [e.level, Math.max(e.level, e.until)], ...(mode ? { weapon_set: mode } : {}),
      additional_text: `<b>{${T("Шаг {0}", i + 1)}} ${note}${e.until < 100 ? "\n" + T("нужен до {0} уровня", e.until) : ""}${extra(e)}` });
  };
  road.steps.forEach((e, i) => passive(e, i, T("берите на {0} уровне", e.level)));
  road.asc.forEach((e, i) => passive(e, i, T("вознесение")));
  const passives = [...all.values()].filter(e => e.id);
  const skills = road.skills.filter(e => e.gem.tier && !/\bMeta\b/.test(e.gem.tags)).map(e => ({ id: e.gem.id, level_interval: [e.level, e.until],
    ...(e.sup.size ? { support_skills: [...e.sup].filter(([, x]) => x.until >= e.level).map(([id, x]) => ({ id, level_interval: [Math.max(e.level, x.level), Math.min(e.until, x.until)] })) } : {}) }));
  const places = new Map(Object.entries(PLANNER_SLOTS).filter(([id]) => !/^Charm\d$/.test(id)).flatMap(([id, names]) => names.map((slot, x) => [slot, [id, x]])));
  const slots = road.items.filter(e => places.has(e.slot)).map(({ slot, item, level, until }) => {
    const [id, x] = places.get(slot), mods = trStats(item.mods).map((m, i) => `${i + 1}. ${m}`).join("\n"), unique = isUnique(item);
    return { inventory_id: id, ...(x ? { slot_x: x } : {}), level_interval: [level, until], ...(unique ? { unique_name: item.name } : {}),
      additional_text: text((unique ? "" : lang.name("base", item.base || item.name) + "\n") + mods).slice(0, 1500) };
  });
  return { json: JSON.stringify({ name, author: "PoE2 Build Studio", ...(road.cls.asc ? { ascendancy: road.cls.asc.iid } : {}), passives, skills, inventory_slots: slots }), count: passives.length, lost: all.size - passives.length };
}

const sendToGame = guard(async (b, name) => {
  // Этапы по уровням идут в игру одним билдом, остальные варианты — каждый своей строкой.
  const stage = b.specs.length > 1 && !stageRanges(b) && b.spec.getAttribute("title");
  if (stage) name += ", " + stage;
  const { json, count, lost } = await writePlanner(b, name);
  if (!count) return toast(T("В билде нет узлов дерева."), true);
  await host("planner", { name, text: json });
  await dialog(close => [h("h2", {}, T("Билд отправлен в игру")),
    h("p", {}, T("Откройте в игре дерево умений (клавиша P) и выберите сверху слева в планировщике «{0}». Игра отметит узлы билда.", name)),
    h("p", {}, T("Наведите курсор на узел: там номер шага и уровень, на котором его брать. Если билда нет в списке, перезапустите игру.")),
    lost ? h("p", {}, T("Билд сделан для старой версии дерева: узлов, которых в игре больше нет: {0}.", lost)) : "",
    h("p", { class: "hint" }, T("После правок билда отправьте его ещё раз.")),
    h("div", { class: "actions" }, h("button", { class: "primary", onclick: () => close(null) }, T("Понятно")))]);
});

// ---------- окно с текущим шагом ----------

const step = { on: localStorage.getItem("step") === "on", hero: localStorage.getItem("hero") || "", game: null, turn: 0 };
const tellStep = (on = step.on) => host("step", { on: on ? "1" : "", level: helper.on ? "1" : "" });
/** Персонаж, за которого играют: выбранный вручную, иначе тот, кто растёт последним. */
const heroName = () => Object.hasOwn(step.game?.heroes || {}, step.hero) ? step.hero : step.game?.last || "";

/** Записывает в билд новый уровень из журнала. Уровень, вписанный вручную, держится до следующего. */
async function syncLevel(own) {
  const hero = heroName(), level = step.game?.heroes[hero], key = `${own?.name}|${hero}|${level}`;
  if (!own || !level || localStorage.getItem("hero-level") === key) return;
  localStorage.setItem("hero-level", key);
  if (own.b.myLevel !== level) await saveOwn(own, b => { b.myLevel = level; });
}

const onGame = guard(async game => {
  step.game = game;
  await syncLevel(await helperBuild());
  await drawStep();
  if (!$("helper").hidden) drawHelper();
});

async function saveOwn(own, change) {
  change(own.b);
  if (own.b === build) commit(true); else await host("save", { name: own.name, xml: own.b.toXml() });
}

/** Карточка: к какому узлу идти, какие умения и вещи скоро откроются, что падает в этой локации. */
async function stepCard(own, level, area) {
  const road = await roadmap(own.b), lines = [], act = ACTS.findIndex(([, high]) => level <= high);
  await loadWiki();
  const name = e => lang.name("node", e.p.info(e.n).name);
  const start = road.stages.find(s => s.dropped.length && level >= s.low && level <= s.low + 1);
  if (start) lines.push([T("Дерево меняется: сбросьте узлов {0}", start.dropped.length), "warn"]);
  const ahead = stepsAhead(road, level), goals = ahead.filter(e => isBig(e.n)).slice(0, 2);
  const now = goals[0] || ahead[0];
  if (now) {
    const left = ahead.slice(0, ahead.indexOf(now) + 1).filter(e => e.level > level).length;
    lines.push([left > 0 ? T("Идите к «{0}»: ещё очков {1}", name(now), left) : T("Берите «{0}»", name(now)), "gold"]);
    for (const s of trStats(now.p.info(now.n).stats).slice(0, 3)) lines.push([s.replace(/\n/g, ", "), "muted"]);
    if (goals[1]) lines.push([T("Потом «{0}», {1} уровень", name(goals[1]), goals[1].level), ""]);
  } else lines.push([T("Дерево билда собрано."), "good"]);
  const soon = list => list.filter(e => e.level > level).sort((a, b) => a.level - b.level)[0];
  const skill = soon(road.skills.filter(e => e.gem.tier)), wear = soon(road.items);
  if (skill) lines.push([T("Умение «{0}» с {1} уровня", gemName(skill.gem), skill.level), "blue"]);
  if (wear) lines.push([T("«{0}» можно надеть с {1} уровня", itemTitle(wear.item), wear.level), "blue"]);
  const items = road.items.map(e => e.item);
  const here = area && wiki.data.entries.find(e => e.s === "area" && e.n === area);
  const drops = here ? items.filter(i => isUnique(i) && dropPlaces(itemArticle(i)).includes(here.id)) : [];
  if (drops.length) lines.push([T("Здесь падает: {0}", [...new Set(drops.map(itemTitle))].join(", ")), "good"]);
  return { verdict: act < 6 ? T("Уровень {0}, акт {1}", level, act + 1) : T("Уровень {0}", level), tone: "gold", title: own.name, rarity: "NORMAL", reason: "", lines, buttons: [] };
}

async function drawStep() {
  if (!step.on) return;
  const turn = ++step.turn, own = await helperBuild(), level = own?.b.myLevel;
  if (!own || !level) return;
  const card = await stepCard(own, level, step.game?.area);
  if (turn === step.turn) await host("step-card", { card: cardJson(card) });
}

const toggleStep = guard(async on => {
  await tellStep(on);
  step.on = on;
  localStorage.setItem("step", on ? "on" : "off");
  if (on) await drawStep();
  if (!$("helper").hidden) drawHelper();
});

/** Чей уровень показывать: выбор нужен, только если в журнале несколько персонажей. */
function heroPick() {
  const heroes = Object.entries(step.game?.heroes || {});
  if (heroes.length < 2) return null;
  const pick = h("select", { "aria-label": T("Персонаж"), onchange: e => { step.hero = e.target.value; localStorage.setItem("hero", step.hero); onGame(step.game); } });
  fill(pick, [["", T("Персонаж: определять самой")], ...heroes.map(([n, l]) => [n, `${n}, ${T("ур. {0}", l)}`])], Object.hasOwn(step.game.heroes, step.hero) ? step.hero : "");
  return pick;
}

// ---------- условия боя ----------

const FIGHT = [["conditionUsingFlask", "Действует флакон"], ["usePowerCharges", "Есть заряды энергии"], ["useFrenzyCharges", "Есть заряды ярости"], ["useEnduranceCharges", "Есть заряды выносливости"], ["buffOnslaught", "Действует Боевой раж"],
  ["conditionFullLife", "Здоровье полное"], ["conditionLowLife", "Здоровья мало"], ["conditionKilledRecently", "Недавно убили врага"], ["conditionCritRecently", "Недавно был крит"],
  ["conditionEnemyShocked", "Враг под шоком"], ["conditionEnemyChilled", "Враг охлаждён"], ["conditionEnemyFrozen", "Враг заморожен"], ["conditionEnemyIgnited", "Враг подожжён"], ["conditionEnemyBleeding", "У врага кровотечение"], ["conditionEnemyPoisoned", "Враг отравлен"], ["conditionEnemyArmourBroken", "Броня врага пробита"], ["conditionEnemyHeavyStunned", "Враг сильно оглушён"]];
const ENEMIES = [["None", "Обычный монстр"], ["Boss", "Босс"], ["Pinnacle", "Сильный босс"], ["Uber", "Сильнейший босс"]];
let fightOpen = false;

function fightPanel() {
  const change = (name, value) => { build.setConfig(name, value); commit(); };
  const enemy = h("select", { "aria-label": T("Противник"), onchange: e => change("enemyIsBoss", e.target.value) });
  fill(enemy, ENEMIES.map(([v, n]) => [v, T(n)]), build.config("enemyIsBoss") || "Pinnacle");
  const on = FIGHT.filter(([k]) => build.config(k) === "true").length;
  return h("details", { class: "fight", open: fightOpen, ontoggle: e => { fightOpen = e.target.open; } }, h("summary", {}, T("Условия боя"), on ? h("small", {}, " " + T("включено: {0}", on)) : null),
    h("label", { class: "calc-pick" }, T("Противник"), enemy),
    h("div", { class: "checks" }, FIGHT.map(([k, name]) => h("label", {}, h("input", { type: "checkbox", checked: build.config(k) === "true", onchange: e => change(k, e.target.checked) }), " " + T(name)))));
}

// ---------- подбор улучшений ----------

const advice = { key: "", nodes: null, gems: null, busy: false, by: "dps" };
const adviceKey = () => build.toXml() + calc.group;

const findAdvice = guard(async () => {
  if (advice.busy || !calc.stats) return;
  Object.assign(advice, { busy: true, key: adviceKey(), nodes: null, gems: null });
  const key = advice.key, xml = build.toXml(), group = calc.group;
  drawAdvice();
  try {
    advice.nodes = await askCalc("nodes", xml, group);
    drawAdvice();
    advice.gems = await askCalc("supports", xml, group);
  } finally { advice.busy = false; }
  if (build && key === adviceKey()) drawAdvice();
});

function drawAdvice() {
  const box = $("advice");
  if (!box) return;
  const fresh = advice.key === adviceKey();
  const gain = (v, text) => v ? h("span", { class: "delta " + (v > 0 ? "up" : "down") }, `${text} ${percent(v)}`) : null;
  const rows = [];
  if (fresh && advice.nodes) {
    const { base, list, weak } = advice.nodes;
    const rate = x => advice.by === "dps" ? (x.dps / (base.dps || 1) - 1) / x.path.length : (x.ehp / (base.ehp || 1) - 1) / x.path.length;
    const best = list.map(x => ({ ...x, rate: rate(x), node: passives.nodes.get(x.id) }))
      // Path of Building ведёт путь и через узлы набора оружия, а обычный узел от них взять нельзя.
      .filter(x => x.node && x.rate > .0005 && passives.path(x.id, 0)?.length === x.path.length).sort((a, b) => b.rate - a.rate).slice(0, 8);
    rows.push(h("h3", {}, T("Узлы дерева")), ...(best.length ? best.map(x => {
      const info = passives.info(x.node), [sheet, i] = nodeSheet(info.icon ?? -1), title = lang.name("node", info.name);
      const el = h("div", { class: "advice-row" }, iconEl(sheet, i, 34), h("div", {}, h("span", {}, title), h("small", {}, T("очков: {0}", x.path.length), " ", gain(x.dps / (base.dps || x.dps || 1) - 1, T("Урон")), " ", gain(x.ehp / (base.ehp || x.ehp || 1) - 1, T("Запас прочности")))),
        h("button", { onclick: () => { passives.allocate(x.id, 0, treeView.attr) ? (treeChanged(), drawAdvice()) : toast(T("Пути к узлу нет"), true); } }, T("Взять")));
      el.onmouseenter = () => showItemTip(el, trStats(info.stats).map(t => h("div", { class: "tip-stat" }, t)));
      el.onmouseleave = hideItemTip;
      return el;
    }) : [h("p", { class: "hint" }, T("Рядом с деревом билда ничего полезнее нет."))]));
    const drop = weak.map(x => ({ ...x, node: passives.nodes.get(x.id), loss: Math.max(1 - x.dps / (base.dps || x.dps || 1), 0) + Math.max(1 - x.ehp / (base.ehp || x.ehp || 1), 0) })).filter(x => x.node && x.loss < .004).sort((a, b) => a.loss / a.count - b.loss / b.count).slice(0, 4);
    if (drop.length) rows.push(h("p", { class: "hint" }, T("Почти ничего не дают в расчёте, очки можно освободить: {0}.", drop.map(x => `${lang.name("node", passives.info(x.node).name)} (${x.count})`).join(", "))));
  }
  if (fresh && advice.gems) {
    const { base, list, old, full, given } = advice.gems, seen = new Set(), best = list.map(x => ({ ...x, gem: gems.find(g => g.id === x.id) || gems.find(g => g.n === x.name), gain: x.dps / (base || 1) - 1 })).filter(x => x.gem && x.gain > .002).sort((a, b) => b.gain - a.gain).filter(x => { const f = x.gem.n.replace(/ [IVX]+$/, ""); return !seen.has(f) && seen.add(f); }).slice(0, 8);
    const was = old && gems.find(g => g.n === old);
    rows.push(h("h3", {}, T("Камни поддержки")), full ? h("p", { class: "hint" }, T("Вместо самого слабого: {0}.", was ? gemName(was) : old)) : null, ...(best.length ? best.map(x => h("div", { class: "advice-row" }, iconEl("gems", x.gem.i, 34), h("div", {}, h("span", {}, gemName(x.gem)), h("small", {}, gain(x.gain, T("Урон")), /\bLineage\b/.test(x.gem.tags) ? " " + T("редкий камень, обычно дорогой") : "")),
      h("button", { onclick: guard(() => putSupport(x.gem, full ? old : "")) }, T("Поставить")))) : [h("p", { class: "hint" }, given ? T("Это умение даёт вещь, камни к нему не поставить.") : T("Камни поддержки уже лучшие для урона."))]));
  }
  if (fresh && (advice.nodes?.partial || advice.gems?.partial)) rows.push(h("p", { class: "hint" }, T("Проверены не все варианты: расчёт этого билда долгий.")));
  box.replaceChildren(h("h2", {}, T("Подбор улучшений")),
    h("div", { class: "row" }, h("button", { class: rows.length ? "" : "primary", disabled: advice.busy, onclick: findAdvice }, advice.busy ? T("Перебираю варианты…") : T("Найти, что усилить")),
      fresh && advice.nodes ? segment([[T("Урон"), "dps"], [T("Защита"), "ehp"]], () => advice.by, v => { advice.by = v; drawAdvice(); }) : null),
    ...rows.flat().filter(Boolean),
    h("p", { class: "hint" }, T("Программа по очереди берёт соседние крупные узлы и меняет камни поддержки главного умения, а Path of Building 2 считает разницу. Полезное вне расчёта, например удобство, она не видит.")));
}

async function putSupport(gem, old) {
  const group = kids(build.skillSet, "Skill")[calc.group - 1];
  if (!group) return toast(T("Это умение даёт вещь, камни к нему не поставить."), true);
  const was = old && kids(group, "Gem").find(el => gemOf(el)?.n === old), el = build.addGem(group, gem);
  if (was) was.replaceWith(el);
  commit();
  drawAdvice();
  toast(T("Готово. Можно отменить."));
}
