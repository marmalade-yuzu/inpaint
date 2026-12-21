@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
call scripts\run-node.cmd scripts\check-providers.mjs
set "result=%errorlevel%"
popd
pause
exit /b %result%
