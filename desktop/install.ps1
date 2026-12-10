param(
    [Parameter(Mandatory = $true)]
    [string] $AppImage
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $AppImage).ProviderPath
if (-not (Test-Path -LiteralPath (Join-Path $source 'NanoLab.exe') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $source 'app/NanoLab.jar') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $source 'runtime/bin/java.exe') -PathType Leaf)) {
    throw 'The specified folder is not a complete NanoLab app image.'
}

$localAppData = [Environment]::GetFolderPath('LocalApplicationData')
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if (-not $localAppData -or -not $desktop) {
    throw 'Windows did not provide the app-data and desktop folders for this user.'
}
$installRoot = Join-Path $localAppData 'NanoLab'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$install = Join-Path $installRoot $stamp
$target = Join-Path $install 'NanoLab.exe'
$shortcutPath = Join-Path $desktop 'NanoLab.lnk'
$wsh = New-Object -ComObject WScript.Shell

if (Test-Path -LiteralPath $shortcutPath) {
    $prior = $wsh.CreateShortcut($shortcutPath)
    $expectedRoot = $installRoot.TrimEnd('\') + '\'
    if (-not $prior.TargetPath.StartsWith($expectedRoot, [StringComparison]::OrdinalIgnoreCase) -or
        [IO.Path]::GetFileName($prior.TargetPath) -ne 'NanoLab.exe') {
        throw 'The desktop already has a different NanoLab shortcut.'
    }
}

New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
if (Test-Path -LiteralPath $install) { throw 'The installation destination already exists.' }
Copy-Item -LiteralPath $source -Destination $install -Recurse
if (-not (Test-Path -LiteralPath $target -PathType Leaf)) { throw 'The launcher was not copied.' }
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $target
$shortcut.WorkingDirectory = $install
$shortcut.IconLocation = "$target,0"
$shortcut.Description = 'Open the NanoLab simulation workbench'
$shortcut.Save()

$saved = $wsh.CreateShortcut($shortcutPath)
if ($saved.TargetPath -ne $target) { throw 'The saved shortcut target did not match.' }
[pscustomobject]@{ Shortcut = $shortcutPath; Application = $target }
