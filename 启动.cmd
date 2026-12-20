@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PORT=8787"

where python >nul 2>nul
if %errorlevel%==0 goto runpy
where py >nul 2>nul
if %errorlevel%==0 goto runpy3
goto nopy

:runpy
start "" /min cmd /c "timeout /t 2 >nul & start "" http://localhost:%PORT%/"
python server.py %PORT%
goto end

:runpy3
start "" /min cmd /c "timeout /t 2 >nul & start "" http://localhost:%PORT%/"
py server.py %PORT%
goto end

:nopy
echo.
echo   Python not found.
echo   Fallback: double-click index.html and open it with Edge.
echo   (mic, speech recognition and auto-sync will NOT work on file://)
echo.
start "" index.html
pause

:end
