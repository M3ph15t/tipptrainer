# Setzt das Programmsymbol einer exe (für tools\build-exe.mjs) – oder holt es mit -Holen aus einer exe heraus.
#   icon-setzen.ps1 -Exe dist\Tipptrainer.exe -Ico tools\tipptrainer.ico
#   icon-setzen.ps1 -Exe alt.exe -Ico tools\tipptrainer.ico -Holen
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Ico, [switch]$Holen)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Tipp -Name Res -MemberDefinition @'
[DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode)] public static extern IntPtr BeginUpdateResource(string f, bool del);
[DllImport("kernel32", SetLastError=true)] public static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
[DllImport("kernel32", SetLastError=true)] public static extern bool EndUpdateResource(IntPtr h, bool discard);
[DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode)] public static extern IntPtr LoadLibraryEx(string f, IntPtr r, uint flags);
[DllImport("kernel32", SetLastError=true)] public static extern IntPtr FindResource(IntPtr m, IntPtr name, IntPtr type);
[DllImport("kernel32", SetLastError=true)] public static extern IntPtr LoadResource(IntPtr m, IntPtr r);
[DllImport("kernel32", SetLastError=true)] public static extern IntPtr LockResource(IntPtr r);
[DllImport("kernel32", SetLastError=true)] public static extern uint SizeofResource(IntPtr m, IntPtr r);
[DllImport("kernel32", SetLastError=true)] public static extern bool FreeLibrary(IntPtr m);
'@
$RT_ICON = [IntPtr]3; $RT_GROUP = [IntPtr]14
$Exe = (Resolve-Path $Exe).Path

function Lies([IntPtr]$m, [IntPtr]$typ, [int]$id) {
  $r = [Tipp.Res]::FindResource($m, [IntPtr]$id, $typ)
  if ($r -eq [IntPtr]::Zero) { throw "Ressource $typ/$id fehlt" }
  $n = [Tipp.Res]::SizeofResource($m, $r)
  $b = New-Object byte[] $n
  [Runtime.InteropServices.Marshal]::Copy([Tipp.Res]::LockResource([Tipp.Res]::LoadResource($m, $r)), $b, 0, $n)
  ,$b
}

if ($Holen) {
  # Symbolgruppe 1 samt Einzelbildern lesen und als .ico schreiben
  $m = [Tipp.Res]::LoadLibraryEx($Exe, [IntPtr]::Zero, 2)
  if ($m -eq [IntPtr]::Zero) { throw 'exe lässt sich nicht öffnen' }
  try {
    $g = Lies $m $RT_GROUP 1
    $anz = [BitConverter]::ToUInt16($g, 4)
    $ms = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $ms
    $w.Write($g, 0, 6)
    $bilder = @(); $pos = 6 + 16 * $anz
    for ($i = 0; $i -lt $anz; $i++) {
      $o = 6 + 14 * $i
      $bild = Lies $m $RT_ICON ([BitConverter]::ToUInt16($g, $o + 12))
      $w.Write($g, $o, 12); $w.Write([uint32]$pos)
      $bilder += ,$bild; $pos += $bild.Length
    }
    foreach ($b in $bilder) { $w.Write($b) }
    [IO.File]::WriteAllBytes($Ico, $ms.ToArray())
    "geholt: $anz Bilder -> $Ico"
  } finally { [void][Tipp.Res]::FreeLibrary($m) }
  return
}

# .ico lesen und als Symbolgruppe 1 (Bilder 1…n) in die exe schreiben
$d = [IO.File]::ReadAllBytes((Resolve-Path $Ico).Path)
$anz = [BitConverter]::ToUInt16($d, 4)
$h = [Tipp.Res]::BeginUpdateResource($Exe, $false)
if ($h -eq [IntPtr]::Zero) { throw 'exe lässt sich nicht zum Ändern öffnen' }
$ms = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $ms
$w.Write($d, 0, 6)
for ($i = 0; $i -lt $anz; $i++) {
  $o = 6 + 16 * $i
  $gr = [BitConverter]::ToUInt32($d, $o + 8); $ab = [BitConverter]::ToUInt32($d, $o + 12)
  $bild = New-Object byte[] $gr; [Array]::Copy($d, $ab, $bild, 0, $gr)
  if (-not [Tipp.Res]::UpdateResource($h, $RT_ICON, [IntPtr]($i + 1), 1033, $bild, $gr)) { throw "Bild $($i + 1) nicht geschrieben" }
  $w.Write($d, $o, 12); $w.Write([uint16]($i + 1))
}
$g = $ms.ToArray()
if (-not [Tipp.Res]::UpdateResource($h, $RT_GROUP, [IntPtr]1, 1033, $g, $g.Length)) { throw 'Symbolgruppe nicht geschrieben' }
if (-not [Tipp.Res]::EndUpdateResource($h, $false)) { throw 'Änderung nicht gespeichert' }
"gesetzt: $anz Bilder -> $Exe"
