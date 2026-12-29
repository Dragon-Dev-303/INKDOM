@echo off
title Stikaboom - home network game
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js from https://nodejs.org first, then try again.
  pause
  exit /b 1
)
node scripts\lan.mjs
pause
