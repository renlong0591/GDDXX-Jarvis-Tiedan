; 铁蛋系统（Tiedan）for Windows: Inno Setup script
; 基于上游 platform/win/jarvis.iss（shitoudaidi/GDDXX-Jarvis，GPL-3.0）修改：
;   - 应用名 / 快捷方式 / 安装程序图标改为「铁蛋系统」
;   - 源目录由 build_tiedan.ps1 准备（含修改版全部源码）
; Installs per user into %LOCALAPPDATA%\Jarvis (no admin rights). The bundled Python runs app\launch.py, which sets up
; packages and speech models on first launch (progress opens in the browser), then the window.
#ifndef VERSION
  #define VERSION "2.0.4"
#endif
#ifndef SRC
  #define SRC "..\..\dist\win"
#endif

[Setup]
; 沿用上游 AppId：已装过原版 Jarvis 的机器上安装会作为同一产品升级替换
AppId={{6C0F7E3A-6B1E-4C8E-9C7A-4A1D0B7E2F10}
AppName=铁蛋系统
AppVersion={#VERSION}
AppVerName=铁蛋系统 {#VERSION}
AppPublisher=GDDXX-Jarvis contributors
AppPublisherURL=https://github.com/renlong0591/GDDXX-Jarvis-Tiedan
AppSupportURL=https://github.com/renlong0591/GDDXX-Jarvis-Tiedan/issues
AppUpdatesURL=https://github.com/renlong0591/GDDXX-Jarvis-Tiedan/releases
AppComments=铁蛋系统（Tiedan）基于 shitoudaidi/GDDXX-Jarvis 2.0.4 修改（GPL-3.0）
VersionInfoVersion={#VERSION}.0
VersionInfoProductName=铁蛋系统
VersionInfoProductVersion={#VERSION}
VersionInfoDescription=铁蛋系统安装程序
VersionInfoCompany=GDDXX-Jarvis contributors
VersionInfoCopyright=GPL-3.0 · 原项目 © GDDXX-Jarvis contributors
DefaultDirName={localappdata}\Jarvis
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=Tiedan-Setup-{#VERSION}
SetupIconFile=tiedan.ico
UninstallDisplayIcon={app}\tiedan.ico
LicenseFile=..\..\LICENSE
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
; Inno Setup ships no Simplified Chinese text; build_tiedan.ps1 fetches the community translation when it can
#if FileExists(AddBackslash(SourcePath) + "ChineseSimplified.isl")
Name: "zh"; MessagesFile: "ChineseSimplified.isl"
#endif
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
zh.CreateDesktopIcon=创建桌面快捷方式
zh.AdditionalIcons=快捷方式：
zh.LaunchProgram=立即启动铁蛋系统
en.CreateDesktopIcon=Create a desktop shortcut
en.AdditionalIcons=Shortcuts:
en.LaunchProgram=Launch Tiedan now

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SRC}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "tiedan.ico"; DestDir: "{app}"

[Icons]
Name: "{userprograms}\铁蛋系统"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\launch.py"""; WorkingDir: "{app}"; IconFilename: "{app}\tiedan.ico"
Name: "{userdesktop}\铁蛋系统"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\launch.py"""; WorkingDir: "{app}"; IconFilename: "{app}\tiedan.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\launch.py"""; WorkingDir: "{app}"; Description: "{cm:LaunchProgram}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; packages and speech models fetched on first run (your conversations and settings in %USERPROFILE%\.jarvis stay)
Type: filesandordirs; Name: "{app}\venv"
Type: filesandordirs; Name: "{app}\models"
Type: files; Name: "{app}\installed"
Type: files; Name: "{app}\install.log"
