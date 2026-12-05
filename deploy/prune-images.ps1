param(
  [Parameter(Mandatory = $true)][string]$Profile,
  [Parameter(Mandatory = $true)][string]$ActiveDigest,
  [string]$PreviousDigest,
  [switch]$Execute
)

$ErrorActionPreference = 'Stop'
foreach ($digest in @($ActiveDigest, $PreviousDigest) | Where-Object { $_ }) {
  if ($digest -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Invalid protected image digest.' }
}

$raw = aws ecr describe-images --region sa-east-1 --repository-name tracker-bot --profile $Profile --output json
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect repository images.' }
$images = @((($raw -join "`n") | ConvertFrom-Json).imageDetails)
if ($ActiveDigest -notin $images.imageDigest) { throw 'The active digest must exist; cleanup refused.' }
if ($PreviousDigest -and $PreviousDigest -notin $images.imageDigest) { throw 'The rollback digest must exist; cleanup refused.' }

$protected = @($ActiveDigest, $PreviousDigest) | Where-Object { $_ } | Select-Object -Unique
$recent = @($images | Where-Object { $_.imageDigest -notin $protected } | Sort-Object imagePushedAt -Descending | Select-Object -First 3)
$retained = @($protected) + @($recent.imageDigest)
$expired = @($images | Where-Object { $_.imageDigest -notin $retained })

foreach ($image in $expired) {
  if (-not $Execute) {
    Write-Output "Would delete $($image.imageDigest)"
    continue
  }

  $deletion = aws ecr batch-delete-image --region sa-east-1 --repository-name tracker-bot --profile $Profile --image-ids "imageDigest=$($image.imageDigest)" --output json
  if ($LASTEXITCODE -ne 0) { throw 'Image cleanup failed.' }
  if ((($deletion -join "`n") | ConvertFrom-Json).failures.Count -gt 0) { throw 'ECR reported a deletion failure.' }
  Write-Output "Deleted $($image.imageDigest)"
}

Write-Output "Cleanup candidates: $($expired.Count). Active and rollback images were protected."
