@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22 or later, then open this file again.
  pause
  exit /b 1
)
node tools\remaster3d\preview.mjs
if errorlevel 1 pause
