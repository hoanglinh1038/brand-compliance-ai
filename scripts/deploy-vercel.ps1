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
$runtime = $public + @("SUPABASE_SERVICE_ROLE_KEY=$($kv['SUPABASE_SERVICE_ROLE_KEY'])", "APP_TIMEZONE=Asia/Ho_Chi_Minh")

# AI: the same mode as .env.local. "anthropic" needs ANTHROPIC_API_KEY; anything else falls back to mock.
$provider = if ($kv['AI_PROVIDER']) { $kv['AI_PROVIDER'].ToLower() } else { "mock" }
if ($provider -eq "anthropic") {
  if (-not $kv['ANTHROPIC_API_KEY']) { throw "AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty in .env.local" }
  $runtime += @("AI_PROVIDER=anthropic", "ANTHROPIC_API_KEY=$($kv['ANTHROPIC_API_KEY'])")
  foreach ($n in "AI_MODEL", "AI_EFFORT") { if ($kv[$n]) { $runtime += "$n=$($kv[$n])" } }
  Write-Host "AI: live Claude ($(if ($kv['AI_MODEL']) { $kv['AI_MODEL'] } else { 'default model' }))"
} else {
  $runtime += "AI_PROVIDER=mock"
  Write-Host "AI: demo scoring (mock)"
}

$args = @("--yes", "vercel@68.9.0", "deploy", "--prod", "--yes")
foreach ($e in $public) { $args += @("--build-env", $e) }
foreach ($e in $runtime) { $args += @("--env", $e) }

& npx.cmd @args
if ($LASTEXITCODE -ne 0) { throw "vercel deploy failed" }
