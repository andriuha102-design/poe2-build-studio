using System;
using System.Drawing;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

/// <summary>
/// Обычное окно браузера с Mobalytics. Сайт не отдаёт билды программам напрямую, поэтому билд
/// выбирает человек, а программа принимает файл, который сайт сохраняет по своей кнопке Download Build File.
/// </summary>
sealed class SiteWindow : Form
{
    public const string Home = "https://mobalytics.gg/poe-2/builds";
    const int MaxBytes = 4 * 1024 * 1024;
    readonly WebView2 web = new WebView2();
    readonly Label hint = new Label();
    readonly Action<List<Dictionary<string, string>>> onBuild;

    public SiteWindow(Action<List<Dictionary<string, string>>> onBuildFile)
    {
        onBuild = onBuildFile;
        Text = Lang.T("Mobalytics: выбор билда", "Mobalytics: pick a build");
        BackColor = Color.FromArgb(27, 33, 35);
        ClientSize = new Size(1280, 860);
        StartPosition = FormStartPosition.CenterParent;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        hint.Dock = DockStyle.Top;
        hint.AutoSize = false;
        hint.Height = 40;
        hint.Padding = new Padding(14, 0, 14, 0);
        hint.TextAlign = ContentAlignment.MiddleLeft;
        hint.Font = new Font("Segoe UI", 10f);
        hint.ForeColor = Color.FromArgb(227, 231, 228);
        hint.Text = Lang.T("Откройте билд и нажмите на странице «Download Build File», затем ещё раз в открывшемся окошке. Билд сразу появится в программе.",
            "Open a build and press “Download Build File” on the page, then once more in the window that opens. The build will appear in the program.");
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Controls.Add(hint);
    }

    /// <summary>Адрес страницы Mobalytics или null, если ссылка ведёт в другое место.</summary>
    public static string Address(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return Home;
        url = url.Trim();
        if (url.IndexOf("://", StringComparison.Ordinal) < 0) url = "https://" + url;
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri)) return null;
        bool known = uri.Host.Equals("mobalytics.gg", StringComparison.OrdinalIgnoreCase) || uri.Host.Equals("www.mobalytics.gg", StringComparison.OrdinalIgnoreCase);
        return known && (uri.Scheme == "https" || uri.Scheme == "http") ? "https://mobalytics.gg" + uri.PathAndQuery : null;
    }

    public async void Open(CoreWebView2Environment environment, string address)
    {
        try
        {
            if (web.CoreWebView2 == null)
            {
                await web.EnsureCoreWebView2Async(environment);
                web.CoreWebView2.DownloadStarting += OnDownload;
            }
            web.CoreWebView2.Navigate(address);
        }
        catch (Exception e)
        {
            if (!IsDisposed) hint.Text = Lang.T("Не удалось открыть сайт: ", "Could not open the site: ") + e.Message;
        }
    }

    void OnDownload(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true;
        string name = Path.GetFileName(e.ResultFilePath), kind = Path.GetExtension(name).ToLowerInvariant();
        // Принимаем только билды самого сайта: один файл .build или архив со всеми этапами.
        string source = e.DownloadOperation.Uri;
        if (source.StartsWith("blob:", StringComparison.Ordinal)) source = source.Substring(5);
        Uri uri;
        bool own = Uri.TryCreate(source, UriKind.Absolute, out uri) && uri.Scheme == "https"
            && (uri.Host == "mobalytics.gg" || uri.Host.EndsWith(".mobalytics.gg", StringComparison.Ordinal));
        if (!own || (kind != ".build" && kind != ".zip"))
        {
            e.Cancel = true;
            hint.Text = string.Format(Lang.T("Файл «{0}» не похож на билд. Нужна кнопка «Download Build File» на странице билда.",
                "“{0}” does not look like a build. Use the “Download Build File” button on the build page."), name);
            return;
        }
        string path = Path.Combine(Path.GetTempPath(), "PoE2BuildStudio-" + Guid.NewGuid().ToString("N") + kind);
        e.ResultFilePath = path;
        CoreWebView2DownloadOperation download = e.DownloadOperation;
        download.StateChanged += delegate
        {
            if (download.State == CoreWebView2DownloadState.InProgress) return;
            // Завершаем обработчик браузера, прежде чем закрывать окно.
            BeginInvoke(new Action(delegate { Finish(path, name, download.State == CoreWebView2DownloadState.Completed); }));
        };
    }

    void Finish(string path, string name, bool completed)
    {
        try
        {
            if (!completed || new FileInfo(path).Length > MaxBytes) throw new IOException(Lang.T("файл не загрузился", "the file did not download"));
            onBuild(BuildFiles.Read(path, name));
            Close();
        }
        catch (Exception e)
        {
            hint.Text = Lang.T("Не удалось получить билд: ", "Could not get the build: ") + e.Message;
        }
        finally
        {
            try { File.Delete(path); } catch (IOException) { }
        }
    }
}

/// <summary>Читает файл .build или архив с несколькими такими файлами.</summary>
static class BuildFiles
{
    const int MaxFiles = 40, MaxChars = 4 * 1024 * 1024;

    public static List<Dictionary<string, string>> Read(string path, string name)
    {
        List<Dictionary<string, string>> files = new List<Dictionary<string, string>>();
        using (FileStream stream = File.OpenRead(path))
        {
            if (!path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) files.Add(ReadOne(stream, name));
            else using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Read))
                foreach (ZipArchiveEntry entry in zip.Entries)
                    if (entry.Name.EndsWith(".build", StringComparison.OrdinalIgnoreCase) && files.Count < MaxFiles)
                        using (Stream part = entry.Open()) files.Add(ReadOne(part, entry.Name));
        }
        if (files.Count == 0) throw new IOException(Lang.T("в архиве нет файлов .build", "the archive has no .build files"));
        return files;
    }

    static Dictionary<string, string> ReadOne(Stream stream, string name)
    {
        using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
        {
            char[] chunk = new char[16384];
            StringBuilder text = new StringBuilder();
            int read;
            while ((read = reader.Read(chunk, 0, chunk.Length)) > 0)
            {
                text.Append(chunk, 0, read);
                if (text.Length > MaxChars) throw new IOException(Lang.T("файл слишком большой для билда", "the file is too large for a build"));
            }
            return new Dictionary<string, string> { { "name", Path.GetFileNameWithoutExtension(name) }, { "text", text.ToString() } };
        }
    }
}