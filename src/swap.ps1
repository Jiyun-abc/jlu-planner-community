$ErrorActionPreference='Stop'
$stage=(Get-Location).Path
$homeDir=[IO.Path]::GetFullPath($env:JIKE_HOME)
$parent=Split-Path -Parent $stage
$next=Join-Path $stage '吉课'
$backup=Join-Path $stage ('旧版-v'+$env:JIKE_OLD)
$exe=Join-Path $homeDir '吉课.exe'
if ((Split-Path -Leaf $stage) -notmatch '^\.jike-update-[a-z0-9]{6}$' -or
    $env:JIKE_OLD -notmatch '^\d+\.\d+\.\d+$' -or
    (Split-Path -Parent $homeDir) -ne $parent -or $homeDir -eq $stage -or
    !(Test-Path -LiteralPath $exe -PathType Leaf) -or !(Test-Path -LiteralPath (Join-Path $next '吉课.exe') -PathType Leaf)) {throw 'Invalid update location'}
foreach ($dir in @($homeDir,$stage,$next)) {
  if ((Get-Item -Force -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Unexpected link'}
}
function Start-JikeApplication {
  $params=@{FilePath=$exe;WorkingDirectory=$homeDir;PassThru=$true}
  if ($env:JIKE_PROFILE) {
    if ($env:JIKE_PROFILE.Contains('"')) {throw 'Invalid profile'}
    $params.ArgumentList='--user-data-dir="'+$env:JIKE_PROFILE+'"'
  }
  Start-Process @params
}
function Move-JikeVersion([string]$source,[string]$destination) {
  # Only swap the verified application directory with directories in this staging area.
  if ($source -notin @($homeDir,$backup,$next) -or $destination -notin @($homeDir,$backup,$next)) {throw 'Invalid destination'}
  for ($i=0;$i -lt 40;$i++) {
    try {[IO.Directory]::Move($source,$destination);return}
    catch {if ($i -eq 39) {throw};Start-Sleep -Milliseconds 300}
  }
}
$original=Get-Process -Id ([int]$env:JIKE_PID)
[IO.File]::WriteAllText((Join-Path $stage 'waiting'),'')
if (!$original.WaitForExit(45000)) {exit 1}
try {
  Move-JikeVersion $homeDir $backup
  Move-JikeVersion $next $homeDir
  $env:JIKE_RESTART=Split-Path -Leaf $stage
  $updated=Start-JikeApplication
  for ($i=0;$i -lt 150;$i++) {
    if (Test-Path -LiteralPath (Join-Path $stage 'started')) {exit 0}
    if ($updated.HasExited) {throw 'The new version did not start'}
    Start-Sleep -Milliseconds 200
  }
  # Never terminate a running user session if startup confirmation is delayed.
} catch {
  if (Test-Path -LiteralPath $backup) {
    if (Test-Path -LiteralPath $homeDir) {Move-JikeVersion $homeDir $next}
    Move-JikeVersion $backup $homeDir
  }
  $env:JIKE_RESTART=''
  $env:JIKE_RESTORED='1'
  [void](Start-JikeApplication)
}
