param([string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$releaseArgs = @((Join-Path $workspace 'scripts/release.py'), 'verify')
if ($OutputDirectory) { $releaseArgs += @('--output', [IO.Path]::GetFullPath($OutputDirectory)) }
& python @releaseArgs
exit $LASTEXITCODE
