@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if not exist "frontend\dist\index.html" (
  call npm.cmd --prefix frontend run build
  if errorlevel 1 goto setup
)
cd /d "%~dp0backend"
echo XuanShu: http://127.0.0.1:8018/login
echo Press Ctrl+C to stop the local server.
"%~dp0.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8018
if errorlevel 1 pause
exit /b

:setup
echo Install the project dependencies as described in README.md.
pause
exit /b 1
