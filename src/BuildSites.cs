using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

/// <summary>Официальный сайт торговли: программа только открывает поиск, покупает человек сам.</summary>
static class TradeSite
{
    static string league;

    /// <summary>Адрес поиска предмета в текущей лиге. Без сети берём Standard.</summary>
    public static string Search(string name, string type)
    {
        if (name.Length + type.Length == 0 || name.Length > 100 || type.Length > 100)
            throw new InvalidOperationException(Lang.T("Этот предмет нельзя найти на сайте торговли.", "This item cannot be searched on the trade site."));
        if (league == null) league = CurrentLeague();
        Dictionary<string, object> query = new Dictionary<string, object> { { "status", new Dictionary<string, object> { { "option", "securable" } } } };
        if (name.Length > 0) query["name"] = name;
        if (type.Length > 0) query["type"] = type;
        string json = new JavaScriptSerializer().Serialize(new Dictionary<string, object>
        {
            { "query", query }, { "sort", new Dictionary<string, object> { { "price", "asc" } } },
        });
        return "https://www.pathofexile.com/trade2/search/poe2/" + Uri.EscapeDataString(league ?? "Standard") + "?q=" + Uri.EscapeDataString(json);
    }

    static string CurrentLeague()
    {
        try
        {
            // Первой в списке идёт текущая лига.
            Match m = Regex.Match(Get("leagues"), "\\{\"id\":\"([^\"\\\\]{1,60})\",\"realm\":\"poe2\"");
            return m.Success ? m.Groups[1].Value : null;
        }
        catch (WebException) { return null; }
    }

    static string[] items;

    /// <summary>Все предметы нынешней версии игры. Имени, которого здесь нет, фильтр добычи не переживёт.</summary>
    public static string[] Items()
    {
        if (items != null) return items;
        string text = "";
        try { text = Get("items"); }
        catch (WebException) { }
        catch (IOException) { }
        string[] list = Regex.Matches(text, "\"type\":(\"(?:[^\"\\\\]|\\\\.)*\")").Cast<Match>().Select(m => new JavaScriptSerializer().Deserialize<string>(m.Groups[1].Value)).Where(n => !n.Contains("\"")).Distinct().ToArray();
        if (list.Length < 500) throw new InvalidOperationException(Lang.T("Не удалось получить список предметов с pathofexile.com. Проверьте интернет и повторите.", "Could not get the item list from pathofexile.com. Check your connection and try again."));
        return items = list;
    }

    static string Get(string what)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://www.pathofexile.com/api/trade2/data/" + what);
        request.UserAgent = "PoE2BuildStudio/1.0";
        request.Timeout = 8000;
        using (WebResponse response = request.GetResponse())
        using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) return reader.ReadToEnd();
    }
}

/// <summary>Сайты, с которых можно взять код билда по ссылке. Другие адреса программа не открывает.</summary>
static class BuildSites
{
    sealed class Site
    {
        public readonly string Name;
        public readonly Regex Link;
        public readonly string Raw;
        public Site(string name, string link, string raw)
        {
            Name = name;
            Link = new Regex("^https?://(?:www\\.)?" + link + "/?(?:[?#].*)?$", RegexOptions.IgnoreCase);
            Raw = raw;
        }
    }

    static readonly Site[] Sites =
    {
        new Site("Maxroll", @"maxroll\.gg/poe2/pob/([\w-]+)", "https://maxroll.gg/poe2/api/pob/{0}"),
        new Site("pobb.in", @"pobb\.in/(?:pob/)?((?:u/[\w-]+/)?[\w-]+)", "https://pobb.in/pob/{0}"),
        new Site("poe.ninja", @"(?:poe\.ninja/poe2/pob|poe2\.ninja/pob)/(?:raw/)?([\w-]+)", "https://poe.ninja/poe2/pob/raw/{0}"),
        new Site("pob.codes", @"pob\.codes/b/([\w-]+)", "https://api.pob.codes/{0}/raw"),
        new Site("poe2db", @"poe2db\.tw/(?:\w+/)?pob/([\w-]+)", "https://poe2db.tw/pob/{0}/raw"),
        new Site("Pastebin", @"pastebin\.com/(?:raw/)?(\w+)", "https://pastebin.com/raw/{0}"),
    };

    const int MaxBytes = 4 * 1024 * 1024;

    public static string[] Fetch(string url)
    {
        url = (url ?? "").Trim();
        if (!Regex.IsMatch(url, "^https?://", RegexOptions.IgnoreCase)) url = "https://" + url;
        // Rentry отдаёт текст страниц программам только по коду доступа, выданному сайтом.
        if (Regex.IsMatch(url, @"^https?://(?:www\.)?rentry\.(?:co|org)/", RegexOptions.IgnoreCase))
            throw new InvalidOperationException(Lang.T("Rentry больше не отдаёт код программам. Откройте страницу в браузере, скопируйте код билда и вставьте его сюда.", "Rentry no longer gives codes to programs. Open the page in a browser, copy the build code and paste it here."));
        foreach (Site site in Sites)
        {
            Match m = site.Link.Match(url);
            if (m.Success) return new[] { Download(site, string.Format(site.Raw, m.Groups[1].Value)).Trim(), site.Name };
        }
        if (Guide.IsMatch(url)) return FetchGuide(url);
        throw new InvalidOperationException(
            Lang.T("Эта ссылка не ведёт на код билда. Поддерживаются Maxroll (poe2/pob), pobb.in, poe.ninja, pob.codes, poe2db и Pastebin. Для других сайтов подойдёт код Path of Building 2 или файл .build.",
                "This link does not lead to a build code. Supported: Maxroll (poe2/pob), pobb.in, poe.ninja, pob.codes, poe2db and Pastebin. For other sites use a Path of Building 2 code or a .build file."));
    }

    static readonly Regex Guide = new Regex(@"^https?://(?:www\.)?maxroll\.gg/poe2/(?:build-guides|getting-started)/[\w-]+/?(?:[?#].*)?$", RegexOptions.IgnoreCase);

    /// <summary>Гайд Maxroll: берём код билда, если автор приложил его к странице.</summary>
    static string[] FetchGuide(string url)
    {
        Match m = Regex.Match(Download(Sites[0], Regex.Replace(url, "[?#].*$", "").Replace("http://", "https://")), @"/poe2/pob/([\w-]+)");
        if (!m.Success)
            throw new InvalidOperationException(Lang.T("В этом гайде Maxroll нет кода Path of Building. Планировщик Maxroll в другом формате, его импорт не поддерживается.",
                "This Maxroll guide has no Path of Building code. The Maxroll planner uses another format that cannot be imported."));
        return new[] { Download(Sites[0], string.Format(Sites[0].Raw, m.Groups[1].Value)).Trim(), Sites[0].Name };
    }

    static string Download(Site site, string address)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(address);
        request.UserAgent = "PoE2BuildStudio/1.0";
        request.Timeout = 20000;
        request.ReadWriteTimeout = 20000;
        request.MaximumAutomaticRedirections = 3;
        request.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
        try
        {
            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (Stream stream = response.GetResponseStream())
            using (MemoryStream buffer = new MemoryStream())
            {
                byte[] chunk = new byte[16384];
                int read;
                while ((read = stream.Read(chunk, 0, chunk.Length)) > 0)
                {
                    buffer.Write(chunk, 0, read);
                    if (buffer.Length > MaxBytes) throw new InvalidOperationException(Lang.T("Ответ сайта слишком большой для кода билда.", "The site returned too much data for a build code."));
                }
                return Encoding.UTF8.GetString(buffer.ToArray());
            }
        }
        catch (WebException e)
        {
            throw new InvalidOperationException(Explain(site.Name, e), e);
        }
    }

    static string Explain(string site, WebException e)
    {
        HttpWebResponse response = e.Response as HttpWebResponse;
        if (response == null)
            return string.Format(Lang.T("Не удалось связаться с {0}. Проверьте интернет и попробуйте ещё раз.", "Could not reach {0}. Check your connection and try again."), site);
        int code = (int)response.StatusCode;
        if (code == 404 || code == 410) return site + Lang.T(": билд по этой ссылке не найден.", ": no build found at this link.");
        if (code == 403 || code == 429)
            return string.Format(Lang.T("{0} отклонил автоматический запрос ({1}). Откройте ссылку в браузере, скопируйте код билда и вставьте его сюда.",
                "{0} refused the automatic request ({1}). Open the link in a browser, copy the build code and paste it here."), site, code);
        return string.Format(Lang.T("{0} ответил ошибкой {1}. Попробуйте позже или вставьте код билда вручную.", "{0} returned error {1}. Try later or paste the build code."), site, code);
    }
}
