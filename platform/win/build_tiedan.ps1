# Build dist\Tiedan-Setup-<version>.exe (fork installer with the Tiedan source bundled) on Windows.
# Requires Inno Setup 6.3+ (tested with Inno Setup 7): scoop install extras/inno-setup  (or winget install JRSoftware.InnoSetup)
#   powershell -ExecutionPolicy Bypass -File platform\win\build_tiedan.ps1
# Env overrides: PBS_TAG (python-build-standalone release tag), PY_VER (CPython version).
$ErrorActionPreference = "Stop"
$Root = Resolve-Path "$PSScriptRoot\..\.."
$Ver = (Get-Content "$Root\VERSION").Trim()
$PbsTag = if ($env:PBS_TAG) { $env:PBS_TAG } else { "20241016" }
$PyVer = if ($env:PY_VER) { $env:PY_VER } else { "3.12.7" }
$Out = "$Root\dist"; $Src = "$Out\win"
if (Test-Path $Src) { Remove-Item -Recurse -Force $Src }
New-Item -ItemType Directory -Force "$Src", "$Out\cache" | Out-Null

foreach ($d in "jarvis", "hud", "app", "models-bundle") {
  robocopy "$Root\$d" "$Src\$d" /E /XD __pycache__ /XF *.pyc /NFL /NDL /NJH /NJS | Out-Null
}
Copy-Item "$Root\requirements.txt", "$Root\VERSION", "$Root\LICENSE", "$Root\NOTICE.md", "$Root\README.md", "$Root\MODIFICATIONS.md", "$Root\INSTALL.md" "$Src\"

$Pbs = "cpython-$PyVer+$PbsTag-x86_64-pc-windows-msvc-install_only.tar.gz"
if (-not (Test-Path "$Out\cache\$Pbs")) {
  Invoke-WebRequest "https://github.com/astral-sh/python-build-standalone/releases/download/$PbsTag/$Pbs" -OutFile "$Out\cache\$Pbs"
}
# Windows' own tar: a Git-for-Windows tar earlier on PATH reads "D:\..." as a remote host
& "$env:SystemRoot\System32\tar.exe" -xzf "$Out\cache\$Pbs" -C "$Src"          # -> dist\win\python
if (-not (Test-Path "$Src\python\pythonw.exe")) { throw "Python runtime missing after unpacking $Pbs" }

$Zh = "$PSScriptRoot\ChineseSimplified.isl"
if (-not (Test-Path $Zh)) {
  foreach ($u in "https://raw.githubusercontent.com/kira-96/Inno-Setup-Chinese-Simplified-Translation/main/ChineseSimplified.isl",
                 "https://jrsoftware.org/files/istrans/Chinese-Simplified/ChineseSimplified.isl") {
    try { Invoke-WebRequest $u -OutFile $Zh; break } catch { }
  }
  if ((Test-Path $Zh) -and -not (Select-String -Path $Zh -Pattern "LanguageName" -Quiet)) { Remove-Item $Zh }
  if (-not (Test-Path $Zh)) { Write-Host "(Chinese installer text unavailable, building English only)" }
}

$Iscc = @(
  "$env:USERPROFILE\scoop\apps\inno-setup\current\ISCC.exe",
  "$env:LOCALAPPDATA\scoop\apps\inno-setup\current\ISCC.exe",
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
  "${env:ProgramFiles(x86)}\Inno Setup 7\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 7\ISCC.exe",
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
  "$env:LOCALAPPDATA\Programs\Inno Setup 7\ISCC.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $Iscc) {
  $cmd = Get-Command ISCC.exe -ErrorAction SilentlyContinue
  if ($cmd) { $Iscc = $cmd.Source }
}
if (-not $Iscc) { throw "Inno Setup not found. Install with: scoop install extras/inno-setup  (or winget install JRSoftware.InnoSetup)" }
& $Iscc "/DVERSION=$Ver" "/DSRC=$Src" "$PSScriptRoot\tiedan.iss"
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed ($LASTEXITCODE)" }
Write-Host "built $Out\Tiedan-Setup-$Ver.exe"
