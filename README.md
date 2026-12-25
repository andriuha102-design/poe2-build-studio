<div align="center">

# PoE2 Build Studio

**Билды, расчёт урона и русская вики по Path of Exile 2 в одной программе для Windows**

[**Скачать установщик**](https://github.com/andriuha102-design/poe2-build-studio/releases/latest) · [Возможности](#возможности) · [Сборка](#сборка-из-исходников) · [English](#english)

![Снаряжение билда](docs/items.jpg)

</div>

## Возможности

| | |
|---|---|
| **Импорт билдов** | Ссылки Maxroll, pobb.in, poe.ninja, pob.codes, poe2db, Pastebin и Rentry, коды Path of Building 2, файлы `.build` с Mobalytics |
| **Редактор** | Дерево пассивных умений, камни, снаряжение, руны, самоцветы, этапы прокачки. Билд можно вернуть в Path of Building 2 одним кодом |
| **Расчёт урона и защиты** | Считает движок Path of Building 2. Показатели меняются сразу после правки, а влияние вещи видно ещё до сохранения |
| **Сравнение** | Два билда или два этапа рядом: показатели, вещи, камни, узлы |
| **Покупки** | Всё, что нужно билду, одним списком с отметками, поиском на сайте торговли и местами дропа |
| **План прокачки** | Порядок узлов, умения, вещи и локации по актам |
| **Вики** | Более 7800 статей: предметы, умения, руны, локации, монстры, дроп. Поиск на русском и английском, закладки |

Интерфейс на русском и английском. Билды хранятся на вашем компьютере, в папке «Документы».

## Как выглядит

| Дерево | Вики |
|---|---|
| ![Дерево пассивных умений](docs/tree.jpg) | ![Вики](docs/wiki.jpg) |
| **Сравнение** | **План прокачки** |
| ![Сравнение этапов](docs/compare.jpg) | ![План прокачки](docs/plan.jpg) |
| **Расчёт** | **Мои билды** |
| ![Расчёт урона и защиты](docs/stats.jpg) | ![Список билдов](docs/home.jpg) |

## Установка

1. Скачайте `PoE2-Build-Studio-Setup.exe` со [страницы выпусков](https://github.com/andriuha102-design/poe2-build-studio/releases/latest).
2. Запустите и нажмите «Установить». Права администратора не нужны.

Нужны Windows 10 или 11 (64 бита) и Microsoft Edge WebView2 Runtime; в Windows 11 он уже есть.

Файл не подписан, поэтому Windows может предупредить о неизвестном издателе. Чтобы продолжить, нажмите «Подробнее», затем «Выполнить в любом случае». Контрольная сумма файла указана на странице выпуска.

## Что учитывать

- Урон считается против сильного босса с настройками Path of Building 2 по умолчанию.
- В билдах с сайтов часто нет редких свойств вещей и выбора характеристик в дереве, тогда числа ниже настоящих.
- План прокачки составляет программа, а не автор билда.
- Имена части боссов и заданий остались английскими: в открытых данных нет их перевода.

## Сборка из исходников

Нужны Windows, Python 3.10 или новее и Microsoft Edge. Компилятор C# уже есть в Windows.

```powershell
python -I -X utf8 tools/get_webview2.py
python -I -X utf8 tools/get_pob.py v0.28.0
powershell -ExecutionPolicy Bypass -File build.ps1
powershell -ExecutionPolicy Bypass -File setup.ps1
```

Программа появится в папке `PoE2 Build Studio`, установщик рядом с ней.

После патча игры данные обновляет `python -I -X utf8 tools/update.py` или кнопка «Обновление» в собранной программе. Новое скачивается и проверяется в отдельной папке, поэтому при сбое остаётся прежняя версия.

| Папка | Что внутри |
|---|---|
| `src` | Окно, хранение билдов, импорт, расчёт, установщик (C#, Lua) |
| `ui` | Интерфейс (HTML, CSS, JavaScript без библиотек) и готовые данные игры |
| `tools` | Загрузка и подготовка данных (Python) |

## Источники и лицензии

Код программы распространяется по лицензии [MIT](LICENSE). Данные и картинки принадлежат их авторам и под неё не попадают:

- расчёт и данные билдов: [Path of Building 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), MIT;
- дроп и монстры: [poe2wiki.net](https://www.poe2wiki.net), CC BY-NC-SA;
- таблицы игры: [repoe-fork](https://repoe-fork.github.io);
- тексты и картинки Path of Exile 2: © Grinding Gear Games.

Подробнее: [THIRD-PARTY.md](THIRD-PARTY.md). Это бесплатный фанатский проект, он не связан с Grinding Gear Games и не одобрен ею.

## English

PoE2 Build Studio is a free Windows app for Path of Exile 2: import and edit builds, calculate damage and defences with the Path of Building 2 engine, compare builds, track what to buy, follow a levelling plan and browse an offline wiki. The interface is available in Russian and English (switch in the lower left corner).

[Download the installer](https://github.com/andriuha102-design/poe2-build-studio/releases/latest). The file is unsigned, so Windows may show an unknown publisher warning.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
