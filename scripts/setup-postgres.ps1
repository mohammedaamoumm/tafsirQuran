$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$composeFile = Join-Path $repositoryRoot "docker-compose.yml"
$envFile = Join-Path $repositoryRoot ".env.docker"
$envTemplate = Join-Path $repositoryRoot ".env.docker.example"

# Windows PowerShell turns a native command's stderr into a terminating error
# under "Stop", and Docker writes its progress there. Run Docker calls through
# this helper and check the exit code instead.
function Invoke-DockerCompose {
  param([string[]]$ComposeArguments)
  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & docker compose @ComposeArguments 2>&1 | ForEach-Object { Write-Host $_ }
    $composeExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
  return $composeExitCode
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker CLI is missing. Install Docker Desktop, start it, then run this script again."
}

$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& docker info --format "{{.ServerVersion}}" 2>&1 | Out-Null
$dockerInfoExitCode = $LASTEXITCODE
$ErrorActionPreference = $previousErrorActionPreference
if ($dockerInfoExitCode -ne 0) {
  throw "Docker Desktop is installed but not running. Start it, then run this script again."
}

$envFileExists = Test-Path $envFile
if ($envFileExists) {
  $envContents = Get-Content $envFile -Raw
} else {
  $envContents = Get-Content $envTemplate -Raw
}

$passwordLine = [regex]::Match($envContents, "(?m)^POSTGRES_PASSWORD=(.*)$")
$passwordValue = if ($passwordLine.Success) { $passwordLine.Groups[1].Value.Trim() } else { "" }
$needsPassword = -not $envFileExists -or
  [string]::IsNullOrWhiteSpace($passwordValue) -or
  $passwordValue -eq "replace-with-a-long-random-hex-password"

if ($needsPassword) {
  $randomBytes = New-Object byte[] 32
  $randomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $randomGenerator.GetBytes($randomBytes)
  } finally {
    $randomGenerator.Dispose()
  }
  $password = ([BitConverter]::ToString($randomBytes)).Replace("-", "").ToLowerInvariant()
  if ($passwordLine.Success) {
    $envContents = [regex]::Replace(
      $envContents,
      "(?m)^POSTGRES_PASSWORD=.*$",
      "POSTGRES_PASSWORD=$password"
    )
  } else {
    $envContents = $envContents.TrimEnd() + "`r`nPOSTGRES_PASSWORD=$password`r`n"
  }
  [System.IO.File]::WriteAllText($envFile, $envContents, [System.Text.Encoding]::ASCII)
  Write-Output "Generated a local PostgreSQL password in .env.docker."
}

$composeExitCode = Invoke-DockerCompose @("--env-file", $envFile, "--file", $composeFile, "up", "--build", "--detach")
if ($composeExitCode -ne 0) {
  throw "Docker Compose failed to start. Check Docker Desktop and the output above."
}

$portMatch = [regex]::Match($envContents, "(?m)^PORT=(\d+)\s*$")
$port = if ($portMatch.Success) { [int]$portMatch.Groups[1].Value } else { 3001 }
$healthUri = "http://127.0.0.1:$port/api/health"
$deadline = (Get-Date).AddMinutes(4)
$health = $null
$lastHealthError = "The API has not reported PostgreSQL storage yet."

do {
  try {
    $currentHealth = Invoke-RestMethod -Uri $healthUri -TimeoutSec 4
    if ($currentHealth.status -eq "ok" -and $currentHealth.storage -eq "postgresql") {
      $health = $currentHealth
      break
    }
    $lastHealthError = "The API reports storage mode '$($currentHealth.storage)'."
  } catch {
    $lastHealthError = $_.Exception.Message
  }
  Start-Sleep -Seconds 2
} while ((Get-Date) -lt $deadline)

if (-not $health) {
  $null = Invoke-DockerCompose @("--env-file", $envFile, "--file", $composeFile, "ps")
  throw "PostgreSQL did not become ready at $healthUri. $lastHealthError"
}

Write-Output "PostgreSQL is ready and the Quran catalog is seeded."
Write-Output "Open http://localhost:$port"
