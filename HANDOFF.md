# HANDOFF — P'tits Verts / Carnet LSCA

Prompt / contexte à donner à Claude Code pour reprendre le projet.

---

## 🎯 Qui je suis, pourquoi cette app

Je m'appelle **Axel Pouteau**. Je suis éducateur foot bénévole au club **Louverné Sports Côté Athlétique (LSCA)**, section football, dans un groupement de jeunes (GJ LSCA). Je coache principalement les **U13** mais j'ai aussi en gestion/suivi les catégories **U7 à Seniors**.

**Le problème** : avant d'avoir cette app, je jonglais entre carnets papier, Excel, captures d'écran, notes sur mon téléphone et la FFF. Impossible de garder une vue cohérente joueur par joueur, saison après saison, ni de faire des fiches de pré-séance propres rapidement entre le boulot et le terrain.

**P'tits Verts (aussi appelé "Carnet LSCA" ou "Carnet Formation")** est **mon outil perso d'éducateur** — pas un produit commercial. Il doit me faire **gagner du temps le mardi/jeudi soir** (prépa séances) et le **samedi matin** (matchs), et me donner **une mémoire longue** sur chaque joueur du groupement.

**L'app est en prod** sur Netlify, utilisée **pour de vrai, chaque semaine**. Zéro utilisateur hors moi. Donc : pragmatisme > perfection, simplicité > scalabilité, et si un truc est cassé le samedi matin au bord du terrain, c'est bloquant.

---

## 🏗 Stack & architecture

**Volontairement simple, zéro framework :**
- **Vanilla JS**, modules IIFE (`(function() { ... window.XxxModule = {...} })();`)
- **HTML/CSS** à la main, pas de build step, pas de bundler
- **Service Worker** pour le mode offline (PWA installable)
- **Supabase REST API** pour la sync multi-devices (table `ptits_verts`, 1 ligne `id='main'`, colonne `data` jsonb)
- **localStorage** pour tout le persistant local (clés `cfb6_*`)
- **Netlify** pour l'hébergement + Netlify Functions comme proxy FFF/CORS
- **GitHub Actions** pour scraper les classements FFF périodiquement

**Fichiers principaux** (racine du repo) :
- `index.html` — shell + ordre de chargement des scripts
- Ex-`app.js` découpé en v8.73.0 (scripts classiques, **ordre de chargement obligatoire**, déclarations globales partagées) :
  - `app-core.js` — state, q/qq/h, toasts, persistance
  - `app-scoring.js` — profils, notes, scores, niveaux, résumés
  - `app-feeds.js` — flux GitHub/manuels, classements FFF, lecture Supabase
  - `app-render-dashboard.js` — navigation, filtres, liste, tableau de bord
  - `app-render-player.js` — fiche joueur, vue équipe, bilans, renderMain/renderAll, graphiques
  - `app-actions.js` — édition joueur, photo, rapport, config sync, sauvegardes, export/import
  - `app-boot.js` — loadAll, window.appUtils, MODULE_DISPATCHERS / INPUT_DISPATCHERS, écouteurs, démarrage
- `app-config.js` — toutes les constantes (CAT_LABELS, TEAM_SOURCE_CONFIG, PILLARS, POSTES…)
- `sw.js` — Service Worker, **la constante `CACHE_VERSION` est LE point unique de bump**
- `pre-seance.js` — module Fiche pré-séance (modal, draft, impression A4 paysage pliée)
- `exercises-library.js` — Bibliothèque d'exercices (v8.44+, CRUD + photo)
- `live-training.js` — Mode Terrain (évals rapides au bord du terrain)
- `team-view.js` — Vue équipe (classements, agendas, résultats FFF)
- `sync-supabase.js` — sync bidirectionnelle
- `roster.js`, `attendance.js`, `career.js`, `match-stats.js`, `sessions-history.js`, `pwa.js`, `ux-polish.js`, `auth-local.js`, `error-log.js`, `import-licences.js`, `excel-export.js`, `fff-api.js`, `config-fff.js`, `season-transition.js`
- `tests/runner.html` — tests unitaires custom (describe/it/expect maison, 24 tests)
- `bump-sw.ps1` — script PowerShell pour bump `CACHE_VERSION` + commit

**State en mémoire** : `window.appState` = objet unique muté en place. Shape :
```js
{
  cat: 'u13',        // catégorie active
  season: '2026/27',
  data: {
    u13: { players: { "Nom Prénom": { season, ratings, obs, matches, ... } }, ... },
    u11: {...},
    u9: {...},
    _exercises: [...], // bibliothèque d'exos (top-level, pas une catégorie !)
  },
  remoteSources: { ... }, // FFF sources par équipe
  ...
}
```

Persisté dans `localStorage['cfb6_state']` via `JSON.stringify(state.data)`.

**Clés utilitaires exposées** :
- `window.appUtils` : `h` (escape HTML), `q`, `qq`, `showToast`, `schedulePersist`, `flushPersist`, `renderMain`, `renderAll`
- `window.appState` : le state mutable
- `window.ExercisesLibrary`, `window.PreSeanceModule`, `window.SyncModule`, etc.

---

## 📐 Conventions & style

- **Pas de framework. Pas de build. Pas de TypeScript.** Vanilla JS, tagged templates pour le HTML.
- **Noms de fonctions en français côté métier**, anglais côté technique. Commentaires en français.
- **Toujours échapper avec `h()`** quand on injecte des données user dans du HTML. L'apostrophe (clubs comme "L'ALLIANCE", "D'ORLEANS") a déjà causé 1 bug sérieux (v8.43.0) : les attributs HTML doivent être entre `"` doubles et `h()` escape bien `&#39;`.
- **Dispatchers event** : chaque module utilise un attribut `data-xxx-action` et un handler central. Pour ajouter un module, 1 ligne dans `MODULE_DISPATCHERS` dans app-boot.js (dispatchers click), et éventuellement `INPUT_DISPATCHERS` pour change/input.
- **Pattern modal backdrop** : `data-xxx-action="close-backdrop"` avec `if (el.classList.contains('modal-overlay')) close()` (pas `event.target === el` qui ne marche pas avec closest()).
- **Bump SW à chaque modif JS/CSS/HTML**. Format : `CACHE_VERSION = 'v8.X.Y-description-kebab'`. Scripts cassants = bump mineur (X), simples fixes = patch (Y).
- **Debounce persist** : `schedulePersist()` (débounce 400-1000ms). `flushPersist()` pour forcer immédiatement (ex: fermeture Mode Terrain).
- **Tests** : `tests/runner.html` ouvert dans le navigateur. On ajoute des tests quand la logique est subtile (parsing URLs FFF, mapping catégories, agrégation multi-équipes).

---

## 🧠 Points chauds / pièges connus

1. **`loadAll()` et `reloadAppFromStorage()`** reconstruisent `state.data` depuis localStorage. **ATTENTION** : ne pas écraser les clés top-level hors CATS (`_exercises` notamment). Fix v8.47.0 : boucle `Object.keys(parsed).forEach` qui préserve.

2. **Sync Supabase** : avant v8.61.0, chaque pull (boot, retour au premier plan, toutes les 60 s) remplaçait les clés locales par le distant → modifs non encore poussées perdues, et 2 appareils s'écrasaient. Depuis v8.61.0 : **fusion séance par séance** (horodatage dans `cfb6_sync_meta_v1`, champ `_sessionsMeta` dans le blob distant, `mergeSessionStores` testé), fusion aussi juste avant chaque push si le distant a bougé, clés non-séances modifiées localement (« dirty ») jamais écrasées par un pull, pull/push sérialisés. Limite : `cfb6_state` (joueurs) reste au niveau clé → si 2 appareils modifient des joueurs avant de synchroniser, le dernier à pousser gagne. v8.48.0 `mergeStatePreserveExercises()` toujours appliqué.

3. **PATCH Supabase renvoyait des 500 / payload de 5 Mo** — la cause n'était PAS les photos d'exos mais les **captures de séance de la Fiche pré-séance** (`preparation.contenuHtml`, PNG base64 brut, ~4,8 Mo sur 5,1). Fix v8.55.0 : compression à l'import (WebP sinon JPEG, côté max 1600px) + migration au boot (`compressStoredImages`, compare-and-swap) → payload ~2,4 Mo. Le message d'erreur sync affiche maintenant la taille envoyée. Attention aussi au quota localStorage (~5 M caractères par origine). Si ça regrossit : passer les images dans un bucket Supabase Storage.

4. **CACHE_VERSION pas bumpée = navigateur sert la vieille version**. 99% des "ça marche pas chez moi après ton fix" viennent de là. Toujours bump + hard refresh + check `caches.keys().then(console.log)` en console pour valider.

5. **Netlify Functions `fff-proxy`** renvoient parfois du HTML (page d'erreur) quand FFF rate-limit. On a un fallback sur `data/standings.json` (scrapé par GitHub Actions).

6. **J'édite dans un worktree** (`.claude/worktrees/…`), et la branche est en avance d'un nom différent de `main`. Pour déployer : `git push origin HEAD:main`. Des commits automatiques (classements FFF, backup Supabase) arrivent sur `main` : si le push est rejeté (non-fast-forward), `git pull --rebase origin main` puis re-push.

7. **L'identifiant d'un joueur (pid) = son nom.** Les séances (`cfb6_live_sessions_v1`) le stockent partout (présences, groupes, pool, objectifs). Avant v8.57.0, renommer un joueur ne migrait que `state.data` → séances orphelines sous l'ancien nom. Fix : `RosterModule.renamePidInSessions` (appelé par `renamePlayer`) + bloc « hors effectif / Rattacher à… » dans l'Analyse des groupes pour réparer l'existant. Tout nouveau stockage par pid doit être migré au renommage.

---

## 🧭 Direction stratégique actuelle

J'ai fait un gros audit stratégique récemment. J'ai choisi :
- **Chemin 1 — Approfondir pédagogique** (plutôt qu'élargir vers nutrition/blessures/etc.)
- Sous-chemin **A — Bibliothèque d'exercices** comme fondation

**Déjà fait :**
- v8.44.0 : Bibliothèque CRUD complète (exos avec titre, cat, thème, principes FFF, durée, consigne, variantes, matériel, tags)
- v8.45.0 : Upload photo/schéma (resize canvas → base64 JPEG)
- v8.46.0 : Bouton seed 5 exos exemples dans l'état vide
- v8.47.0 : Fix persistance `_exercises` dans loadAll
- v8.48.0 : Fix sync Supabase préservant `_exercises` local
- v8.49.0 : **Affichage des exos importés sur la fiche PDF** (panneau Séance de droite, en cartes avec photo) — à la place du placeholder "capture d'écran"

**Phase 2 Chemin 1 — terminée :**
- v8.50.0 → v8.51.1 : B — Plan de saison pédagogique (cycles, principes prévu / réalisé, branché sur pré-séance et Mode Terrain)
- v8.52.0 : C — Carnet pédagogique PDF (`pedago-book.js`)
- v8.53.0 : onglet Pédagogie (hub) + menu ⋯ rangé
- v8.54.0 : D — Analyse des groupes (`groups-analysis.js`)
- v8.55.0 : compression des captures pré-séance (fix payload sync)
- v8.56.0 : ménage fichiers dormants + logo club sur la fiche pré-séance
- v8.57.0 : joueurs renommés → séances rattachées (+ outil « Rattacher à… »)
- v8.58.0 : **Phase 3 — suggestions d'exos** dans la Fiche pré-séance (`SeasonPlanModule.suggestExercises` : principes cochés +3, cycle +2, prioritaires peu travaillés +2, utilisé < 14 j −2). Utile seulement si les exos de la bibliothèque ont leurs principes FFF renseignés.
- v8.59.0 : **pack de 26 exos U11/U13** rédigés pour l'app (`exercises-pack.js`, ids stables `pack1_xx`), importables via « 📦 Pack U11/U13 » dans la Bibliothèque (`ExercisesLibrary.importPack`, idempotent). Pour un pack v2 : nouveaux ids `pack2_xx`, ne jamais réutiliser un id.
- v8.60.0 : **suivi individuel par principe** — onglet 🎯 Principes dans « Suivi joueur » (fiche joueur) + compteurs vu/équipe dans l'Analyse des groupes (`SeasonPlanModule.playerPrinciples`). Présence = pointage Mode Terrain, sinon fiche, + joueurs placés en groupe ; séance sans pointage ignorée.
- v8.61.0 : **sync fusionnée par séance** (voir piège n°2).
- v8.62.0 : **saisie rapide des principes** — Bilans → Séances : bloc « N séances sans principe » (rattrapage en ligne, saison en cours) + section « 🎯 Principes travaillés » sous le bilan d'une séance. Écrit dans `preparation.selectedPrincipleNums` (crée `preparation` si absente) ; principes venant des exos/objectifs affichés 🔒. Helpers `principleState` / `toggleSessionPrinciple` dans season-plan.js (testés).
- v8.63.0 : **sauvegarde complète** (backup.js) — le fichier JSON contient enfin TOUT (cfb6_state + séances/bilans + roster + plan + URLs FFF ; avant : joueurs seulement). Format `{app, version:3, keys}` ; l'import reconnaît aussi une ligne Supabase et l'ancien format joueurs. Copies auto locales en IndexedDB `cfb6_backups` (1/jour max, 10 auto + 3 « avant restauration »), menu ⋯ → « Copies de sécurité ». Restaurer = copie de sécurité d'abord, écriture des clés, push sync, reload.
- v8.64.0 : **pack « Mes fiches »** (exercises-pack-axel.js) — 32 exos extraits des captures de fiches séance U11/U13 d'Axel, schémas découpés dans `assets/exos/axel_xx.jpg` (non pré-cachés : convertis en data URL à l'import). Bouton 📒 dans la Bibliothèque → importPack('axel', photos) + `linkPackSessions` rattache les exos aux séances passées (`pack.sessions` : "cat|date" → ids) → leurs principes se remplissent. Séniors et le 6c6+2 jokers du 17/11 U13 laissés de côté.
- v8.64.1 : **fix édition d'une séance passée** — « ✎ Éditer / Regénérer PDF » (Bilans → séance) ouvrait la fiche du JOUR (bug depuis v6.4). `PreSeanceModule.open(date)` + `data-date` sur le bouton ; sur une fiche passée, le bouton « Lancer Mode Terrain » est masqué.
- v8.65.0 : **Fiche pré-séance** — choix d'exo filtrable par **procédé** (Échauffement / Exercice / Situation / Jeu : champ `procede`, sinon déduit du thème/titre par `procedeOf`) et par **thème** (principe FFF ou tag) ; la recherche ne perd plus le focus (seule la liste est re-rendue). **Présents** : recherche par nom (sans accents, Entrée = coche le seul joueur trouvé), vue Tous/Présents/Absents, nom cliquable pour présent/absent, ligne lisible sur mobile. Procédé éditable dans la Bibliothèque + badge sur les cartes.
- v8.65.1 : **présents sans rechargement** — cocher/décocher un joueur ou changer son groupe ne redessine plus toute la fiche : `refreshPresence(pid)` remplace seulement sa ligne (`renderPlayerRow`), les compteurs et la grille des groupes (`renderGroupsSection`) ; la liste garde son défilement. Joueurs sur 2 colonnes dès que la largeur le permet. `attachDnD` idempotent (`data-dnd-bound`).
- v8.66.0 : **Fiche pré-séance** — nouvelle fiche : présents = Mode Terrain du jour, sinon ceux de la **dernière séance** (`lastPresents` : pointage terrain prioritaire, sinon présents de la fiche), sinon tout l'effectif ; bouton « ↺ Comme le <date> ». Encadré **⚠ À reprendre** au-dessus des principes : prioritaires + principes du cycle non travaillés depuis 21 j ou jamais (`SeasonPlanModule.principleAlerts`, séances avant la date uniquement), boutons « Cocher » et « 📚 Exos » (choix d'exo pré-filtré sur le principe).
- v8.66.1 : Fiche pré-séance — objectif (réduit à 2 lignes), timing et rappels empilés dans `.ps-fields-col` à gauche, principes à droite ; sur mobile (≤ 780 px) `display: contents` + `order` → objectif, principes, timing, rappels.
- v8.67.0 : **Carnet pédagogique** — choix de la **période** (saison entière ou un cycle du Plan de saison, repéré par ses dates : `periodsFor`, `storeInPeriod`) ; nouvelle section **Principes par joueur** (`principleMatrix` : vus / séances de l'équipe par principe, couleurs ≥75 % / ≥50 % / en dessous, encadré « À rattraper » pour les prioritaires vus < 50 % sur ≥ 2 séances, joueurs jamais présents listés à part). Sections numérotées dynamiquement.
- v8.68.0 : **niveau d'acquisition par principe** (catégorie entière) — colonne « Niveau » dans le Plan de saison, touche pour faire défiler 🌱 Découverte → 🔄 En cours → ✅ Acquis → effacé ; stocké dans `_seasonPlan[saison][cat].levels[num] = {level, date}` + historique `levelsLog` (1 changement / principe / jour). Helpers purs `nextLevel`, `setLevel`, `levelOf`, `levelTimeline`. Un principe **acquis** ne remonte plus dans « À reprendre » (`principleAlerts({acquiredNums})`). Colonne Niveau + date dans le carnet PDF.
- v8.69.0 : **synchro par unité** (fin du « dernier qui écrit gagne » sur joueurs / exos / plan / effectif) — les clés hors séances sont découpées en unités (`splitUnits` : `cat|pid`, `_exercises|#id:…`, `_seasonPlan|saison`, `u7|#name:…` pour cfb6_roster), horodatées par le hook setItem (`stampUnitsWrite` → `meta.units[clé][unité] = {mt, del?}`, envoyé dans le blob sous `_unitsMeta`) et fusionnées une par une (`mergeKeyed`, même règle que `mergeSessionStores`). Transition : clé « dirty » sans aucun horodatage (modifs d'avant v8.69) → ancien comportement (local gardé). Testé avec un faux serveur (fetch intercepté), jamais sur Supabase.
- v8.70.0 : **audit iPhone** — (1) champs à 16 px sur écran tactile (Safari zoomait au focus sous 16 px ; libellés du menu de groupe raccourcis « Présent » / « Absent ») ; (2) stockage : garde-fou `setItem` dans backup.js → bandeau rouge « Stockage plein » au lieu d'une perte silencieuse (erreur relancée), bandeau jaune au démarrage au-delà de 70 % de ~5 Mo, jauge dans « Copies de sécurité » (`storageUsage`, `currentUsage`, `isQuotaError`), `navigator.storage.persist()`. **À suivre** : `contenuHtml` des fiches importées = ~90 % du stockage (images) → à sortir de localStorage (IndexedDB) avant d'atteindre la limite Safari ; PDF via `window.open` à tester en app installée sur iPhone.
- v8.71.0 : **images des fiches hors de localStorage** (`image-store.js`, IndexedDB « cfb6_images ») — `preparation.contenuHtml` ne garde que `<img src="(gif 1 px)" data-idb="img_…">` (id = empreinte du contenu, identique sur tous les appareils). Affichage : MutationObserver qui remplit les `img[data-idb]`. **Format Supabase inchangé** : images remises en ligne avant envoi (`inlineStore` dans pushNowInner), ressorties à la réception (`externalizeRemote` avant `mergeRemoteIntoLocal`) → appareils pas à jour OK. Sauvegardes (copies + fichier) avec images (`withImages`), restauration → `withoutImages`. PDF fiche : fenêtre ouverte tout de suite puis `inlineHtml`. Migration au démarrage après la compression (`migrateLocal`, compare-and-swap). Données test : séances 4,9 → 0,1 M caractères, stockage 48 % → 5 %. Nettoyage des orphelines : voir v8.74.0.
- v8.72.0 : **éditeur de schémas d'exo** (`schema-editor.js`, `window.SchemaEditor`) — bouton « ✏️ Dessiner le schéma » dans le formulaire d'exo. Terrain (surface / demi / entier), joueurs A (bleus, numérotés) / B (orange) / gardien, plot, ballon, mini-but, passe (pleine), course (pointillés), conduite (ondulée), zone, texte, gomme, annuler. Pointer Events (souris + doigt, tolérance ≈ 22 px pour attraper un élément, plein écran sous 600 px). Enregistre `ex.schema` (`{v:1, field, items}`, re-modifiable) **et** `ex.photo` = `data:image/svg+xml;charset=utf-8,…` (≈ 5 Ko) → s'affiche partout sans autre changement ; carnet PDF : `safeImg` accepte ce format. Une photo importée remplace le dessin (`schema = null`).
- v8.72.1 : éditeur de schémas **sans reconstruction à chaque clic** — la fenêtre est construite une fois (`build`), puis `render` ne met à jour que le contenu du `<svg>` (`svgInner`), l'outil actif, le terrain, l'aide et les boutons Annuler / Tout effacer (plus d'animation d'ouverture rejouée, barre d'outils qui garde sa position).
- v8.73.0 : **app.js découpé en 7 fichiers** (voir la liste des fichiers) — coupe aux frontières de fonctions, concaténation identique octet pour octet à l'ancien app.js, aucun changement de code. Ajouter une fonction : dans le fichier de son thème ; du code exécuté au chargement doit rester dans app-boot.js (les autres fichiers ne font que déclarer).
- v8.74.0 : **stockage** — (1) `BackupModule.refreshStorageBanner()` appelé après la migration des images au démarrage : le bandeau jaune « presque plein » disparaît si l'espace est revenu à la normale (le rouge « plein » reste, il signale une écriture perdue). (2) `ImageStore.cleanupOrphans()` / `maybeCleanup()` (au plus 1×/semaine, clé `cfb6_img_gc_at`) : supprime d'IndexedDB les images référencées dans **aucune** valeur de localStorage (`refsInText`, HTML brut ou JSON échappé), non utilisées pendant la session et vieilles de plus de 7 jours ; double vérification juste avant d'effacer. Les sauvegardes ont leurs images en ligne → non concernées. Test : 36 images → 18 orphelines supprimées (−3,9 Mo), 18 utilisées intactes.
- v8.75.0 : **PDF pré-séance** — (1) case « PRIN. » et résumé du bas = principes **cochés** (`checkedPrincipesCount`), avant : les 9 de la liste. (2) Cartes exos : colonnes selon le nombre (`exoGridCols` : 1-3 → n colonnes, 4 → 2×2, 5+ → 3), l'image prend toute la hauteur libre de sa carte (avant : 30 mm max), marges réduites. (3) Schémas dessinés recadrés sur leurs éléments à l'impression (`SchemaEditor.cropBox` / `toPhoto(schema, {crop:true})`) → joueurs ≈ 1,5–2× plus grands. Les photos importées ne sont pas recadrées. (4) **Page 2 A4 entière** dès qu'un exo importé a une image (`exoImageSrc`) : la demi-feuille pliée garde ses cartes **avec images** (+ « Schémas en grand en page 2 »), la page 2 (`.ps-exo-page`, saut de page) reprend les cartes avec images ≈ 84 mm de large pour 3 exos (avant 46 mm). Cartes : `exoCardHtml(ex, i, withPhoto)`. Page 2 : consigne/variantes/matériel en haut, schéma dessous (prend la place restante). (5) **Brouillon pré-séance** : la sauvegarde différée (400 ms) est écrite tout de suite à la fermeture de la fiche, sur `pagehide` et passage en arrière-plan (`flushDraft`) — avant, une modif faite juste avant de fermer l'app pouvait être perdue.
- v8.76.0 : **modèles de schémas** — bouton « 📋 Modèles » dans l'éditeur : 8 dispositifs génériques dessinés pour l'app (`BUILTIN_TEMPLATES` : rondos 4c1 / 5c2, conservation 4c4 + 2 jokers, 1c1 vers mini-buts, 2c1 + gardien, jeu réduit 4c4 + gardiens, passes en triangle, conduite + frappe). Un clic remplace le schéma (confirmation si non vide, ↶ Annuler pour revenir). « ⭐ Mes modèles » : enregistrer / supprimer ses dispositifs, rangés dans `state.data._schemaTemplates` (comme `_exercises`) → sauvegardes + synchro par id. Nouvel élément **Joker** (`pN`, vert « J »).
- v8.77.0 : **Mode Terrain — saisies perdues** — (1) une fusion cloud (pull toutes les 60 s, au retour au premier plan, à l'ouverture du Mode Terrain) rechargeait `state.data` depuis le stockage (`reloadAppFromStorage`) et effaçait la saisie encore dans le debounce de 500 ms → `flushPendingPersist()` (app-core) appelé au début de `mergeRemoteIntoLocal` et avant `collectAllData` au push. Reproduit avec faux serveur : 77 tapé → revenait à 33 ; après correctif conservé + modif distante appliquée. (2) `pagehide` / passage en arrière-plan → `flushPendingPersist` (téléphone verrouillé juste après une saisie). (3) Liste des joueurs du Mode Terrain = effectif `JDATA` (avant : toutes les clés de `data[cat]`, dont 7 anciens noms fantômes et `_matchNotes`).

**Autres TODOs qui traînent :**
- Audit mobile iPhone (postponé, j'ai pas d'iPhone sous la main)
- ~~`git rm` des fichiers `.js` dormants~~ fait en v8.56.0 (feeds-form, pdf-logos, pdf-report). Restent 4 maquettes `pre-seance-mockup*.html` à la racine (servies publiquement par Netlify)

---

## 💬 Comment j'aime bosser avec toi

- **Pragmatique** : pas de refacto pour le plaisir. Si ça marche et c'est lisible, on touche pas.
- **Réponds en français**, concis. Évite les paragraphes de politesse.
- **Montre-moi les diffs** / colle les blocs modifiés quand c'est utile, mais pas tout le fichier.
- **Bump SW** à chaque modif qui touche JS/CSS/HTML, systématiquement.
- **Teste avant d'affirmer que c'est fini.** Si un bug est subtil, tu ouvres `tests/runner.html` ou tu me donnes une ligne console à taper (`state.data._exercises?.length` par ex).
- **Quand je dis "ça marche pas"**, ta première question c'est "quelle version du SW est chargée ?" (via `caches.keys().then(console.log)` ou `navigator.serviceWorker.controller.scriptURL`).
- **Je déploie manuellement** via `git push origin HEAD:main` → Netlify auto-déploie en 1 min.
- Si tu proposes une archi lourde (framework, build step, nouveau backend), **justifie fort** ou n'y touche pas.

---

## 🔑 Infos accès (à me demander si besoin)

- **Supabase** : URL + clé anon stockées dans localStorage côté client (configurées via modal). Table `ptits_verts`, RLS activée, policies anon.
- **Netlify** : site `ptits-verts` (ou similaire), déploie depuis la branche `main` du repo.
- **GitHub** : repo perso Axel. Workflow `.github/workflows/scrape-*.yml` tourne la nuit pour les classements FFF.

---

## 📂 Où lire en premier quand tu arrives

1. `index.html` — pour voir l'ordre de chargement et la structure HTML
2. `app-core.js` — state, config, utils
3. `sw.js` — version actuelle + liste des assets
4. `pre-seance.js` et `exercises-library.js` — le chantier en cours
5. Ce fichier (HANDOFF.md) — si tu l'as oublié

Bonne continuation. — Axel
