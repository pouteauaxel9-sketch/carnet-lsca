# ═══════════════════════════════════════════════════════════
# bump-sw.ps1 — Incrémente automatiquement CACHE_VERSION dans sw.js
#
# Objectif : éviter d'oublier le bump → utilisateurs servent une
# version cachée pour toujours. Ce script gère tout : lecture,
# incrément, écriture, option commit.
#
# USAGE :
#   .\bump-sw.ps1 "description-courte"
#     → patch bump (v8.38.1 → v8.38.2) + libellé "description-courte"
#
#   .\bump-sw.ps1 "description-courte" -Bump minor
#     → minor bump (v8.38.1 → v8.39.0) + libellé
#
#   .\bump-sw.ps1 "description-courte" -Bump major
#     → major bump (v8.38.1 → v9.0.0) + libellé
#
#   .\bump-sw.ps1 "description-courte" -Commit
#     → bump + git add + git commit avec message auto
#
# EXEMPLE :
#   .\bump-sw.ps1 "fix-sync-crash" -Bump patch -Commit
#     → sw.js passe à v8.38.2-fix-sync-crash
#     → git commit: "chore(sw): bump v8.38.2-fix-sync-crash"
# ═══════════════════════════════════════════════════════════

param(
    [Parameter(Mandatory=$true, Position=0)]
    [string]$Description,

    [ValidateSet('major', 'minor', 'patch')]
    [string]$Bump = 'patch',

    [switch]$Commit
)

$ErrorActionPreference = 'Stop'

# Chemin vers sw.js (à côté du script normalement)
$swPath = Join-Path $PSScriptRoot 'sw.js'
if (-not (Test-Path $swPath)) {
    Write-Error "❌ sw.js introuvable à $swPath"
    exit 1
}

# 1. Lire la version actuelle
$content = Get-Content $swPath -Raw
$regex = "const\s+CACHE_VERSION\s*=\s*'v(\d+)\.(\d+)\.(\d+)-([^']*)';"
$match = [regex]::Match($content, $regex)

if (-not $match.Success) {
    Write-Error "❌ Ligne CACHE_VERSION introuvable ou format inattendu dans sw.js"
    exit 1
}

$major = [int]$match.Groups[1].Value
$minor = [int]$match.Groups[2].Value
$patch = [int]$match.Groups[3].Value
$oldLabel = $match.Groups[4].Value
$oldVersion = "v$major.$minor.$patch-$oldLabel"

# 2. Calculer la nouvelle version
switch ($Bump) {
    'major' { $major++; $minor = 0; $patch = 0 }
    'minor' { $minor++; $patch = 0 }
    'patch' { $patch++ }
}

# Nettoyer la description : minuscules, espaces → tirets, remove accents
$cleanDesc = $Description.ToLower() -replace '\s+', '-' -replace '[^a-z0-9\-]', ''
$newVersion = "v$major.$minor.$patch-$cleanDesc"

# 3. Remplacer dans sw.js
$newContent = $content -replace $regex, "const CACHE_VERSION = '$newVersion';"
Set-Content -Path $swPath -Value $newContent -NoNewline -Encoding utf8

Write-Host ""
Write-Host "✅ SW bumpé :" -ForegroundColor Green
Write-Host "   $oldVersion" -ForegroundColor Gray
Write-Host "   → $newVersion" -ForegroundColor Cyan
Write-Host ""

# 4. Commit si demandé
if ($Commit) {
    try {
        & git add sw.js | Out-Null
        $commitMsg = "chore(sw): bump $newVersion"
        & git commit -m $commitMsg | Out-Null
        Write-Host "✅ Commit créé : $commitMsg" -ForegroundColor Green
        Write-Host ""
        Write-Host "   N'oublie pas de push :" -ForegroundColor Yellow
        Write-Host "     git push origin HEAD:main"
    } catch {
        Write-Host "⚠ Commit git échoué : $_" -ForegroundColor Yellow
    }
}
