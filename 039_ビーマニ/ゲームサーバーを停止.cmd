@echo off
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\launch.ps1" -Mode StopPlayer
if errorlevel 1 (pause & exit /b 1)
