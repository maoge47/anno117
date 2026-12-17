@echo off
setlocal
cd /d "%~dp0"
title Anno 117 Calculator

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Install Node.js 20.11 or newer from https://nodejs.org/
    pause
    exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>20 || (a===20 && b>=11) ? 0 : 1)"
if errorlevel 1 (
    echo [ERROR] Node.js 20.11 or newer is required. Current version:
    node --version
    pause
    exit /b 1
)

if not exist "node_modules\esbuild" (
    echo [INFO] Installing dependencies...
    call npm install --no-fund --no-audit
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo [INFO] Starting dev server at http://localhost:3000
echo [INFO] Press Ctrl+C to stop.
call npm run dev
if errorlevel 1 (
    echo.
    echo [ERROR] Server stopped with an error.
    pause
    exit /b 1
)

endlocal
