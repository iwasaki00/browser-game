param(
    [ValidateSet('Editor', 'Player', 'Both', 'StopPlayer', 'NodeHelp')]
    [string] $Mode = 'Both',
    [switch] $NoBrowser
)

$ErrorActionPreference = 'Stop'
if ($Mode -eq 'NodeHelp') { Write-Host 'Node.js を起動できません。Node.js 22 以降のインストールと PATH を確認してください。'; exit 1 }
$root = Split-Path -Parent $PSScriptRoot
$editor = Join-Path $root 'editor'

function Test-EditorFiles($directory, [bool] $standalone) {
    $names = @('RhythmAudioLab.Editor.exe', 'RhythmAudioLab.Editor.dll', 'RhythmAudioLab.Editor.runtimeconfig.json',
        'RhythmAudioLab.Editor.deps.json', 'Core.dll', 'NAudio.Core.dll', 'NAudio.WinMM.dll')
    if ($standalone) { $names += @('hostfxr.dll', 'hostpolicy.dll', 'coreclr.dll', 'System.Windows.Forms.dll') }
    foreach ($name in $names) {
        $file = Get-Item -LiteralPath (Join-Path $directory $name) -ErrorAction SilentlyContinue
        if (-not $file -or $file.Length -eq 0) { return $false }
    }
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead((Join-Path $directory 'RhythmAudioLab.Editor.exe')))
    try {
        if ($reader.BaseStream.Length -lt 68 -or $reader.ReadUInt16() -ne 0x5A4D) { return $false }
        $reader.BaseStream.Position = 60
        $offset = $reader.ReadInt32()
        if ($offset -lt 0 -or $offset -gt $reader.BaseStream.Length - 4) { return $false }
        $reader.BaseStream.Position = $offset
        return $reader.ReadUInt32() -eq 0x4550
    } finally { $reader.Dispose() }
}

function Start-EditorExe($directory) {
    try { $process = Start-Process -FilePath (Join-Path $directory 'RhythmAudioLab.Editor.exe') -WorkingDirectory $root -PassThru }
    catch { Write-Host "EXEの起動に失敗しました。$($_.Exception.Message)"; return $false }
    try { return -not ($process.WaitForExit(1200) -and $process.ExitCode -ne 0) }
    finally { $process.Dispose() }
}

function Start-Editor {
    $arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $rid = if ($arch -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }
    $published = Join-Path $editor "publish\$rid"
    # A running editor can lock its installation folder during publication.
    $alternate = "$published.next"
    if (Test-EditorFiles $alternate $true) {
        $current = Get-Item -LiteralPath (Join-Path $published 'RhythmAudioLab.Editor.exe') -ErrorAction SilentlyContinue
        $candidate = Get-Item -LiteralPath (Join-Path $alternate 'RhythmAudioLab.Editor.exe')
        if ((-not $current -or [version]$candidate.VersionInfo.FileVersion -gt [version]$current.VersionInfo.FileVersion) -and (Start-EditorExe $alternate)) { return }
    }
    $built = Join-Path $editor 'WinForms\bin\Release\net10.0-windows'
    $sdk = Join-Path $editor '.sdk'
    $localDotnet = Join-Path $sdk 'dotnet.exe'
    if ((Test-EditorFiles $published $true) -and (Start-EditorExe $published)) { return }
    if (Test-Path -LiteralPath $localDotnet) {
        $env:DOTNET_ROOT = $sdk
        $env:DOTNET_ROOT_X64 = $sdk
        $env:DOTNET_ROOT_ARM64 = $sdk
    }
    $dotnet = if (Test-Path -LiteralPath $localDotnet) { $localDotnet } else { (Get-Command dotnet.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
    if ((Test-EditorFiles $built $false) -and $dotnet -and ((& $dotnet --list-runtimes) -match '^Microsoft\.WindowsDesktop\.App 10\.') -and
        (Start-EditorExe $built)) { return }
    $dev = Join-Path $editor 'dev.ps1'
    if (-not (Test-Path -LiteralPath $dev)) { throw '編集ツールのファイルが不足しています。プロジェクト一式を展開してから実行してください。' }
    if (-not $dotnet) {
        throw '起動できる編集ツールが見つかりません。.NET 10 SDK を入れるか、自己完結型の配布フォルダを用意してください。'
    }
    if (-not ((& $dotnet --list-sdks) -match '^10\.')) { throw '再ビルドには .NET 10 SDK が必要です。自己完結型の配布フォルダでも起動できます。' }
    Write-Host '編集ツールを初回ビルドまたは再ビルドしています。'
    & $dev -Task build
    if ($LASTEXITCODE -ne 0 -or -not (Test-EditorFiles $built $false) -or -not (Start-EditorExe $built)) {
        throw '編集ツールを起動できませんでした。実行中の編集ツールがあれば保存して閉じ、上のビルド結果を確認してから再実行してください。'
    }
}

function Get-LocalServer {
    try {
        $request = [Net.WebRequest]::Create("http://127.0.0.1:$port/__rhythm_lab_launch")
        $request.Proxy = $null
        $request.Timeout = $request.ReadWriteTimeout = 700
        $request.AllowAutoRedirect = $false
        $response = $request.GetResponse()
        try {
            if ([int]$response.StatusCode -ne 200 -or $response.ContentType -notlike 'application/json*') { return $null }
            $reader = [IO.StreamReader]::new($response.GetResponseStream())
            try { return ($reader.ReadToEnd() | ConvertFrom-Json) } finally { $reader.Dispose() }
        } finally { $response.Dispose() }
    } catch { return $null }
}

function Test-PortInUse {
    $client = [Net.Sockets.TcpClient]::new()
    try {
        $connection = $client.ConnectAsync('127.0.0.1', $port)
        return $connection.Wait(500) -and $client.Connected
    } catch { return $false } finally { $client.Dispose() }
}

function Test-OurServer($server) {
    return $server -and $server.app -eq 'rhythm-audio-lab' -and $server.project -eq $projectKey
}

function Start-Player {
    if (-not (Test-Path -LiteralPath (Join-Path $root 'tools\serve.js')) -or -not (Test-Path -LiteralPath (Join-Path $root 'player\index.html'))) {
        throw 'Webプレイヤーのファイルが不足しています。プロジェクト一式を展開してください。'
    }
    $server = Get-LocalServer
    if (-not (Test-OurServer $server)) {
        if (Test-PortInUse) { throw "ポート $port は別のサーバーが使用しています。そのサーバーを終了するか、環境変数 LAB_PORT を変更してください。" }
        $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $node) { throw 'Node.js が見つかりません。Node.js 22 以降をインストールし、起動し直してください。' }
        $nodeVersion = & $node.Source --version
        if ($nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) { throw 'このプレイヤーの起動には Node.js 22 以降が必要です。' }
        New-Item -ItemType Directory -Path $stateFolder -Force | Out-Null
        $env:LAB_PORT = [string]$port
        $process = Start-Process -FilePath $node.Source -ArgumentList 'tools/serve.js --player --launcher' -WorkingDirectory $root -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $stateFolder "$port.output.log") -RedirectStandardError (Join-Path $stateFolder "$port.error.log")
        try {
            $deadline = [DateTime]::UtcNow.AddSeconds(12)
            do {
                $server = Get-LocalServer
                if (Test-OurServer $server) { break }
                if ($process.HasExited) { break }
                Start-Sleep -Milliseconds 160
            } while ([DateTime]::UtcNow -lt $deadline)
            if (-not (Test-OurServer $server)) {
                if (-not $process.HasExited) { $process.Kill() }
                throw "Webサーバーを起動できませんでした。ポート $port とログ $stateFolder を確認してください。"
            }
            if ($server.pid -eq $process.Id) {
                @{ pid = $process.Id; started = $process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString() } | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
            }
        } finally { $process.Dispose() }
    }
    if ($server.accessVersion -ne 1 -or $server.libraryVersion -ne 1) {
        throw "ポート $port に旧版のゲームサーバーが起動しています。ゲームサーバーを停止.cmd または起動した端末の Ctrl+C で停止してから再起動してください。"
    }
    Write-Host "ポート $port / 起動モード $($server.mode)"
    $url = "http://127.0.0.1:$port/player/"
    Write-Host $url
    if (-not $NoBrowser) { Start-Process -FilePath $url }
}

function Stop-Player {
    $server = Get-LocalServer
    if (-not (Test-OurServer $server)) { Write-Host 'このプロジェクトのサーバーは稼働していません。'; return }
    if (-not (Test-Path -LiteralPath $statePath)) { throw 'このサーバーは開発コマンドなどから起動されています。起動元のウィンドウで Ctrl+C を押してください。' }
    $saved = Get-Content -Raw -LiteralPath $statePath | ConvertFrom-Json
    if ($saved.pid -ne $server.pid) { throw '起動元のウィンドウで Ctrl+C を押してください。現在のサーバーはこの停止コマンドの管理対象外です。' }
    $process = Get-Process -Id $server.pid -ErrorAction SilentlyContinue
    if (-not $process) { return }
    try {
        if ($process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString() -ne $saved.started) { throw 'サーバーの起動記録が一致しません。起動元を確認してください。' }
        $process.Kill()
        if (-not $process.WaitForExit(3000)) { throw '終了を確認できませんでした。時間を置いてもう一度お試しください。' }
        Remove-Item -LiteralPath $statePath
        Write-Host 'ゲームサーバーを停止しました。'
    } finally { $process.Dispose() }
}

function Invoke-PlayerCommand {
    $port = 8080
    if ($env:LAB_PORT -and (-not [int]::TryParse($env:LAB_PORT, [ref]$port) -or $port -lt 1 -or $port -gt 65535)) {
        throw 'LAB_PORT は 1～65535 の整数を指定してください。'
    }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $projectKey = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant()))).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
    $stateFolder = Join-Path $editor '.artifacts\launcher'
    $statePath = Join-Path $stateFolder "$port.json"
    $mutex = [Threading.Mutex]::new($false, "Local\RhythmAudioLab-$projectKey-$port")
    $acquired = $false
    try {
        try { $acquired = $mutex.WaitOne(20000) } catch [Threading.AbandonedMutexException] { $acquired = $true }
        if (-not $acquired) { throw '別の起動処理が実行中です。少し待ってからもう一度お試しください。' }
        if ($Mode -eq 'StopPlayer') { Stop-Player } else { Start-Player }
    } finally { if ($acquired) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
}

$failed = $false
if ($Mode -in @('Editor', 'Both')) {
    try { Start-Editor } catch { Write-Host "編集ツール：$($_.Exception.Message)" -ForegroundColor Red; $failed = $true }
}
if ($Mode -in @('Player', 'Both', 'StopPlayer')) {
    try { Invoke-PlayerCommand } catch { Write-Host "Webプレイヤー：$($_.Exception.Message)" -ForegroundColor Red; $failed = $true }
}
if ($failed) { exit 1 }
