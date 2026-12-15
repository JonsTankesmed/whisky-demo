#requires -Version 7
<#
  Start de meting met de versleuteld bewaarde proefsleutel (zie meetsleutel.ps1). Kost API-tegoed, behalve met --droog.
  Alle opties gaan door naar meet.mjs, bijvoorbeeld:
    .\tools\sommelier\meet.ps1 --model alle --droog
    .\tools\sommelier\meet.ps1 --model opus --alleen a01,k01,r04 --naam proef --max-eur 1
#>
$ErrorActionPreference = 'Stop'
$bestand = Join-Path $PSScriptRoot 'uit\proefsleutel.txt'
if (-not (Test-Path $bestand)) { throw 'Geen proefsleutel gevonden. Voer eerst meetsleutel.ps1 uit.' }
$env:WS_SOMMELIER_PROEF_SLEUTEL = ConvertFrom-SecureString (Get-Content $bestand | ConvertTo-SecureString) -AsPlainText
# PowerShell leest a01,k01 als lijst; hier weer één waarde van maken.
$opties = @($args | ForEach-Object { if ($_ -is [array]) { $_ -join ',' } else { "$_" } })
try { node (Join-Path $PSScriptRoot 'meet.mjs') @opties; $code = $LASTEXITCODE }
finally { Remove-Item Env:WS_SOMMELIER_PROEF_SLEUTEL -ErrorAction SilentlyContinue }
exit $code
