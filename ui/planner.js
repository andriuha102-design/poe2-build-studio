"use strict";
// Импорт файлов .build — формата планировщика внутри Path of Exile 2.
// Такой файл отдаёт Mobalytics (кнопка Download Build File) и другие сайты.
// Описание: https://www.pathofexile.com/developer/docs/game#buildplanner

const PLANNER_SLOTS = {
  Weapon1: ["Weapon 1"], Offhand1: ["Weapon 2"], Weapon2: ["Weapon 1 Swap"], Offhand2: ["Weapon 2 Swap"],
  Helm1: ["Helmet"], BodyArmour1: ["Body Armour"], Gloves1: ["Gloves"], Boots1: ["Boots"], Belt1: ["Belt"],
  Amulet1: ["Amulet"], Ring1: ["Ring 1"], Ring2: ["Ring 2"], Ring3: ["Ring 3"],
  Flask1: ["Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3", "Charm 4", "Charm 5", "Charm 6"],
  // Mobalytics записывает обереги отдельным слотом.
  Charm1: ["Charm 1", "Charm 2", "Charm 3"], Charm2: ["Charm 2"], Charm3: ["Charm 3"],
};
// Некоторые сайты обозначают характеристику не словом, а её цветом.
const ATTR_COLOURS = { "200,103,110": "Strength", "134,189,163": "Dexterity", "162,207,251": "Intelligence" };

const plainText = s => typeof s === "string" ? s.replace(/\r/g, "").replace(/<[^<>{}]*>\s*\{/g, "").replace(/[{}]/g, "").trim() : "";

function plannerAttr(text) {
  if (typeof text !== "string") return null;
  const rgb = text.match(/<rgb\(([\d, ]+)\)>/)?.[1].replace(/ /g, "");
  return ATTR_COLOURS[rgb] || ["Strength", "Dexterity", "Intelligence"].find(a => text.toLowerCase().includes(a.toLowerCase())) || null;
}

/** Записи могут быть строкой или объектом. Если заданы уровни, берём состояние на самом высоком. */
function plannerEntries(list) {
  const all = (Array.isArray(list) ? list : []).map(e => typeof e === "string" ? { id: e } : e).filter(e => e && typeof e === "object");
  const until = e => Array.isArray(e.level_interval) && Number(e.level_interval[1]) || Infinity;
  const top = Math.max(0, ...all.map(until).filter(Number.isFinite));
  return all.filter(e => until(e) >= top);
}

const isPlanner = text => text.trimStart().startsWith("{");

/**
 * Собирает билд из одного или нескольких файлов [{ name, text }]. Каждый файл — этап прокачки:
 * своё дерево, набор умений и набор предметов с общим названием, как наборы в Path of Building 2.
 * Возвращает { build, name, unknown }: unknown — сколько записей не нашлось в данных игры.
 */
function readPlanner(files, passives) {
  const stages = files.map(f => parsePlanner(f.text));
  const { titles, name } = stageNames(stages.map((s, i) => plainText(s.name) || files[i].name));
  const build = Build.create("", "", 1);
  build.level = plannerLevel(stages[0]);
  let unknown = 0;
  stages.forEach((file, i) => {
    if (i) build.addStage();
    if (stages.length > 1) build.titleStage(titles[i]);
    unknown += fillStage(build, file, passives);
  });
  build.pickStage(0);
  const state = build.readSpec(passives);
  build.nameClass(state.cls.name, state.asc?.name);
  const notes = [...new Set(stages.flatMap(f => [f.author && T("Автор: {0}", plainText(f.author)), f.link && T("Источник: {0}", plainText(f.link)), plainText(f.description)]).filter(Boolean))].join("\n\n");
  if (notes) build.notes = notes;
  return { build, name: name || state.asc?.name || state.cls.name, unknown };
}

/** Имена вида «этап - билд»: делим на названия этапов и общее название билда. */
function stageNames(names) {
  if (names.length === 1) return { titles: names, name: names[0] };
  const cut = names.map(n => n.indexOf(" - "));
  const heads = names.map((n, i) => n.slice(0, cut[i]).trim()), tails = names.map((n, i) => n.slice(cut[i] + 3).trim());
  const same = cut.every(c => c > 0) && tails.every(t => t.slice(0, 12) === tails[0].slice(0, 12));
  if (same && new Set(heads).size === heads.length) return { titles: heads, name: tails.reduce((a, b) => b.length > a.length ? b : a) };
  // Названия наборов должны различаться, иначе этапы не переключить.
  return { titles: names.map((n, i) => names.indexOf(n) === i && n ? n : `${n || T("Этап")} ${i + 1}`), name: names[0] };
}

/** Уровень этапа: явный конец прокачки, а если его нет (100), то уровень, с которого доступны все вещи. */
function plannerLevel(file) {
  const all = [file.passives, file.skills, file.inventory_slots].flat().map(e => e?.level_interval).filter(Array.isArray);
  const ends = all.map(i => Number(i[1])).filter(v => v > 0 && v < 100), starts = all.map(i => Number(i[0])).filter(v => v > 0 && v <= 100);
  return Math.max(1, ...(ends.length ? ends : starts));
}

/** Совет «основа + нумерованные свойства» превращает в предмет; остальной текст остаётся советом. */
function noteItem(note) {
  const lines = note.split("\n").map(l => l.trim()).filter(Boolean);
  // Mobalytics иногда дописывает к названию пометку: The Vertex (equipment).
  if (lines[0]) lines[0] = lines[0].replace(/ \([a-z ]+\)$/, "");
  const unique = uniques.find(u => u.n === lines[0]);
  if (unique) return { raw: uniqueRaw(unique), rest: lines.slice(1).filter(l => l !== unique.b).join("\n") };
  const base = bases.get(lines[0]);
  if (!base) return { raw: "", rest: note };
  const mods = [], rest = [];
  for (const l of lines.slice(1)) (/^\d+\. /.test(l) ? mods : rest).push(l.replace(/^\d+\. /, ""));
  const oneName = base.t === "Flask" || base.t === "Charm" || !mods.length;
  const head = oneName ? ["Rarity: " + (mods.length ? "MAGIC" : "NORMAL"), base.n] : ["Rarity: RARE", "New Item", base.n];
  return { raw: [...head, "Implicits: " + (base.i?.length || 0), ...(base.i || []), ...mods].join("\n"), rest: rest.join("\n") };
}

function parsePlanner(text) {
  let file;
  try { file = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error(T("Файл билда повреждён: не удалось его прочитать.")); }
  if (!Array.isArray(file.passives) && !Array.isArray(file.skills)) throw new Error(T("Это не файл планировщика Path of Exile 2."));
  return file;
}

/** Заполняет активный этап билда данными файла. */
function fillStage(build, file, passives) {
  let unknown = 0;
  const bySid = new Map([...passives.nodes.values()].map(n => [n.sid, n]));
  const taken = [];
  for (const e of plannerEntries(file.passives)) {
    const node = bySid.get(e.id);
    if (node) taken.push([node, e]); else unknown++;
  }

  const classes = passives.classes;
  let cls = classes.find(c => c.asc.some(a => a.iid === file.ascendancy));
  const asc = cls?.asc.find(a => a.iid === file.ascendancy) || null;
  if (!cls) {
    // Без вознесения класс виден по тому, у чьего начала взяты первые узлы.
    const start = taken.flatMap(([n]) => passives.links.get(n.id)).map(id => passives.nodes.get(id)).find(n => n.cs);
    cls = classes.find(c => start?.cs.includes(c.name)) || classes[0];
  }

  const s = build.readSpec(passives);
  s.cls = cls;
  s.asc = asc;
  for (const [n, e] of taken) {
    s.nodes.add(n.id);
    if (!n.a && (e.weapon_set === 1 || e.weapon_set === 2)) s.ws.set(n.id, e.weapon_set);
    const attr = n.attrs && plannerAttr(e.additional_text);
    if (attr) s.attrs.set(n.id, attr);
  }
  passives.bind(s);
  build.writeSpec(s, passives.version);

  const findGem = id => gems.find(g => g.id === id) || gems.find(g => g.id.split("/").pop() === String(id).split("/").pop());
  const putGem = (group, gem, e) => {
    const el = build.addGem(group, gem), note = plainText(e.additional_text);
    const level = note.match(/^Level (\d+)(?:, (\d+)% Quality)?$/);
    if (level) { el.setAttribute("level", level[1]); if (level[2]) el.setAttribute("quality", level[2]); }
    else if (note) el.setAttribute("note", note);
  };
  for (const e of plannerEntries(file.skills)) {
    const gem = findGem(e.id);
    if (!gem) { unknown++; continue; }
    const group = build.addGroup();
    putGem(group, gem, e);
    for (const sup of plannerEntries(e.support_skills)) {
      const g = findGem(sup.id);
      if (g) putGem(group, g, sup); else unknown++;
    }
  }

  for (const e of plannerEntries(file.inventory_slots)) {
    const slot = PLANNER_SLOTS[e.inventory_id]?.[Number(e.slot_x) || 0];
    if (!slot) { unknown++; continue; }
    const unique = e.unique_name && uniques.find(u => u.n === e.unique_name);
    if (unique) build.setSlot(slot, uniqueRaw(unique));
    let note = plainText(e.additional_text);
    if (e.unique_name && !unique) note = [e.unique_name, note].filter(Boolean).join("\n");
    if (!unique) {
      const found = noteItem(note);
      if (found.raw) build.setSlot(slot, found.raw);
      note = found.rest;
    }
    if (note) build.slotNote(slot, build.slotNote(slot) ? build.slotNote(slot) + "\n" + note : note);
  }

  return unknown;
}
