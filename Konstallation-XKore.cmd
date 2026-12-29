@echo off
setlocal
title Konstallation XKore - Federation actuelle privee
pwsh.exe -NoProfile -File "%~dp0scripts\DEMARRER-LECTURE-LOCALE.ps1" -FullOnly -XKoreSmoke -FullPort 4331 %*
if errorlevel 1 pause
