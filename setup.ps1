# Собирает установщик одним файлом из папки "PoE2 Build Studio" (сначала запустите build.ps1).
param($out, $app)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not $app) { $app = 'PoE2 Build Studio' }
if (-not $out) { $out = 'Установить PoE2 Build Studio.exe' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ('poe2-setup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $temp | Out-Null
try {
  $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  $common = '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/win32manifest:src\app.manifest', '/win32icon:src\app.ico',
    '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll'
  robocopy $app "$temp\app" /E /MT:16 /NFL /NDL /NJH /NJS | Out-Null
  & $csc $common "/out:$temp\app\Удалить программу.exe" src\Setup.cs
  if ($LASTEXITCODE) { throw 'Сборка не удалась.' }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory("$temp\app", "$temp\payload.zip", 'Optimal', $false, [Text.Encoding]::UTF8)
  & $csc $common "/resource:$temp\payload.zip,payload.zip" "/out:$out" src\Setup.cs
  if ($LASTEXITCODE) { throw 'Сборка не удалась.' }
  "Установщик готов: $([math]::Round((Get-Item -LiteralPath $out).Length / 1MB, 1)) МБ"
} finally { Remove-Item -Recurse -Force $temp }
