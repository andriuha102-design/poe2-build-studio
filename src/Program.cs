using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("PoE2 Build Studio")]
[assembly: AssemblyProduct("PoE2 Build Studio")]
[assembly: AssemblyVersion("1.0.0.0")]

/// <summary>Язык сообщений программы, его выбирает интерфейс.</summary>
static class Lang
{
    public static volatile bool English;
    public static string T(string ru, string en) { return English ? en : ru; }
}

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--calc")
        {
            // Расчёт рекурсивный, стандартного стека ему может не хватить.
            Thread calc = new Thread(Calculator.Serve, 64 * 1024 * 1024);
            calc.Start();
            calc.Join();
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        // --data <папка> хранит билды в другом месте (переносная копия, проверка программы).
        string data = args.Length == 2 && args[0] == "--data"
            ? args[1]
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "PoE2 Build Studio");
        try
        {
            Application.Run(new MainForm(data));
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "PoE2 Build Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}

sealed class MainForm : Form
{
    const string Host = "studio.example";
    readonly WebView2 web = new WebView2();
    CoreWebView2Environment environment;
    SiteWindow site;
    readonly BuildStore store;
    readonly Calculator calculator = new Calculator();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };

    public MainForm(string data)
    {
        store = new BuildStore(data);
        Text = "PoE2 Build Studio";
        BackColor = Color.FromArgb(20, 23, 24);
        ClientSize = new Size(1360, 860);
        MinimumSize = new Size(960, 620);
        StartPosition = FormStartPosition.CenterScreen;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Load += async delegate { await Start(); };
        FormClosed += delegate { calculator.Dispose(); };
    }

    async Task Start()
    {
        try
        {
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PoE2BuildStudio");
            environment = await CoreWebView2Environment.CreateAsync(null, profile);
            await web.EnsureCoreWebView2Async(environment);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show("Для работы нужен Microsoft Edge WebView2 Runtime. Установите его с сайта Microsoft и запустите программу снова.",
                Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
            return;
        }
        CoreWebView2 core = web.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        string ui = Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), "ui");
        core.SetVirtualHostNameToFolderMapping(Host, ui, CoreWebView2HostResourceAccessKind.Deny);
        // Окно показывает только собственный интерфейс.
        core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
        {
            if (!IsOwnPage(e.Uri)) e.Cancel = true;
        };
        core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
        core.WebMessageReceived += OnMessage;
        core.Navigate("https://" + Host + "/index.html");
    }

    static bool IsOwnPage(string uri) { return uri.StartsWith("https://" + Host + "/", StringComparison.Ordinal); }

    async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsOwnPage(e.Source)) return;
        Dictionary<string, object> message = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
        Dictionary<string, object> reply = new Dictionary<string, object> { { "id", message["id"] } };
        try
        {
            reply["result"] = await Execute((string)message["op"], delegate(string key)
            {
                object value;
                return message.TryGetValue(key, out value) ? Convert.ToString(value) : "";
            });
        }
        catch (Exception error)
        {
            reply["error"] = error.Message;
        }
        if (!IsDisposed && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(reply));
    }

    void OpenSite(string url)
    {
        string address = SiteWindow.Address(url);
        if (address == null) throw new InvalidOperationException(Lang.T("Это не ссылка на Mobalytics.", "This is not a Mobalytics link."));
        if (site == null || site.IsDisposed)
        {
            site = new SiteWindow(delegate(List<Dictionary<string, string>> files)
            {
                web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new Dictionary<string, object> { { "files", files } }));
                Activate();
            });
            site.Show(this);
        }
        site.Activate();
        site.Open(environment, address);
    }

    async Task<object> Execute(string op, Func<string, string> arg)
    {
        switch (op)
        {
            case "fetch":
                string url = arg("url");
                return await Task.Run(() => BuildSites.Fetch(url));
            case "list": return store.List();
            case "load": return store.Load(arg("name"));
            case "exists": return store.Exists(arg("name"));
            case "save": store.Save(arg("name"), arg("xml")); return true;
            case "rename": store.Rename(arg("name"), arg("to")); return true;
            case "delete": store.Recycle(arg("name")); return true;
            case "folder": Process.Start("explorer.exe", "\"" + store.Folder + "\""); return true;
            case "lang": Lang.English = arg("value") == "en"; return true;
            case "trade":
                string name = arg("name"), type = arg("type");
                Process.Start(await Task.Run(() => TradeSite.Search(name, type)));
                return true;
            case "calc":
            case "skills": return await calculator.Ask(op, arg("xml"), arg("group"));
            case "version": return await Task.Run(() => Updater.Check());
            case "update":
                Updater.Start();
                BeginInvoke((Action)Close);
                return true;
            case "releases": Process.Start("https://github.com/andriuha102-design/poe2-build-studio/releases/latest"); return true;
            case "site": OpenSite(arg("url")); return true;
            default: throw new InvalidOperationException("Неизвестная команда: " + op);
        }
    }
}
