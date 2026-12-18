@echo off
setlocal
chcp 65001 >nul
title Tafsir Quran

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-TafsirQuran.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
  echo.
  echo The launcher stopped with exit code %EXIT_CODE%.
  pause
)

exit /b %EXIT_CODE%
