using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Microsoft.VisualBasic.FileIO;

/// <summary>Билды хранятся обычными XML-файлами Path of Building 2, по одному на билд.</summary>
sealed class BuildStore
{
    readonly string dir;

    public BuildStore(string directory)
    {
        dir = Path.GetFullPath(directory);
        Directory.CreateDirectory(dir);
    }

    public string Folder { get { return dir; } }

    string PathOf(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 120 || name != name.Trim() || name.EndsWith(".")
            || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            throw new InvalidOperationException(Lang.T("Недопустимое имя билда.", "This build name is not allowed."));
        string path = Path.GetFullPath(Path.Combine(dir, name + ".xml"));
        if (!string.Equals(Path.GetDirectoryName(path), dir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException(Lang.T("Недопустимое имя билда.", "This build name is not allowed."));
        return path;
    }

    public List<Dictionary<string, object>> List()
    {
        return new DirectoryInfo(dir).GetFiles("*.xml")
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .Select(f => new Dictionary<string, object>
            {
                { "name", Path.GetFileNameWithoutExtension(f.Name) },
                { "time", f.LastWriteTime.ToString("yyyy-MM-ddTHH:mm:ss") },
                { "head", Head(f.FullName) },
            }).ToList();
    }

    /// <summary>Начало файла: по нему интерфейс показывает класс и уровень, не открывая билд целиком.</summary>
    static string Head(string path)
    {
        using (StreamReader reader = new StreamReader(path, Encoding.UTF8))
        {
            char[] buffer = new char[1500];
            return new string(buffer, 0, reader.ReadBlock(buffer, 0, buffer.Length));
        }
    }

    public string Load(string name) { return File.ReadAllText(PathOf(name), Encoding.UTF8); }

    public bool Exists(string name) { return File.Exists(PathOf(name)); }

    public void Save(string name, string xml)
    {
        // Сначала пишем рядом, потом подменяем: при сбое прежний файл останется целым.
        string path = PathOf(name), temp = path + ".tmp";
        File.WriteAllText(temp, xml, new UTF8Encoding(false));
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }

    public void Rename(string from, string to)
    {
        string target = PathOf(to);
        if (File.Exists(target) && !string.Equals(from, to, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException(Lang.T("Билд с таким именем уже есть.", "A build with this name already exists."));
        File.Move(PathOf(from), target);
    }

    public void Recycle(string name)
    {
        FileSystem.DeleteFile(PathOf(name), UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
    }
}
