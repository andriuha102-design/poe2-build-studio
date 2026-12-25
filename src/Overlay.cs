using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

/// <summary>
/// Ждёт вещь, скопированную игроком в игре через Ctrl+C. Одно нажатие — одно чтение буфера обмена.
/// В память игры программа не смотрит. С геймпада то же сочетание отправляет Gamepad, тоже одно на нажатие.
/// </summary>
sealed class ItemWatcher : NativeWindow, IDisposable
{
    const int ClipboardUpdate = 0x031D;
    [DllImport("user32")] static extern bool AddClipboardFormatListener(IntPtr window);
    [DllImport("user32")] static extern bool RemoveClipboardFormatListener(IntPtr window);

    readonly Action<string> found;
    bool on;
    string last = "";
    DateTime seen;

    public ItemWatcher(Action<string> found)
    {
        this.found = found;
        CreateHandle(new CreateParams { Parent = (IntPtr)(-3) });
    }

    public bool On
    {
        set
        {
            if (value == on) return;
            on = value;
            if (on) AddClipboardFormatListener(Handle); else RemoveClipboardFormatListener(Handle);
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == ClipboardUpdate && on && Game.Active) Take();
        base.WndProc(ref m);
    }

    /// <summary>Новое нажатие: ту же вещь надо принять ещё раз.</summary>
    public void Again() { last = ""; }

    void Take()
    {
        string text;
        try { text = Clipboard.ContainsText() ? Clipboard.GetText() : ""; }
        catch (ExternalException) { return; /* буфер занят другой программой */ }
        if (text.Length == 0 || text.Length > 20000) return;
        // Игра сообщает об одном копировании несколько раз подряд.
        if (text == last && (DateTime.UtcNow - seen).TotalMilliseconds < 400) return;
        last = text;
        seen = DateTime.UtcNow;
        found(text);
    }

    public void Dispose() { On = false; DestroyHandle(); }
}

/// <summary>Карточка поверх игры. Обычная исчезает сама, постоянная (stays) видна, пока впереди окно игры. Не забирает у игры клавиатуру, перетаскивается мышью и помнит место.</summary>
sealed class OverlayForm : Form
{
    sealed class Card
    {
        public string verdict { get; set; }
        public string tone { get; set; }
        public string title { get; set; }
        public string rarity { get; set; }
        public string reason { get; set; }
        public List<List<string>> lines { get; set; }
        public List<List<string>> buttons { get; set; }
    }

    static readonly Dictionary<string, Color> Tones = new Dictionary<string, Color>
    {
        { "good", Color.FromArgb(134, 207, 125) }, { "bad", Color.FromArgb(236, 117, 99) }, { "warn", Color.FromArgb(232, 178, 90) }, { "gold", Color.FromArgb(226, 190, 112) },
        { "blue", Color.FromArgb(142, 170, 240) }, { "grey", Color.FromArgb(176, 166, 146) }, { "muted", Color.FromArgb(156, 143, 119) }, { "", Color.FromArgb(216, 205, 184) },
        { "NORMAL", Color.FromArgb(210, 210, 210) }, { "MAGIC", Color.FromArgb(154, 154, 255) }, { "RARE", Color.FromArgb(236, 223, 107) }, { "UNIQUE", Color.FromArgb(221, 138, 77) },
    };
    static readonly Color Back = Color.FromArgb(17, 14, 11), Line = Color.FromArgb(109, 85, 48), Hover = Color.FromArgb(58, 44, 24);
    const TextFormatFlags Wrap = TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix;

    readonly Action<string> clicked;
    readonly string memory;
    readonly Timer hide = new Timer();
    readonly bool stays;
    readonly float scale;
    readonly Font big, normal, small;
    readonly List<KeyValuePair<Rectangle, string>> areas = new List<KeyValuePair<Rectangle, string>>();
    Card card;
    string over = "";
    Point? grip;
    bool placed;

    [DllImport("user32")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);

    public OverlayForm(string folder, bool stays, Action<string> clicked)
    {
        this.clicked = clicked;
        this.stays = stays;
        memory = Path.Combine(folder, stays ? "overlay-step.txt" : "overlay.txt");
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Back;
        Opacity = 0.96;
        DoubleBuffered = true;
        using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
        big = new Font("Palatino Linotype", 17f, FontStyle.Bold);
        normal = new Font("Palatino Linotype", 11f);
        small = new Font("Palatino Linotype", 10f);
        hide.Tick += delegate
        {
            if (stays)
            {
                if (Astray) { Location = Place(Size); Keep(); }
                if (Game.Active != Visible) { if (Visible) Hide(); else Raise(); }
                return;
            }
            // Пока курсор на карточке, она не исчезает.
            if (Bounds.Contains(Cursor.Position)) return;
            hide.Stop();
            Hide();
        };
    }

    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams p = base.CreateParams;
            p.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; // не активируется, не видно в Alt+Tab, поверх окон
            return p;
        }
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x0021) { m.Result = (IntPtr)3; return; } // щелчок не забирает фокус у игры
        base.WndProc(ref m);
    }

    int S(double v) { return (int)Math.Round(v * scale); }

    public void Show(string json, bool brief)
    {
        card = new JavaScriptSerializer().Deserialize<Card>(json);
        over = "";
        int height;
        using (Graphics g = CreateGraphics()) height = Draw(g, false);
        Size size = new Size(S(340), height);
        if (!placed || (!Visible && !stays) || Astray) Location = Place(size);
        placed = true;
        Size = size;
        Keep();
        hide.Stop();
        if (!stays || Game.Active) Raise();
        Invalidate();
        hide.Interval = stays ? 700 : brief ? 1500 : 12000;
        hide.Start();
    }

    void Raise()
    {
        if (!Visible) Show();
        SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
    }

    public void Close(bool quiet) { hide.Stop(); Hide(); }

    /// <summary>Место: где карточку оставили в прошлый раз, иначе у края. Всегда на экране с игрой, даже если курсор на другом.</summary>
    Point Place(Size size)
    {
        Screen game = Game.Screen ?? Screen.FromPoint(Cursor.Position);
        Point? saved = null;
        try
        {
            string[] text = File.Exists(memory) ? File.ReadAllText(memory).Split(' ') : new string[0];
            int x, y;
            if (text.Length == 2 && int.TryParse(text[0], out x) && int.TryParse(text[1], out y)) saved = new Point(x, y);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        if (saved != null)
            foreach (Screen screen in Screen.AllScreens)
                if (screen.Bounds.Contains(saved.Value.X + 20, saved.Value.Y + 20)) return Carry(saved.Value, size, screen.Bounds, game.Bounds);
        // С геймпада курсор стоит где попало, а инвентарь справа: карточка идёт налево.
        bool pad = (DateTime.UtcNow - Gamepad.Used).TotalSeconds < 5, left = pad || !game.Bounds.Contains(Cursor.Position) || Cursor.Position.X > game.Bounds.Left + game.Bounds.Width / 2;
        return stays ? new Point(game.Bounds.Left + S(24), game.Bounds.Top + game.Bounds.Height / 5)
            : new Point(left ? game.Bounds.Left + S(24) : game.Bounds.Right - size.Width - S(24), game.Bounds.Top + (game.Bounds.Height - size.Height) / 3);
    }

    /// <summary>То же место на другом экране: доли свободного поля сохраняются.</summary>
    public static Point Carry(Point at, Size size, Rectangle from, Rectangle to)
    {
        if (from == to) return at;
        Func<int, int, int, int, int, int> scale = delegate(int v, int start, int room, int newStart, int newRoom)
        {
            return newStart + (int)Math.Round(Math.Max(0, Math.Min(1, (v - start) / (double)Math.Max(1, room))) * Math.Max(0, newRoom));
        };
        return new Point(scale(at.X, from.Left, from.Width - size.Width, to.Left, to.Width - size.Width), scale(at.Y, from.Top, from.Height - size.Height, to.Top, to.Height - size.Height));
    }

    /// <summary>Карточка не на том экране, где игра: игру перенесли на другой монитор.</summary>
    bool Astray { get { Screen game = Game.Active ? Game.Screen : null; return game != null && grip == null && !game.Bounds.IntersectsWith(Bounds); } }

    /// <summary>Длинная карточка не уходит за нижний край.</summary>
    void Keep()
    {
        Rectangle area = Screen.FromPoint(Location).Bounds;
        Location = new Point(Math.Max(area.Left, Math.Min(Left, area.Right - Width)), Math.Max(area.Top, Math.Min(Top, area.Bottom - Height)));
    }

    static Color Tone(string name) { Color c; return Tones.TryGetValue(name ?? "", out c) ? c : Tones[""]; }

    /// <summary>Считает высоту карточки и, если нужно, рисует её.</summary>
    int Draw(Graphics g, bool paint)
    {
        int pad = S(14), width = S(340) - pad * 2, y = S(12);
        Func<string, Font, Color, int, int> put = delegate(string text, Font font, Color color, int gap)
        {
            if (string.IsNullOrEmpty(text)) return y;
            Size size = TextRenderer.MeasureText(g, text, font, new Size(width, 0), Wrap);
            if (paint) TextRenderer.DrawText(g, text, font, new Rectangle(pad, y, width, size.Height), color, Wrap);
            return y + size.Height + S(gap);
        };
        y = put(card.verdict, big, Tone(card.tone), 0);
        y = put(card.title, normal, Tone(card.rarity), 4);
        y = put(card.reason, small, Tone(""), 4);
        foreach (List<string> line in card.lines) y = put(line[0], small, Tone(line[1]), stays ? 2 : 0);
        areas.Clear();
        List<List<string>> buttons = new List<List<string>>(card.buttons);
        buttons.Add(new List<string> { "close", Lang.T("Закрыть", "Close") });
        y += S(8);
        int x = pad;
        foreach (List<string> button in buttons)
        {
            Size size = TextRenderer.MeasureText(g, button[1], small);
            Rectangle box = new Rectangle(x, y, size.Width + S(14), size.Height + S(8));
            areas.Add(new KeyValuePair<Rectangle, string>(box, button[0]));
            if (paint)
            {
                using (SolidBrush fill = new SolidBrush(over == button[0] ? Hover : Color.FromArgb(33, 26, 18))) g.FillRectangle(fill, box);
                using (Pen pen = new Pen(Line)) g.DrawRectangle(pen, box);
                TextRenderer.DrawText(g, button[1], small, box, Tone(""), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
            }
            x = box.Right + S(8);
        }
        return areas[0].Key.Bottom + S(12);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (card == null) return;
        e.Graphics.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (Pen pen = new Pen(Line)) e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        using (SolidBrush edge = new SolidBrush(Tone(card.tone))) e.Graphics.FillRectangle(edge, 0, 0, S(4), Height);
        Draw(e.Graphics, true);
    }

    string Hit(Point at)
    {
        foreach (KeyValuePair<Rectangle, string> area in areas) if (area.Key.Contains(at)) return area.Value;
        return "";
    }
    protected override void OnMouseDown(MouseEventArgs e) { if (Hit(e.Location) == "") grip = e.Location; }
    protected override void OnMouseMove(MouseEventArgs e)
    {
        if (grip != null) { Location = new Point(Left + e.X - grip.Value.X, Top + e.Y - grip.Value.Y); return; }
        string hit = Hit(e.Location);
        if (hit == over) return;
        over = hit;
        Cursor = hit == "" ? Cursors.SizeAll : Cursors.Hand;
        Invalidate();
    }
    protected override void OnMouseLeave(EventArgs e) { over = ""; Invalidate(); }
    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (grip != null)
        {
            grip = null;
            Keep();
            try { File.WriteAllText(memory, Left + " " + Top); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return;
        }
        string hit = Hit(e.Location);
        if (hit == "close") Close(true);
        if (hit != "" && (hit != "close" || stays)) clicked(hit);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { hide.Dispose(); big.Dispose(); normal.Dispose(); small.Dispose(); }
        base.Dispose(disposing);
    }
}
