@echo off
rem Builds dist\ComandaImpressao.exe. Needs Python 3.13 x64 from python.org and internet for pip.
rem The window stays open at the end. A script sets NOPAUSE=1 so it does not wait there.
setlocal
cd /d "%~dp0"
call :build
set RESULT=%errorlevel%
if not defined NOPAUSE pause
exit /b %RESULT%

:build
py -3.13 -m venv .venv || exit /b 1
.venv\Scripts\python -m pip install pyinstaller==6.22.3 || exit /b 1
.venv\Scripts\pyinstaller --noconfirm --clean --onefile --noconsole --icon icon.ico --add-data "icon.ico;." --name ComandaImpressao comanda_impressao.py || exit /b 1
echo.
echo Built %CD%\dist\ComandaImpressao.exe
exit /b 0
