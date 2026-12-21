$ErrorActionPreference = 'Stop'
$DevRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $DevRoot
$devLock = $null
try {
  if (-not (Test-Path -LiteralPath (Join-Path $DevRoot '.env') -PathType Leaf)) {
    throw '找不到项目根目录 .env，请参考 .env.example 填写 MySQL 配置。脚本不会自动覆盖配置。'
  }
  $nodePath = $null
  $candidate = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($candidate) {
    $version = & $candidate.Source '-p' 'process.versions.node' 2>$null
    $corepack = Join-Path (Split-Path -Parent $candidate.Source) 'node_modules\corepack\dist\corepack.js'
    if ($LASTEXITCODE -eq 0 -and $version -match '^24\.' -and (Test-Path -LiteralPath $corepack)) { $nodePath = $candidate.Source }
  }
  if (-not $nodePath) {
    $runtimeRoot = Join-Path $DevRoot '.demo-data\runtime'
    $locationFile = Join-Path $runtimeRoot 'node-location.txt'
    if (Test-Path -LiteralPath $locationFile) {
      $installName = ([IO.File]::ReadAllText($locationFile)).Trim()
      if ($installName -match '^install-[0-9a-f]{32}$') {
        $candidateNode = Join-Path (Join-Path (Join-Path $runtimeRoot $installName) 'node-v24.20.0-win-x64') 'node.exe'
        $candidateCorepack = Join-Path (Split-Path -Parent $candidateNode) 'node_modules\corepack\dist\corepack.js'
        if ((Test-Path -LiteralPath $candidateNode) -and (Test-Path -LiteralPath $candidateCorepack)) { $nodePath = $candidateNode }
      }
    }
  }
  if (-not $nodePath) { throw '开发环境需要 Node.js 24 和 Corepack。请安装官方 Node.js 24，或先运行一次演示版准备运行环境。' }
  $env:Path = "$(Split-Path -Parent $nodePath);$env:Path"
  $lockDirectory = Join-Path $DevRoot '.dev-data'
  New-Item -ItemType Directory -Force -Path $lockDirectory | Out-Null
  try {
    $devLock = [IO.File]::Open((Join-Path $lockDirectory 'startup.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  } catch { throw '开发服务正在启动或运行，请使用已有窗口；脚本不会重复启动。' }
  & $nodePath (Join-Path $DevRoot 'scripts\start-dev.mjs')
  if ($LASTEXITCODE -ne 0) { throw "开发服务未能启动或异常退出（退出码 $LASTEXITCODE）。" }
} catch {
  Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($null -ne $devLock) { $devLock.Dispose() }
}
