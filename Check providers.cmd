@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0scripts\check-providers.mjs"
) else (
  node.exe "%~dp0scripts\check-providers.mjs"
)
pause
