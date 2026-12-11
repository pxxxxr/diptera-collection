$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8765
$bundledPython = "C:\Users\pxxxxr\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
$python = if (Test-Path $bundledPython) { $bundledPython } else { "python" }

$listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $listener) {
    Start-Process `
        -FilePath $python `
        -ArgumentList @((Join-Path $root "server.py"), "--port", "$port") `
        -WorkingDirectory $root `
        -WindowStyle Hidden
    Start-Sleep -Seconds 1
}

Start-Process "http://127.0.0.1:$port/"
