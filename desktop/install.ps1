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
$installerTarget = Join-Path $localAppData 'Programs\NanoLab\NanoLab.exe'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$install = Join-Path $installRoot $stamp
$target = Join-Path $install 'NanoLab.exe'
$shortcutPath = Join-Path $desktop 'NanoLab.lnk'
$wsh = New-Object -ComObject WScript.Shell
$prior = $null

if (Test-Path -LiteralPath $shortcutPath) {
    $prior = $wsh.CreateShortcut($shortcutPath)
    $expectedRoot = $installRoot.TrimEnd('\') + '\'
    $localBuild = $prior.TargetPath.StartsWith($expectedRoot, [StringComparison]::OrdinalIgnoreCase) -and
        [IO.Path]::GetFileName($prior.TargetPath) -eq 'NanoLab.exe'
    if (-not $localBuild -and $prior.TargetPath -ne $installerTarget) {
        throw 'The desktop already has a different NanoLab shortcut.'
    }
}

New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
if (Test-Path -LiteralPath $install) { throw 'The installation destination already exists.' }
Copy-Item -LiteralPath $source -Destination $install -Recurse
foreach ($file in @('NanoLab.exe', 'app/NanoLab.jar', 'runtime/bin/java.exe')) {
    if (-not (Test-Path -LiteralPath (Join-Path $install $file) -PathType Leaf)) {
        throw "The staged NanoLab installation is missing $file."
    }
}

$pending = Join-Path $desktop ('.NanoLab-' + [Guid]::NewGuid().ToString('N') + '.lnk')
try {
    if ($prior) { Copy-Item -LiteralPath $shortcutPath -Destination $pending }
    $shortcut = $wsh.CreateShortcut($pending)
    $shortcut.TargetPath = $target
    $shortcut.WorkingDirectory = $install
    $shortcut.IconLocation = "$target,0"
    $shortcut.Description = 'Open the NanoLab simulation workbench'
    $shortcut.Save()
    $staged = $wsh.CreateShortcut($pending)
    if ($staged.TargetPath -ne $target) { throw 'The staged shortcut target did not match.' }
    if ($prior) {
        [IO.File]::Replace($pending, $shortcutPath, [NullString]::Value)
    } else {
        [IO.File]::Move($pending, $shortcutPath)
    }
} finally {
    [IO.File]::Delete($pending)
}

$saved = $wsh.CreateShortcut($shortcutPath)
if ($saved.TargetPath -ne $target -or $saved.IconLocation -ne "$target,0") {
    throw 'The saved desktop shortcut does not point to the staged application and icon.'
}
[pscustomobject]@{ Shortcut = $shortcutPath; Application = $target }
