using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

/// <summary>
/// Расчёт билда файлами Path of Building 2. Он идёт в отдельном процессе этой же программы (ключ --calc):
/// окно не зависает, а сбой или слишком долгий расчёт не закрывает программу.
/// </summary>
sealed class Calculator : IDisposable
{
    const int Timeout = 60000;
    readonly SemaphoreSlim queue = new SemaphoreSlim(1, 1);
    Process worker;

    public static string Folder { get { return Path.Combine(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location), "pob"); } }

    public async Task<string> Ask(string op, string xml, string group)
    {
        await queue.WaitAsync();
        try
        {
            if (worker == null || worker.HasExited) Launch();
            Task<string> work = Task.Run(() => Exchange(worker, op, xml, group));
            if (await Task.WhenAny(work, Task.Delay(Timeout)) != work)
            {
                Stop();
                throw new InvalidOperationException(Lang.T("Расчёт занял слишком много времени и остановлен.", "The calculation took too long and was stopped."));
            }
            string answer = await work;
            if (answer.StartsWith("!", StringComparison.Ordinal))
            {
                // После ошибки Path of Building ждёт ответа в своём окне и других билдов уже не считает.
                Stop();
                throw new InvalidOperationException(Lang.T("Path of Building не смог посчитать билд: ", "Path of Building could not calculate the build: ") + answer.Substring(1).Split(new[] { "\nv? ?", "\nPress Enter" }, StringSplitOptions.None)[0].Trim());
            }
            return answer;
        }
        catch (IOException)
        {
            Stop();
            throw new InvalidOperationException(Lang.T("Расчёт остановился из-за сбоя. Попробуйте ещё раз.", "The calculation crashed. Please try again."));
        }
        finally { queue.Release(); }
    }

    void Launch()
    {
        Stop();
        if (!File.Exists(Path.Combine(Folder, "calc.lua")))
            throw new InvalidOperationException(Lang.T("Не найдены файлы расчёта: папка pob рядом с программой.", "Calculation files are missing: the pob folder next to the program."));
        worker = Process.Start(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "--calc")
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true,
        });
    }

    static string Exchange(Process process, string op, string xml, string group)
    {
        BinaryWriter writer = new BinaryWriter(process.StandardInput.BaseStream);
        foreach (string part in new[] { op, xml, group }) Write(writer, part);
        writer.Flush();
        return Read(new BinaryReader(process.StandardOutput.BaseStream));
    }

    static void Write(BinaryWriter writer, string text)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(text);
        writer.Write(bytes.Length);
        writer.Write(bytes);
    }

    static string Read(BinaryReader reader)
    {
        int length = reader.ReadInt32();
        byte[] bytes = reader.ReadBytes(length);
        if (bytes.Length != length) throw new EndOfStreamException();
        return Encoding.UTF8.GetString(bytes);
    }

    void Stop()
    {
        if (worker == null) return;
        try { if (!worker.HasExited) worker.Kill(); }
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { }
        worker.Dispose();
        worker = null;
    }

    public void Dispose() { Stop(); }

    // ---------- сторона расчёта ----------

    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetDllDirectory(string path);
    const CallingConvention C = CallingConvention.Cdecl;
    [DllImport("lua51", CallingConvention = C)] static extern IntPtr luaL_newstate();
    [DllImport("lua51", CallingConvention = C)] static extern void luaL_openlibs(IntPtr l);
    [DllImport("lua51", CallingConvention = C)] static extern int luaL_loadbuffer(IntPtr l, byte[] code, IntPtr size, [MarshalAs(UnmanagedType.LPStr)] string name);
    [DllImport("lua51", CallingConvention = C)] static extern int lua_pcall(IntPtr l, int args, int results, int handler);
    [DllImport("lua51", CallingConvention = C)] static extern void lua_pushlstring(IntPtr l, byte[] text, IntPtr size);
    [DllImport("lua51", CallingConvention = C)] static extern IntPtr lua_tolstring(IntPtr l, int index, out IntPtr size);
    [DllImport("lua51", CallingConvention = C)] static extern void lua_getfield(IntPtr l, int index, [MarshalAs(UnmanagedType.LPStr)] string name);
    [DllImport("lua51", CallingConvention = C)] static extern void lua_settop(IntPtr l, int index);
    const int Globals = -10002;

    /// <summary>Цикл процесса расчёта: читает билды, пока программа не закроется.</summary>
    public static void Serve()
    {
        SetDllDirectory(Path.Combine(Folder, "runtime"));
        Directory.SetCurrentDirectory(Path.Combine(Folder, "src"));
        BinaryReader reader = new BinaryReader(Console.OpenStandardInput());
        BinaryWriter writer = new BinaryWriter(Console.OpenStandardOutput());
        IntPtr lua = luaL_newstate();
        luaL_openlibs(lua);
        byte[] code = File.ReadAllBytes(Path.Combine(Folder, "calc.lua"));
        string problem = luaL_loadbuffer(lua, code, (IntPtr)code.Length, "@calc.lua") != 0 || lua_pcall(lua, 0, 0, 0) != 0 ? "!" + Text(lua) : null;
        try
        {
            while (true)
            {
                string op = Read(reader), xml = Read(reader), group = Read(reader);
                if (problem == null)
                {
                    lua_settop(lua, 0);
                    lua_getfield(lua, Globals, "studio");
                    foreach (string part in new[] { op, xml, group })
                    {
                        byte[] bytes = Encoding.UTF8.GetBytes(part);
                        lua_pushlstring(lua, bytes, (IntPtr)bytes.Length);
                    }
                    bool failed = lua_pcall(lua, 3, 1, 0) != 0;
                    Write(writer, (failed ? "!" : "") + Text(lua));
                }
                else Write(writer, problem);
                writer.Flush();
            }
        }
        catch (IOException) { /* программа закрыта */ }
    }

    static string Text(IntPtr lua)
    {
        IntPtr size;
        IntPtr text = lua_tolstring(lua, -1, out size);
        if (text == IntPtr.Zero) return "";
        byte[] bytes = new byte[(int)size];
        Marshal.Copy(text, bytes, 0, bytes.Length);
        return Encoding.UTF8.GetString(bytes);
    }
}
