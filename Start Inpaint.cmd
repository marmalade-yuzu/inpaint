@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0server.mjs" --open
) else (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo Download the Windows ZIP from GitHub Releases or install Node.js 24 from https://nodejs.org/
    pause
    exit /b 1
  )
  node.exe "%~dp0server.mjs" --open
)
if errorlevel 1 pause
