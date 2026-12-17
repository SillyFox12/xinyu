@echo off
setlocal
cd /d "%~dp0"
if not exist ".env.local" (
  echo Copy .env.example to .env.local and set OPENROUTER_API_KEY first.
  pause
  exit /b 1
)
node --env-file=.env.local local/server.mjs --open
if errorlevel 1 pause
