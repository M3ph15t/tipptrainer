# Baut tools\fenster\bin\Fenster.exe aus Fenster.cs.
# Braucht nur Windows: csc.exe aus .NET Framework 4 ist eingebaut. Die WebView2-Bibliotheken
# (Microsoft.Web.WebView2, BSD-Lizenz) werden beim ersten Lauf von nuget.org geholt.
$ErrorActionPreference = 'Stop'
$hier = $PSScriptRoot
$bin = Join-Path $hier 'bin'
$version = '1.0.4370.26'
New-Item -ItemType Directory -Force -Path $bin | Out-Null

$dlls = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll'
if (@($dlls | Where-Object { -not (Test-Path (Join-Path $bin $_)) }).Count -gt 0) {
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("webview2-" + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        $nupkg = Join-Path $tmp 'webview2.zip'
        Write-Host "Lade Microsoft.Web.WebView2 $version von nuget.org ..."
        Invoke-WebRequest -UseBasicParsing -OutFile $nupkg `
            "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
        Expand-Archive -Path $nupkg -DestinationPath (Join-Path $tmp 'paket')
        Copy-Item (Join-Path $tmp 'paket\lib\net462\Microsoft.Web.WebView2.Core.dll') $bin -Force
        Copy-Item (Join-Path $tmp 'paket\lib\net462\Microsoft.Web.WebView2.WinForms.dll') $bin -Force
        Copy-Item (Join-Path $tmp 'paket\runtimes\win-x64\native\WebView2Loader.dll') $bin -Force
    } finally { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "csc.exe nicht gefunden: $csc" }
$ico = Join-Path (Split-Path $hier) 'tipptrainer.ico'
& $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/win32icon:$ico" `
    "/out:$(Join-Path $bin 'Fenster.exe')" `
    "/reference:$(Join-Path $bin 'Microsoft.Web.WebView2.Core.dll')" `
    "/reference:$(Join-Path $bin 'Microsoft.Web.WebView2.WinForms.dll')" `
    /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
    (Join-Path $hier 'Fenster.cs')
if ($LASTEXITCODE -ne 0) { throw "csc.exe meldet Fehler ($LASTEXITCODE)" }
Write-Host "Fertig: $(Join-Path $bin 'Fenster.exe')"
