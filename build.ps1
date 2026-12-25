# Собирает программу в папку "PoE2 Build Studio". Нужен только компилятор C#, встроенный в Windows.
param($out)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not $out) { $out = 'PoE2 Build Studio' }
$wv = 'vendor\webview2\pkg'
New-Item -ItemType Directory -Force "$out\ui\data", "$out\ui\img" | Out-Null
Copy-Item "$wv\lib\net462\Microsoft.Web.WebView2.Core.dll", "$wv\lib\net462\Microsoft.Web.WebView2.WinForms.dll", "$wv\runtimes\win-x64\native\WebView2Loader.dll" $out
Copy-Item 'ui\index.html', 'ui\style.css', 'ui\i18n.js', 'ui\wiki.js', 'ui\model.js', 'ui\tree.js', 'ui\planner.js', 'ui\tools.js', 'ui\helper.js', 'ui\coach.js', 'ui\filter.js', 'ui\app.js' "$out\ui"
Copy-Item 'ui\data\*.json' "$out\ui\data"
Copy-Item 'ui\img\*' "$out\ui\img" -Recurse -Force
Copy-Item 'vendor\pob\LICENSE.md' "$out\LICENSE Path of Building.md"
Copy-Item 'LICENSE' "$out\LICENSE.txt"
Copy-Item 'THIRD-PARTY.md' $out
Copy-Item "$wv\LICENSE.txt" "$out\LICENSE WebView2.txt"
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
  "/out:$out\PoE2 Build Studio.exe" /win32manifest:src\app.manifest /win32icon:src\app.ico `
  "/r:$wv\lib\net462\Microsoft.Web.WebView2.Core.dll" "/r:$wv\lib\net462\Microsoft.Web.WebView2.WinForms.dll" `
  /r:System.Web.Extensions.dll /r:Microsoft.VisualBasic.dll /r:System.IO.Compression.dll src\Program.cs src\Calculator.cs src\Updater.cs src\BuildSites.cs src\BuildStore.cs src\SiteWindow.cs src\Overlay.cs src\Game.cs src\Gamepad.cs
if ($LASTEXITCODE) { throw 'Сборка не удалась.' }
# Расчёт урона: код Path of Building 2 и среда Lua.
robocopy vendor\pob "$out\pob" *.lua *.dll version.txt /S /XD Export /MT:16 /NFL /NDL /NJH /NJS | Out-Null
$global:LASTEXITCODE = 0
Copy-Item src\calc.lua "$out\pob"
Get-ChildItem -Recurse -File $out | Measure-Object Length -Sum | ForEach-Object { "Готово: $($_.Count) файлов, $([math]::Round($_.Sum / 1MB, 1)) МБ" }
