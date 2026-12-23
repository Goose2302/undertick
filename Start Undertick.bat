@echo off
title Undertick
cd /d "%~dp0"
if not exist package.json (
  echo.
  echo   Extract the whole zip file first: right-click it, choose Extract All, then open this file again.
  echo.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is missing. It is the free program that runs Undertick.
  echo   The official page is opening: download the LTS version, install it and open this file again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)
node scripts\start.mjs
echo.
echo   Undertick has stopped.
pause
