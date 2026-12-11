$ErrorActionPreference = 'Stop'

$project = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
$frontend = Join-Path $project 'dist/nanolab/browser'
if (-not (Test-Path -LiteralPath (Join-Path $frontend 'index.html') -PathType Leaf)) {
    throw 'Build the Angular frontend before packaging NanoLab.'
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$work = Join-Path $project "build/desktop/$stamp"
$classes = Join-Path $work 'classes'
$outputDirectory = Join-Path $work 'output/NanoLab'
$jarDirectory = Join-Path $outputDirectory 'app'
foreach ($folder in @($classes, $jarDirectory)) {
    New-Item -ItemType Directory -Path $folder | Out-Null
}
Copy-Item -LiteralPath $frontend -Destination (Join-Path $work 'web') -Recurse

& javac --release 17 -encoding UTF-8 -d $classes (Join-Path $project 'server/LabServer.java') (Join-Path $project 'server/DeviceModels.java') (Join-Path $project 'server/NotebookStore.java')
if ($LASTEXITCODE -ne 0) { throw 'Java compilation failed.' }
& jar --create --file (Join-Path $jarDirectory 'NanoLab.jar') -C $classes . -C $work web
if ($LASTEXITCODE -ne 0) { throw 'Creating the NanoLab JAR failed.' }

& dotnet publish (Join-Path $PSScriptRoot 'NanoLab.csproj') -c Release -r win-x64 --self-contained true "-p:Version=$version" --artifacts-path (Join-Path $work 'dotnet') -o $outputDirectory
if ($LASTEXITCODE -ne 0) { throw 'Building the Windows app failed.' }
& jlink --add-modules jdk.httpserver --strip-debug --no-man-pages --no-header-files --output (Join-Path $outputDirectory 'runtime')
if ($LASTEXITCODE -ne 0) { throw 'Creating the bundled Java runtime failed.' }
$outputDirectory
