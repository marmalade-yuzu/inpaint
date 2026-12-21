@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
call scripts\run-node.cmd server.mjs --open
set "result=%errorlevel%"
popd
if not "%result%"=="0" pause
exit /b %result%
