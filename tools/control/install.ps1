# Puts the command center's icon on the desktop. Windows lets only a person pin it to the taskbar.
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Fantasy Smash Command Center.lnk'))
$link.TargetPath = "$root\.runner-venv\Scripts\pythonw.exe"
$link.Arguments = "`"$PSScriptRoot\launch.pyw`""
$link.WorkingDirectory = $root
$link.IconLocation = "$PSScriptRoot\icon.ico"
$link.Description = 'Run Fantasy Smash matches and balance games'
$link.Save()
