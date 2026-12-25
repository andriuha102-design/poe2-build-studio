using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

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

/// <summary>
/// Обновление самой программы: последний выпуск на GitHub. Установщик скачивается только из этого репозитория
/// и запускается, только если его контрольная сумма совпала с указанной в выпуске.
/// </summary>
static class ProgramUpdate
{
    const string Repo = "andriuha102-design/poe2-build-studio", File = "PoE2-Build-Studio-Setup.exe";
    static string Folder { get { return Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location); } }

    /// <summary>Копия поставлена установщиком: рядом лежит его список файлов.</summary>
    static bool Installed { get { return System.IO.File.Exists(Path.Combine(Folder, "files.txt")); } }

    static HttpWebRequest Request(string url)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
        request.UserAgent = "PoE2BuildStudio";
        request.Timeout = 20000;
        return request;
    }

    /// <summary>Описание последнего выпуска: версия, адрес установщика и его контрольная сумма.</summary>
    static Dictionary<string, string> Latest()
    {
        Dictionary<string, object> release;
        try
        {
            using (WebResponse response = Request("https://api.github.com/repos/" + Repo + "/releases/latest").GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                release = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
        }
        catch (WebException) { throw new InvalidOperationException(Lang.T("Не удалось проверить новую версию программы. Попробуйте позже.", "Could not check for a new version of the program. Try later.")); }
        Dictionary<string, string> found = new Dictionary<string, string> { { "version", Convert.ToString(release["tag_name"]).TrimStart('v') }, { "url", "" }, { "digest", "" } };
        foreach (object item in (System.Collections.ArrayList)release["assets"])
        {
            Dictionary<string, object> asset = (Dictionary<string, object>)item;
            object digest;
            if (Convert.ToString(asset["name"]) != File || !asset.TryGetValue("digest", out digest)) continue;
            found["url"] = Convert.ToString(asset["browser_download_url"]);
            found["digest"] = Convert.ToString(digest);
        }
        return found;
    }

    public static Dictionary<string, object> Check()
    {
        Dictionary<string, string> latest = Latest();
        Version now = Assembly.GetExecutingAssembly().GetName().Version, fresh;
        bool newer = Version.TryParse(latest["version"], out fresh) && fresh > new Version(now.Major, now.Minor, now.Build);
        return new Dictionary<string, object> { { "current", now.ToString(2) }, { "latest", latest["version"] }, { "newer", newer }, { "can", Installed && latest["digest"].StartsWith("sha256:", StringComparison.Ordinal) } };
    }

    public static string Download()
    {
        Dictionary<string, string> latest = Latest();
        if (!Installed || !latest["url"].StartsWith("https://github.com/" + Repo + "/releases/download/", StringComparison.Ordinal))
            throw new InvalidOperationException(Lang.T("Эту копию нельзя обновить отсюда.", "This copy cannot be updated from here."));
        string path = Path.Combine(Path.GetTempPath(), "PoE2-Build-Studio-" + Guid.NewGuid().ToString("N") + ".exe"), sum;
        try
        {
            using (WebResponse response = Request(latest["url"]).GetResponse())
            using (Stream from = response.GetResponseStream())
            using (FileStream to = System.IO.File.Create(path)) from.CopyTo(to);
        }
        catch (WebException) { System.IO.File.Delete(path); throw new InvalidOperationException(Lang.T("Не удалось скачать новую версию. Программа не изменилась.", "Could not download the new version. The program was not changed.")); }
        catch (IOException) { System.IO.File.Delete(path); throw new InvalidOperationException(Lang.T("Не удалось скачать новую версию. Программа не изменилась.", "Could not download the new version. The program was not changed.")); }
        using (SHA256 hash = SHA256.Create())
        using (FileStream file = System.IO.File.OpenRead(path)) sum = "sha256:" + BitConverter.ToString(hash.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
        if (sum == latest["digest"]) return path;
        System.IO.File.Delete(path);
        throw new InvalidOperationException(Lang.T("Скачанный файл повреждён, программа не изменилась. Попробуйте ещё раз.", "The downloaded file is damaged, the program was not changed. Try again."));
    }

    public static void Start(string setup)
    {
        Process.Start(new ProcessStartInfo(setup, "/silent /open \"/dir=" + Folder + "\"") { UseShellExecute = false });
    }
}
