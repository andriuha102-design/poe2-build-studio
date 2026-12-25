"use strict";
// Фильтр добычи под билд. Программа пишет файл .filter, а подсвечивает и прячет вещи сама игра.
// Одно имя, которого игра не знает, и весь фильтр не загрузится. Поэтому имена сверяются со списком предметов торгового сайта игры.

const FILTER_MODES = [["soft", "Показывать мусор серым"], ["normal", "Прятать мусор"], ["strict", "Оставить только важное"]];
const filterMode = () => localStorage.getItem("filter-junk") || "soft";

/** Тип основы в программе → класс предмета в игре. */
const FILTER_CLASS = { Amulet: "Amulets", Ring: "Rings", Belt: "Belts", "Body Armour": "Body Armours", Helmet: "Helmets", Gloves: "Gloves", Boots: "Boots", Buckler: "Bucklers", "Crest Shield": "Crest Shields", Targe: "Targes", "Tower Shield": "Tower Shields", Focus: "Foci", Quiver: "Quivers",
  Bow: "Bows", Crossbow: "Crossbows", Dagger: "Daggers", "One Hand Mace": "One Hand Maces", "Two Hand Mace": "Two Hand Maces", "One Hand Sword": "One Hand Swords", "Two Hand Sword": "Two Hand Swords", Spear: "Spears", Quarterstaff: "Quarterstaves", Trap: "Traps", Sceptre: "Sceptres", Staff: "Staves", Wand: "Wands", Talisman: "Talismans" };
const GEAR = Object.values(FILTER_CLASS), JEWELLERY = ["Amulets", "Rings", "Belts"];
/** У одежды важен вид защиты: уклонение, броня или щит. */
const BY_DEFENCE = new Set(["Body Armour", "Helmet", "Gloves", "Boots"]);

const TOP_CURRENCY = ["Mirror of Kalandra", "Divine Orb", "Hinekora's Lock", "Perfect Exalted Orb", "Perfect Chaos Orb", "Perfect Jeweller's Orb", "Orb of Annulment", "Orb of Extraction", "Fracturing Orb", "Architect's Orb", "Core Destabiliser", "Crystallised Corruption", "Celestial Alloy", "Vaal Cultivation Orb"];
const GOOD_CURRENCY = ["Perfect Regal Orb", "Perfect Orb of Augmentation", "Perfect Orb of Transmutation", "Greater Chaos Orb", "Greater Exalted Orb", "Orb of Chance", "Cryptic Key", "Chaos Orb", "Exalted Orb", "Orb of Alchemy", "Greater Jeweller's Orb", "Greater Regal Orb", "Gemcutter's Prism", "Vaal Orb", "Regal Orb"];
const LOW_CURRENCY = ["Scroll of Wisdom", "Transmutation Shard", "Regal Shard", "Artificer's Shard", "Chance Shard"];

/** Оранжевый — самое ценное и руны, зелёный — на продажу, синий — для билда, серый — мусор. Заливка сильнее рамки. */
const LOOK = {
  top: ["SetFontSize 45", "SetTextColor 20 10 0", "SetBackgroundColor 240 134 24", "SetBorderColor 255 236 200", "PlayAlertSound 6 300", "PlayEffect Orange", "MinimapIcon 0 Orange Star"],
  rune: ["SetFontSize 38", "SetTextColor 255 172 84", "SetBackgroundColor 52 26 4", "SetBorderColor 240 134 24", "PlayEffect Orange Temp", "MinimapIcon 2 Orange Hexagon"],
  sell: ["SetFontSize 43", "SetTextColor 255 255 255", "SetBackgroundColor 28 134 58", "SetBorderColor 196 255 210", "PlayAlertSound 2 300", "PlayEffect Green", "MinimapIcon 0 Green Circle"],
  sellLow: ["SetFontSize 38", "SetBackgroundColor 10 46 22", "SetBorderColor 70 200 104", "PlayEffect Green Temp", "MinimapIcon 2 Green Circle"],
  mine: ["SetFontSize 45", "SetTextColor 255 255 255", "SetBackgroundColor 28 98 220", "SetBorderColor 206 226 255", "PlayAlertSound 1 300", "PlayEffect Blue", "MinimapIcon 0 Blue Diamond"],
  fits: ["SetFontSize 41", "SetBackgroundColor 10 34 82", "SetBorderColor 92 156 255", "PlayEffect Blue Temp", "MinimapIcon 1 Blue Triangle"],
  fitsLow: ["SetFontSize 34", "SetBackgroundColor 10 24 50", "SetBorderColor 52 90 156"],
  quest: ["SetFontSize 42", "SetTextColor 255 255 255", "SetBackgroundColor 24 24 24", "SetBorderColor 255 255 255", "MinimapIcon 1 White Diamond"],
  plain: ["SetFontSize 36", "SetTextColor 226 212 180", "SetBackgroundColor 20 17 12", "SetBorderColor 92 80 56"],
  small: ["SetFontSize 28", "SetTextColor 200 188 160", "SetBackgroundColor 0 0 0 140"],
  junkRare: ["SetFontSize 30", "SetTextColor 158 158 158", "SetBackgroundColor 22 22 22 200", "SetBorderColor 84 84 84"],
  junk: ["SetFontSize 23", "SetTextColor 122 122 122", "SetBackgroundColor 12 12 12 140"],
};

const quoted = list => list.map(n => `"${n}"`).join(" ");
const isOf = list => `Class == ${quoted(list)}`;

/** Объединяет пересекающиеся промежутки уровней. */
function joinSpans(spans) {
  const out = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  return out;
}

/** Уровни персонажа → уровни локаций. С 65-го идут карты, там границ больше нет. */
function areaSpan([from, to]) {
  const low = Math.min(65, Math.max(1, from - 2)), list = [];
  if (low > 1) list.push("AreaLevel >= " + low);
  if (to < 62) list.push("AreaLevel <= " + Math.max(low, to + 3));
  return list;
}

/** Собирает текст фильтра. names — имена, которые игра точно знает. Комментарии латиницей: так файл читается на любом языке игры. */
async function writeFilter(b, names, mode) {
  const road = await roadmap(b), known = list => [...new Set(list)].filter(n => names.has(n)), out = ["# PoE2 Build Studio. Made for your build, mode: " + mode, ""];
  const rule = (note, look, conditions, kind = "Show") => { out.push(`${kind} # ${note}`, ...[...conditions, ...(look ? LOOK[look] : [])].map(l => "\t" + l), ""); };
  /** Правило со списком основ: без единого известного имени оно подошло бы ко всему, поэтому его пропускаем. */
  const named = (note, look, list, conditions = []) => { const ok = known(list); if (ok.length) rule(note, look, [...conditions, "BaseType == " + quoted(ok)]); };
  /** Правило по части имени. Часть, которой нет ни в одном предмете, игра тоже не примет. */
  const partly = (note, look, parts, conditions) => { const ok = parts.filter(x => [...names].some(n => n.includes(x))); if (ok.length) rule(note, look, [...conditions, "BaseType " + quoted(ok)]); };
  const hide = (note, conditions) => rule(note, null, conditions, "Hide");
  const soft = mode === "soft", strict = mode === "strict";

  // Что нужно билду и на каких уровнях.
  const uniquesHere = [], runes = [], charms = [], jewels = [], exact = new Map(), groups = new Map(), seen = new Map();
  const span = (map, key, v) => { if (!map.has(key)) map.set(key, []); map.get(key).push(v); };
  for (const { slot, item, level, until } of road.items) {
    const base = baseOf(item), from = (seen.get(slot) || 0) + 1;
    seen.set(slot, until);
    runes.push(...item.runes);
    if (!base) continue;
    if (isUnique(item)) uniquesHere.push(base.n);
    if (base.t === "Charm") charms.push(base.n);
    if (base.t === "Jewel") jewels.push(base.n);
    if (!FILTER_CLASS[base.t]) continue;
    if (!isUnique(item)) span(exact, base.n, [level, until]);
    span(groups, BY_DEFENCE.has(base.t) && base.st ? base.t + "|" + base.st : base.t, [from, until]);
  }

  rule("gold", "plain", ['BaseType == "Gold"', "StackSize >= 500"]);
  rule("gold", "small", ['BaseType == "Gold"']);
  rule("quest", "quest", ['Class == "Quest Items" "Instance Local Items"']);

  named("uniques: a base from the build", "mine", uniquesHere, ["Rarity Unique"]);
  rule("other uniques", "sell", ["Rarity Unique"]);

  named("best currency", "top", TOP_CURRENCY);
  named("runes of the build", "mine", runes);
  partly("best runes", "top", ["Perfect ", "Greater ", "Legacy of ", "Soul Core of "], ['Class == "Augment"']);
  rule("runes", "rune", ['Class == "Augment"']);
  named("good currency", "sell", GOOD_CURRENCY);
  named("low currency", "small", LOW_CURRENCY, ["AreaLevel >= 65"]);
  rule("omens", "sell", ['Class == "Omen"']);
  rule("other currency", "plain", ['Class == "Stackable Currency" "Incubators" "Wombgifts"']);

  const uncut = 'BaseType "Uncut Skill Gem" "Uncut Spirit Gem" "Uncut Support Gem"';
  rule("uncut gems, high level", "top", [uncut, "GemLevel >= 19"]);
  rule("uncut gems, campaign", "fits", [uncut, "AreaLevel <= 64"]);
  rule("uncut gems", "plain", [uncut]);
  rule("cut gems", "sell", ['Class == "Skill Gems" "Support Gems"']);

  rule("waystones", "sell", ['Class == "Waystones"', "WaystoneTier >= 15"]);
  rule("waystones", "plain", ['Class == "Waystones"']);
  rule("keys", "sell", ['Class == "Pinnacle Keys" "Vault Keys"']);

  named("jewels of the build", "fits", jewels);
  rule("jewels", "sellLow", ['Class == "Jewels"']);

  const exceptional = rarity => { for (const what of [[isOf(GEAR), "Sockets >= 3"], [isOf(["Helmets", "Gloves", "Boots"]), "Sockets >= 2"], [isOf(GEAR), "Quality >= 21"]]) rule("exceptional bases", "sellLow", [rarity, "Corrupted False", ...what]); };
  exceptional("Rarity <= Magic");

  // Снаряжение для билда: точная основа, затем тот же вид вещей на своих уровнях.
  for (const [name, spans] of exact) for (const s of joinSpans(spans)) named("rare, exact base of the build", "mine", [name], ["Rarity Rare", ...areaSpan(s)]);
  for (const [name, spans] of exact) for (const s of joinSpans(spans)) named("exact base of the build", "fitsLow", [name], ["Rarity <= Magic", ...areaSpan(s)]);
  for (const [key, spans] of groups) {
    const [type, defence] = key.split("|"), cls = isOf([FILTER_CLASS[type]]);
    // Перекованные рунами основы не падают, их делают из обычных.
    const list = defence ? known([...bases.values()].filter(x => x.t === type && x.st === defence && !/^Rune(forged|mastered) /.test(x.n)).map(x => x.n)) : [];
    if (defence && !list.length) continue;
    const what = defence ? [cls, "BaseType == " + quoted(list)] : [cls];
    for (const s of joinSpans(spans)) {
      const area = areaSpan(s), early = area.some(a => /<=/.test(a)) ? area : [...area, "AreaLevel <= 64"];
      rule("rare, type used by the build", "fits", ["Rarity Rare", ...what, ...area]);
      if (Math.min(65, s[0]) < 65) rule("magic, type used by the build", "fitsLow", ["Rarity Magic", ...what, ...early]);
      if (s[0] <= 12) rule("normal, type used by the build", "fitsLow", ["Rarity Normal", ...what, "AreaLevel <= 12"]);
    }
  }

  // Ценное для продажи.
  exceptional("Rarity Rare");
  rule("rare with strong mods", "sellLow", ["Rarity Rare", isOf(GEAR), "UnidentifiedItemTier >= 4"]);
  rule("rare jewellery", "sellLow", ["Rarity Rare", isOf(JEWELLERY)]);

  named("charms of the build", "fits", charms);
  const flasks = [...bases.values()].filter(x => x.t === "Flask" && names.has(x.n) && / (Life|Mana) Flask$/.test(x.n));
  const steps = [...new Set(flasks.map(x => x.req.level || 1))].sort((a, c) => a - c);
  steps.forEach((l, i) => named("flasks for this level", "fitsLow", flasks.filter(x => (x.req.level || 1) === l).map(x => x.n), [...(l > 2 ? ["AreaLevel >= " + (l - 1)] : []), ...(steps[i + 1] ? ["AreaLevel <= " + (steps[i + 1] + 3)] : ["AreaLevel <= 67"])]));
  rule("flasks and charms with quality", "junk", ['Class == "Life Flasks" "Mana Flasks" "Charms"', "Quality > 10"]);
  rule("charms, campaign", "junk", ['Class == "Charms"', "AreaLevel <= 64"]);
  const extra = ['Class == "Life Flasks" "Mana Flasks" "Charms"'];
  if (soft) rule("other flasks and charms", "junk", extra); else hide("other flasks and charms", extra);

  // Остальное снаряжение.
  const gear = isOf(GEAR);
  rule("rare, campaign", "junkRare", ["Rarity Rare", gear, "AreaLevel <= 64"]);
  if (strict) hide("rare", ["Rarity Rare", gear]); else rule("rare", "junkRare", ["Rarity Rare", gear]);
  rule("first areas", "junk", ["Rarity <= Magic", gear, "AreaLevel <= 6"]);
  if (!strict) {
    rule("salvage", "junk", ["Rarity <= Magic", gear, "Sockets > 0"]);
    rule("magic, campaign", "junk", ["Rarity Magic", gear, "AreaLevel <= 64"]);
  }
  if (soft) rule("the rest of the gear", "junk", [gear]); else hide("the rest of the gear", ["Rarity <= Magic", gear]);

  // Всё, о чём фильтр не знает, остаётся видно: прячем только названное выше.
  rule("anything else", "plain", []);
  return { text: out.join("\r\n"), gear: groups.size };
}

const makeFilter = guard(async own => {
  const names = new Set(await host("filter-names")), { text, gear } = await writeFilter(own.b, names, filterMode());
  await host("filter", { name: own.name, text });
  const mark = (cls, title, note) => h("li", {}, h("b", { class: "loot-mark " + cls }, title), " " + note);
  await dialog(close => [h("h2", {}, T("Фильтр добычи готов")),
    h("p", {}, T("В игре откройте настройки, вкладку «Игра», найдите фильтр предметов и выберите «{0} (Build Studio)».", own.name)),
    h("p", {}, T("Если файла нет в списке или вы создали фильтр заново, нажмите рядом со списком кнопку обновления.")),
    h("ul", { class: "loot-marks" }, mark("top", T("Оранжевый"), T("самое ценное: дорогая валюта, лучшие руны, камни высокого уровня")),
      mark("rune", T("Оранжевая рамка"), T("остальные руны")),
      mark("sell", T("Зелёный"), T("дорогое и на продажу; рамка слабее заливки")),
      mark("mine", T("Синий"), T("вещь или руна прямо из билда")),
      mark("fits", T("Синяя рамка"), T("тип вещи, который носит билд, и камни умений")),
      mark("junk", T("Серый"), T("мусор: можно не подбирать"))),
    gear ? "" : h("p", {}, T("В билде нет снаряжения, поэтому фильтр отмечает только общее: валюту, камни и уникальные вещи.")),
    h("div", { class: "actions" }, h("button", { class: "primary", onclick: () => close(null) }, T("Понятно")))]);
});

/** Выбор строгости перед созданием. */
const filterBox = guard(async own => {
  const pick = h("select", { "aria-label": T("Строгость фильтра"), onchange: e => localStorage.setItem("filter-junk", e.target.value) });
  fill(pick, FILTER_MODES.map(([id, text]) => [id, T(text)]), filterMode());
  const go = await dialog(close => [h("h2", {}, T("Фильтр добычи")), h("p", {}, T("Игра сама подсветит на земле вещи для билда и ценную добычу, нажимать ничего не нужно. После правок билда создайте фильтр ещё раз.")), pick,
    h("div", { class: "actions" }, h("button", { onclick: () => close(false) }, T("Отмена")), h("button", { class: "primary", onclick: () => close(true) }, T("Создать фильтр для игры")))]);
  if (go) await makeFilter(own);
});
