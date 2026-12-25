using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

/// <summary>Что программа знает об игре: какое окно впереди, где журнал и папка планировщика.</summary>
static class Game
{
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr window, out int process);

    /// <summary>Игрок сейчас в игре: её окно впереди.</summary>
    public static bool Active
    {
        get
        {
            int id;
            GetWindowThreadProcessId(GetForegroundWindow(), out id);
            try { using (Process process = Process.GetProcessById(id)) return process.ProcessName.StartsWith("PathOfExile", StringComparison.OrdinalIgnoreCase); }
            catch (ArgumentException) { return false; }
            catch (InvalidOperationException) { return false; }
        }
    }

    /// <summary>Журнал игры Client.txt: ищем в библиотеках Steam и в папке отдельной версии.</summary>
    public static string Log()
    {
        List<string> roots = new List<string>();
        string steam = Convert.ToString(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", ""));
        if (steam.Length > 0)
        {
            roots.Add(Path.Combine(steam, @"steamapps\common"));
            string list = Path.Combine(steam, @"steamapps\libraryfolders.vdf");
            try
            {
                if (File.Exists(list))
                    foreach (Match m in Regex.Matches(File.ReadAllText(list), "\"path\"\\s+\"([^\"]+)\"")) roots.Add(Path.Combine(m.Groups[1].Value.Replace(@"\\", @"\"), @"steamapps\common"));
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        foreach (Environment.SpecialFolder folder in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles })
            roots.Add(Path.Combine(Environment.GetFolderPath(folder), "Grinding Gear Games"));
        return roots.Select(r => Path.Combine(r, @"Path of Exile 2\logs\Client.txt")).Where(File.Exists).OrderByDescending(f => File.GetLastWriteTimeUtc(f)).FirstOrDefault();
    }

    /// <summary>Кладёт билд в папку планировщика игры. Игра замечает новый файл сама.</summary>
    public static string SavePlan(string root, string name, string text)
    {
        if (!Directory.Exists(root)) throw new InvalidOperationException(Lang.T("Не найдена папка игры в «Документах». Запустите Path of Exile 2 один раз и повторите.", "The game's folder in Documents was not found. Start Path of Exile 2 once and try again."));
        string folder = Path.Combine(root, "BuildPlanner");
        Directory.CreateDirectory(folder);
        foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
        string path = Path.Combine(folder, name + " (Build Studio).build"), part = path + ".part";
        File.WriteAllText(part, text, new UTF8Encoding(false));
        if (File.Exists(path)) File.Replace(part, path, null); else File.Move(part, path);
        return path;
    }
}

/// <summary>Следит за журналом игры: уровень персонажа и текущая локация. Файл только читается.</summary>
sealed class GameLog : IDisposable
{
    const int Tail = 8 * 1024 * 1024;
    static readonly Regex Line = new Regex(@"\] : (?<hero>\S{1,40}) \((?<cls>[^()\r\n]{1,40})\) (?:достигает (?<lvl>\d+) уровня|is now level (?<lvl>\d+))|\[SCENE\] Set Source \[(?<area>[^\]\r\n]+)\]");

    readonly Timer timer = new Timer { Interval = 2000 };
    readonly Action<Dictionary<string, object>> changed;
    readonly string path;
    readonly Dictionary<string, object> heroes = new Dictionary<string, object>();
    string area = "", last = "";
    long position;

    public GameLog(string path, Action<Dictionary<string, object>> changed)
    {
        this.path = path;
        this.changed = changed;
        position = Math.Max(0, new FileInfo(path).Length - Tail);
        timer.Tick += delegate { Read(false); };
    }

    public void Start() { Read(true); timer.Start(); }

    void Read(bool always)
    {
        bool news = always;
        try
        {
            using (FileStream file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                // Игра могла начать журнал заново.
                if (file.Length < position) position = 0;
                if (file.Length > position)
                {
                    byte[] bytes = new byte[(int)Math.Min(Tail, file.Length - position)];
                    file.Position = position;
                    int read = file.Read(bytes, 0, bytes.Length);
                    // Последняя строка может быть ещё не дописана, её дочитаем в следующий раз.
                    int end = Array.LastIndexOf(bytes, (byte)'\n', Math.Max(0, read - 1)) + 1;
                    position += end;
                    foreach (Match m in Line.Matches(Encoding.UTF8.GetString(bytes, 0, end)))
                    {
                        if (m.Groups["lvl"].Success)
                        {
                            last = m.Groups["hero"].Value;
                            heroes[last] = int.Parse(m.Groups["lvl"].Value);
                            news = true;
                        }
                        else if (m.Groups["area"].Value != area && !m.Groups["area"].Value.StartsWith("(", StringComparison.Ordinal))
                        {
                            area = m.Groups["area"].Value;
                            news = true;
                        }
                    }
                }
            }
        }
        catch (IOException) { return; }
        catch (UnauthorizedAccessException) { return; }
        if (news) changed(new Dictionary<string, object> { { "heroes", heroes }, { "last", last }, { "area", area } });
    }

    public void Dispose() { timer.Dispose(); }
}
