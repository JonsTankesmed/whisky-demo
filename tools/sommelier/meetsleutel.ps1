#requires -Version 7
<#
  Eenmalig, door John zelf: maakt twee willekeurige geheimen voor de sommelier en zet ze in Supabase.
    WS_SOMMELIER_ZOUT            voor het hashen van bezoekers (nergens anders bewaard)
    WS_SOMMELIER_PROEF_SLEUTEL   voor de meting; ook versleuteld op deze computer bewaard, alleen leesbaar
                                 voor dit Windows-account (uit\proefsleutel.txt, niet in de repo)
  De waarden komen niet op het scherm. Gebruikt de Supabase-CLI waarmee je al bent ingelogd.
  Opnieuw uitvoeren vervangt beide geheimen.

  Gebruik vanuit de map whisky-demo:  .\tools\sommelier\meetsleutel.ps1
#>
param([ValidatePattern('^[a-z]{20}$')][string]$ProjectRef = 'fbtsezpjutzhvjodexpa')
$ErrorActionPreference = 'Stop'
function New-Geheim { $b = [byte[]]::new(32); [Security.Cryptography.RandomNumberGenerator]::Fill($b); [Convert]::ToHexString($b).ToLower() }

$uit = Join-Path $PSScriptRoot 'uit'
New-Item -ItemType Directory -Force $uit | Out-Null
$proef = New-Geheim
$tijdelijk = Join-Path ([IO.Path]::GetTempPath()) ("ws-" + [guid]::NewGuid().ToString('N') + '.env')
try {
  [IO.File]::WriteAllText($tijdelijk, "WS_SOMMELIER_ZOUT=$(New-Geheim)`nWS_SOMMELIER_PROEF_SLEUTEL=$proef`n")
  Push-Location (Join-Path $PSScriptRoot '..\..')
  try { npx --no-install supabase secrets set --env-file $tijdelijk "--remote=$ProjectRef" --yes | Out-Null; $code = $LASTEXITCODE } finally { Pop-Location }
  if ($code -ne 0) { throw "Supabase weigerde de geheimen (code $code). Er is lokaal niets bewaard." }
  ConvertTo-SecureString $proef -AsPlainText -Force | ConvertFrom-SecureString | Set-Content (Join-Path $uit 'proefsleutel.txt')
  Write-Host 'Klaar: beide geheimen staan in Supabase en de proefsleutel staat versleuteld op deze computer.' -ForegroundColor Green
}
finally {
  if (Test-Path $tijdelijk) { Remove-Item $tijdelijk -Force }
  Remove-Variable proef -ErrorAction SilentlyContinue
}
