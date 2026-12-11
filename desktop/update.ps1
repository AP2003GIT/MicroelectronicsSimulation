$ErrorActionPreference = 'Stop'

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'The Angular build failed.' }

    $appImage = & (Join-Path $PSScriptRoot 'package.ps1') | Select-Object -Last 1
    & (Join-Path $PSScriptRoot 'install.ps1') -AppImage $appImage
} finally {
    Pop-Location
}
