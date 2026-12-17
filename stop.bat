@echo off
setlocal
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = (Get-Location).Path; $procs = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*devserver.ts*' -and $_.CommandLine -like ('*' + $root + '*') }; if (-not $procs) { Write-Host '[INFO] No dev server is running for this project.'; exit 0 }; foreach ($p in $procs) { Write-Host ('[INFO] Stopping node.exe PID ' + $p.ProcessId); Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 500; $still = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if ($still) { Write-Host '[WARN] Port 3000 is still in use by another process.'; exit 1 }; Write-Host '[OK] Dev server stopped.'"

if errorlevel 1 (
    echo [ERROR] Failed to stop the dev server.
    pause
    exit /b 1
)

echo.
echo [OK] Done.
pause
endlocal
