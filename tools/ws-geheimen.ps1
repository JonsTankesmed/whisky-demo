<#
  Zet of verwijdert Edge Function-geheimen in een Supabase-project, zonder dat de waarden
  op het scherm, in een bestand of in de shellgeschiedenis komen.

  Alle invoer gaat via een verborgen prompt (Read-Host -AsSecureString). De waarden gaan rechtstreeks
  naar de Supabase Management API (https://api.supabase.com). Na afloop toont het script alleen
  de NAMEN van de WS_-geheimen die in het project staan, nooit de waarden.

  Nodig: een persoonlijk Supabase-toegangstoken (dashboard > Account > Access Tokens).
  Maak er een met een korte geldigheid (1 dag) en trek hem na gebruik weer in.

  Voorbeelden:
    # testwinkelsleutel in whiskysite-test zetten
    .\tools\ws-geheimen.ps1 -ProjectRef xcudokrmlhumgwfrqrqe
    # testwinkelsleutel uit Jacks hoofdproject halen
    .\tools\ws-geheimen.ps1 -ProjectRef bbchekepfyhudcacmhuk -Verwijder
#>
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-z]{20}$')][string]$ProjectRef,
  [string[]]$Namen = @('WS_LIGHTSPEED_KEY', 'WS_LIGHTSPEED_SECRET'),
  [switch]$Verwijder
)
$ErrorActionPreference = 'Stop'

function Read-Geheim([string]$Vraag) {
  $veilig = Read-Host -AsSecureString $Vraag
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($veilig)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

$api = "https://api.supabase.com/v1/projects/$ProjectRef/secrets"
$token = Read-Geheim 'Supabase access token (wordt niet getoond)'
if (-not $token) { throw 'Geen token ingevoerd.' }
# Vormcontrole zonder de waarde te tonen: projectsleutels (sb_secret_, sb_publishable_, eyJ...) werken hier niet.
if ($token -match '^(sb_secret_|sb_publishable_|eyJ)') {
  Write-Host ("Dit is een projectsleutel (lengte {0}), geen persoonlijk toegangstoken." -f $token.Length) -ForegroundColor Yellow
  Write-Host 'Maak er een aan via supabase.com/dashboard/account/tokens en kopieer hem in zijn geheel.' -ForegroundColor Yellow
  exit 1
}
$kop = @{ Authorization = "Bearer $token" }

# Eerst het token toetsen, pas daarna de geheimen vragen. Getoetst wordt op de geheimen zelf
# (namen lezen), zodat een token met alleen geheimrechten ook werkt.
try { Invoke-RestMethod -Method Get -Uri $api -Headers $kop | Out-Null }
catch {
  $code = $_.Exception.Response.StatusCode.value__
  if ($code -eq 401) { Write-Host 'Token afgewezen (401): ongeldig, verlopen of ingetrokken.' -ForegroundColor Red }
  else { Write-Host "Token werkt, maar mag de geheimen van project $ProjectRef niet lezen (HTTP $code). Nodig: Edge Functions secrets lezen en schrijven, voor dit project." -ForegroundColor Red }
  exit 1
}
Write-Host "Token geaccepteerd voor project $ProjectRef."

try {
  if ($Verwijder) {
    Write-Host "Verwijderen uit $ProjectRef : $($Namen -join ', ')"
    $body = ConvertTo-Json -InputObject @($Namen) -Compress
    Invoke-RestMethod -Method Delete -Uri $api -Headers $kop -ContentType 'application/json' -Body $body | Out-Null
  } else {
    $lijst = @()
    foreach ($n in $Namen) {
      $w = Read-Geheim "$n (wordt niet getoond)"
      if (-not $w) { throw "Lege waarde voor $n; er is niets opgeslagen." }
      $lijst += @{ name = $n; value = $w }
    }
    $body = ConvertTo-Json -InputObject $lijst -Compress
    Invoke-RestMethod -Method Post -Uri $api -Headers $kop -ContentType 'application/json' -Body $body | Out-Null
    Write-Host "Opgeslagen in $ProjectRef : $($Namen -join ', ')"
  }
  # Controle: alleen namen tonen.
  $nu = Invoke-RestMethod -Method Get -Uri $api -Headers $kop
  $ws = @($nu | Where-Object { $_.name -like 'WS_*' } | ForEach-Object { $_.name } | Sort-Object)
  Write-Host ("WS_-geheimen in {0}: {1}" -f $ProjectRef, ($(if ($ws.Count) { $ws -join ', ' } else { '(geen)' })))
}
catch {
  $code = $_.Exception.Response.StatusCode.value__
  if ($code -eq 401) { Write-Host 'Mislukt: het token is ongeldig of verlopen.' -ForegroundColor Red }
  elseif ($code -eq 403 -or $code -eq 404) { Write-Host "Mislukt: geen toegang tot project $ProjectRef met dit token." -ForegroundColor Red }
  else { Write-Host ("Mislukt: " + $_.Exception.Message) -ForegroundColor Red }
  exit 1
}
finally {
  Remove-Variable token, kop, body, lijst, w -ErrorAction SilentlyContinue
}
