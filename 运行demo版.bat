@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run-demo.ps1"
if errorlevel 1 (
  echo.
  echo Please check the message above and press any key to close.
  pause >nul
  exit /b 1
)
exit /b 0
