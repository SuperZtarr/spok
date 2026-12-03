<#
  prod-tunnel.ps1 — Ouvre l'accès à la base de PROD par le tunnel SSH du CLI Railway (`pnpm prod:tunnel`).

  Pourquoi : le Postgres de prod n'a plus d'accès public (PROD_DATABASE_URL direct → P1001 depuis 2026-11) ;
  seul ce tunnel marche. Les scripts `apps/api/scripts/*` passent par lui via `prodPrisma()` (_env.ts).

  Usage :
    - Claude : lancer `pnpm prod:tunnel` en TÂCHE DE FOND (run_in_background), puis les scripts ; arrêter la tâche après.
    - Le tunnel écoute sur 127.0.0.1:$Port (25499 par défaut, ou variable PROD_TUNNEL_PORT).
  Règles :
    - La sortie du CLI affiche le mot de passe de la base : elle est volontairement jetée, ne jamais la réafficher.
    - Session Railway expirée → seul Thomas peut faire `railway login` ; le script le dit et s'arrête (code 2).
    - Lecture seule par défaut : toute écriture en prod reste sur demande explicite de Thomas.
#>
# 'Continue' et non 'Stop' : sous PowerShell 5.1, la ligne d'information que le CLI écrit sur stderr
# (« Using SSH key… ») deviendrait une erreur fatale. Les codes de retour sont vérifiés à la main.
# Fichier enregistré en UTF-8 AVEC BOM : sans lui, PowerShell 5.1 casse les accents.
$ErrorActionPreference = 'Continue'
$Port = if ($env:PROD_TUNNEL_PORT) { [int]$env:PROD_TUNNEL_PORT } else { 25499 }

if (-not (Get-Command railway -ErrorAction SilentlyContinue)) {
  Write-Host "[prod:tunnel] CLI Railway introuvable : l'installer (npm i -g @railway/cli)."
  exit 1
}

# 1. Session Railway valide ?
$who = (& railway whoami 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0 -or $who -match 'Unauthorized|not logged in') {
  Write-Host "[prod:tunnel] Session Railway expirée : Thomas doit lancer « railway login », puis relancer pnpm prod:tunnel."
  exit 2
}

# 2. Tunnel déjà ouvert ?
$open = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($open) {
  Write-Host "[prod:tunnel] Tunnel déjà ouvert sur 127.0.0.1:$Port."
  exit 0
}

# 3. Ouverture (bloquant tant que le tunnel vit). Sortie jetée : elle contient le mot de passe.
Write-Host "[prod:tunnel] Ouverture du tunnel vers Postgres (production) sur 127.0.0.1:$Port… (arrêter la tâche pour le fermer)"
& railway connect Postgres --tunnel-only -e production -P $Port *> $null
$code = $LASTEXITCODE
Write-Host "[prod:tunnel] Tunnel fermé (code $code)."
exit $code
