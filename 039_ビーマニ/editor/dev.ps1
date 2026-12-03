param(
    [ValidateSet('build', 'run', 'test', 'smoke')]
    [string] $Task = 'run'
)

$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'
$projectSdk = Join-Path $PSScriptRoot '.sdk\dotnet.exe'
$dotnet = if (Test-Path -LiteralPath $projectSdk) { $projectSdk } else { 'dotnet' }
$solution = Join-Path $PSScriptRoot 'RhythmAudioLab.slnx'
$editor = Join-Path $PSScriptRoot 'WinForms\bin\Release\net10.0-windows\RhythmAudioLab.Editor.dll'
$tests = Join-Path $PSScriptRoot 'Tests\bin\Release\net10.0\Tests.dll'

& $dotnet restore $solution --locked-mode
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $dotnet build $solution -c Release --no-restore
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

switch ($Task) {
    'run' { & $dotnet $editor }
    'test' { & $dotnet $tests }
    'smoke' {
        $smokePath = Join-Path $PSScriptRoot ('.artifacts\ui-' + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $smokePath -Force | Out-Null
        & $dotnet $editor --smoke-test $smokePath
        $result = $LASTEXITCODE
        Write-Output $smokePath
        if ($result -ne 0) {
            $details = Join-Path $smokePath 'ui-error.txt'
            if (Test-Path -LiteralPath $details) { Get-Content -Encoding UTF8 -LiteralPath $details }
            exit $result
        }
        Get-Content -Encoding UTF8 -LiteralPath (Join-Path $smokePath 'ui-result.json')
    }
}
exit $LASTEXITCODE
