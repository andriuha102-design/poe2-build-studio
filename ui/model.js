"use strict";
// Билд — это XML-документ Path of Building 2. Редактор меняет в нём только нужные узлы,
// поэтому всё, чего программа не понимает (настройки, расчёты), переживает импорт и экспорт.

const TREE_VERSIONS = ["1_0", "0_5", "0_4"];
const LEGACY_CLASS = {
  "0_1": [2, 6, 9, 1, 7, 10],
  "0_2": [2, 8, 6, 9, 1, 7, 10],
  "0_3": [2, 8, 6, 9, 1, 7, 10],
};
const MAX_XML = 24 * 1024 * 1024;

// ---------- код билда ----------

async function pump(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (limit && size > limit) { reader.cancel(); throw new Error(T("Код билда слишком большой.")); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function decodeBuild(text) {
  text = text.trim();
  if (text.startsWith("<")) return text;
  const code = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (code.length < 40 || /[^A-Za-z0-9+/]/.test(code))
    throw new Error(T("Это не похоже на код билда. Нужна ссылка или длинный код из кнопки экспорта Path of Building 2."));
  let bytes;
  try {
    bytes = await pump(Uint8Array.from(atob(code), c => c.charCodeAt(0)), new DecompressionStream("deflate"), MAX_XML);
  } catch (e) {
    if (e.message === T("Код билда слишком большой.")) throw e;
    throw new Error(T("Код билда повреждён или скопирован не полностью."));
  }
  return new TextDecoder().decode(bytes);
}

async function encodeBuild(xml) {
  const bytes = await pump(new TextEncoder().encode(xml), new CompressionStream("deflate"));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_");
}

// ---------- билд ----------

const kids = (el, tag) => el ? [...el.children].filter(c => c.tagName === tag) : [];
const kid = (el, tag) => kids(el, tag)[0];
const ids = s => (s || "").match(/\d+/g)?.map(Number) || [];

class Build {
  constructor(xml) {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (doc.querySelector("parsererror")) throw new Error(T("Файл билда повреждён: не удалось разобрать XML."));
    const root = doc.documentElement;
    if (root.tagName === "PathOfBuilding") throw new Error(T("Это билд для первой Path of Exile. Программа работает с Path of Exile 2."));
    if (root.tagName !== "PathOfBuilding2") throw new Error(T("Это не билд Path of Building 2."));
    this.doc = doc;
    this.root = root;
    this.head = this.ensure(root, "Build");
    // Самые старые билды хранили умения и слоты без наборов.
    const skills = this.ensure(root, "Skills");
    if (!kid(skills, "SkillSet")) {
      const set = this.add(skills, "SkillSet", { id: 1 });
      kids(skills, "Skill").forEach(s => set.append(s));
      skills.setAttribute("activeSkillSet", 1);
    }
    const items = this.ensure(root, "Items");
    if (!kid(items, "ItemSet")) {
      const set = this.add(items, "ItemSet", { id: 1 });
      kids(items, "Slot").forEach(s => set.append(s));
      items.setAttribute("activeItemSet", 1);
    }
    const tree = this.ensure(root, "Tree");
    if (!kid(tree, "Spec")) {
      this.add(tree, "Spec", { treeVersion: TREE_VERSIONS[0], nodes: "" });
      tree.setAttribute("activeSpec", 1);
    }
  }

  static create(cls, asc, level) {
    const b = new Build(`<?xml version="1.0" encoding="UTF-8"?><PathOfBuilding2><Build targetVersion="0_1" viewMode="TREE" mainSocketGroup="1" characterLevelAutoMode="false"/></PathOfBuilding2>`);
    b.head.setAttribute("level", level);
    b.nameClass(cls, asc);
    return b;
  }

  toXml() {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(this.root);
  }

  add(parent, tag, attrs = {}) {
    const el = this.doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.append(el);
    return el;
  }
  ensure(parent, tag) { return kid(parent, tag) || this.add(parent, tag); }

  get level() { return Number(this.head.getAttribute("level")) || 1; }
  set level(v) { this.head.setAttribute("level", v); this.head.setAttribute("characterLevelAutoMode", "false"); }
  get className() { return this.head.getAttribute("className") || ""; }
  get ascName() { const a = this.head.getAttribute("ascendClassName") || ""; return a === "None" ? "" : a; }
  nameClass(cls, asc) {
    this.head.setAttribute("className", cls);
    this.head.setAttribute("ascendClassName", asc || "None");
  }

  get notes() { return (kid(this.root, "Notes")?.textContent || "").replace(/^\s*\n|\n\s*$/g, ""); }
  set notes(v) { this.ensure(this.root, "Notes").textContent = v; }

  get stats() {
    const r = {};
    for (const s of kids(this.head, "PlayerStat")) r[s.getAttribute("stat")] = Number(s.getAttribute("value"));
    return r;
  }

  // --- отметки программы: Path of Building 2 чужой раздел пропускает ---
  get studio() { return this.ensure(this.root, "Studio"); }
  get owned() { return new Set(kids(kid(this.root, "Studio"), "Own").map(o => o.getAttribute("key"))); }
  own(key, yes) {
    kids(this.studio, "Own").filter(o => o.getAttribute("key") === key).forEach(o => o.remove());
    if (yes) this.add(this.studio, "Own", { key });
  }
  // --- условия боя: раздел Config, как его пишет Path of Building 2 ---
  configSet() { return this.activeSet("Config", "ConfigSet", "activeConfigSet") || kid(this.root, "Config"); }
  config(name) {
    const el = kids(this.configSet(), "Input").find(i => i.getAttribute("name") === name);
    return el && (el.getAttribute("boolean") ?? el.getAttribute("string") ?? el.getAttribute("number"));
  }
  setConfig(name, value) {
    this.ensure(this.root, "Config");
    const set = this.configSet();
    kids(set, "Input").filter(i => i.getAttribute("name") === name).forEach(i => i.remove());
    if (value) this.add(set, "Input", { name, [typeof value === "boolean" ? "boolean" : "string"]: value });
  }

  /** Что надето на персонаже игрока: слот → описание вещи. */
  get worn() { return new Map(kids(kid(this.root, "Studio"), "Worn").map(w => [w.getAttribute("slot"), w.textContent.trim()])); }
  setWorn(slot, raw) {
    kids(this.studio, "Worn").filter(w => w.getAttribute("slot") === slot).forEach(w => w.remove());
    if (raw) this.add(this.studio, "Worn", { slot }).textContent = raw;
  }
  get myLevel() { return Number(kid(this.root, "Studio")?.getAttribute("level")) || 0; }
  set myLevel(v) { this.studio.setAttribute("level", v); }
  get mainGroup() { return Number(this.head.getAttribute("mainSocketGroup")) || 1; }
  set mainGroup(i) { this.head.setAttribute("mainSocketGroup", i); }

  // --- наборы: дерево, умения, предметы ---
  get specs() { return kids(kid(this.root, "Tree"), "Spec"); }
  get specIndex() {
    const i = Number(kid(this.root, "Tree").getAttribute("activeSpec")) - 1;
    return this.specs[i] ? i : 0;
  }
  set specIndex(i) { kid(this.root, "Tree").setAttribute("activeSpec", i + 1); }
  get spec() { return this.specs[this.specIndex]; }

  activeSet(section, tag, attr) {
    const el = kid(this.root, section), sets = kids(el, tag);
    return sets.find(s => s.getAttribute("id") === el.getAttribute(attr)) || sets[0];
  }
  get skillSets() { return kids(kid(this.root, "Skills"), "SkillSet"); }
  get skillSet() { return this.activeSet("Skills", "SkillSet", "activeSkillSet"); }
  set skillSet(id) { kid(this.root, "Skills").setAttribute("activeSkillSet", id); }
  get itemSets() { return kids(kid(this.root, "Items"), "ItemSet"); }
  get itemSet() { return this.activeSet("Items", "ItemSet", "activeItemSet"); }
  set itemSet(id) { kid(this.root, "Items").setAttribute("activeItemSet", id); }

  // --- этапы: дерево, умения и предметы с одинаковым названием переключаются вместе ---
  addStage() {
    this.add(kid(this.root, "Tree"), "Spec", { treeVersion: TREE_VERSIONS[0], nodes: "" });
    this.specIndex = this.specs.length - 1;
    for (const [section, tag, attr] of [["Skills", "SkillSet", "activeSkillSet"], ["Items", "ItemSet", "activeItemSet"]]) {
      const el = kid(this.root, section), id = Math.max(0, ...kids(el, tag).map(s => Number(s.getAttribute("id")) || 0)) + 1;
      this.add(el, tag, { id });
      el.setAttribute(attr, id);
    }
  }
  titleStage(title) { for (const el of [this.spec, this.skillSet, this.itemSet]) el.setAttribute("title", title); }
  pickStage(index) { this.specIndex = index; this.followStage(this.spec.getAttribute("title")); }
  followStage(title) {
    if (!title) return;
    const same = s => s.getAttribute("title") === title;
    const spec = this.specs.findIndex(same), skills = this.skillSets.find(same), items = this.itemSets.find(same);
    if (spec >= 0) this.specIndex = spec;
    if (skills) this.skillSet = skills.getAttribute("id");
    if (items) this.itemSet = items.getAttribute("id");
  }

  // --- дерево ---
  readSpec(tree) {
    const el = this.spec, version = el.getAttribute("treeVersion") || "0_1";
    const internal = Number(el.getAttribute("classInternalId"));
    const legacy = LEGACY_CLASS[version]?.[Number(el.getAttribute("classId"))];
    const cls = tree.classes.find(c => c.id === internal)
      || tree.classes.find(c => c.id === legacy)
      || tree.classes.find(c => c.name === this.className)
      || tree.classes.find(c => c.id === Number(el.getAttribute("classId")))
      || tree.classes[0];
    const iid = el.getAttribute("ascendancyInternalId");
    const asc = iid !== null
      ? cls.asc.find(a => a.iid === iid)
      : cls.asc.find(a => a.name === this.ascName) || cls.asc[Number(el.getAttribute("ascendClassId")) - 1];
    const s = { cls, asc: asc || null, nodes: new Set(ids(el.getAttribute("nodes"))), ws: new Map(), attrs: new Map(), variants: new Map() };
    for (const n of [1, 2]) ids(kid(el, "WeaponSet" + n)?.getAttribute("nodes")).forEach(id => s.ws.set(id, n));
    const over = kid(el, "Overrides"), at = kid(over, "AttributeOverride");
    if (at) {
      for (const [k, name] of [["strNodes", "Strength"], ["dexNodes", "Dexterity"], ["intNodes", "Intelligence"]])
        ids(at.getAttribute(k)).forEach(id => s.attrs.set(id, name));
      kids(at, "other").forEach(o => s.attrs.set(Number(o.getAttribute("id")), o.getAttribute("dn")));
    }
    kids(over, "VariantOverride").forEach(v => s.variants.set(Number(v.getAttribute("nodeId")), Number(v.getAttribute("effectId"))));
    return s;
  }

  writeSpec(s, version) {
    const el = this.spec;
    const set = (k, v) => el.setAttribute(k, v);
    set("treeVersion", version);
    set("classId", s.cls.id);
    set("classInternalId", s.cls.id);
    set("ascendClassId", s.asc ? s.cls.asc.indexOf(s.asc) + 1 : 0);
    set("ascendancyInternalId", s.asc ? s.asc.iid : "");
    set("nodes", [...s.nodes].join(","));
    // Ссылка внутри набора описывает прежнее дерево, после правки она неверна.
    kids(el, "URL").forEach(u => u.remove());
    for (const n of [1, 2]) {
      const list = [...s.ws].filter(([id, w]) => w === n && s.nodes.has(id)).map(([id]) => id);
      kid(el, "WeaponSet" + n)?.remove();
      if (list.length) this.add(el, "WeaponSet" + n, { nodes: list.join(",") });
    }
    kid(el, "Overrides")?.remove();
    const over = this.add(el, "Overrides"), by = { Strength: [], Dexterity: [], Intelligence: [] }, other = [];
    for (const [id, name] of s.attrs) (by[name] || other).push(by[name] ? id : [id, name]);
    for (const [nodeId, effectId] of s.variants) this.add(over, "VariantOverride", { nodeId, effectId });
    const at = this.add(over, "AttributeOverride", { strNodes: by.Strength.join(","), dexNodes: by.Dexterity.join(","), intNodes: by.Intelligence.join(",") });
    other.forEach(([id, dn]) => this.add(at, "other", { id, dn }));
    this.nameClass(s.cls.name, s.asc?.name);
  }

  // --- предметы ---
  item(id) { return kids(kid(this.root, "Items"), "Item").find(i => i.getAttribute("id") === String(id)); }
  static raw(item) {
    return [...item.childNodes].filter(n => n.nodeType === 3 || n.nodeType === 4).map(n => n.data).join("")
      .split("\n").map(l => l.trim()).filter(Boolean).join("\n");
  }
  jewelSlot(nodeId) { return kids(kid(this.spec, "Sockets"), "Socket").find(s => s.getAttribute("nodeId") === String(nodeId)); }
  slotRef(slot) {
    return typeof slot === "number" ? this.jewelSlot(slot) : kids(this.itemSet, "Slot").find(s => s.getAttribute("name") === slot);
  }
  slotItem(slot) {
    const id = Number(this.slotRef(slot)?.getAttribute("itemId"));
    return id > 0 ? this.item(id) : undefined;
  }
  /** Совет автора к слоту. Path of Building 2 хранит его там же. */
  slotNote(slot, text) {
    const ref = this.slotRef(slot);
    if (text === undefined) return ref?.getAttribute("note") || "";
    (ref || this.add(this.itemSet, "Slot", { name: slot, itemPbURL: "", itemId: 0 })).setAttribute("note", text);
  }
  slotNames() { return kids(this.itemSet, "Slot").filter(s => this.item(s.getAttribute("itemId"))).map(s => s.getAttribute("name")); }

  setSlot(slot, raw) {
    const items = kid(this.root, "Items");
    let ref = this.slotRef(slot);
    const old = this.slotItem(slot);
    if (!raw) {
      ref?.setAttribute("itemId", 0);
    } else {
      const id = Math.max(0, ...kids(items, "Item").map(i => Number(i.getAttribute("id")) || 0)) + 1;
      const el = this.doc.createElement("Item");
      el.setAttribute("id", id);
      el.textContent = "\n" + raw + "\n";
      items.insertBefore(el, kid(items, "ItemSet"));
      if (!ref) ref = typeof slot === "number"
        ? this.add(this.ensure(this.spec, "Sockets"), "Socket", { nodeId: slot })
        : this.add(this.itemSet, "Slot", { name: slot, itemPbURL: "" });
      ref.setAttribute("itemId", id);
    }
    // Прежний предмет убираем, только если он не нужен в других наборах.
    if (old) {
      const id = old.getAttribute("id");
      const used = [...this.root.querySelectorAll("Slot, Socket")].some(s => s.getAttribute("itemId") === id);
      if (!used) old.remove();
    }
  }

  // --- умения ---
  get groups() { return kids(this.skillSet, "Skill").filter(s => s.getAttribute("removed") !== "true"); }
  addGroup() {
    return this.add(this.skillSet, "Skill", { enabled: "true", label: "", includeInFullDPS: "false", mainActiveSkill: 1, mainActiveSkillCalcs: 1 });
  }
  addGem(group, gem) {
    const support = gem.t === "Support";
    return this.add(group, "Gem", {
      nameSpec: gem.n, skillId: gem.e, gemId: gem.id, variantId: gem.v, level: support ? 1 : gem.max, quality: 0,
      enabled: "true", enableGlobal1: "true", enableGlobal2: "true", count: 1, corrupted: "false", corruptLevel: 0,
    });
  }
}

// ---------- текст предмета ----------

const ITEM_PROPS = /^(Quality|Sockets|LevelReq|Radius|Limited to|Item Level)\b.*?: ?(.+)$/;
const ITEM_SKIP = /^(-{4,}|(Item Class|Armour|Evasion|Evasion Rating|Energy Shield|Block chance|Spirit|(Physical|Elemental|Fire|Cold|Lightning|Chaos) Damage|Critical Hit Chance|Attacks per Second|Reload Time|Weapon Range|Requirements|Requires|Level|Str|Dex|Int|Strength|Dexterity|Intelligence|Unique ID|Rune|Prefix|Suffix|Crafted|Variant|Version|League|Source|Catalyst|CatalystQuality|Charm Slots|Note|Base Type Id|Selected [\w ]+|Has Alt Variant[\w ]*|Allow Duplicate Variants|\w+BasePercentile)(?: ?\([^)]*\))?:.*)$/;

function rollRange(line) {
  const r = Number(line.match(/\{range:([\d.]+)\}/)?.[1] ?? NaN);
  const text = line.replace(/\{[^{}]*\}/g, "").trim();
  if (Number.isNaN(r)) return text;
  return text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a, b) => {
    const digits = Math.max(...[a, b].map(v => (v.split(".")[1] || "").length));
    return (Number(a) + (Number(b) - Number(a)) * r).toFixed(digits);
  });
}

function parseItem(raw, bases) {
  const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);
  const at = lines.findIndex(l => /^Rarity:/i.test(l));
  if (at < 0) return null;
  const item = { rarity: lines[at].split(":")[1].trim().toUpperCase(), name: "", base: "", props: [], implicits: [], mods: [], runes: [], sockets: 0 };
  let i = at + 1;
  item.name = lines[i++] || "";
  const named = l => bases.has(l?.replace(/^(Superior|Exceptional) /, ""));
  // У редких и уникальных основа всегда второй строкой, даже если в новой версии игры её переименовали.
  const second = /^(RARE|UNIQUE|RELIC)$/.test(item.rarity) && lines[i] && !/[:{}\d]|^-{4}/.test(lines[i]) && !named(item.name);
  if (named(lines[i]) || second) item.base = lines[i++];
  else if (!named(item.name)) {
    // У магических предметов основа спрятана в названии: берём самое длинное совпадение.
    let best = "";
    for (const b of bases.keys()) if (b.length > best.length && item.name.includes(b)) best = b;
    item.base = best;
  }
  const picked = {
    variant: Number(raw.match(/^Selected Variant: (\d+)/m)?.[1]) || (raw.match(/^Variant:/gm) || []).length,
    version: Number(raw.match(/^Selected Version: (\d+)/m)?.[1]) || (raw.match(/^Version:/gm) || []).length,
  };
  let implicits = 0;
  for (const line of lines.slice(i)) {
    const rune = line.match(/^Rune: (.+)$/), sockets = line.match(/^Sockets: (.+)$/);
    if (rune && rune[1] !== "None") item.runes.push(rune[1]);
    if (sockets) item.sockets = (sockets[1].match(/S/g) || []).length;
    const count = line.match(/^Implicits: (\d+)/);
    if (count) { implicits = Number(count[1]); continue; }
    const isImplicit = implicits > 0 && !!implicits--;
    const prop = !isImplicit && line.match(ITEM_PROPS);
    if (prop) { if (prop[1] !== "Item Level") item.props.push(line); continue; }
    if (!isImplicit && ITEM_SKIP.test(line)) continue;
    const hidden = ["variant", "version"].some(k => {
      const m = line.match(new RegExp(`\\{${k}:([\\d,]+)\\}`));
      return m && picked[k] && !m[1].split(",").map(Number).includes(picked[k]);
    });
    if (hidden) continue;
    const text = rollRange(line).replace(/ \((implicit|rune|enchant|crafted|fractured|desecrated|augmented)\)$/, "");
    (isImplicit || /\((implicit|rune|enchant)\)$/.test(line) ? item.implicits : item.mods).push(text);
  }
  return item;
}
