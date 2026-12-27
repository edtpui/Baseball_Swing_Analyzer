@echo off
rem Double-click to run Swing Analyzer. The first run sets it up and needs the internet.
setlocal
title Swing Analyzer
cd /d "%~dp0"

if exist .venv\ready goto run

set "PY="
for %%P in ("py -3" "python") do if not defined PY (
  %%~P -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>nul && set "PY=%%~P"
)
if not defined PY (
  echo Python 3.11 or newer is needed. Install it from https://www.python.org/downloads/
  echo then run this again.
  goto failed
)

echo Setting up. This takes a minute or two, only the first time.
%PY% -m venv .venv || goto failed
.venv\Scripts\python -m pip install --quiet --disable-pip-version-check -r server\requirements.txt || goto failed
type nul > .venv\ready

:run
echo Swing Analyzer opens in your browser. Close this window to stop it.
.venv\Scripts\python -m server --open %*
if not errorlevel 1 exit /b 0

:failed
echo.
echo Swing Analyzer stopped. The reason is above.
pause
exit /b 1
