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
[assembly: AssemblyVersion("1.1.1.0")]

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
    ItemWatcher watcher;
    Gamepad pad;
    readonly System.Windows.Forms.Timer answer = new System.Windows.Forms.Timer { Interval = 1200 };
    bool wear;
    OverlayForm overlay, stepCard;
    GameLog log;
    bool steps;
    readonly string gameFolder, logFile;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };

    public MainForm(string data)
    {
        store = new BuildStore(data);
        // Переносная копия с --data не трогает папку настоящей игры: берёт журнал и планировщик рядом с билдами.
        string own = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "PoE2 Build Studio");
        bool real = string.Equals(data, own, StringComparison.OrdinalIgnoreCase);
        gameFolder = real ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "My Games", "Path of Exile 2") : data;
        logFile = real ? null : Path.Combine(data, "Client.txt");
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
        // Нажали оба стика, а игра ничего не скопировала: об этом надо сказать.
        answer.Tick += delegate { answer.Stop(); wear = false; Post("nocopy", true); };
        FormClosed += delegate
        {
            calculator.Dispose();
            if (watcher != null) watcher.Dispose();
            if (pad != null) pad.Dispose();
            answer.Dispose();
            if (overlay != null) overlay.Dispose();
            if (log != null) log.Dispose();
            if (stepCard != null) stepCard.Dispose();
        };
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

    void Post(string key, object value)
    {
        if (!IsDisposed && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new Dictionary<string, object> { { key, value } }));
    }

    /// <summary>Помощник по дропу: пока он выключен, буфер обмена никто не слушает.</summary>
    void Watch(bool on, bool sticks)
    {
        if (pad != null) pad.Dispose();
        pad = null;
        // Левый стик оценивает вещь, оба вместе записывают её как надетую.
        if (on && sticks) pad = new Gamepad(delegate(int stick)
        {
            answer.Stop();
            wear = Gamepad.Copy() && stick == Gamepad.Both;
            if (watcher != null) watcher.Again();
            if (wear) answer.Start();
        });
        answer.Stop();
        wear = false;
        if (watcher == null)
        {
            if (!on) return;
            watcher = new ItemWatcher(delegate(string text)
            {
                answer.Stop();
                Post(wear ? "worn" : "drop", text);
                wear = false;
            });
        }
        watcher.On = on;
        if (!on && overlay != null) overlay.Hide();
    }

    void ShowCard(string card, bool brief)
    {
        if (overlay == null) overlay = new OverlayForm(store.Folder, false, delegate(string button) { Post("overlay", button); });
        overlay.Show(card, brief);
    }

    /// <summary>Журнал игры читается, пока включён помощник (ради уровня) или окно с шагом прокачки.</summary>
    void Step(bool on, bool level)
    {
        if (log != null) log.Dispose();
        log = null;
        steps = on;
        if (!on && stepCard != null) stepCard.Close(true);
        if (!on && !level) return;
        string file = logFile ?? Game.Log();
        // Помощник обойдётся и без журнала: уровень можно вписать самому.
        if (!on && (file == null || !File.Exists(file))) return;
        if (file == null || !File.Exists(file)) throw new InvalidOperationException(Lang.T("Не найден журнал игры Client.txt. Проверьте, что Path of Exile 2 установлена на этом компьютере.", "The game log Client.txt was not found. Check that Path of Exile 2 is installed on this computer."));
        log = new GameLog(file, delegate(Dictionary<string, object> news) { Post("game", news); });
        log.Start();
    }

    void ShowStep(string card)
    {
        if (!steps) return;
        if (stepCard == null) stepCard = new OverlayForm(store.Folder, true, delegate(string button) { Post("step", button); });
        stepCard.Show(card, false);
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
            case "skills":
            case "nodes":
            case "supports": return await calculator.Ask(op, arg("xml"), arg("group"));
            case "version": return await Task.Run(() => Updater.Check());
            case "update":
                Updater.Start();
                BeginInvoke((Action)Close);
                return true;
            case "helper": Watch(arg("on") != "", arg("pad") != ""); return true;
            case "overlay": ShowCard(arg("card"), arg("brief") != ""); return true;
            case "step": Step(arg("on") != "", arg("level") != ""); return true;
            case "step-card": ShowStep(arg("card")); return true;
            case "planner": return Game.Save(gameFolder, "BuildPlanner", arg("name"), ".build", arg("text"));
            case "filter": return Game.Save(gameFolder, "", arg("name"), ".filter", arg("text"));
            case "filter-names": return await Task.Run(() => TradeSite.Items());
            case "program": return await Task.Run(() => ProgramUpdate.Check());
            case "program-update":
                string setup = await Task.Run(() => ProgramUpdate.Download());
                ProgramUpdate.Start(setup);
                BeginInvoke((Action)Close);
                return true;
            case "releases": Process.Start("https://github.com/andriuha102-design/poe2-build-studio/releases/latest"); return true;
            case "site": OpenSite(arg("url")); return true;
            default: throw new InvalidOperationException("Неизвестная команда: " + op);
        }
    }
}
