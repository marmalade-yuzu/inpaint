@echo off
setlocal DisableDelayedExpansion
rem Both launchers run here from the Inpaint folder. Prefer the portable runtime.
set "nodePath=%CD%\runtime\node.exe"
if exist "%nodePath%" goto run
for %%N in (node.exe) do set "nodePath=%%~$PATH:N"
if defined nodePath goto run

rem Explorer can have an older PATH than a new PowerShell window.
for %%D in ("%ProgramFiles%\nodejs" "%LOCALAPPDATA%\Programs\nodejs" "%LOCALAPPDATA%\Volta\bin" "%USERPROFILE%\scoop\shims") do (
  if exist "%%~D\node.exe" (
    set "nodePath=%%~D\node.exe"
    goto run
  )
)
echo Node.js was not found. Download and extract the Windows ZIP with Node.js included.
echo 未找到 Node.js。请下载并解压已包含 Node.js 的 Windows 版。
echo https://github.com/marmalade-yuzu/inpaint/releases/latest/download/Inpaint-Windows-x64.zip
exit /b 1

:run
"%nodePath%" %*
exit /b %errorlevel%
