param([ValidateSet('win-x64', 'win-arm64')][string] $Runtime = 'win-x64')

$ErrorActionPreference = 'Stop'
try {
    $local = Join-Path $PSScriptRoot '.sdk\dotnet.exe'
    $dotnet = if (Test-Path -LiteralPath $local) { $local } else { (Get-Command dotnet.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
    if (-not $dotnet -or -not ((& $dotnet --list-sdks) -match '^10\.')) { throw '配布用へビルドするには .NET 10 SDK が必要です。' }
    $folder = Join-Path $PSScriptRoot 'publish'
    $output = Join-Path $folder $Runtime
    $pending = Join-Path $folder ("$Runtime.writing-" + [guid]::NewGuid().ToString('N'))
    $project = Join-Path $PSScriptRoot 'WinForms\WinForms.csproj'
    & $dotnet publish $project -c Release -r $Runtime --self-contained true -o $pending `
        --artifacts-path (Join-Path $PSScriptRoot '.artifacts\publish') `
        -p:PublishSingleFile=false -p:RhythmLabPublish=true -p:RestorePackagesWithLockFile=false
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $pending 'RhythmAudioLab.Editor.exe'))) {
        throw '配布用ビルドに失敗しました。上のログと、対象ランタイムのNuGetパッケージを取得できるか確認してください。'
    }
    if (Test-Path -LiteralPath $output) {
        $backup = Join-Path $folder ("$Runtime.previous-" + [guid]::NewGuid().ToString('N'))
        [IO.Directory]::Move($output, $backup)
        try { [IO.Directory]::Move($pending, $output) }
        catch { [IO.Directory]::Move($backup, $output); throw }
        Write-Host "前回の配布物：$backup"
    } else { [IO.Directory]::Move($pending, $output) }
    Write-Host "自己完結型の配布先：$output"
    # Keep the shortcut outside the portable directory. Its absolute path is local to this PC.
    try {
        $exe = Join-Path $output 'RhythmAudioLab.Editor.exe'
        $link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $folder "RHYTHM AUDIO LAB ($Runtime).lnk"))
        $link.TargetPath = $exe
        $link.WorkingDirectory = Split-Path $PSScriptRoot -Parent
        $link.IconLocation = "$exe,0"
        $link.Save()
    } catch { Write-Warning "ショートカットを作成できませんでした。$($_.Exception.Message)" }
    # Refresh only the published executable in Explorer (SHCNE_UPDATEITEM, SHCNF_PATHW).
    try {
        if (-not ('RhythmAudioLab.LabShell' -as [type])) {
            Add-Type -Name LabShell -Namespace RhythmAudioLab -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
public static extern void SHChangeNotify(int change, int flags, string path, System.IntPtr extra);
'@
        }
        [RhythmAudioLab.LabShell]::SHChangeNotify(0x2000, 0x1005, $exe, [IntPtr]::Zero)
    } catch { Write-Warning "エクスプローラーにアイコンの更新を通知できませんでした。$($_.Exception.Message)" }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
