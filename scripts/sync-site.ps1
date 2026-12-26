# Mirrors www/ into site/play/ and verifies Cloudflare Pages' 25 MiB per-file limit.
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "www"
$dst = Join-Path $root "site\play"

if (Test-Path $dst) {
  Remove-Item $dst -Recurse -Force
}
Copy-Item $src -Destination $dst -Recurse -Force

$limit = 25 * 1024 * 1024
$files = Get-ChildItem -Path (Join-Path $root "site") -Recurse -File
$total = 0
$oversized = @()
foreach ($f in $files) {
  $total += $f.Length
  if ($f.Length -gt $limit) { $oversized += $f }
}

Write-Host ("Synced www/ -> site/play/ ({0} files, {1:N1} KB total)" -f $files.Count, ($total / 1KB))
if ($oversized.Count -gt 0) {
  Write-Warning "Files over 25 MiB Cloudflare Pages limit:"
  $oversized | ForEach-Object { Write-Warning " - $($_.FullName) ($([math]::Round($_.Length / 1MB, 2)) MiB)" }
} else {
  Write-Host "OK: All files in site/ are well under Cloudflare Pages' 25 MiB limit."
}
