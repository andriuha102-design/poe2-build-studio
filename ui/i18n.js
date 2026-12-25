"use strict";
// Язык программы. Строки интерфейса пишутся по-русски, EN — их английский вариант.
// Названия и свойства в билде всегда английские, русский показывается по словарю игры data/ru.json.

const EN = {
  // главный экран
  "Билды Path of Exile 2": "Path of Exile 2 builds",
  "Ссылка на билд или код Path of Building 2": "Build link or Path of Building 2 code",
  "https://maxroll.gg/poe2/pob/…  или  eNrtPWlz4zay…": "https://maxroll.gg/poe2/pob/…  or  eNrtPWlz4zay…",
  "Импортировать": "Import",
  "Создать с нуля": "Create from scratch",
  "Открыть Mobalytics": "Open Mobalytics",
  "Открыть файл .build": "Open .build file",
  "Ссылки: Maxroll, pobb.in, poe.ninja, pob.codes, poe2db, Pastebin, Rentry. С любого другого сайта подойдёт скопированный код или файл .build, его можно перетащить сюда.":
    "Links: Maxroll, pobb.in, poe.ninja, pob.codes, poe2db, Pastebin, Rentry. For any other site, paste a copied code or drop a .build file here.",
  "Mobalytics: откройте сайт кнопкой выше или вставьте ссылку на билд, затем дважды нажмите «Download Build File»: на странице и в открывшемся окошке.":
    "Mobalytics: open the site with the button above or paste a build link, then press “Download Build File” twice: on the page and in the window that opens.",
  "Мои билды": "My builds", "Билды": "Builds", "Вики": "Wiki", "Открытый билд": "Open build", "Разделы программы": "Program sections",
  "Вставьте ссылку на билд или код Path of Building 2": "Paste a build link or Path of Building 2 code", "этапов: {0}": "stages: {0}",
  // вики
  "Найти предмет, умение, локацию, монстра или термин": "Find an item, skill, area, monster or term", "Поиск по вики": "Search the wiki", "Разделы вики": "Wiki sections", "Фильтр": "Filter",
  "Все": "All", "Показать все: {0}": "Show all: {0}", "Уровень камня": "Gem level", "ступеней: {0}": "tiers: {0}", "Уровень предмета": "Item level", "Свойство": "Modifier",
  "Где взять": "Where to get", "Назад": "Back", "Открыть в вики": "Open in wiki", "Вики по Path of Exile 2": "Path of Exile 2 wiki",
  "Данные игры версии {0}. Монстры и дроп: poe2wiki.net, лицензия CC BY-NC-SA.": "Game data version {0}. Monsters and drops: poe2wiki.net, CC BY-NC-SA licence.",
  "Предметы, умения, камни, локации, монстры и дроп. Выберите раздел слева или начните вводить название в поиске: он ищет по всем разделам, на русском и английском.":
    "Items, skills, gems, areas, monsters and drops. Pick a section on the left or type a name in the search: it covers every section, in Russian and English.",
  "Открыть папку": "Open folder",
  "Язык": "Language",
  "{0} уровень": "level {0}",
  "Удалить": "Delete",
  "Удалить {0}": "Delete {0}",
  "Удалить билд?": "Delete build?",
  "«{0}» переместится в корзину Windows.": "“{0}” will be moved to the Windows Recycle Bin.",
  "Здесь появятся импортированные и созданные билды.": "Imported and created builds will appear here.",
  "Билд": "Build",
  "Загружаю…": "Loading…",
  "Вставьте ссылку или код билда.": "Paste a build link or code.",
  "Билд импортирован и сохранён как «{0}».": "Build imported and saved as “{0}”.",
  "Не распознано записей: {0}.": "Unrecognised entries: {0}.",
  "Новый билд": "New build",
  "Название": "Name",
  "Например, Ice Shot Deadeye": "For example, Ice Shot Deadeye",
  "Создать": "Create",
  // редактор
  "← Билды": "← Builds",
  "Название билда": "Build name",
  "Класс": "Class",
  "Вознесение": "Ascendancy",
  "Без вознесения": "No ascendancy",
  "Уровень": "Level",
  "Отменить": "Undo",
  "Скопировать код": "Copy code",
  "Дерево": "Tree",
  "Умения": "Skills",
  "Снаряжение": "Items",
  "Обзор и заметки": "Overview and notes",
  "Отмена": "Cancel",
  "Поиск": "Search",
  "Начните вводить название": "Start typing a name",
  "Ещё {0}: уточните поиск": "{0} more: refine your search",
  "Ничего не найдено": "Nothing found",
  "Не удалось сохранить билд: {0}": "Could not save the build: {0}",
  "Код скопирован. Его можно вставить в Path of Building 2 или на pobb.in.": "Code copied. You can paste it into Path of Building 2 or pobb.in.",
  // дерево
  "Вариант дерева": "Tree variant",
  "Версия дерева": "Tree version",
  "Чьи очки тратить": "Which points to spend",
  "Характеристика для новых узлов": "Attribute for new nodes",
  "Поиск: крит, здоровье, название": "Search: crit, life, name",
  "Поиск по дереву": "Search the tree",
  "Показать всё": "Fit",
  "Дерево {0}": "Tree {0}",
  "Версия {0}": "Version {0}",
  "Пассивки": "Passives",
  "Общие очки": "Shared points",
  "Набор 1": "Set 1",
  "Набор 2": "Set 2",
  "Сила": "Strength",
  "Ловкость": "Dexterity",
  "Интеллект": "Intelligence",
  "Найдено: {0}": "Found: {0}",
  "Не найдено": "Not found",
  "Дерево версии {0} показано по данным {1}.": "Tree version {0} is shown using {1} data.",
  "Узлов без связи с началом: {0}. Их могли дать помазание или самоцвет, либо путь изменился в новой версии.":
    "Nodes not connected to the start: {0}. They may come from an anoint or a jewel, or the path changed in the new version.",
  "Не найдено узлов: {0}. Они сохранены в билде, но не видны.": "Nodes not found: {0}. They are kept in the build but not shown.",
  "Сменить класс?": "Change class?",
  "Сменить вознесение?": "Change ascendancy?",
  "Сменить": "Change",
  "Будет сброшено узлов дерева: {0}. Действие можно отменить.": "Tree nodes to be reset: {0}. You can undo this.",
  "Перенести билд на версию {0}?": "Move the build to version {0}?",
  "В этой версии нет {0} узлов билда, они будут удалены. Связанные с ними узлы могут остаться без пути. Действие можно отменить.":
    "{0} of the build's nodes do not exist in this version and will be removed. Nodes linked to them may lose their path. You can undo this.",
  "Перенести": "Move",
  "Сначала возьмите: {0}": "Take first: {0}",
  "Требуется другой выбор в узле «{0}»": "Requires a different choice in “{0}”",
  "Помазание: {0}": "Anoint: {0}",
  "Клик снимет {0} узл. (−{0})": "Click removes {0} nodes (−{0})",
  "Клик снимет узел": "Click removes the node",
  "Клик возьмёт: +{0}": "Click takes: +{0}",
  "Правая кнопка: другой вариант": "Right-click: next option",
  "Пути к узлу нет": "No path to this node",
  "Открывается особым предметом, не очками": "Unlocked by a special item, not points",
  "Берётся помазанием, не очками": "Taken by anointing, not points",
  // умения
  "Набор": "Set",
  "Набор {0}": "Set {0}",
  "Включён": "Enabled",
  "Неизвестный камень": "Unknown gem",
  "Качество": "Quality",
  "Убрать камень": "Remove gem",
  "Поддержка": "Support",
  "Добавить камень": "Add gem",
  "Новое умение": "New skill",
  "Добавить умение": "Add skill",
  "Группа включена": "Group enabled",
  "Название группы": "Group name",
  "Умений пока нет. Добавьте основное умение, затем камни поддержки к нему.": "No skills yet. Add a main skill, then its support gems.",
  // снаряжение
  "Оружие": "Weapon", "Вторая рука": "Off hand", "Оружие, набор 2": "Weapon, set 2", "Вторая рука, набор 2": "Off hand, set 2",
  "Шлем": "Helmet", "Нагрудник": "Body armour", "Перчатки": "Gloves", "Сапоги": "Boots", "Амулет": "Amulet",
  "Кольцо 1": "Ring 1", "Кольцо 2": "Ring 2", "Пояс": "Belt", "Флакон здоровья": "Life flask", "Флакон маны": "Mana flask",
  "Оберег 1": "Charm 1", "Оберег 2": "Charm 2", "Оберег 3": "Charm 3",
  "Предыдущий этап": "Previous stage", "Следующий этап": "Next stage", "Набор оружия": "Weapon set", "Другие слоты": "Other slots",
  "Руны: {0}": "Runes: {0}", "Клик: изменить предмет": "Click to edit the item", "Клик: выбрать предмет": "Click to pick an item",
  "Торг": "Trade", "Найти на сайте торговли PoE 2": "Find on PoE2 Trade", "Требуется уровень {0}": "Requires level {0}",
  "Сайт торговли открывается только из программы.": "The trade site can only be opened from the program.",
  "Предмет без описания": "Item without a description",
  "Пусто": "Empty",
  "Описание предмета": "Item text",
  "Не найдена строка Rarity. Скопируйте предмет из английской версии игры или выберите основу.":
    "No Rarity line found. Copy the item from the English game client or pick a base.",
  "Выберите основу или уникальный предмет. Можно вставить предмет, скопированный в игре через Ctrl+C.":
    "Pick a base or a unique item. You can also paste an item copied in game with Ctrl+C.",
  "Основа предмета": "Item base",
  "ур. {0}": "lvl {0}",
  "Выбрать основу": "Pick a base",
  "Уникальный предмет": "Unique item",
  "Выбрать уникальный": "Pick a unique",
  "Свойства пишите по одному в строке на английском, как в игре: +90 to maximum Life.": "Write one property per line in English, as in the game: +90 to maximum Life.",
  "Снять предмет": "Remove item",
  "Предмет не распознан: нужна строка Rarity.": "Item not recognised: a Rarity line is required.",
  "Сохранить предмет": "Save item",
  "Самоцветы в дереве": "Jewels in the tree",
  "Возьмите гнездо для самоцвета на дереве, и оно появится здесь.": "Take a jewel socket on the tree and it will appear here.",
  // обзор
  "Здоровье": "Life", "Энергощит": "Energy shield", "Мана": "Mana", "Дух": "Spirit", "Броня": "Armour", "Уклонение": "Evasion",
  "Эффективный запас здоровья": "Effective hit pool", "Сопротивление огню": "Fire resistance", "Сопротивление холоду": "Cold resistance",
  "Сопротивление молнии": "Lightning resistance", "Сопротивление хаосу": "Chaos resistance", "Урон в секунду": "DPS", "Полный урон в секунду": "Full DPS",
  "Заметки": "Notes",
  "Порядок прокачки, ротация, что купить первым": "Levelling order, rotation, what to buy first",
  // расчёт
  "Урон": "Damage", "Урон за удар": "Average hit", "Ударов в секунду": "Hits per second", "Шанс крита": "Crit chance", "Множитель крита": "Crit multiplier", "Шанс попасть": "Hit chance", "Защита": "Defences",
  "Рунный щит": "Runic ward", "Шанс уклониться": "Evade chance", "Шанс блока": "Block chance", "Наибольший удар, который можно пережить": "Largest hit you can survive", "Физический": "Physical", "Огонь": "Fire", "Холод": "Cold", "Молния": "Lightning", "Хаос": "Chaos",
  "Ресурсы": "Resources", "Свободный дух": "Unreserved spirit", "Восстановление здоровья в секунду": "Life regeneration per second", "Восстановление маны в секунду": "Mana regeneration per second", "Скорость бега": "Movement speed", "Запас прочности": "Effective hit pool",
  "Считаю урон и защиту…": "Calculating damage and defences…", "Главное умение": "Main skill", "Урон не посчитан: в билде нет подходящего оружия или умения, которое бьёт само.": "No damage calculated: the build has no suitable weapon or no skill that deals damage by itself.",
  "Урон наносят приспешники.": "The damage is dealt by minions.", "Характеристики": "Attributes", "нужно {0}": "{0} required", "На что обратить внимание": "Points to check",
  "Не хватает характеристики для камней поддержки: {0}": "Attribute too low for support gems: {0}", "Не хватает характеристики «{0}»: {1}": "{0} too low for: {1}", "Зарезервировано больше, чем есть: {0}": "More reserved than available: {0}",
  "Не хватает здоровья на умение: {0}": "Not enough life for: {0}", "Не хватает маны на умение: {0}": "Not enough mana for: {0}", "Слишком много умений: {0}. В игре можно носить девять.": "Too many skills: {0}. The game allows nine.", "Взято больше узлов дерева, чем даёт игра.": "More passive points used than the game gives.",
  "Взято больше восьми узлов вознесения.": "More than eight ascendancy points used.", "Свободные очки набора оружия {1}: {0}": "Unused weapon set {1} points: {0}", "Лишние очки набора оружия {1}: {0}": "Too many weapon set {1} points: {0}",
  "У {0} узлов дерева не выбрано, что они дают: силу, ловкость или интеллект. Расчёт из‑за этого занижен.": "{0} tree nodes have no attribute chosen: Strength, Dexterity or Intelligence. This makes the numbers too low.",
  "Распределить по требованиям": "Assign by requirements", "Готово: {0}. Можно отменить.": "Done: {0}. You can undo this.",
  "Считает Path of Building 2 против сильного босса. Билды с сайтов часто без редких свойств вещей, тогда числа ниже настоящих.": "Calculated by Path of Building 2 against a pinnacle boss. Builds from websites often lack rare item mods, so the numbers may be lower than the real ones.",
  "Считаю, что изменится…": "Calculating the change…", "Что изменится": "What changes", "Показатели не изменятся.": "No change in stats.", "Расчёт доступен только в программе.": "Calculations are only available in the program.",
  // сравнение
  "Выдержит удар: {0}": "Survives a hit: {0}", "Сравнение": "Compare", "Сначала импортируйте или создайте билд.": "Import or create a build first.", "Поменять местами": "Swap", "Показатели": "Stats", "Разница": "Difference", "Вещи одинаковые.": "The items are the same.",
  "Нет": "None", "Разная поддержка": "Different supports", "Только слева": "Left only", "Только справа": "Right only", "Умения одинаковые.": "The skills are the same.", "Своих узлов: {0}": "Unique nodes: {0}",
  // покупки
  "Покупки": "Shopping", "Самоцвет в дереве": "Jewel in the tree", "Уже есть: {0}": "Already have: {0}", "неогранённый камень поддержки, ступень {0}": "uncut support gem, tier {0}", "особый камень поддержки": "special support gem",
  "неогранённый камень умения {0} уровня или выше, с {1} уровня персонажа": "uncut skill gem of level {0} or higher, from character level {1}", "умение от вещи или вознесения": "skill from an item or ascendancy",
  "падает с любых монстров": "drops from any monster", "редкая или обычная вещь: важны свойства": "rare or normal item: the mods matter", "Собрано {0} из {1}": "Collected {0} of {1}", "Только то, чего нет": "Only missing",
  "В билде пока нет вещей и камней.": "The build has no items or gems yet.", "Куда идти за уникальными": "Where to farm the uniques", "Вещи": "Items", "Камни умений": "Skill gems", "Камни поддержки": "Support gems", "Руны и усилители": "Runes and augments",
  // прокачка
  "Прокачка": "Levelling", "Выделено узлов: {0}": "Nodes marked: {0}", "Акт {0}": "Act {0}", "Эндгейм": "Endgame", "уровни {0}–{1}": "levels {0}–{1}", "вы здесь": "you are here", "Показать на дереве: {0}": "Show on tree: {0}", "Узлы дерева, по порядку": "Tree nodes, in order",
  "Мелкие узлы по пути: {0}": "Small nodes on the way: {0}", "Открываются умения": "Skills unlocked", "с {0} уровня": "from level {0}", "Уже можно надеть": "Items you can wear", "Локации": "Areas", "Мой уровень в игре": "My level in game", "Ближайшие цели:": "Next goals:",
  "План составлен программой: от начала дерева к ближайшим крупным узлам этого билда. Если у автора есть этапы для разных уровней, выберите нужный сверху.": "The plan is made by the program: from the tree start to the nearest notable nodes of this build. If the author has stages for different levels, pick one above.",
  "по два очка за каждое испытание": "two points per trial",
  // закладки и обновление
  "Закладки": "Bookmarks", "Закладка": "Bookmark", "Обновление": "Update", "Проверяю, есть ли новые данные игры…": "Checking for new game data…", "Обновление данных игры": "Game data update", "Закрыть": "Close", "Обновить": "Update",
  "В программе данные версии {0}, последняя версия {1}.": "The program has data version {0}, the latest is {1}.", "Обновлять нечего: предметы, умения и дерево свежие.": "Nothing to update: items, skills and the tree are current.",
  "Программа закроется, в отдельном окне скачает новые данные (до 100 МБ), пересоберёт себя и откроется снова. Билды не изменятся. Если что-то пойдёт не так, останется прежняя версия.": "The program will close, download new data in a separate window (up to 100 MB), rebuild itself and open again. Your builds will not change. If anything goes wrong, the current version stays.",
  "Эта копия обновляется установщиком. Новый появляется на странице программы, билды при установке сохраняются.": "This copy is updated with the installer. New versions appear on the program page, and your builds are kept.", "Открыть страницу программы": "Open program page", "Обновление доступно только в программе.": "Updates are only available in the program.",
  // импорт и ошибки
  "Автор: {0}": "Author: {0}",
  "Источник: {0}": "Source: {0}",
  "Этап": "Stage",
  "Файл слишком большой для билда.": "The file is too large for a build.",
  "Файл билда повреждён: не удалось его прочитать.": "The build file is damaged and could not be read.",
  "Это не файл планировщика Path of Exile 2.": "This is not a Path of Exile 2 build planner file.",
  "Код билда слишком большой.": "The build code is too large.",
  "Это не похоже на код билда. Нужна ссылка или длинный код из кнопки экспорта Path of Building 2.":
    "This does not look like a build code. Use a link or the long code from Path of Building 2 export.",
  "Код билда повреждён или скопирован не полностью.": "The build code is damaged or was not copied in full.",
  "Файл билда повреждён: не удалось разобрать XML.": "The build file is damaged: the XML could not be parsed.",
  "Это билд для первой Path of Exile. Программа работает с Path of Exile 2.": "This build is for the first Path of Exile. The program works with Path of Exile 2.",
  "Это не билд Path of Building 2.": "This is not a Path of Building 2 build.",
  "Билд с таким именем уже есть.": "A build with this name already exists.",
  "Папка доступна только в программе.": "The folder is only available in the program.",
  "Окно Mobalytics доступно только в программе.": "The Mobalytics window is only available in the program.",
  "Импорт по ссылке доступен только в программе.": "Import by link is only available in the program.",
};

const lang = {
  code: localStorage.getItem("lang") === "en" ? "en" : "ru",
  words: null,
  get ru() { return this.code === "ru"; },
  set(code) { this.code = code; localStorage.setItem("lang", code); },
  /** Название из игры: kind — gem, base, unique, node, class, tag, oil. */
  name(kind, en) { return this.ru && this.words && Object.hasOwn(this.words[kind], en) ? this.words[kind][en] : en; },
};

/** Строка интерфейса на выбранном языке; {0}, {1} заменяются значениями. */
function T(text, ...values) {
  const s = lang.ru ? text : EN[text] ?? text;
  return values.length ? s.replace(/\{(\d)\}/g, (_, i) => values[i]) : s;
}

// Число или разброс вместе со знаком. То же правило использует tools/build_ru.py.
const NUMBER = /(?:(?<![\w)])[+-])?(?:\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)/g;
const ITEM_LABELS = { "Limited to": "Не больше", Sockets: "Гнёзда", LevelReq: "Требуется уровень", Radius: "Радиус", Quality: "Качество" };
const ITEM_VALUES = { Small: "малый", Medium: "средний", Large: "большой", "Very Large": "очень большой", Variable: "переменный" };
const GRANTS = /^Grants Skill: (?:Level (\S+) )?(.+)$/;

function statRu(line) {
  const numbers = line.match(NUMBER) || [], key = line.replace(NUMBER, "#"), stats = lang.words.stats;
  return Object.hasOwn(stats, key) ? stats[key].replace(/\{(\d+)\}/g, (_, i) => numbers[i]) : null;
}

// Свойства, где внутри названо другое свойство: переводим обе части.
const NESTED = [[/^Bonded: (.+)$/, "Связанное: "], [/^Notable Passive Skills in Radius also grant (.+)$/, "Значимые пассивные умения в радиусе также даруют: "],
  [/^Small Passive Skills in Radius also grant (.+)$/, "Малые пассивные умения в радиусе также даруют: "]];

/** Одно свойство на выбранном языке. Чего нет в словаре, остаётся на английском. */
function trStat(line) {
  if (!lang.ru || !lang.words) return line;
  const grants = line.match(GRANTS);
  if (grants) return "Дарует умение: " + lang.name("gem", grants[2]) + (grants[1] ? `, уровень ${grants[1]}` : "");
  const node = line.match(/^Allocates (.+)$/);
  if (node && lang.name("node", node[1]) !== node[1]) return "Активирует " + lang.name("node", node[1]);
  const whole = statRu(line);
  if (whole) return whole;
  for (const [re, prefix] of NESTED) { const m = line.match(re); if (m && trStat(m[1]) !== m[1]) return prefix + trStat(m[1]); }
  return line.split("\n").map(l => statRu(l) ?? l).join("\n");
}

/** Список свойств. Длинное свойство Path of Building иногда разрывает на две-три строки. */
function trStats(lines) {
  if (!lang.ru || !lang.words) return lines;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let joined = null;
    for (let n = Math.min(4, lines.length - i); n > 1 && !joined; n--) {
      const part = lines.slice(i, i + n);
      joined = statRu(part.join("\n")) ?? statRu(part.join(" "));
      if (joined) i += n - 1;
    }
    out.push(joined ?? trStat(lines[i]));
  }
  return out;
}

function trProp(line) {
  const m = lang.ru && line.match(/^([^:]+): (.*)$/);
  return m && ITEM_LABELS[m[1]] ? `${ITEM_LABELS[m[1]]}: ${ITEM_VALUES[m[2]] || m[2]}` : line;
}
const trTags = tags => (tags || "").split(", ").map(t => lang.name("tag", t)).join(", ");

// ---------- иконки ----------

const SHEETS = { small: ["img/tree-small.webp", 64], large: ["img/tree-large.webp", 128], gems: ["img/gems.webp", 64], items: ["img/items.webp", 96] };
const SHEET_COLS = 32;
/** Номер иконки узла: до 1000 — мелкий лист, с 1000 — крупный. */
const nodeSheet = i => i >= 1000 ? ["large", i - 1000] : ["small", i];

function iconEl(sheet, i, size) {
  const el = document.createElement("span");
  el.className = "icon " + sheet;
  el.setAttribute("aria-hidden", "true");
  el.style.width = el.style.height = size + "px";
  if (!(i >= 0)) return el;
  el.style.backgroundImage = `url(${SHEETS[sheet][0]})`;
  el.style.backgroundSize = SHEET_COLS * size + "px auto";
  el.style.backgroundPosition = `${-(i % SHEET_COLS) * size}px ${-Math.floor(i / SHEET_COLS) * size}px`;
  return el;
}

// ---------- разметка страницы ----------

const pageText = [];
/** Запоминает русские надписи index.html, чтобы менять язык без перезагрузки. */
function collectPage() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode, text = n.data.trim();
    if (/[а-яё]/i.test(text) && !n.parentElement.closest(".lang")) pageText.push(() => { n.data = n.data.replace(n.data.trim(), () => T(text)); });
  }
  for (const el of document.querySelectorAll("[placeholder], [aria-label]")) for (const a of ["placeholder", "aria-label"]) {
    const text = el.getAttribute(a);
    if (text && /[а-яё]/i.test(text)) pageText.push(() => el.setAttribute(a, T(text)));
  }
}
function translatePage() {
  document.documentElement.lang = lang.code;
  pageText.forEach(fn => fn());
  document.querySelectorAll("select.lang").forEach(s => { s.value = lang.code; });
}

// ---------- общее ----------

/** Обёртка обработчиков: любая ошибка становится понятным сообщением. */
const guard = fn => async (...args) => {
  try { return await fn(...args); } catch (e) { console.error(e); toast(e.message, true); }
};
