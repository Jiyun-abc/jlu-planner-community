$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$stage=(Get-Location).Path
if ((Split-Path -Leaf $stage) -notmatch '^\.jike-update-[a-z0-9]{6}$') {throw 'Unexpected stage'}
$archive=[IO.File]::OpenRead((Join-Path $stage 'package.zip'))
try {
  $hasher=[Security.Cryptography.SHA256]::Create()
  try {$hash=[BitConverter]::ToString($hasher.ComputeHash($archive)).Replace('-','')} finally {$hasher.Dispose()}
  if ($hash -ne $env:JIKE_DIGEST) {throw 'Digest mismatch'}
  $archive.Position=0
  $zip=[IO.Compression.ZipArchive]::new($archive,[IO.Compression.ZipArchiveMode]::Read,$true,[Text.Encoding]::UTF8)
  try {
    $base=Join-Path $stage '吉课'
    if ((Test-Path -LiteralPath $base) -or $zip.Entries.Count -gt 4096) {throw 'Invalid archive'}
    $size=0L
    foreach ($entry in $zip.Entries) {
      $name=$entry.FullName.Replace('\','/')
      if (!$name.StartsWith('吉课/') -or $name -match '[:\x00-\x1f]|//|[. ](/|$)|(^|/)(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|/|$)') {throw 'Invalid path'}
      if ($name.EndsWith('/')) {continue}
      $dest=[IO.Path]::GetFullPath((Join-Path $stage $name))
      if (!$dest.StartsWith($base+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Invalid target'}
      $size+=$entry.Length
      if ($size -gt 1500MB) {throw 'Archive too large'}
      [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
      $inputStream=$entry.Open()
      try {
        $outputStream=[IO.File]::Open($dest,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
        try {
          $inputStream.CopyTo($outputStream)
          if ($outputStream.Length -ne $entry.Length) {throw 'Incomplete file'}
        } finally {$outputStream.Dispose()}
      } finally {$inputStream.Dispose()}
    }
  } finally {$zip.Dispose()}
} finally {$archive.Dispose()}
