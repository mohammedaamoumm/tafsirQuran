<#
.SYNOPSIS
Launches the Tafsir Quran web app locally with automatic setup.

.DESCRIPTION
Checks Node.js 20+, installs npm dependencies when needed, starts the local server,
waits for /api/health, and opens the app in the default browser.
If the app is already running on the selected port, it just opens it.
Windows users can double-click Start-TafsirQuran.cmd for a one-click launch.

.PARAMETER Port
Local port for the Node.js server. Defaults to the PORT environment variable or 3000.

.PARAMETER DatabaseUrl
Optional PostgreSQL connection string for this run. When omitted, the app uses
the local data/quran.json catalog and browser localStorage fallback.

.PARAMETER UseDocker
Runs scripts/setup-postgres.ps1 instead, starting the Docker Compose stack
(PostgreSQL + app) on the PORT from .env.docker (3001 by default).

.PARAMETER NoBrowser
Does not open the default browser automatically.

.PARAMETER SkipInstall
Does not run npm install automatically.

.PARAMETER SkipPrerequisites
Does not try to install Node.js automatically with winget when missing.

.EXAMPLE
.\Start-TafsirQuran.ps1

.EXAMPLE
.\Start-TafsirQuran.ps1 -Port 3010 -NoBrowser

.EXAMPLE
.\Start-TafsirQuran.ps1 -UseDocker
#>
[CmdletBinding()]
param(
  [int]$Port = 0,
  [string]$DatabaseUrl = "",
  [switch]$UseDocker,
  [switch]$NoBrowser,
  [switch]$SkipInstall,
  [switch]$SkipPrerequisites
)

$ErrorActionPreference = "Stop"
$repoRoot = $PSScriptRoot

function Write-Info {
  param([string]$Message)
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Success {
  param([string]$Message)
  Write-Host $Message -ForegroundColor Green
}

function Invoke-NativeChecked {
  param(
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$FailureMessage
  )

  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $FilePath @Arguments
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }

  if ($exitCode -ne 0) {
    throw "$FailureMessage (exit code $exitCode)."
  }
}

function Test-AppHealth {
  param([string]$HealthUri)

  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $health = Invoke-RestMethod -Uri $HealthUri -Method Get -TimeoutSec 2
  } catch {
    return $null
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }

  if ($health -and ($health.status -eq "ok" -or $health.status -eq "degraded") -and $health.storage) {
    return $health
  }
  return $null
}

function Get-PortOwnerInfo {
  param([int]$LocalPort)

  try {
    $connection = Get-NetTCPConnection -LocalPort $LocalPort -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1
    if (-not $connection) {
      return $null
    }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($connection.OwningProcess)" -ErrorAction SilentlyContinue
    if ($process) {
      return "$($process.Name) (PID $($process.ProcessId))"
    }
    return "PID $($connection.OwningProcess)"
  } catch {
    return $null
  }
}

function Open-AppBrowser {
  param([string]$Url)

  if ($NoBrowser) {
    return
  }

  try {
    Start-Process $Url
  } catch {
    Write-Host "Could not open the browser automatically. Open this address manually: $Url" -ForegroundColor Yellow
  }
}

function Refresh-ProcessPath {
  $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $parts = @()
  if ($machinePath) { $parts += $machinePath }
  if ($userPath) { $parts += $userPath }
  if ($parts.Count -gt 0) {
    $env:Path = $parts -join ";"
  }
}

function Find-NodeExecutable {
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $command) {
    $command = Get-Command node -ErrorAction SilentlyContinue
  }
  if (-not $command) {
    return $null
  }
  return $command.Source
}

function Get-NodeMajorVersion {
  param([string]$NodeExecutable)

  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $rawVersion = & $NodeExecutable -v 2>$null
    $exitCode = $LASTEXITCODE
  } catch {
    return 0
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }

  if ($exitCode -ne 0 -or -not $rawVersion) {
    return 0
  }
  $versionText = ([string]($rawVersion | Select-Object -First 1)).Trim().TrimStart("v")
  $parts = $versionText.Split(".")
  if ($parts.Length -eq 0) {
    return 0
  }
  $major = 0
  if (-not [int]::TryParse($parts[0], [ref]$major)) {
    return 0
  }
  return $major
}

function Find-NpmCommand {
  param([string]$NodeExecutable)

  $command = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if (-not $command) {
    $command = Get-Command npm -ErrorAction SilentlyContinue
  }
  if ($command) {
    return $command.Source
  }
  if ($NodeExecutable) {
    $siblingNpm = Join-Path (Split-Path -Parent $NodeExecutable) "npm.cmd"
    if (Test-Path $siblingNpm) {
      return $siblingNpm
    }
  }
  return $null
}

function Invoke-DockerLaunch {
  $setupScript = Join-Path $repoRoot "scripts\setup-postgres.ps1"
  if (-not (Test-Path $setupScript)) {
    throw "Docker setup script was not found at $setupScript."
  }

  Write-Info "Starting Docker Compose stack (PostgreSQL + app). This may take a few minutes on the first run."
  & $setupScript

  $dockerPort = 3001
  $envDockerPath = Join-Path $repoRoot ".env.docker"
  if (Test-Path $envDockerPath) {
    $envDockerContents = Get-Content $envDockerPath -Raw
    $portMatch = [regex]::Match($envDockerContents, "(?m)^PORT=(\d+)\s*$")
    if ($portMatch.Success) {
      $dockerPort = [int]$portMatch.Groups[1].Value
    }
  }

  $dockerUrl = "http://localhost:$dockerPort"
  Write-Success "Tafsir Quran (Docker + PostgreSQL) is running at $dockerUrl"
  Open-AppBrowser -Url $dockerUrl
}

try {
  # Validate and resolve port before any setup work.
  $resolvedPort = 3000
  if ($env:PORT) {
    $environmentPort = 0
    if (-not [int]::TryParse($env:PORT, [ref]$environmentPort) -or $environmentPort -lt 1 -or $environmentPort -gt 65535) {
      throw "The PORT environment variable must be a number between 1 and 65535. Current value: '$($env:PORT)'."
    }
    $resolvedPort = $environmentPort
  }
  if ($Port -ne 0) {
    if ($Port -lt 1 -or $Port -gt 65535) {
      throw "-Port must be a number between 1 and 65535."
    }
    $resolvedPort = $Port
  }

  if ($UseDocker) {
    Invoke-DockerLaunch
    exit 0
  }

  $env:PORT = [string]$resolvedPort
  if ($DatabaseUrl) {
    $env:DATABASE_URL = $DatabaseUrl
    Write-Info "Using the supplied DATABASE_URL; PostgreSQL will be used when reachable."
  }

  $appUrl = "http://localhost:$resolvedPort"
  $healthUri = "$appUrl/api/health"

  # If the app is already running, opening it is enough.
  $existingHealth = Test-AppHealth -HealthUri $healthUri
  if ($existingHealth) {
    Write-Success "Tafsir Quran is already running at $appUrl (storage: $($existingHealth.storage), status: $($existingHealth.status))."
    Open-AppBrowser -Url $appUrl
    exit 0
  }

  $portOwner = Get-PortOwnerInfo -LocalPort $resolvedPort
  if ($portOwner) {
    throw "Port $resolvedPort is already in use by $portOwner. Close that program or launch with another port, for example: .\Start-TafsirQuran.ps1 -Port 3010"
  }

  Write-Info "Checking Node.js 20+..."
  $nodeExecutable = Find-NodeExecutable
  $nodeMajor = 0
  if ($nodeExecutable) {
    $nodeMajor = Get-NodeMajorVersion -NodeExecutable $nodeExecutable
  }

  if (-not $nodeExecutable -or $nodeMajor -lt 20) {
    if ($nodeExecutable -and $nodeMajor -gt 0) {
      Write-Info "Node.js $nodeMajor was found, but Node.js 20 or newer is required."
    } else {
      Write-Info "Node.js was not found."
    }

    if ($SkipPrerequisites) {
      throw "Install Node.js 20 or newer from https://nodejs.org/en/download, then run this launcher again."
    }

    $wingetCommand = Get-Command winget.exe -ErrorAction SilentlyContinue
    if (-not $wingetCommand) {
      $wingetCommand = Get-Command winget -ErrorAction SilentlyContinue
    }
    if (-not $wingetCommand) {
      throw "Node.js 20 or newer is required. Automatic installation needs winget. Install Node.js from https://nodejs.org/en/download, then run this launcher again."
    }

    Write-Info "Trying to install Node.js LTS automatically with winget. Approve any Windows prompt if asked..."
    Invoke-NativeChecked -FilePath $wingetCommand.Source -Arguments @(
      "install",
      "--id", "OpenJS.NodeJS.LTS",
      "-e",
      "--source", "winget",
      "--accept-source-agreements",
      "--accept-package-agreements"
    ) -FailureMessage "Automatic Node.js installation failed. Install Node.js 20+ from https://nodejs.org/en/download"

    Refresh-ProcessPath
    $nodeExecutable = Find-NodeExecutable
    $nodeMajor = 0
    if ($nodeExecutable) {
      $nodeMajor = Get-NodeMajorVersion -NodeExecutable $nodeExecutable
    }
    if (-not $nodeExecutable -or $nodeMajor -lt 20) {
      throw "Node.js 20+ is still unavailable after installation. Close and reopen this window, or install from https://nodejs.org/en/download."
    }
  }

  $npmCommand = Find-NpmCommand -NodeExecutable $nodeExecutable
  if (-not $npmCommand) {
    throw "npm was not found alongside Node.js. Reinstall Node.js 20+ from https://nodejs.org/en/download, then try again."
  }
  Write-Info "Node.js $nodeMajor and npm are available."

  # Install/update dependencies when node_modules is missing or manifests are newer.
  $nodeModulesPath = Join-Path $repoRoot "node_modules"
  $installStampPath = Join-Path $nodeModulesPath ".package-lock.json"
  $needsInstall = -not (Test-Path $nodeModulesPath) -or -not (Test-Path $installStampPath)

  if (-not $needsInstall) {
    $stampTime = (Get-Item $installStampPath).LastWriteTimeUtc
    foreach ($manifestName in @("package.json", "package-lock.json")) {
      $manifestPath = Join-Path $repoRoot $manifestName
      if ((Test-Path $manifestPath) -and ((Get-Item $manifestPath).LastWriteTimeUtc -gt $stampTime)) {
        $needsInstall = $true
      }
    }
  }

  if ($needsInstall) {
    if ($SkipInstall) {
      throw "Dependencies are missing or out of date. Run 'npm install' in $repoRoot, or omit -SkipInstall."
    }
    Write-Info "Installing project dependencies. This is needed only on first run or after updates..."
    Push-Location $repoRoot
    try {
      Invoke-NativeChecked -FilePath $npmCommand -Arguments @("install", "--no-audit", "--no-fund") -FailureMessage "npm install failed"
    } finally {
      Pop-Location
    }
    Write-Info "Dependencies are ready."
  }

  if (-not (Test-Path (Join-Path $repoRoot "server.js"))) {
    throw "server.js was not found in $repoRoot."
  }

  Write-Info "Starting Tafsir Quran at $appUrl ..."
  $serverProcess = $null
  try {
    $serverProcess = Start-Process -FilePath $nodeExecutable -ArgumentList @("server.js") -WorkingDirectory $repoRoot -NoNewWindow -PassThru
    $deadline = (Get-Date).AddSeconds(40)
    $health = $null
    while ((Get-Date) -lt $deadline) {
      if ($serverProcess.HasExited) {
        break
      }
      $health = Test-AppHealth -HealthUri $healthUri
      if ($health) {
        break
      }
      Start-Sleep -Milliseconds 350
    }

    if (-not $health) {
      if ($serverProcess.HasExited) {
        $serverProcess.Refresh()
        $earlyExitCode = $serverProcess.ExitCode
        $codeText = ""
        if ($null -ne $earlyExitCode) {
          $codeText = " (exit code $earlyExitCode)"
        }
        throw "The server stopped during startup$codeText. Review the messages above."
      }
      throw "The server did not become ready within 40 seconds at $healthUri."
    }

    Write-Host ""
    Write-Success "Tafsir Quran is running at $appUrl"
    Write-Host "Storage mode: $($health.storage) (health: $($health.status))"
    Write-Host "Press Ctrl+C in this window, or close it, to stop the server."
    Write-Host ""

    Open-AppBrowser -Url $appUrl
    $serverProcess.WaitForExit()
    $serverProcess.Refresh()
    $serverExitCode = $serverProcess.ExitCode
    if ($null -ne $serverExitCode -and $serverExitCode -ne 0) {
      throw "The server exited with code $serverExitCode."
    }
  } finally {
    if ($serverProcess -and -not $serverProcess.HasExited) {
      try {
        $serverProcess.Kill()
      } catch {
      }
    }
  }
} catch {
  Write-Host ""
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
