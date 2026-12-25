using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

/// <summary>
/// Обновление данных игры. Версия данных — это версия Path of Building 2, из которого они взяты.
/// Скачивает и пересобирает всё скрипт tools/update.py в папке проекта; без неё копия обновляется установщиком.
/// </summary>
static class Updater
{
    static string Project { get { return Path.GetDirectoryName(Path.GetDirectoryName(Calculator.Folder)); } }
    static string Script { get { return Path.Combine(Project, "tools", "update.py"); } }

    public static Dictionary<string, object> Check()
    {
        string file = Path.Combine(Calculator.Folder, "version.txt"), latest;
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://api.github.com/repos/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/latest");
        request.UserAgent = "PoE2BuildStudio/1.0";
        request.Timeout = 15000;
        try
        {
            using (WebResponse response = request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                latest = Regex.Match(reader.ReadToEnd(), "\"tag_name\":\\s*\"(v[\\d.]+)\"").Groups[1].Value;
        }
        catch (WebException)
        {
            throw new InvalidOperationException(Lang.T("Не удалось проверить обновления. Проверьте интернет и попробуйте позже.", "Could not check for updates. Check your connection and try later."));
        }
        if (latest.Length == 0) throw new InvalidOperationException(Lang.T("Сайт обновлений ответил непонятно. Попробуйте позже.", "The update site returned an unexpected answer. Try later."));
        return new Dictionary<string, object>
        {
            { "current", File.Exists(file) ? File.ReadAllText(file).Trim() : "?" }, { "latest", latest }, { "can", File.Exists(Script) && Python() != null },
        };
    }

    static string Python()
    {
        foreach (string dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
        {
            // Заглушка из WindowsApps открывает магазин вместо Python.
            if (dir.Trim().Length == 0 || dir.IndexOf("WindowsApps", StringComparison.OrdinalIgnoreCase) >= 0) continue;
            string path;
            try { path = Path.Combine(dir.Trim().Trim('"'), "python.exe"); } catch (ArgumentException) { continue; }
            if (File.Exists(path)) return path;
        }
        return null;
    }

    public static void Start()
    {
        string python = Python();
        if (python == null || !File.Exists(Script)) throw new InvalidOperationException(Lang.T("Эту копию нельзя обновить отсюда.", "This copy cannot be updated from here."));
        Process.Start(new ProcessStartInfo(python, "-I -X utf8 \"" + Script + "\" --open") { WorkingDirectory = Project, UseShellExecute = true });
    }
}
