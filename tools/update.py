"""Обновляет данные игры после патча и пересобирает программу.

Запуск: python -I -X utf8 tools/update.py [--open]   (--open: открыть программу в конце; так его запускает сама программа)
Всё скачивается и собирается в отдельной папке _update. Готовое проверяется и только потом заменяет прежнее,
поэтому при любом сбое остаётся рабочая старая версия.
"""
import glob
import json
import os
import runpy
import shutil
import struct
import subprocess
import sys
import time
import traceback

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "_update")
APP, EXE = "PoE2 Build Studio", "PoE2 Build Studio.exe"
MARK = os.path.join(WORK, "update.mark")
SAMPLE = ('<?xml version="1.0" encoding="UTF-8"?><PathOfBuilding2><Build level="20" targetVersion="0_1" className="Warrior" ascendClassName="None" mainSocketGroup="1"/>'
          '<Skills activeSkillSet="1"><SkillSet id="1"/></Skills></PathOfBuilding2>')


def step(title, script, *args):
    print(f"\n{title}…", flush=True)
    sys.argv = [script, *args]
    try:
        runpy.run_path(os.path.join(WORK, "tools", script), run_name="__main__")
    except SystemExit as stop:
        if stop.code:
            raise RuntimeError(stop.code) from None


def copy(source, target, *more):
    code = subprocess.run(["robocopy", source, target, "/MT:16", "/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/R:2", "/W:1", *more], stdout=subprocess.DEVNULL).returncode
    if code >= 8:
        raise RuntimeError(f"не удалось скопировать {source}")


def locked(path):
    if not os.path.exists(path):
        return False
    try:
        with open(path, "r+b"):
            return False
    except OSError:
        return True


def sizes(folder):
    """Сколько всего в данных: резкое падение значит, что источник отдал не то."""
    def load(name):
        with open(os.path.join(folder, name), encoding="utf-8") as f:
            return json.load(f)
    versions = load("versions.json")
    return {"камней": len(load("gems.json")), "основ": len(load("bases.json")), "уникальных вещей": len(load("uniques.json")),
            "узлов дерева": len(load(f"tree-{versions[0]}.json")["nodes"]), "переводов свойств": len(load("ru.json")["stats"]), "статей вики": len(load("wiki-ru.json")["entries"])}


def calculates(exe):
    """Новая программа должна посчитать простой билд."""
    process = subprocess.Popen([exe, "--calc"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        body = b""
        for text in ("calc", SAMPLE, "0"):
            data = text.encode()
            body += struct.pack("<i", len(data)) + data
        answer, _ = process.communicate(body, timeout=90)
        size = struct.unpack("<i", answer[:4])[0]
        return json.loads(answer[4:4 + size])["stats"]["Life"] > 0
    except (ValueError, KeyError, struct.error, subprocess.TimeoutExpired):
        return False
    finally:
        if process.poll() is None:
            process.kill()


def update():
    # Папка _update принадлежит только этому скрипту: в ней лежит его метка.
    if os.path.exists(WORK):
        if not os.path.exists(MARK):
            raise RuntimeError("в папке проекта уже есть чужая папка _update, переименуйте её")
        shutil.rmtree(WORK)
    os.makedirs(WORK)
    open(MARK, "w").close()
    print("Готовлю копию…", flush=True)
    for name in ("vendor", "ui", "src", "tools"):
        copy(os.path.join(ROOT, name), os.path.join(WORK, name), "/E")
    shutil.copy(os.path.join(ROOT, "build.ps1"), WORK)
    os.chdir(WORK)

    step("Скачиваю Path of Building 2", "get_pob.py")
    step("Скачиваю таблицы игры", "get_repoe.py")
    old = "vendor/poe2wiki"
    had = os.path.exists(old)
    if had:
        os.rename(old, old + ".old")
    try:
        step("Скачиваю сведения о дропе", "get_wiki.py")
        shutil.rmtree(old + ".old", ignore_errors=True)
    except Exception as error:
        if not had:
            raise
        print("Сведения о дропе остались прежними:", error)
        shutil.rmtree(old, ignore_errors=True)
        os.rename(old + ".old", old)

    def rebuild():
        step("Собираю иконки", "build_icons.py", ".")
        step("Собираю предметы и дерево", "build_data.py", os.path.join("vendor", "pob2"), os.path.join("ui", "data"))
        step("Собираю перевод", "build_ru.py", ".")
        step("Собираю вики", "build_wiki.py", ".")
        step("Собираю ступени свойств", "build_tiers.py")

    rebuild()
    before = len(glob.glob("vendor/repoe/Art/**/*.webp", recursive=True))
    step("Докачиваю картинки", "get_art.py")
    if len(glob.glob("vendor/repoe/Art/**/*.webp", recursive=True)) > before:
        rebuild()

    print("\nСобираю программу…", flush=True)
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "build.ps1"], check=True)
    was, now = sizes(os.path.join(ROOT, "ui", "data")), sizes(os.path.join("ui", "data"))
    print("Было:", was, "\nСтало:", now)
    for key, count in was.items():
        if now[key] < count * 0.85:
            raise RuntimeError(f"в новых данных подозрительно мало {key}: {now[key]} вместо {count}")
    if not calculates(os.path.abspath(os.path.join(APP, EXE))):
        raise RuntimeError("новая версия не смогла посчитать билд")

    print("\nСтавлю новую версию…", flush=True)
    for _ in range(40):
        if not locked(os.path.join(ROOT, APP, EXE)):
            break
        time.sleep(1)
    else:
        raise RuntimeError("программа ещё открыта, закройте её и повторите")
    for name in ("vendor", os.path.join("ui", "data"), os.path.join("ui", "img")):
        copy(os.path.join(WORK, name), os.path.join(ROOT, name), "/MIR")
    copy(os.path.join(WORK, APP), os.path.join(ROOT, APP))
    for name in ("ui", "pob"):
        copy(os.path.join(WORK, APP, name), os.path.join(ROOT, APP, name), "/MIR")
    os.chdir(ROOT)
    shutil.rmtree(WORK, ignore_errors=True)
    if os.path.exists("setup.ps1"):
        print("Собираю установщик для друзей…", flush=True)
        subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "setup.ps1"])


def main():
    opening = "--open" in sys.argv
    try:
        update()
        print("\nГотово: данные обновлены.")
        failed = False
    except Exception as error:
        traceback.print_exc(file=open(os.path.join(ROOT, "update-error.txt"), "w", encoding="utf-8"))
        os.chdir(ROOT)
        print(f"\nОбновить не удалось: {error}.\nПрежняя версия программы осталась на месте. Подробности в update-error.txt.")
        failed = True
    exe = os.path.join(ROOT, APP, EXE)
    if opening and os.path.exists(exe):
        subprocess.Popen([exe])
        if failed:
            input("Нажмите Enter, чтобы закрыть это окно.")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
