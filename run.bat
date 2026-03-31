@echo off
setlocal enabledelayedexpansion

set BACKEND_PORT=5002
set FRONTEND_PORT=8080
set DB_PATH=%~dp0backend\db_data

echo [RERDMS] Checking dependencies...

REM --- Cleanup previous hanging processes to prevent terminal unresponsiveness ---
echo [RERDMS] Cleaning up old sessions...
taskkill /F /IM node.exe >nul 2>&1
taskkill /F /IM mongod.exe >nul 2>&1
timeout /t 1 /nobreak > nul

REM --- Check if MongoDB bin is in common Windows install locations ---
if not defined MONGOD_PATH (
    if exist "C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe" (
        set "PATH=%PATH%;C:\Program Files\MongoDB\Server\8.2\bin"
    ) else if exist "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" (
        set "PATH=%PATH%;C:\Program Files\MongoDB\Server\7.0\bin"
    ) else if exist "C:\Program Files\MongoDB\Server\6.0\bin\mongod.exe" (
        set "PATH=%PATH%;C:\Program Files\MongoDB\Server\6.0\bin"
    )
)

where node >nul 2>&1 || (echo [RERDMS ERROR] Node.js not found. See REQUIREMENTS.md & exit /b 1)
where mongod >nul 2>&1 || (echo [RERDMS ERROR] MongoDB not found. See REQUIREMENTS.md & exit /b 1)

echo [RERDMS] Starting MongoDB...
if not exist "%DB_PATH%" mkdir "%DB_PATH%"
start /b mongod --dbpath "%DB_PATH%" --bind_ip 127.0.0.1 > nul 2>&1

echo [RERDMS] Waiting for MongoDB to be ready...
timeout /t 4 /nobreak > nul

echo [RERDMS] Installing backend dependencies...
cd /d "%~dp0backend"
call npm install --silent

echo [RERDMS] Seeding database...
node seed.js

echo [RERDMS] Starting backend on port %BACKEND_PORT%...
start /b node server.js > ..\backend_output.log 2>&1

cd /d "%~dp0frontend"
echo [RERDMS] Starting frontend on port %FRONTEND_PORT%...
start /b npx -y http-server -p %FRONTEND_PORT% > ..\frontend_output.log 2>&1

timeout /t 3 /nobreak > nul
echo [RERDMS] Opening browser...
start http://localhost:%FRONTEND_PORT%

echo [RERDMS] ────────────────────────────────────────────────
echo [RERDMS]   RERDMS is RUNNING
echo [RERDMS]   Backend  → http://localhost:%BACKEND_PORT%
echo [RERDMS]   Frontend → http://localhost:%FRONTEND_PORT%
echo [RERDMS]   Logs     → backend_output.log / frontend_output.log
echo [RERDMS]   Press Ctrl+C to stop (then use taskkill /f /im node.exe if needed).
echo [RERDMS] ────────────────────────────────────────────────
pause
