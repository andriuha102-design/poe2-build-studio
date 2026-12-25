"use strict";
// Помощник по дропу. Игра по Ctrl+C кладёт описание вещи в буфер обмена, программа читает его
// и отвечает: надеть, продать, распылить или не брать. Сама она клавиш в игре не нажимает.

const helper = { on: localStorage.getItem("helper") === "on", name: localStorage.getItem("helper-build") || "", tiers: null, back: null, turn: 0, last: null, log: [], base: null };

// ---------- описание вещи из игры ----------

const GAME_RARITY = [[/^(Обычн|Normal)/, "NORMAL"], [/^(Волшебн|Magic)/, "MAGIC"], [/^(Редк|Rare)/, "RARE"], [/^(Уникальн|Unique)/, "UNIQUE"]];
const GAME_FLAGS = { "Осквернено": "Corrupted", "Дважды осквернено": "Corrupted", "Отражено": "Mirrored", Corrupted: "Corrupted", Mirrored: "Mirrored" };
const GAME_SUFFIX = / \((implicit|rune|enchant|crafted|fractured|desecrated|augmented)\)$/;
const isGameItem = text => /^(Класс предмета|Item Class): /.test(text.trim());

/** Обратный словарь: русская строка с # вместо чисел → английская и порядок чисел. */
function reverseStats() {
  if (helper.back) return helper.back;
  const back = new Map();
  for (const [en, ru] of Object.entries(lang.words.stats)) {
    const order = [], key = ru.replace(/\{(\d+)\}/g, (_, i) => { order.push(Number(i)); return "#"; }).toLowerCase();
    if (!back.has(key)) back.set(key, [en, order]);
  }
  const names = kind => Object.entries(lang.words[kind]).map(([en, ru]) => [ru.toLowerCase(), en]);
  helper.names = { base: new Map(names("base")), unique: new Map(names("unique")), gem: names("gem").sort((a, b) => b[0].length - a[0].length) };
  helper.stats = new Map(Object.keys(lang.words.stats).map(k => [k.toLowerCase(), k]));
  return helper.back = back;
}

/** Строка свойства из игры на английском или null, если такой в данных нет. */
function statFromGame(line) {
  const back = reverseStats(), grants = line.match(/^(?:Дарует умение|Grants Skill): (.+)$/);
  if (grants) {
    const text = grants[1].toLowerCase(), level = text.match(/\d+/)?.[0];
    const gem = helper.names.gem.find(([ru, en]) => text.includes(ru) || text.includes(en.toLowerCase()))?.[1];
    return gem ? `Grants Skill: ${level ? `Level ${level} ` : ""}${gem}` : null;
  }
  const numbers = line.match(NUMBER) || [], key = line.replace(NUMBER, "#").toLowerCase();
  const own = helper.stats.get(key);
  if (own) { let i = 0; return own.replace(/#/g, () => numbers[i++]); }
  const hit = back.get(key);
  if (!hit) return null;
  const values = [];
  hit[1].forEach((to, at) => { values[to] = numbers[at]; });
  let i = 0;
  return hit[0].replace(/#/g, () => values[i++] ?? "0");
}

/** Разбирает скопированную в игре вещь, русскую или английскую. raw — тот же предмет для Path of Building 2. */
function fromGame(text) {
  reverseStats();
  const blocks = text.replace(/\r/g, "").trim().split(/\n-{4,}\n?/).map(b => b.split("\n").map(l => l.trim()).filter(Boolean));
  const head = blocks.shift(), at = head.findIndex(l => /^(Редкость|Rarity): /.test(l));
  if (at < 0) return null;
  const found = { cls: head[0].split(": ")[1] || "", rarity: GAME_RARITY.find(([re]) => re.test(head[at].split(": ")[1]))?.[1] || "", title: head[at + 1] || "", base: "", name: "", quality: 0, sockets: 0, level: 0, unknown: [], mods: [], unid: false, corrupted: false };
  const baseName = line => {
    const clean = line.replace(/ высокого качества$/, "").replace(/^(Superior|Exceptional|Образцов\S+) /, "").toLowerCase();
    return bases.has(line) ? line : helper.names.base.get(clean) || [...bases.keys()].find(b => b.toLowerCase() === clean);
  };
  const second = head[at + 2];
  found.base = (second && baseName(second)) || baseName(found.title) || "";
  if (!found.base) {
    // У волшебных вещей основа стоит внутри названия.
    const title = found.title.toLowerCase();
    let best = "";
    for (const [ru, en] of [...helper.names.base, ...[...bases.keys()].map(b => [b.toLowerCase(), b])]) if (ru.length > best.length && title.includes(ru)) { best = ru; found.base = en; }
  }
  found.name = found.rarity === "UNIQUE" ? helper.names.unique.get(found.title.toLowerCase()) || (uniques.some(u => u.n === found.title) ? found.title : "") : "";
  const props = [], implicits = [], mods = [];
  for (const block of blocks) for (let i = 0; i < block.length; i++) {
    const line = block[i];
    let m;
    if (line.startsWith("{")) continue;
    if (/^(Неопознано|Unidentified)/.test(line)) { found.unid = true; continue; }
    if (GAME_FLAGS[line]) { found.corrupted ||= GAME_FLAGS[line] === "Corrupted"; props.push(GAME_FLAGS[line]); continue; }
    if ((m = line.match(/^(?:Качество|Quality).*?: \+?(\d+)/))) { found.quality = Number(m[1]); continue; }
    if ((m = line.match(/^(?:Гн[её]зда|Sockets): (.+)$/))) { found.sockets = (m[1].match(/S/g) || []).length; continue; }
    if ((m = line.match(/^(?:Уровень предмета|Item Level): (\d+)/))) { found.level = Number(m[1]); continue; }
    // Подробное описание (Ctrl+Alt+C) дописывает к числу его разброс.
    const clean = l => l.replace(/ — (Неизменяемое значение|Unscalable Value)$/, "").replace(/(\d)\([+-]?[\d.]+(?:-[+-]?[\d.]+)?\)/g, "$1");
    let done = false;
    for (let n = Math.min(4, block.length - i); n > 0 && !done; n--) {
      const part = block.slice(i, i + n).map(clean), mark = part.at(-1).match(GAME_SUFFIX)?.[1];
      const en = statFromGame(part.map(l => l.replace(GAME_SUFFIX, "")).join("\n"));
      if (!en) continue;
      done = true;
      i += n - 1;
      if (/^(implicit|rune|enchant)$/.test(mark) || en.startsWith("Grants Skill")) implicits.push(...en.split("\n"));
      else { mods.push(...en.split("\n")); found.mods.push(en); }
    }
    if (!done && !/^[^:]{2,40}: /.test(line)) found.unknown.push(line);
  }
  if (!found.base && !found.name) return found;
  const rarity = found.rarity || "NORMAL", lines = ["Rarity: " + rarity];
  if (rarity === "RARE") lines.push("New Item", found.base);
  else if (rarity === "UNIQUE") lines.push(found.name || "New Item", found.base);
  else lines.push(found.base);
  if (found.quality) lines.push("Quality: " + found.quality);
  if (found.sockets) lines.push("Sockets: " + Array(found.sockets).fill("S").join(" "));
  if (found.level) lines.push("Item Level: " + found.level);
  lines.push("Implicits: " + implicits.length, ...implicits, ...mods, ...props);
  found.raw = lines.join("\n");
  return found;
}

// ---------- сила свойств ----------

/** Что ценят покупатели. Число — вес свойства с наибольшими значениями. */
const WANTED = [[/increased Movement Speed/, 1.3], [/to Level of all .*Skills/, 1.3], [/to Spirit$/, 1.2], [/to maximum Life$/, 1], [/Rarity of Items/, 1], [/all Elemental Resistances|Chaos Resistance/, .9], [/increased (Attack|Cast) Speed/, .9],
  [/Adds # to # .*Damage|increased .*Damage$|as Extra/, .9], [/Critical/, .8], [/to (Fire|Cold|Lightning) Resistance/, .75], [/Energy Shield|(increased|to) (Armour|Evasion)/, .75], [/to (Strength|Dexterity|Intelligence|all Attributes)$/, .4]];

/** Ступень свойства: какая из скольких возможных на этой основе. */
function tierOf(base, mod) {
  const group = helper.tiers.groups[helper.tiers.bases[base]] || [], lines = mod.split("\n"), keys = lines.map(l => l.replace(NUMBER, "#"));
  const values = lines.flatMap(l => l.match(NUMBER) || []).map(v => Math.abs(parseFloat(v)));
  let best = null;
  for (const i of group) {
    const [text, tiers] = helper.tiers.chains[i];
    if (text.length !== keys.length || text.some((t, k) => t !== keys[k])) continue;
    let at = -1;
    tiers.forEach(([, low], k) => { if (low.reduce((a, b) => a + b, 0) <= values.reduce((a, b) => a + b, 0) + 1e-9) at = k; });
    at = Math.max(0, at);
    const share = tiers[at][0] / tiers.at(-1)[0];
    if (!best || tiers.length > best.of) best = { at: at + 1, of: tiers.length, share };
  }
  return best && { ...best, worth: best.share * (WANTED.find(([re]) => re.test(keys.join(" ")))?.[1] ?? .3) };
}

// ---------- решение ----------

const VERDICTS = { wear: ["Надеть", "good"], maybe: ["На ваш выбор", "warn"], keep: ["Оставить", "good"], sell: ["Продать", "gold"], price: ["Проверить цену", "gold"], shard: ["Распылить", "blue"], salvage: ["Разобрать на верстаке", "blue"], junk: ["Не брать", "grey"], later: ["Сначала опознать", "warn"], other: ["Не снаряжение", "grey"] };

/** Билд помощника: открытый или выбранный на экране помощника. */
async function helperBuild() {
  if (build && (!helper.name || helper.name === buildName)) return { name: buildName, b: build };
  if (!helper.name) return null;
  try { return { name: helper.name, b: new Build(await host("load", { name: helper.name })) }; } catch { return null; }
}

/** Слоты, куда подходит основа. Одноручное оружие во вторую руку предлагаем, только если там уже оружие. */
function slotsFor(base, worn) {
  return SLOTS.filter(([slot, , types, sub]) => types.includes(base.t) && (!sub || base.st === sub) && !slot.endsWith("Swap")
    && (slot !== "Weapon 2" || !HANDS.includes(base.t) || HANDS.includes(baseOf(parseItem(worn.get(slot) || "", bases) || { name: "" })?.t))).map(s => s[0]);
}

/** Билд, на котором записанная одежда заменяет задуманную автором. */
function dressed(b, worn, slot, raw) {
  const copy = new Build(b.toXml());
  // Если главное умение билда бьёт из второго набора оружия, вещь идёт туда же.
  const second = copy.itemSet.getAttribute("useSecondWeaponSet") === "true", at = s => second && s.startsWith("Weapon") ? s + " Swap" : s;
  for (const [s, r] of worn) copy.setSlot(at(s), r);
  if (slot) copy.setSlot(at(slot), raw);
  return copy.toXml();
}

async function wearChange(name, b, slot, raw) {
  const xml = dressed(b, b.worn), key = name + xml;
  if (helper.base?.key !== key) {
    let r = await askCalc("calc", xml);
    if (!r.stats.DPS) { const pick = bestSkill((await askCalc("skills", xml)).list); if (pick?.dps) r = await askCalc("calc", xml, pick.i); }
    helper.base = { key, stats: r.stats, group: r.skill.i };
  }
  const was = helper.base.stats, now = (await askCalc("calc", dressed(b, b.worn, slot, raw), helper.base.group)).stats;
  const ratio = k => was[k] ? now[k] / was[k] - 1 : now[k] ? 1 : 0;
  return { slot, dps: ratio("DPS"), ehp: ratio("TotalEHP"), was, now };
}

const percent = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v * 100)) + "%";

/** Главное: разбирает вещь и собирает карточку с советом. */
async function judge(text) {
  const [item, own] = [fromGame(text), await helperBuild()];
  helper.tiers ||= await loadJson("tiers.json");
  if (!item) return null;
  const title = item.name ? lang.name("unique", item.name) : item.title, lines = [], buttons = [];
  const say = (text, tone = "") => lines.push([text, tone]);
  const card = (kind, reason) => ({ kind, tone: VERDICTS[kind][1], verdict: T(VERDICTS[kind][0]), title, rarity: item.rarity || "NORMAL", reason, lines, buttons, item });
  const base = bases.get(item.base);
  if (!base) {
    const rune = own && Object.entries(lang.words.rune).find(([en, ru]) => en === item.title || ru === item.title)?.[0];
    if (rune && own.b.itemSet && own.b.slotNames().some(s => parseItem(Build.raw(own.b.slotItem(s)), bases)?.runes.includes(rune))) return card("keep", T("Эта руна нужна билду «{0}».", own.name));
    return card("other", T("Помощник оценивает снаряжение. Валюту, камни и карты решайте сами."));
  }
  const level = base.req.level || 0, my = own?.b.myLevel || 0;
  if (item.rarity === "UNIQUE" && item.name && own && own.b.slotNames().some(s => parseItem(Build.raw(own.b.slotItem(s)), bases)?.name === item.name)) {
    buttons.push(["worn", T("Это надето")], ["trade", T("Торг")]);
    if (my && level > my) say(T("Нужен {0} уровень, у вас {1}.", level, my), "warn");
    return card("keep", T("Эта вещь есть в билде «{0}».", own.name));
  }
  if (item.unid) return card("later", item.rarity === "UNIQUE" ? T("Уникальная вещь: опознайте и проверьте цену.") : T("Свойства скрыты. Прочтите свиток мудрости и скопируйте ещё раз."));

  // Выгода для персонажа.
  let wear = null;
  const slots = own ? slotsFor(base, own.b.worn) : [];
  if (slots.length) {
    buttons.push(["worn", T("Это надето")]);
    if (/^(Flask|Charm)$/.test(base.t)) {
      const old = slots.map(s => [s, parseItem(own.b.worn.get(s) || "", bases)]).find(([, i]) => i), was = old && baseOf(old[1])?.req.level;
      if (old && level > was) wear = { better: true, text: T("Основа лучше вашей: {0} уровень против {1}.", level, was) };
    } else {
      // Пустой слот важнее занятого, иначе берём тот, где прибавка больше.
      const free = slots.filter(s => !own.b.worn.has(s)), list = [];
      for (const slot of free.length && free.length < slots.length ? free.slice(0, 1) : slots) list.push(await wearChange(own.name, own.b, slot, item.raw));
      const score = r => Math.max(-1, Math.min(2, r.dps)) + Math.max(-1, Math.min(2, r.ehp)), r = list.sort((a, b) => score(b) - score(a))[0];
      const known = own.b.worn.has(r.slot), where = T(SLOTS.find(s => s[0] === r.slot)[1]);
      const parts = [["DPS", "Урон"], ["TotalEHP", "Запас прочности"]].map(([k, n]) => [n, k === "DPS" ? r.dps : r.ehp]).filter(([, v]) => Math.abs(v) >= .005);
      if (known) say(T("Вместо надетого, {0}:", where.toLowerCase()), "muted");
      else say(T("{0}: не записано, что на вас. Сравниваю с вещью из билда.", where), "warn");
      for (const [n, v] of parts) say(`${T(n)} ${percent(v)}`, v > 0 ? "good" : "bad");
      for (const [k, n] of [["FireResist", "Сопротивление огню"], ["ColdResist", "Сопротивление холоду"], ["LightningResist", "Сопротивление молнии"], ["ChaosResist", "Сопротивление хаосу"]]) {
        const d = Math.round((r.now[k] || 0) - (r.was[k] || 0));
        if (d) say(`${T(n)} ${d > 0 ? "+" : "−"}${Math.abs(d)}%`, d > 0 ? "good" : "bad");
      }
      if (!parts.length) say(T("Урон и запас прочности не меняются."), "muted");
      wear = { better: score(r) >= .02 && r.dps > -.05 && r.ehp > -.05, mixed: score(r) >= .02, known, slot: r.slot };
    }
  } else if (!own) say(T("Выберите билд в помощнике, тогда сравню с вашими вещами."), "warn");
  const late = my && level > my ? T("Нужен {0} уровень, у вас {1}.", level, my) : "";

  // Цена: сколько сильных свойств.
  let worth = 0;
  const strong = [];
  for (const mod of item.mods) {
    const t = item.rarity !== "UNIQUE" && tierOf(item.base, mod);
    if (!t) continue;
    worth += t.worth;
    if (t.share >= .7) strong.push(`${trStat(mod).replace(/\n/g, ", ")} (${t.at}/${t.of})`);
  }
  strong.slice(0, 4).forEach(s => say(s, "gold"));
  if (item.unknown.length && item.rarity !== "UNIQUE") say(T("Не распознано свойств: {0}", item.unknown.length), "warn");
  item.worth = worth;
  const scrap = item.quality || item.sockets;
  if (item.rarity !== "NORMAL") buttons.push(["trade", T("Торг")]);

  if (wear?.better && (wear.known || wear.text)) return card(late ? "keep" : "wear", late || wear.text || T("Для билда «{0}» это лучше надетого.", own.name));
  if (item.rarity === "UNIQUE") return card("price", T("Уникальная вещь не из билда. Дешёвую можно распылить: будут осколки удачи."));
  if (worth >= 3) return card("sell", T("Много сильных свойств. Посмотрите цены похожих вещей."));
  if (wear?.better) return card("maybe", T("Лучше вещи из билда. Запишите, что на вас надето, и сравнение станет точным."));
  if (wear?.mixed && wear.known) return card("maybe", late || T("Одно растёт, другое падает: решайте, чего вам не хватает."));
  if (worth >= 2.1) return card("price", T("Есть хорошие свойства. Может стоить денег."));
  if (item.rarity === "NORMAL") {
    if (item.sockets > 2 || item.level >= 82) return card("price", T("Хорошая основа для создания вещей: проверьте цену."));
    return scrap ? card("salvage", salvageText(item)) : card("junk", T("Обычная вещь без качества и гнёзд. Годится только на золото."));
  }
  const shards = item.rarity === "RARE" ? T("Слабые свойства. Распыление даст осколки царей.") : T("Слабые свойства. Распыление даст осколки превращения.");
  if (scrap && item.sockets) return card("salvage", salvageText(item));
  return card("shard", shards);
}
const salvageText = item => item.sockets ? T("Верстак даст осколки астромантии за гнёзда.") : T("Верстак вернёт материал для качества.");

// ---------- связь с окном поверх игры ----------

const cardJson = c => JSON.stringify({ verdict: c.verdict, tone: c.tone, title: c.title, rarity: c.rarity, reason: c.reason || "", lines: c.lines, buttons: c.buttons });

/** Программа прислала текст из буфера обмена. test — вещь вставили на экране помощника. */
const onDrop = guard(async (text, test) => {
  if (!isGameItem(text)) { if (test) toast(T("Это не похоже на вещь из игры. Наведите на неё курсор и нажмите Ctrl+C."), true); return; }
  const turn = ++helper.turn, show = c => test ? null : host("overlay", { card: cardJson(c) });
  await show({ verdict: T("Оцениваю…"), tone: "grey", title: text.split("\n")[2]?.trim() || "", rarity: "NORMAL", lines: [], buttons: [] });
  let card;
  try { card = await judge(text); } catch (e) { card = { kind: "other", verdict: T("Не получилось оценить"), tone: "bad", title: "", rarity: "NORMAL", reason: e.message, lines: [], buttons: [] }; }
  if (turn !== helper.turn || !card) return;
  helper.last = card;
  helper.log = [card, ...helper.log].slice(0, 12);
  await show(card);
  if (!$("helper").hidden) drawHelper();
});

/** Кнопка на карточке: записать вещь как надетую или открыть торговлю. */
const cardAction = guard(async (id, card = helper.last) => {
  const item = card?.item;
  if (!item) return;
  if (id === "trade") return host("trade", { name: item.name || "", type: item.base });
  if (id !== "worn") return;
  const own = await helperBuild();
  if (!own) return;
  const base = bases.get(item.base), worn = own.b.worn, slots = slotsFor(base, worn);
  // Занятые слоты перезаписываем, только когда свободных нет: тогда по очереди.
  const slot = slots.find(s => worn.get(s) === item.raw) || slots.find(s => !worn.has(s)) || (slots.length > 1 ? slots[helper.next = ((helper.next ?? -1) + 1) % slots.length] : slots[0]);
  if (!slot) return;
  await setWorn(own, slot, item.raw);
  const done = { verdict: T("Записано"), tone: "good", title: card.title, rarity: card.rarity, reason: T(SLOTS.find(s => s[0] === slot)[1]), lines: [], buttons: [] };
  await host("overlay", { card: cardJson(done), brief: "1" });
  if (!$("helper").hidden) drawHelper();
});

async function setWorn(own, slot, raw) {
  helper.base = null;
  await saveOwn(own, b => b.setWorn(slot, raw));
}

// ---------- экран помощника ----------

const openHelper = guard(async () => {
  await saving;
  view("helper");
  await drawHelper();
});

async function drawHelper() {
  const names = (await host("list")).map(b => b.name);
  if (!names.includes(helper.name)) helper.name = build ? buildName : names[0] || "";
  const own = await helperBuild(), worn = own?.b.worn || new Map();
  const pick = h("select", { "aria-label": T("Билд"), onchange: e => { helper.name = e.target.value; localStorage.setItem("helper-build", helper.name); drawHelper(); drawStep(); } });
  fill(pick, names.map(n => [n, n]), helper.name);
  const level = h("input", { type: "number", min: 1, max: 100, value: own?.b.myLevel || "", onchange: guard(async e => { const v = clampLevel(e.target.value); await saveOwn(own, b => { b.myLevel = v; }); drawStep(); }) });
  const toggle = h("button", { class: helper.on ? "" : "primary", onclick: guard(async () => { helper.on = !helper.on; localStorage.setItem("helper", helper.on ? "on" : "off"); await host("helper", { on: helper.on ? "1" : "" }); drawHelper(); }) }, helper.on ? T("Выключить") : T("Включить помощника"));
  const paste = h("textarea", { rows: 4, spellcheck: false, "aria-label": T("Описание вещи"), placeholder: T("Или вставьте сюда вещь, скопированную в игре") });
  const row = ([slot, title]) => {
    const raw = worn.get(slot), item = raw && parseItem(raw, bases);
    return h("div", { class: "versus-row worn" }, h("small", {}, T(title)), itemChip(raw || ""), item ? h("button", { class: "quiet", onclick: guard(async () => { await setWorn(own, slot, ""); drawHelper(); }) }, T("Убрать")) : h("span"));
  };
  hideItemTip();
  $("helper-body").replaceChildren(
    h("div", { class: "advice-box helper-state" }, h("div", {}, h("b", {}, helper.on ? T("Помощник включён") : T("Помощник выключен")),
      h("p", {}, T("Наведите в игре курсор на вещь и нажмите Ctrl+C. Рядом появится карточка с советом: надеть, продать или распылить."))), toggle),
    h("div", { class: "helper-cols" },
      h("section", {}, h("h2", {}, T("Для кого собираем")), names.length ? h("div", { class: "row" }, pick, h("label", { class: "inline" }, T("Мой уровень в игре") + " ", level)) : h("p", { class: "empty" }, T("Сначала импортируйте или создайте билд.")),
        ...stepPanel(own),
        h("h2", {}, T("Что на вас надето")), h("p", { class: "hint" }, T("Один раз скопируйте в игре каждую надетую вещь и нажмите на карточке «Это надето». Тогда советы будут для вашего персонажа.")),
        own ? h("div", {}, SLOTS.filter(([s]) => !s.endsWith("Swap")).map(row)) : null),
      h("section", {}, h("h2", {}, T("Последние вещи")),
        ...(helper.log.length ? helper.log.map(cardView) : [h("p", { class: "hint" }, T("Здесь появятся вещи, которые вы проверите."))]),
        h("h2", {}, T("Проверить без игры")), paste, h("div", { class: "actions" }, h("button", { onclick: () => onDrop(paste.value, true) }, T("Оценить"))),
        h("p", { class: "hint" }, T("В скобках сила свойства: 8/8 значит лучшая ступень из восьми.")), h("p", { class: "hint" }, T("Цену помощник не знает: он смотрит, насколько сильны свойства вещи. Игра должна быть в режиме окна без рамки, иначе карточку не видно. Программа читает буфер обмена, только когда вы нажали Ctrl+C в игре, и ничего в игре не нажимает.")))));
}

function cardView(card) {
  return h("div", { class: "drop tone-" + card.tone }, h("div", { class: "drop-head" }, h("b", {}, card.verdict), h("span", { class: "item-name " + card.rarity }, card.title)),
    card.reason ? h("p", {}, card.reason) : null, card.lines.map(([text, tone]) => h("div", { class: "drop-line t-" + (tone || "plain") }, text)),
    card.buttons.length ? h("div", { class: "row" }, card.buttons.map(([id, text]) => h("button", { class: "quiet", onclick: () => cardAction(id, card) }, text))) : null);
}
