$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {
    throw 'This setup script supports Windows x64. See docs/soundcloud-development.md for other platforms.'
}
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$toolsDirectory = Join-Path $repositoryRoot 'tools'
$executable = Join-Path $toolsDirectory 'yt-dlp.exe'
$expectedHash = 'ac8abef21e2c2a6a341cff7969b05497aad40390b22beb5ab1bd1cdcf8792df5'
if (Test-Path -LiteralPath $executable) {
    $currentHash = (Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($currentHash -eq $expectedHash) { return }
    throw 'Existing tools/yt-dlp.exe does not match the pinned release. Rename it before running setup again.'
}
New-Item -ItemType Directory -Force -Path $toolsDirectory | Out-Null
$download = Join-Path $toolsDirectory 'yt-dlp.exe.download'
Write-Host 'Downloading official yt-dlp 2026.12.06 (Windows x64)...'
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/yt-dlp.exe' -OutFile $download -TimeoutSec 120
$downloadHash = (Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash.ToLowerInvariant()
if ($downloadHash -ne $expectedHash) { throw 'Downloaded yt-dlp failed SHA-256 verification.' }
Move-Item -LiteralPath $download -Destination $executable
Write-Host 'yt-dlp ready; SHA-256 verified.'
