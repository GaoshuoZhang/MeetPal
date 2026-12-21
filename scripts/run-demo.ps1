$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$DemoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $DemoRoot
$DemoData = Join-Path $DemoRoot '.demo-data'
$NodeVersion = '24.20.0'
$NodeArchiveHash = '6cac9ffbca8f6a47091e4b5c772e0606049c3871cb67d900c0cedde630e545ba'

function Assert-PortAvailable([int] $Port) {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
  try { $listener.Start() }
  catch { throw "本机端口 $Port 已被占用。请关闭占用该端口的程序后重试；脚本不会结束其他程序。" }
  finally { $listener.Stop() }
}
function Run-Pnpm([string[]] $Arguments) {
  & $script:Corepack 'pnpm' @Arguments
  if ($LASTEXITCODE -ne 0) { throw "依赖或构建步骤失败（退出码 $LASTEXITCODE），请检查上方输出及网络。" }
}

$demoLock = $null
try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw '演示版需要 64 位 Windows。' }
  foreach ($port in @(14310, 14311, 14312)) { Assert-PortAvailable $port }
  New-Item -ItemType Directory -Force -Path $DemoData | Out-Null
  try {
    $demoLock = [System.IO.File]::Open((Join-Path $DemoData 'startup.lock'), [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
  } catch { throw '演示版正在启动或运行，请等待原窗口完成；脚本不会重复初始化数据库。' }
  $existingDb = Join-Path $DemoData 'meetpal-demo.db'
  $keyFile = Join-Path $DemoData 'system-key.txt'
  if (-not (Test-Path -LiteralPath $keyFile)) {
    if ((Test-Path -LiteralPath $existingDb) -and (Get-Item -LiteralPath $existingDb).Length -gt 0) {
      throw '已有演示数据库但缺少 system-key.txt。请恢复对应密钥；脚本不会覆盖已有数据。'
    }
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [System.IO.File]::WriteAllText($keyFile, ([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()))
  }
  $demoKey = ([System.IO.File]::ReadAllText($keyFile)).Trim()
  if ($demoKey -notmatch '^[0-9a-fA-F]{64}$') { throw '演示密钥格式不正确，请恢复原有 system-key.txt。' }

  $nodePath = $null
  $corepackPath = $null
  $existingNode = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($existingNode) {
    $candidate = $existingNode.Source
    $version = & $candidate '-p' 'process.versions.node' 2>$null
    $candidateCorepack = Join-Path (Split-Path -Parent $candidate) 'corepack.cmd'
    if ($LASTEXITCODE -eq 0 -and $version -match '^24\.' -and (Test-Path -LiteralPath $candidateCorepack)) {
      $nodePath = $candidate
      $corepackPath = $candidateCorepack
    }
  }
  if (-not $nodePath) {
    $runtimeDir = Join-Path $DemoData 'runtime'
    $locationFile = Join-Path $runtimeDir 'node-location.txt'
    $installName = if (Test-Path -LiteralPath $locationFile) { ([System.IO.File]::ReadAllText($locationFile)).Trim() } else { '' }
    if ($installName -notmatch '^install-[0-9a-f]{32}$') { $installName = 'missing' }
    $nodeDir = Join-Path (Join-Path $runtimeDir $installName) "node-v$NodeVersion-win-x64"
    $nodePath = Join-Path $nodeDir 'node.exe'
    $corepackPath = Join-Path $nodeDir 'corepack.cmd'
    if (-not (Test-Path -LiteralPath $nodePath) -or -not (Test-Path -LiteralPath $corepackPath)) {
      New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
      $archive = Join-Path $runtimeDir "node-v$NodeVersion-win-x64.zip"
      Write-Host '首次启动：正在下载 Node.js 运行环境，请保持网络连接...'
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip" -OutFile $archive
      $hashStream = [System.IO.File]::OpenRead($archive)
      $sha = [System.Security.Cryptography.SHA256]::Create()
      try { $actualHash = [BitConverter]::ToString($sha.ComputeHash($hashStream)).Replace('-', '').ToLowerInvariant() }
      finally { $sha.Dispose(); $hashStream.Dispose() }
      if ($actualHash -ne $NodeArchiveHash) { throw 'Node.js 下载校验失败，请检查网络后重试。' }
      $installName = 'install-' + [Guid]::NewGuid().ToString('N')
      $installDir = Join-Path $runtimeDir $installName
      New-Item -ItemType Directory -Path $installDir | Out-Null
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      [System.IO.Compression.ZipFile]::ExtractToDirectory($archive, $installDir)
      $nodeDir = Join-Path $installDir "node-v$NodeVersion-win-x64"
      $nodePath = Join-Path $nodeDir 'node.exe'
      $corepackPath = Join-Path $nodeDir 'corepack.cmd'
      if (-not (Test-Path -LiteralPath $nodePath) -or -not (Test-Path -LiteralPath $corepackPath)) { throw '下载的 Node.js 运行环境不完整。' }
      [System.IO.File]::WriteAllText($locationFile, $installName)
    }
  }
  if (-not (Test-Path -LiteralPath $nodePath) -or -not (Test-Path -LiteralPath $corepackPath)) { throw 'Node.js 或 Corepack 不完整，请检查网络后重试。' }
  $env:Path = "$(Split-Path -Parent $nodePath);$env:Path"
  $script:Corepack = $corepackPath
  $env:COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
  $env:MEETPAL_DEMO = '1'
  $env:MEETPAL_DEMO_DATABASE_URL = 'file:../../.demo-data/meetpal-demo.db'
  $env:MEETPAL_DEMO_API_PORT = '14310'
  $env:DATABASE_URL = 'mysql://demo:demo@127.0.0.1:3307/demo_unused'
  $env:SYSTEM_CONFIG_KEY = $demoKey
  $env:ADMIN_USERNAME = 'admin'
  $env:ADMIN_PASSWORD = 'MeetPalDemo2026!'
  $env:NODE_ENV = 'development'
  $env:APP_ORIGINS = 'http://127.0.0.1:14311,http://127.0.0.1:14312'
  $env:TRUST_PROXY = ''

  Write-Host '正在检查依赖；首次启动需要下载，可能需要几分钟...'
  Run-Pnpm -Arguments @('install', '--frozen-lockfile')
  & $nodePath 'scripts/check-demo-schema.mjs'
  if ($LASTEXITCODE -ne 0) { throw '演示数据库结构检查失败。' }
  $newDb = -not (Test-Path -LiteralPath $existingDb)
  $emptyDb = $newDb -or (Get-Item -LiteralPath $existingDb -ErrorAction SilentlyContinue).Length -eq 0
  if ($newDb) { New-Item -ItemType File -Path $existingDb | Out-Null }
  Write-Host '正在准备独立 SQLite 数据库...'
  Run-Pnpm -Arguments @('--filter', '@meetpal/api', 'exec', 'prisma', 'db', 'push', '--config', 'prisma.demo.config.ts')
  Run-Pnpm -Arguments @('--filter', '@meetpal/api', 'exec', 'prisma', 'generate', '--config', 'prisma.config.ts')
  Run-Pnpm -Arguments @('--filter', '@meetpal/api', 'exec', 'prisma', 'generate', '--config', 'prisma.demo.config.ts')
  Run-Pnpm -Arguments @('--filter', '@meetpal/domain', 'build')
  $marker = Join-Path $DemoData 'seed-ready'
  if ($emptyDb -or -not (Test-Path -LiteralPath $marker)) {
    Write-Host '正在创建本地演示账号和示例活动...'
    Run-Pnpm -Arguments @('--filter', '@meetpal/api', 'seed')
    [System.IO.File]::WriteAllText($marker, 'initial seed completed')
  }
  Write-Host '正在构建客户端、运营后台和接口...'
  $env:NODE_ENV = 'production'
  try { Run-Pnpm -Arguments @('-r', 'run', 'build') }
  finally { $env:NODE_ENV = 'development' }
  & $nodePath 'scripts/demo-server.mjs'
  if ($LASTEXITCODE -ne 0) { throw "演示服务已停止（退出码 $LASTEXITCODE）。" }
} catch {
  Write-Host "`n启动失败：$($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($null -ne $demoLock) { $demoLock.Dispose() }
}
