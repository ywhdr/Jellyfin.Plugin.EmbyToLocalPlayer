@echo off
chcp 65001 >nul
setlocal

set "BASE_DIR=%~dp0"
set "PY_EXE=%BASE_DIR%python_embed\python.exe"
set "MAIN_PY=%BASE_DIR%embyToLocalPlayer.py"
set "STARTUP_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\embyToLocalPlayer.vbs"

if not exist "%PY_EXE%" (
    echo [ERROR] python_embed\python.exe not found: "%PY_EXE%"
    pause
    exit /b 1
)

if not exist "%MAIN_PY%" (
    echo [ERROR] embyToLocalPlayer.py not found: "%MAIN_PY%"
    pause
    exit /b 1
)

echo [1/3] Writing startup VBS to:
echo       "%STARTUP_VBS%"
> "%STARTUP_VBS%" echo CreateObject("Wscript.Shell").Run """%PY_EXE%"" ""%MAIN_PY%""", 0, False

echo [2/3] Starting embyToLocalPlayer in background...
wscript.exe //nologo "%STARTUP_VBS%"
timeout /nobreak /t 3 >nul

echo [3/3] Verifying local daemon at http://127.0.0.1:58000/ ...
curl.exe --noproxy * -sf http://127.0.0.1:58000/ >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [OK] embyToLocalPlayer is running and registered for Windows startup!
) else (
    echo [WARN] Startup VBS was created, but http://127.0.0.1:58000/ did not respond yet.
    echo        Please check "%BASE_DIR%log.txt" or run embyToLocalPlayer_debug.bat option 1.
)

echo.
pause
