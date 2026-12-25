using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

/// <summary>
/// Геймпад в игре. На одно нажатие стика один раз отправляет игре её же сочетание Ctrl+C.
/// Работает, только пока помощник включён и впереди окно игры. Сама, без нажатия игрока, ничего не делает.
/// </summary>
sealed class Gamepad : IDisposable
{
    public const int Left = 1, Right = 2, Both = 3;
    const int Wait = 150, Rescan = 3000;

    [DllImport("xinput1_4")] static extern int XInputGetState(int slot, byte[] state);
    [DllImport("winmm")] static extern int joyGetNumDevs();
    [DllImport("winmm")] static extern int joyGetPosEx(int id, int[] info);
    [DllImport("winmm", CharSet = CharSet.Unicode)] static extern int joyGetDevCapsW(IntPtr id, byte[] caps, int size);
    [DllImport("user32")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] static extern short GetAsyncKeyState(int key);

    readonly Timer timer = new Timer { Interval = 20 };
    readonly Func<int> read;
    readonly Func<bool> ready;
    readonly Func<int> clock;
    readonly Action<int> pressed;
    int since, scanned, xbox = -1, sony = -1, down = Left | Right;
    bool looked, inside, done, both;

    /// <param name="pressed">Получает Left или Both. Правый стик сам по себе не нужен: в игре он означает «Сравнить».</param>
    public Gamepad(Action<int> pressed) : this(pressed, null, delegate { return Game.Active; }, delegate { return Environment.TickCount; })
    {
        timer.Tick += delegate { Step(); };
        timer.Start();
    }

    /// <summary>Для проверки без геймпада и игры.</summary>
    public Gamepad(Action<int> pressed, Func<int> read, Func<bool> ready, Func<int> clock)
    {
        this.pressed = pressed;
        this.read = read ?? Read;
        this.ready = ready;
        this.clock = clock;
    }

    public void Step()
    {
        int now = read(), was = down;
        down = now;
        if (now != 0 && was == 0)
        {
            // Нажатие, начатое вне игры, не считается.
            inside = ready();
            done = both = false;
            since = clock();
        }
        if (!inside) return;
        if (now == Both && !both)
        {
            both = done = true;
            if (ready()) pressed(Both);
        }
        // Левый стик чуть ждёт: вдруг сразу за ним нажмут правый.
        else if (!done && ((now == Left && clock() - since >= Wait) || (now == 0 && was == Left)))
        {
            done = true;
            if (ready()) pressed(Left);
        }
        if (now == 0) inside = false;
    }

    /// <summary>Нажатые стики. Пустые гнёзда опрашиваются редко: это медленно.</summary>
    int Read()
    {
        if (xbox < 0 && sony < 0)
        {
            if (looked && Environment.TickCount - scanned < Rescan) return 0;
            looked = true;
            scanned = Environment.TickCount;
            Find();
        }
        if (xbox >= 0)
        {
            byte[] state = new byte[16];
            if (XInputGetState(xbox, state) != 0) { xbox = -1; return 0; }
            int buttons = BitConverter.ToUInt16(state, 4);
            return ((buttons & 0x40) != 0 ? Left : 0) | ((buttons & 0x80) != 0 ? Right : 0);
        }
        if (sony >= 0)
        {
            int[] info = new int[13];
            info[0] = 52;
            info[1] = 0x80; // только кнопки
            if (joyGetPosEx(sony, info) != 0) { sony = -1; return 0; }
            return ((info[8] & 0x400) != 0 ? Left : 0) | ((info[8] & 0x800) != 0 ? Right : 0);
        }
        return 0;
    }

    void Find()
    {
        for (int i = 0; i < 4; i++) if (XInputGetState(i, new byte[16]) == 0) { xbox = i; return; }
        // DualShock и DualSense не видны через XInput, их отдаёт старый интерфейс джойстиков.
        for (int i = 0; i < joyGetNumDevs(); i++)
        {
            byte[] caps = new byte[728];
            int[] info = new int[13];
            info[0] = 52;
            info[1] = 0x80;
            if (joyGetDevCapsW((IntPtr)i, caps, caps.Length) == 0 && BitConverter.ToUInt16(caps, 0) == 0x054C && joyGetPosEx(i, info) == 0) { sony = i; return; }
        }
    }

    /// <summary>Когда вещь последний раз проверяли с геймпада.</summary>
    public static DateTime Used { get; private set; }

    /// <summary>Одно Ctrl+C. Если на клавиатуре что-то зажато, не вмешивается.</summary>
    public static bool Copy()
    {
        foreach (int key in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C, 0x43 }) if ((GetAsyncKeyState(key) & 0x8000) != 0) return false;
        if (!Game.Active) return false;
        Used = DateTime.UtcNow;
        keybd_event(0x11, 0x1D, 0, UIntPtr.Zero);
        keybd_event(0x43, 0x2E, 0, UIntPtr.Zero);
        keybd_event(0x43, 0x2E, 2, UIntPtr.Zero);
        keybd_event(0x11, 0x1D, 2, UIntPtr.Zero);
        return true;
    }

    public void Dispose() { timer.Dispose(); }
}