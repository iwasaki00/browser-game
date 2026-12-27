@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo 同じWi-FiのiPhoneから接続する場合は下のLANアドレスをSafariで開いてください。
echo 127.0.0.1 はPC専用です。停止は Ctrl+C です。
where node >nul 2>nul || (echo Node.js をインストールしてください。 & pause & exit /b 1)
node tools/serve.js --player --lan
pause
