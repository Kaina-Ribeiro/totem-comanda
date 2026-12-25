@echo off
rem Builds dist\ComandaImpressao.exe. Needs Python 3.13 x64 from python.org and internet for pip.
setlocal
cd /d "%~dp0"
py -3.13 -m venv .venv || exit /b 1
.venv\Scripts\python -m pip install pyinstaller==6.22.3 || exit /b 1
.venv\Scripts\pyinstaller --noconfirm --clean --onefile --noconsole --name ComandaImpressao comanda_impressao.py || exit /b 1
echo.
echo Built %~dp0dist\ComandaImpressao.exe
