@echo off
setlocal
title Konstallation XKore - Local private reader
pushd "%~dp0"
if errorlevel 1 (
  echo Unable to enter the XKore application directory.
  pause
  exit /b 1
)
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 24.15 or newer is required and must be on PATH.
  popd
  pause
  exit /b 1
)
node.exe "%~dp0scripts\start-xkore-local.mjs" %*
set "XKORE_EXIT=%ERRORLEVEL%"
popd
if not "%XKORE_EXIT%"=="0" pause
exit /b %XKORE_EXIT%
