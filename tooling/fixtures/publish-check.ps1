$ErrorActionPreference = 'Stop'
$calls = [Collections.Generic.List[string]]::new()
$originalDockerConfig = $env:DOCKER_CONFIG
$fixtureDigest = 'sha256:' + ('a' * 64)

function aws {
  $global:LASTEXITCODE = 0
  $calls.Add('aws ' + ($args -join ' '))
  if ($args[0] -eq 'sts') { return '987653905830' }
  if ($args[1] -eq 'get-login-password') { return 'fixture-token' }
  if ($args[1] -eq 'describe-images') { return $fixtureDigest }
  throw 'Unexpected AWS fixture command.'
}

function docker {
  $global:LASTEXITCODE = 0
  $calls.Add('docker ' + ($args -join ' '))
  foreach ($line in $input) { }
  if ($args[0] -eq 'image') { return 'fixture-image-id' }
}

$publishScript = Join-Path $PSScriptRoot '../../deploy/publish-image.ps1'
$output = & $publishScript -Profile fixture -LocalImage tracker-fixture -Tag release-tools-fixture
if ($calls | Where-Object { $_ -like 'docker build *' }) { throw 'The validated image was rebuilt.' }
if (-not ($calls | Where-Object { $_ -like 'docker tag tracker-fixture *' })) { throw 'The existing image was not selected.' }
if (-not ($calls | Where-Object { $_ -like 'docker push *' })) { throw 'The publication command was not exercised.' }
if (-not (($output -join "`n").Contains($fixtureDigest))) { throw 'The ECR digest was not returned.' }
if ($env:DOCKER_CONFIG -ne $originalDockerConfig) { throw 'Authentication environment was not restored.' }
Write-Output 'PASS simulated publication reuses the validated image and reports the digest without real AWS calls.'
