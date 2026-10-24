@echo off
rem Double-click to start Learn & Grill: installs dependencies on first run, builds, starts and opens the browser.
cd /d "%~dp0"
if not exist node_modules (
  call npm install
  if errorlevel 1 goto failed
)
call npm start
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo Learn ^& Grill stopped with an error (see above).
pause
exit /b 1
