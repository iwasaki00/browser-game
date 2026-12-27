@echo off
setlocal
cd /d "%~dp0"
node.exe --version >nul 2>&1
if errorlevel 1 (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\launch.ps1" -Mode NodeHelp
  pause
  exit /b 1
)
node.exe tools/serve.js --player --lan
if errorlevel 1 (pause & exit /b 1)
