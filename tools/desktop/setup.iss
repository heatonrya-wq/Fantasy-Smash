[Setup]
AppId=FantasySmashLocal
AppName=Fantasy Smash Local
AppVersion=0.4.3
DefaultDirName={localappdata}\Programs\Fantasy Smash Local
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#Stage}
OutputBaseFilename=FantasySmashSetup
SetupIconFile=..\control\icon.ico
UninstallDisplayIcon={app}\FantasySmash.exe
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=yes
AppMutex=FantasySmashLocalApp

[Files]
Source: "{#Stage}\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Tasks]
Name: desktopicon; Description: "Create a desktop shortcut"
Name: startup; Description: "Open Fantasy Smash Local when I sign in"; Flags: unchecked

[Icons]
Name: "{userprograms}\Fantasy Smash Local"; Filename: "{app}\FantasySmash.exe"
Name: "{userdesktop}\Fantasy Smash Local"; Filename: "{app}\FantasySmash.exe"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: FantasySmashLocal; ValueData: """{app}\FantasySmash.exe"""; Tasks: startup; Flags: uninsdeletevalue

[Run]
Filename: "{app}\FantasySmash.exe"; Description: "Open Fantasy Smash Local"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\schtasks.exe"; Parameters: "/Delete /TN ""Fantasy Smash Local nightly games"" /F"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveLocalNightly"
