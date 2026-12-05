param(
  [Parameter(Mandatory = $true)][string]$Profile,
  [string]$ImageArchive,
  [string]$CranePath = 'crane',
  [string]$Tag
)

$ErrorActionPreference = 'Stop'
$repository = '987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot'
$registry = '987653905830.dkr.ecr.sa-east-1.amazonaws.com'
$root = Split-Path $PSScriptRoot -Parent
$nodeVersion = (Get-Content -Raw -LiteralPath (Join-Path $root '.node-version')).Trim()
$revision = (git -C $root rev-parse --short=12 HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the source revision.' }
if (-not $Tag) {
  $sourceDirty = @(git -C $root status --porcelain).Count -gt 0
  $dirtySuffix = if ($sourceDirty) { '-dirty' } else { '' }
  $Tag = 'release-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ') + '-' + $revision + $dirtySuffix
}
$previousDockerConfig = $env:DOCKER_CONFIG
$temporaryRoot = [IO.Path]::GetTempPath()
$authDirectory = Join-Path $temporaryRoot ('tracker-ecr-' + [guid]::NewGuid().ToString('N'))

function Assert-TrackerCommand {
  if ($LASTEXITCODE -ne 0) { throw 'The previous deployment command failed.' }
}

if ($Tag -notmatch '^release-[a-zA-Z0-9_.-]+$') { throw 'Invalid immutable release tag.' }

try {
  New-Item -ItemType Directory -Path $authDirectory | Out-Null
  $env:DOCKER_CONFIG = $authDirectory
  $account = aws sts get-caller-identity --profile $Profile --query Account --output text
  Assert-TrackerCommand
  if ($account.Trim() -ne '987653905830') { throw 'Wrong AWS account.' }

  if ($ImageArchive) {
    aws ecr get-login-password --region sa-east-1 --profile $Profile | & $CranePath auth login $registry --username AWS --password-stdin
    Assert-TrackerCommand
    & $CranePath push $ImageArchive "${repository}:$Tag"
    Assert-TrackerCommand
  } else {
    docker build --platform linux/amd64 --build-arg "NODE_VERSION=$nodeVersion" --tag "${repository}:$Tag" $root
    Assert-TrackerCommand
    aws ecr get-login-password --region sa-east-1 --profile $Profile | docker login --username AWS --password-stdin $registry
    Assert-TrackerCommand
    docker push "${repository}:$Tag"
    Assert-TrackerCommand
  }

  Write-Output "Published ${repository}:$Tag. Record its ECR digest before deployment."
} finally {
  $env:DOCKER_CONFIG = $previousDockerConfig
  $resolvedAuth = [IO.Path]::GetFullPath($authDirectory)
  $resolvedTemp = [IO.Path]::GetFullPath($temporaryRoot).TrimEnd('\') + '\'
  if (-not $resolvedAuth.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe authentication cleanup path.' }
  if (Test-Path -LiteralPath $resolvedAuth) { Remove-Item -LiteralPath $resolvedAuth -Recurse -Force }
}
