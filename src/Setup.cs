using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("PoE2 Build Studio: установка")]
[assembly: AssemblyProduct("PoE2 Build Studio")]
[assembly: AssemblyVersion("1.1.1.0")]

/// <summary>
/// Установщик и удаление в одном исходнике. Установщик несёт программу внутри себя (ресурс payload.zip),
/// без неё тот же файл работает как удаление. Права администратора не нужны: всё ставится в папку пользователя.
/// Ключи: /silent — без окна, /dir=папка, /noshortcuts — без ярлыков и записи в списке программ,
/// /open — обновление из самой программы: ошибку показать, в конце открыть программу.
/// </summary>
static class Setup
{
    public const string Name = "PoE2 Build Studio", Exe = Name + ".exe", Remover = "Удалить программу.exe", Manifest = "files.txt";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\PoE2BuildStudio";
    public static string Folder;
    static bool shortcuts = true;

    [STAThread]
    static int Main(string[] args)
    {
        bool silent = args.Contains("/silent"), open = args.Contains("/open"), install = Payload() != null;
        shortcuts = !args.Contains("/noshortcuts");
        string dir = args.Where(a => a.StartsWith("/dir=", StringComparison.Ordinal)).Select(a => a.Substring(5)).FirstOrDefault();
        string here = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        Folder = Path.GetFullPath(dir ?? (install ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", Name) : here));
        // Удаление не может стереть само себя, поэтому продолжает работу из временной папки.
        if (!install && dir == null)
        {
            string copy = Path.Combine(Path.GetTempPath(), "poe2-build-studio-remove.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, copy, true);
            Process.Start(new ProcessStartInfo(copy, "\"/dir=" + here + "\" " + string.Join(" ", args)) { UseShellExecute = false });
            return 0;
        }
        try
        {
            if (silent)
            {
                if (!install) { Remove(); return 0; }
                // При обновлении ярлык на рабочем столе не возвращаем, если человек его убрал.
                Install(!open || File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk")), delegate { });
                if (open) Process.Start(Path.Combine(Folder, Exe));
                return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (install) Application.Run(new SetupForm());
            else if (MessageBox.Show("Удалить PoE2 Build Studio? Ваши билды в папке «Документы» останутся.", Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
            {
                Remove();
                MessageBox.Show("Программа удалена. Билды остались в папке «Документы».", Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            return 0;
        }
        catch (Exception e)
        {
            if (silent && !open) Console.Error.WriteLine(e.Message); else MessageBox.Show(e.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static Stream Payload() { return Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"); }

    static void CheckClosed()
    {
        string exe = Path.Combine(Folder, Exe);
        if (!File.Exists(exe)) return;
        // Процесс расчёта закрывается чуть позже окна.
        for (int i = 0; ; i++)
        {
            try { using (File.Open(exe, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return; }
            catch (IOException) { if (i == 40) throw new InvalidOperationException("PoE2 Build Studio открыта. Закройте её и повторите."); }
            Thread.Sleep(300);
        }
    }

    public static void Install(bool desktop, Action<int> progress)
    {
        CheckClosed();
        // В чужую непустую папку не ставим: при удалении легко задеть её файлы.
        if (Directory.Exists(Folder) && Directory.EnumerateFileSystemEntries(Folder).Any() && !File.Exists(Path.Combine(Folder, Manifest)))
            throw new InvalidOperationException("Папка уже занята другими файлами: " + Folder);
        Directory.CreateDirectory(Folder);
        List<string> old = Installed(), files = new List<string> { Manifest };
        using (ZipArchive zip = new ZipArchive(Payload(), ZipArchiveMode.Read))
        {
            int done = 0;
            // Список пишем первым: по нему можно убрать и прерванную установку.
            files.AddRange(zip.Entries.Where(e => e.Name.Length > 0).Select(e => e.FullName.Replace('/', '\\')));
            File.WriteAllLines(Path.Combine(Folder, Manifest), files.Union(old));
            foreach (ZipArchiveEntry entry in zip.Entries)
            {
                if (entry.Name.Length == 0) continue;
                string path = Inside(entry.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                entry.ExtractToFile(path, true);
                progress(++done * 100 / zip.Entries.Count);
            }
        }
        // Файлы прежней версии, которых больше нет в новой.
        Delete(old.Except(files, StringComparer.OrdinalIgnoreCase));
        File.WriteAllLines(Path.Combine(Folder, Manifest), files);
        if (!shortcuts) return;
        Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk"));
        if (desktop) Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk"));
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(Key))
        {
            key.SetValue("DisplayName", Name);
            key.SetValue("DisplayIcon", Path.Combine(Folder, Exe));
            key.SetValue("DisplayVersion", Assembly.GetExecutingAssembly().GetName().Version.ToString(2));
            key.SetValue("InstallLocation", Folder);
            key.SetValue("UninstallString", "\"" + Path.Combine(Folder, Remover) + "\"");
            key.SetValue("NoModify", 1);
            key.SetValue("NoRepair", 1);
        }
    }

    static List<string> Installed()
    {
        string list = Path.Combine(Folder, Manifest);
        return File.Exists(list) ? File.ReadAllLines(list).Where(l => l.Length > 0).ToList() : new List<string>();
    }

    /// <summary>Полный путь файла программы; за пределы папки установки не выходит.</summary>
    static string Inside(string name)
    {
        string path = Path.GetFullPath(Path.Combine(Folder, name));
        if (!path.StartsWith(Folder.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Неверный путь: " + name);
        return path;
    }

    /// <summary>Удаляет только перечисленные файлы и опустевшие после них папки.</summary>
    static void Delete(IEnumerable<string> names)
    {
        HashSet<string> folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string name in names)
        {
            string path = Inside(name);
            if (File.Exists(path)) File.Delete(path);
            for (string dir = Path.GetDirectoryName(path); dir.Length > Folder.TrimEnd('\\').Length; dir = Path.GetDirectoryName(dir)) folders.Add(dir);
        }
        foreach (string dir in folders.OrderByDescending(f => f.Length))
            if (Directory.Exists(dir) && !Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir);
    }

    static void Remove()
    {
        CheckClosed();
        // Ждём, пока закроется исходный файл удаления.
        Thread.Sleep(700);
        Delete(Installed());
        if (Directory.Exists(Folder) && !Directory.EnumerateFileSystemEntries(Folder).Any()) Directory.Delete(Folder);
        if (!shortcuts) return;
        foreach (Environment.SpecialFolder place in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory })
        {
            string link = Path.Combine(Environment.GetFolderPath(place), Name + ".lnk");
            // Ярлык мог указывать на другую копию программы, такой не трогаем.
            if (File.Exists(link) && string.Equals(Target(link), Path.Combine(Folder, Exe), StringComparison.OrdinalIgnoreCase)) File.Delete(link);
        }
        Registry.CurrentUser.DeleteSubKeyTree(Key, false);
    }

    static object Link(string path)
    {
        object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
    }

    static string Target(string path)
    {
        object link = Link(path);
        return (string)link.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, link, null);
    }

    static void Shortcut(string path)
    {
        object link = Link(path);
        Type type = link.GetType();
        type.InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { Path.Combine(Folder, Exe) });
        type.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { Folder });
        type.InvokeMember("Description", BindingFlags.SetProperty, null, link, new object[] { "Билды и вики по Path of Exile 2" });
        type.InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
    }
}

sealed class SetupForm : Form
{
    readonly ProgressBar bar = new ProgressBar();
    readonly Label text = new Label(), place = new Label();
    readonly CheckBox desktop = new CheckBox();
    readonly Button go = new Button();
    bool done;

    public SetupForm()
    {
        Text = Setup.Name;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(500, 230);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 16, 12);
        ForeColor = Color.FromArgb(228, 214, 184);
        Font = new Font("Segoe UI", 10);
        text.SetBounds(24, 22, 452, 50);
        text.Text = "Установка PoE2 Build Studio: билды, расчёт урона и вики по Path of Exile 2.";
        place.SetBounds(24, 76, 452, 42);
        place.ForeColor = Color.FromArgb(160, 146, 118);
        place.Text = "Папка: " + Setup.Folder;
        desktop.SetBounds(24, 126, 452, 26);
        desktop.Text = "Ярлык на рабочем столе";
        desktop.Checked = true;
        bar.SetBounds(24, 128, 452, 20);
        bar.Visible = false;
        go.SetBounds(336, 174, 140, 36);
        go.Text = "Установить";
        go.FlatStyle = FlatStyle.Flat;
        go.BackColor = Color.FromArgb(92, 67, 28);
        go.Click += async delegate { await Go(); };
        AcceptButton = go;
        Controls.AddRange(new Control[] { text, place, desktop, bar, go });
        FormClosing += delegate(object s, FormClosingEventArgs e) { if (!go.Enabled) e.Cancel = true; };
    }

    async Task Go()
    {
        if (done)
        {
            Process.Start(Path.Combine(Setup.Folder, Setup.Exe));
            Close();
            return;
        }
        bool link = desktop.Checked;
        go.Enabled = desktop.Visible = false;
        bar.Visible = true;
        try
        {
            IProgress<int> progress = new Progress<int>(delegate(int value) { bar.Value = Math.Min(100, value); });
            await Task.Run(() => Setup.Install(link, progress.Report));
            done = true;
            text.Text = "Готово. Программа есть в меню «Пуск»" + (link ? " и на рабочем столе." : ".");
            go.Text = "Открыть";
        }
        catch (Exception e)
        {
            MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            bar.Visible = false;
            desktop.Visible = true;
        }
        go.Enabled = true;
    }
}
