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

// ---------- планировщик внутри игры ----------

const ATTR_TINT = { Strength: "200,103,110", Dexterity: "134,189,163", Intelligence: "162,207,251" };
const isBig = n => n.k === "notable" || n.k === "keystone" || n.k === "jewel";

/** Собирает файл .build. Игра сама отмечает его узлы на своём дереве, у каждого указан уровень. Узлы ищем в нынешнем дереве: старых в игре уже нет. */
async function writePlanner(b, name) {
  const plan = await planOf(b), now = (await loadJson(`tree-${TREE_VERSIONS[0]}.json`)).nodes, text = s => s.replace(/[{}<>]/g, "");
  const extra = n => { const a = plan.s.attrs.get(n.id), v = n.variants && plan.p.info(n); return a ? `\n<rgb(${ATTR_TINT[a]})>{${attrName(a)}}` : v ? "\n" + text(lang.name("node", v.name)) : ""; };
  const passive = (n, i, note, from) => ({ id: now[n.id]?.sid, level_interval: [from, 100], ...(plan.p.mode(n.id) ? { weapon_set: plan.p.mode(n.id) } : {}), additional_text: `<b>{${T("Шаг {0}", i + 1)}} ${note}${extra(n)}` });
  const all = [...plan.steps.map(({ n, level }, i) => passive(n, i, T("берите на {0} уровне", level), level)), ...plan.asc.map((n, i) => passive(n, i, T("вознесение"), 1))], passives = all.filter(e => e.id);
  const usable = g => g && g.tier && !/\bMeta\b/.test(g.tags);
  const skills = b.groups.flatMap(g => {
    const list = kids(g, "Gem").map(gemOf).filter(Boolean), sup = list.filter(x => isSupport(x)).map(x => x.id);
    return list.filter(x => !isSupport(x) && usable(x)).map(x => ({ id: x.id, level_interval: [gemNeeds(x), 100], ...(sup.length ? { support_skills: sup } : {}) }));
  });
  const slots = [];
  for (const [id, names] of Object.entries(PLANNER_SLOTS)) names.forEach((slot, x) => {
    if (/^Charm\d$/.test(id)) return;
    const el = b.slotItem(slot), item = el && parseItem(Build.raw(el), bases);
    if (!item) return;
    const mods = trStats(item.mods).map((m, i) => `${i + 1}. ${m}`).join("\n"), unique = isUnique(item);
    slots.push({ inventory_id: id, ...(x ? { slot_x: x } : {}), level_interval: [Math.max(1, baseOf(item)?.req.level || 1), 100], ...(unique ? { unique_name: item.name } : {}),
      additional_text: text((unique ? "" : lang.name("base", item.base || item.name) + "\n") + mods).slice(0, 1500) });
  });
  return { json: JSON.stringify({ name, author: "PoE2 Build Studio", ...(plan.s.asc ? { ascendancy: plan.s.asc.iid } : {}), passives, skills, inventory_slots: slots }), count: passives.length, lost: all.length - passives.length };
}

const sendToGame = guard(async (b, name) => {
  // У каждого этапа своё дерево, поэтому в игре он отдельной строкой.
  const stage = b.specs.length > 1 && b.spec.getAttribute("title");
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

const onGame = guard(async game => {
  step.game = game;
  if (!Object.hasOwn(game.heroes, step.hero)) step.hero = game.last || "";
  const level = game.heroes[step.hero], own = await helperBuild();
  // Уровень из журнала нужен и помощнику по дропу.
  if (own && level && own.b.myLevel !== level) await saveOwn(own, b => { b.myLevel = level; });
  await drawStep();
  if (!$("helper").hidden) drawHelper();
});

async function saveOwn(own, change) {
  change(own.b);
  if (own.b === build) commit(true); else await host("save", { name: own.name, xml: own.b.toXml() });
}

/** Карточка: к какому узлу идти, какие умения и вещи скоро откроются, что падает в этой локации. */
async function stepCard(own, level, area) {
  const plan = await planOf(own.b), lines = [], act = ACTS.findIndex(([, high]) => level <= high), points = level - 1 + questPoints(level);
  await loadWiki();
  const name = n => lang.name("node", plan.p.info(n).name);
  const ahead = plan.steps.filter(s => s.points >= points), goals = ahead.filter(s => isBig(s.n)).slice(0, 2);
  const now = goals[0] || ahead[0];
  if (now) {
    const left = now.points - points;
    lines.push([left > 0 ? T("Идите к «{0}»: ещё очков {1}", name(now.n), left) : T("Берите «{0}»", name(now.n)), "gold"]);
    for (const s of trStats(plan.p.info(now.n).stats).slice(0, 3)) lines.push([s.replace(/\n/g, ", "), "muted"]);
    if (goals[1]) lines.push([T("Потом «{0}», {1} уровень", name(goals[1].n), goals[1].level), ""]);
  } else lines.push([T("Дерево билда собрано."), "good"]);
  const gemsAhead = own.b.groups.flatMap(g => kids(g, "Gem").map(gemOf)).filter(g => g && !isSupport(g) && g.tier && gemNeeds(g) > level).sort((a, b) => gemNeeds(a) - gemNeeds(b));
  if (gemsAhead[0]) lines.push([T("Умение «{0}» с {1} уровня", gemName(gemsAhead[0]), gemNeeds(gemsAhead[0])), "blue"]);
  const items = own.b.slotNames().map(s => parseItem(Build.raw(own.b.slotItem(s)), bases)).filter(Boolean);
  const wear = items.map(i => [i, baseOf(i)?.req.level || 0]).filter(([, l]) => l > level).sort((a, b) => a[1] - b[1])[0];
  if (wear) lines.push([T("«{0}» можно надеть с {1} уровня", itemTitle(wear[0]), wear[1]), "blue"]);
  const here = area && wiki.data.entries.find(e => e.s === "area" && e.n === area);
  const drops = here ? items.filter(i => isUnique(i) && dropPlaces(itemArticle(i)).includes(here.id)) : [];
  if (drops.length) lines.push([T("Здесь падает: {0}", drops.map(itemTitle).join(", ")), "good"]);
  return { verdict: act < 6 ? T("Уровень {0}, акт {1}", level, act + 1) : T("Уровень {0}", level), tone: "gold", title: own.name, rarity: "NORMAL", reason: "", lines, buttons: [] };
}

async function drawStep() {
  if (!step.on) return;
  const turn = ++step.turn, own = await helperBuild(), level = step.game?.heroes[step.hero] || own?.b.myLevel;
  if (!own || !level) return;
  const card = await stepCard(own, level, step.game?.area);
  if (turn === step.turn) await host("step-card", { card: cardJson(card) });
}

const toggleStep = guard(async on => {
  if (on) await host("step", { on: "1" }); else await host("step", { on: "" });
  step.on = on;
  localStorage.setItem("step", on ? "on" : "off");
  if (on) await drawStep();
  if (!$("helper").hidden) drawHelper();
});

/** Раздел на экране помощника. */
function stepPanel(own) {
  const heroes = Object.entries(step.game?.heroes || {});
  const pick = h("select", { "aria-label": T("Персонаж"), onchange: e => { step.hero = e.target.value; localStorage.setItem("hero", step.hero); onGame(step.game); } });
  fill(pick, heroes.map(([n, l]) => [n, `${n}, ${T("ур. {0}", l)}`]), step.hero);
  return [h("h2", {}, T("Прокачка в игре")),
    h("div", { class: "row" }, h("button", { class: "primary", disabled: !own, onclick: () => sendToGame(own.b, own.name) }, T("Показать билд на дереве в игре")),
      h("button", { disabled: !own, onclick: () => toggleStep(!step.on) }, step.on ? T("Убрать окно с шагом") : T("Окно с шагом поверх игры")), step.on && heroes.length > 1 ? pick : null),
    h("p", { class: "hint" }, T("Окно показывает, к какому узлу идти, какие умения и вещи скоро откроются. Уровень и локацию программа читает из журнала игры Client.txt."))];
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
