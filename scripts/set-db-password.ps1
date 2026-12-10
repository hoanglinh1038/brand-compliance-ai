# Asks for the Supabase database password (hidden input) and puts it into DATABASE_URL in .env.local.
# The password is URL-encoded, so characters like @ # / ? are safe. Nothing is printed.
$envFile = Join-Path (Split-Path $PSScriptRoot -Parent) ".env.local"
$secure = Read-Host "Supabase database password (hidden)" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if ([string]::IsNullOrEmpty($plain)) { Write-Host "No password entered; nothing changed."; exit 1 }
$encoded = [Uri]::EscapeDataString($plain)

$lines = [IO.File]::ReadAllLines($envFile)
$found = $false
for ($i = 0; $i -lt $lines.Length; $i++) {
  if ($lines[$i] -match '^DATABASE_URL=postgresql://([^:]+):[^@]*@(.+)$') {
    $lines[$i] = "DATABASE_URL=postgresql://$($Matches[1]):$encoded@$($Matches[2])"
    $found = $true
  }
}
if (-not $found) { Write-Host "No DATABASE_URL=postgresql://... line found in .env.local"; exit 1 }
[IO.File]::WriteAllLines($envFile, $lines, (New-Object Text.UTF8Encoding $false))
Write-Host "Saved. DATABASE_URL in .env.local now has your password."
