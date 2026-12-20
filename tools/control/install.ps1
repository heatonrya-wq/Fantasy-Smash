# Point the existing Command Center shortcut at the installed desktop app.
$desktop=Join-Path $env:LOCALAPPDATA 'Programs\Fantasy Smash Local\FantasySmash.exe'
if (!(Test-Path -LiteralPath $desktop)) { throw 'Run FantasySmashSetup.exe first.' }
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Fantasy Smash Command Center.lnk'))
$link.TargetPath = $desktop
$link.Arguments = ''
$link.WorkingDirectory = Split-Path $desktop
$link.IconLocation = "$desktop,0"
$link.Description = 'Open the native Fantasy Smash command center'
$link.Save()
