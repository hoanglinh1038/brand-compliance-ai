# Deploys the app to Vercel from this folder (no GitHub needed), passing the needed variables from .env.local
# to the deployment itself (no interactive prompts).
# Run after `npx vercel login`:  powershell -ExecutionPolicy Bypass -File .\scripts\deploy-vercel.ps1
# DATABASE_URL, SEED_PASSWORD and worker settings are deliberately NOT sent to Vercel.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

$kv = @{}
Get-Content .env.local | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { $kv[$Matches[1]] = $Matches[2].Trim() } }
foreach ($n in "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY") {
  if (-not $kv[$n]) { throw "$n is empty in .env.local" }
}

$public = @("NEXT_PUBLIC_SUPABASE_URL=$($kv['NEXT_PUBLIC_SUPABASE_URL'])", "NEXT_PUBLIC_SUPABASE_ANON_KEY=$($kv['NEXT_PUBLIC_SUPABASE_ANON_KEY'])")
$runtime = $public + @("SUPABASE_SERVICE_ROLE_KEY=$($kv['SUPABASE_SERVICE_ROLE_KEY'])", "AI_PROVIDER=mock", "APP_TIMEZONE=Asia/Ho_Chi_Minh")

$args = @("--yes", "vercel@68.9.0", "deploy", "--prod", "--yes")
foreach ($e in $public) { $args += @("--build-env", $e) }
foreach ($e in $runtime) { $args += @("--env", $e) }

& npx.cmd @args
if ($LASTEXITCODE -ne 0) { throw "vercel deploy failed" }
