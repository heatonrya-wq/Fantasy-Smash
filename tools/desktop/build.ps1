param([Parameter(Mandatory)][string]$Assets,[string]$Compiler,[switch]$StageOnly,[string]$Stage)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem  # Windows PowerShell 5.1 doesn't load it by itself
$repo=(Resolve-Path "$PSScriptRoot\..\..").Path
# Without -Compiler or -Stage, this computer's own places: innoSetup and builds in .runner-local\control\folders.json (tools/runner/folders.example.json).
$settings=$null
if (Test-Path "$Assets\.runner-local\control\folders.json") {$settings=Get-Content "$Assets\.runner-local\control\folders.json" -Raw -Encoding UTF8|ConvertFrom-Json}
if (!$Compiler -and $settings) {$Compiler=$settings.innoSetup}
if (!$StageOnly -and (!$Compiler -or !(Test-Path $Compiler))) {throw 'Give the path of ISCC.exe with -Compiler, or as innoSetup in folders.json'}
$builds=if ($settings -and $settings.builds) {$settings.builds} else {$env:TEMP}
if (!$Stage) { $Stage=Join-Path $builds ("FantasyBuild-"+[guid]::NewGuid()) }
$payload="$Stage\app"
$runtime="$payload\runtime"
$python=(py -3.10 -c 'import sys;print(sys.base_prefix)')
function Copy-RuntimeTree($source,$dest) {
    robocopy $source $dest /E /XD __pycache__ site-packages test tests idlelib ensurepip /XF *.pyc *.pdb /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) {throw "Cannot copy $source"}
}
function Expand-Checked($file,$hash,$dest) {
    if ((Get-FileHash $file).Hash -ne $hash){throw "Unexpected build of $file"}
    [IO.Compression.ZipFile]::ExtractToDirectory($file,$dest)
}
if (!(Test-Path $payload)) {
    New-Item -ItemType Directory -Path $runtime,"$payload\tools\runner","$payload\tools\control","$payload\tools\desktop" | Out-Null
    Copy-Item "$python\*.dll","$python\python*.exe","$python\LICENSE.txt",(Get-Command node.exe).Source $runtime
    foreach($sub in 'Lib','DLLs','tcl'){Copy-RuntimeTree "$python\$sub" "$runtime\$sub"}
    $site="$runtime\Lib\site-packages"
    New-Item -ItemType Directory $site | Out-Null
    $source="$Assets\.runner-venv\Lib\site-packages"
    foreach($part in 'pythoncom.py','win32','win32com','win32comext','pywin32_system32','pywin32.pth','pywin32-*.dist-info','melee','melee-*.dist-info','numpy','numpy.libs','numpy-*.dist-info','ubjson','py_ubjson*','enet*.pyd','pyenet*.dist-info','packaging','packaging-*.dist-info','typing_extensions*'){
        foreach($entry in Get-Item "$source\$part"){
            if($entry.PSIsContainer){Copy-RuntimeTree $entry.FullName "$site\$($entry.Name)"}
            else {Copy-Item $entry.FullName $site}
        }
    }
    Expand-Checked "$Assets\.runner-local\mainline-beta21\win.zip" '973C4A9A71C5946A1872253FCFED6A21B8123BB73CFD03862E53C5577B3C5D43' "$payload\.runner-local\mainline-beta21\app"
    Expand-Checked "$Assets\.runner-local\obs\download\obs.zip" '18A68C325ADBDA6F6082D5281021A8D1E35A6432842800618E8690B71925C107' "$payload\.runner-local\obs\app"
    New-Item -ItemType File "$payload\.runner-local\obs\app\portable_mode.txt" -Force | Out-Null
    # Smash 64 and Smash Remix run in BizHawk 2.11.1. The game files are never included.
    # Brawl runs in Dolphin 2609b, a 7-Zip archive (docs/multi-game-plan.md). Portable, so its settings stay in the app folder.
    $brawl="$Assets\.runner-local\dolphin-2609b\download\dolphin-2609b-x64.7z"
    if ((Get-FileHash $brawl).Hash -ne '926EB7594D885B4FBA8FD9807058D90618EFAB4B3D75D1EF297022BA14925133'){throw "Unexpected build of $brawl"}
    & "$env:ProgramFiles\7-Zip\7z.exe" x -y -bso0 -bsp0 "-o$Stage\dolphin-2609b" $brawl
    if($LASTEXITCODE){throw 'Dolphin 2609b did not unpack'}
    New-Item -ItemType Directory -Force "$payload\.runner-local\dolphin-2609b" | Out-Null
    Move-Item "$Stage\dolphin-2609b\Dolphin-x64" "$payload\.runner-local\dolphin-2609b\app"
    New-Item -ItemType File "$payload\.runner-local\dolphin-2609b\app\portable.txt" -Force | Out-Null
    # Smash 4 for Wii U runs in Cemu 2.6 (docs/multi-game-plan.md, G.3). Its portable folder keeps its settings in the app folder.
    Expand-Checked "$Assets\.runner-local\cemu-2.6\download\cemu-2.6-windows-x64.zip" 'A6BCC2BC42A362D10213819948F3152FAE7D47F70067F25939B51D3DDCFB0896' "$Stage\cemu-2.6"
    New-Item -ItemType Directory -Force "$payload\.runner-local\cemu-2.6" | Out-Null
    Move-Item "$Stage\cemu-2.6\Cemu_2.6" "$payload\.runner-local\cemu-2.6\app"
    New-Item -ItemType Directory -Force "$payload\.runner-local\cemu-2.6\app\portable" | Out-Null
    # Smash 4 for 3DS runs in Azahar 2127.1.1 (docs/multi-game-plan.md, G.4), copied from the checked copy in $Assets. Its portable
    # user folder is left out: azahar.py writes the settings on first use, and the 3DS's NAND and SD card stay in .runner-local\3ds.
    if ((Get-FileHash "$Assets\.runner-local\azahar-2127.1.1\app\azahar.exe").Hash -ne '909C77444F3D76FA47D507FE79D68D08E81B922521231512B2429928D3098255'){throw 'Unexpected build of Azahar'}
    New-Item -ItemType Directory -Force "$payload\.runner-local\azahar-2127.1.1" | Out-Null
    Copy-Item "$Assets\.runner-local\azahar-2127.1.1\app" "$payload\.runner-local\azahar-2127.1.1\app" -Recurse
    Remove-Item "$payload\.runner-local\azahar-2127.1.1\app\user" -Recurse -Force -ErrorAction SilentlyContinue
    # Ultimate runs in Eden nightly 8aeb5cdd3d with Skyline and our plugin (tools/runner/ultimate_eden.py). Its user folder starts
    # empty: the player's own keys, firmware and save are copied in by ultimate_pc.py on their PC.
    Expand-Checked "$Assets\.runner-local\eden-8aeb5cdd3d\download\Eden-Windows-8aeb5cdd3d-amd64-clang-pgo.zip" '326E02C6D44E4558E5B3D7A310C27FE4EBE1B01DBFEC14E1A0ADBC7363723198' "$payload\.runner-local\eden-8aeb5cdd3d\app"
    New-Item -ItemType Directory -Force "$payload\.runner-local\eden-8aeb5cdd3d\app\user","$payload\.runner-local\skyline" | Out-Null
    $skyline="$Assets\.runner-local\skyline\skyline.zip"
    if ((Get-FileHash $skyline).Hash -ne 'D677C5BBBFBF55674B047C8D5D11F8A4D71B6A42FBC7EE4BF70F462B077C4AB0'){throw "Unexpected build of $skyline"}
    Copy-Item $skyline "$payload\.runner-local\skyline"
    Expand-Checked "$Assets\.runner-local\bizhawk\download\BizHawk-2.11.1-win-x64.zip" 'DD7CBD5E205B09C5BCE6AFABC4F8AA525ACC0BBEB9753B198A8DB3FE6A5E5717' "$payload\.runner-local\bizhawk\app"
}
if (!(Test-Path "$runtime\Lib\site-packages\tkinterdnd2")) {
    & "$Assets\.runner-venv\Scripts\python.exe" -m pip install --no-compile --only-binary=:all: --no-deps --target "$runtime\Lib\site-packages" tkinterdnd2==0.4.3
    if($LASTEXITCODE){throw 'Tk file drop dependency failed'}
}
foreach($file in 'jobs.py','common.py','make_music.py','connection.py','server.py','testsite.py','highlights.py','league.py','rehearsal.py','reports.py','play.py','spirit_tests.py','trait_page.py','trait_tips.py','trait_facts.py','site_tips.json','screen.py','stream.py','youtube.py','lives.py','stream_guard.lua','icon.ico'){Copy-Item "$repo\tools\control\$file" "$payload\tools\control"}
foreach($file in 'adapter','service','background','turn','spirit_runs','spirit_stats','spirit_data','spirit_points','spirit_weeding','spirit_finals','ultimate_groups','ultimate_attacks','batch','match','match_codes','melee_adapter','nightly','game_balance','audit_ssb64','smoke','games','folders','match_trace','ssb64_adapter','remix_catalog','ultimate_catalog','brawl_adapter','brawl_codes','brawl_items','brawl_songs','n64_codes','stage_songs','ultimate_songs','ultimate_spirits','ultimate_costumes','sm4sh_codes','sm4sh_music','sm4sh_songs','sm4sh3ds_codes','sm4sh3ds_songs','projectm_adapter','projectm_files','dolphin_memory','ultimate_adapter','ultimate_setup','ultimate_rules','ultimate_trace','ultimate_link','ultimate_eden','ultimate_pc','sm4sh_adapter','sm4sh_setup','sm4sh_catalog','cemu_memory','cemu_pad','azahar','sm4sh3ds_adapter','sm4sh3ds_setup','sm4sh3ds_catalog'){Copy-Item "$repo\tools\runner\$file.py" "$payload\tools\runner"}
Copy-Item "$repo\tools\runner\ultimate_spirits.json","$repo\tools\runner\ultimate_groups.json","$repo\tools\runner\ultimate_summons.json","$repo\tools\runner\ultimate_weaknesses.json","$repo\tools\runner\ultimate_attacks.json","$repo\tools\runner\ultimate_effect_numbers.json" "$payload\tools\runner"
New-Item -ItemType Directory -Force "$payload\apps\api\src\domain" | Out-Null
Copy-Item "$repo\apps\api\src\domain\traitPoints.json","$repo\apps\api\src\domain\traitsOn.json" "$payload\apps\api\src\domain"  # the prices spirit_points.py starts from, and the traits that are tested
foreach($kind in 'items','pokemon','assist','stages'){  # the small pictures in the trait page's tips
    New-Item -ItemType Directory -Force "$payload\apps\web\public\art\ultimate\$kind" | Out-Null
    Copy-Item "$repo\apps\web\public\art\ultimate\$kind\*-s.webp" "$payload\apps\web\public\art\ultimate\$kind"
}
New-Item -ItemType Directory -Force "$payload\tools\runner\ssb64" | Out-Null
Copy-Item "$repo\tools\runner\ssb64\match.lua" "$payload\tools\runner\ssb64"
$plugin='tools\runner\ultimate\plugin\target\aarch64-skyline-switch\release'  # built first with tools/runner/ultimate/plugin/build.sh
New-Item -ItemType Directory -Force "$payload\$plugin" | Out-Null
Copy-Item "$repo\$plugin\libfantasy_smash.nro" "$payload\$plugin"
Copy-Item "$repo\tools\runner\ultimate\qt-config.ini" "$payload\tools\runner\ultimate"
foreach($file in 'live-stats','extract-stats','verify-replay'){
    & "$repo\node_modules\.bin\esbuild.cmd" "$repo\tools\runner\$file.ts" --bundle --platform=node --target=node20 "--outfile=$payload\tools\runner\$file.cjs" --legal-comments=external
    if($LASTEXITCODE){throw "Bundling failed for $file"}
}
Copy-Item "$PSScriptRoot\desktop.py","$PSScriptRoot\matchnight.py","$PSScriptRoot\remote.py","$PSScriptRoot\library.py","$PSScriptRoot\overnight.py" "$payload\tools\desktop"
if (!(Test-Path "$payload\.runner-local\control\music")) {
    & "$runtime\python.exe" -E -s -B "$payload\tools\control\make_music.py"
    if ($LASTEXITCODE) {throw 'Music generation failed'}
}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 "/win32icon:$repo\tools\control\icon.ico" "/out:$payload\FantasySmash.exe" "$PSScriptRoot\Launcher.cs"
if($LASTEXITCODE){throw 'Launcher compilation failed'}
& "$runtime\python.exe" -E -s -B "$payload\tools\desktop\desktop.py" --check
if($LASTEXITCODE){throw 'Runtime validation failed'}
if($StageOnly){return}
if(Get-ChildItem $payload -Recurse -File -Include *.iso,*.wua,*.wud,*.wux,*.rvz,*.gcm,*.z64,*.n64,*.v64,*.slp,*.nsp,*.xci,*.nca,*.nsz,*.xcz,*.keys,*.mii,*.miis.zip,system_data*.bin,mii_*.bin,*.bin.secret,connection.bin,stream.bin,youtube.bin,*.log,*.env,*.pyc,watch.json,history.jsonl){throw 'Unexpected state in installer'}
if(Get-ChildItem "$payload\.runner-local\eden-8aeb5cdd3d\app\user" -Recurse -File){throw 'Eden user files in installer'}
if(Test-Path "$payload\.runner-local\azahar-2127.1.1\app\user"){throw 'Azahar user files in installer'}
& $Compiler "/DStage=$Stage" "$PSScriptRoot\setup.iss"
if($LASTEXITCODE){throw 'Installer failed'}
Write-Output "$Stage\FantasySmashSetup.exe"
