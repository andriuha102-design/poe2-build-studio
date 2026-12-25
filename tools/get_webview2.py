"""Скачивает библиотеку Microsoft WebView2 с nuget.org в vendor/webview2/pkg.

Запуск из папки проекта: python -I -X utf8 tools/get_webview2.py
"""
import io
import os
import urllib.request
import zipfile

VERSION, OUT = "1.0.4443.33", "vendor/webview2/pkg"
NEED = ("lib/net462/Microsoft.Web.WebView2.Core.dll", "lib/net462/Microsoft.Web.WebView2.WinForms.dll", "runtimes/win-x64/native/WebView2Loader.dll", "LICENSE.txt")

request = urllib.request.Request(f"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{VERSION}/microsoft.web.webview2.{VERSION}.nupkg", headers={"User-Agent": "generic-client"})
with urllib.request.urlopen(request, timeout=120) as r:
    package = zipfile.ZipFile(io.BytesIO(r.read()))
for name in NEED:
    path = f"{OUT}/{name}"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(package.read(name))
print(f"WebView2 {VERSION}: готово")
