// app-render-dashboard.js — Navigation, filtres, barre latérale/liste, tableau de bord et ses cartes.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

function renderPrimaryNav() {
  // v8.19.0 : Weekly Focus + Season Plan retirés de la nav (basés sur piliers eval supprimés)
  const items = [
    { key:'dashboard',  label:'Accueil' },
    { key:'player',     label:'Joueurs' },
    { key:'pedago',     label:'Pédagogie' }, // v8.53.0 : bibliothèque + plan de saison + carnet
    { key:'bilans',     label:'Bilans' },
  ];

  // 'team' et 'player' restent actifs même quand on a navigué dans un détail
  const activeKey = state.view === 'team' ? 'team' : state.view;

  q('#nav-cat-tabs').innerHTML = items.map(item => `
    <button class="nav-cat ${activeKey === item.key ? 'on' : ''}" type="button" data-action="set-view" data-view="${item.key}">
      ${h(item.label)}
    </button>
  `).join('');
}

function renderSeasonOptions() {
  q('#season-sel').innerHTML = SEASONS.map(season => `
    <option value="${h(season)}" ${state.season === season ? 'selected' : ''}>Saison ${h(season)}</option>
  `).join('');
  q('#sb-season-chip').textContent = 'Saison ' + state.season;
}

function renderFilters() {
  // v8.53.0 : filtres Évalués / Non évalués retirés (évaluation supprimée en v8.15 → trompeur)
  if (state.filt === 'evalues' || state.filt === 'non-evalues') state.filt = 'tous';

  const posteOptions = ['', ...POSTES].map(p =>
    `<option value="${h(p)}" ${state.filtPoste === p ? 'selected' : ''}>${p ? h(p) : 'Tous postes'}</option>`
  ).join('');

  // v8.40.0 : options de tri Score/Dossier/Dernière obs retirées — dépendaient de l'évaluation
  // 40 critères (supprimée v8.15) → toutes à 0 depuis des mois.
  const sortOptions = [
    { key:'name',       label:'Nom A→Z' },
  ];

  const sortBtns = sortOptions.map(s => `
    <button class="ftag ${state.sortBy === s.key ? 'on' : ''}" type="button"
      data-action="toggle-sort" data-sort-key="${s.key}"
      title="Trier par ${h(s.label)}">
      ${h(s.label)} ${state.sortBy === s.key ? (state.sortDir === 'asc' ? '↑' : '↓') : ''}
    </button>`).join('');

  q('#sb-filters').innerHTML = `
    <div class="ftag-row">
      <select class="ftag-select" data-action="set-poste-filter-select" aria-label="Filtrer par poste">
        ${posteOptions}
      </select>
    </div>
    <div class="ftag-row ftag-sort-row">
      <span class="ftag-label">Trier :</span>
      ${sortBtns}
      <button class="ftag ftag-reset" type="button" data-action="reset-filters" title="Réinitialiser les filtres">⟲</button>
    </div>
  `;
}

function filteredPlayers() {
  const query = state.search.trim().toLowerCase();
  let list = players().filter(player => {
    const pid = player.name;
    const score = pScore(state.cat, pid);
    const prof = state.data[state.cat]?.[pid]?.profil || {};
    const hasJuggle = player.seasons[state.season] != null;

    // Exclure les joueurs marqués comme partis (reprise de saison)
    if (prof.left && prof.left.season && prof.left.season <= state.season) return false;

    if (state.filt === 'avec score'  && !hasJuggle)  return false;
    if (state.filt === 'evalues'     && score === 0) return false;
    if (state.filt === 'non-evalues' && score > 0)   return false;
    if (state.filtPoste && prof.poste1 !== state.filtPoste && prof.poste2 !== state.filtPoste) return false;
    if (state.filtPied  && prof.pied  !== state.filtPied)  return false;
    if (query && !pid.toLowerCase().includes(query)) return false;
    return true;
  });

  const sortBy = state.sortBy || 'name';
  const dir = state.sortDir === 'desc' ? -1 : 1;

  list.sort((a, b) => {
    const pa = a.name, pb = b.name;
    let va, vb;
    if (sortBy === 'score')          { va = pScore(state.cat, pa); vb = pScore(state.cat, pb); }
    else if (sortBy === 'completion'){ va = getCompletion(pa).percent; vb = getCompletion(pb).percent; }
    else if (sortBy === 'lastObs')   { va = getLastObsDate(pa) || ''; vb = getLastObsDate(pb) || ''; }
    else                              { va = pa; vb = pb; }
    if (typeof va === 'string') return va.localeCompare(vb, 'fr', { sensitivity: 'base' }) * dir;
    return (va - vb) * dir;
  });

  return list;
}

function renderSidebar() {
  const sidebar = q('.sidebar');
  const search = q('#sb-search');

  if (state.view === 'dashboard') {
    sidebar.classList.add('hidden');
    search.value = '';
    return;
  }

  sidebar.classList.remove('hidden');
  renderFilters();
  renderList();
  search.value = state.search;
}

function renderAlphaIndex(list) {
  let el = document.getElementById('sb-alpha-index');
  if (!el) {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    el = document.createElement('div');
    el.id = 'sb-alpha-index';
    el.className = 'sb-alpha-index';
    sidebar.appendChild(el);
  }
  // Lettres présentes dans la liste
  const present = new Set(list.map(p => (p.name.charAt(0) || '?').toUpperCase()));
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  el.innerHTML = alpha.map(l => {
    const on = present.has(l);
    return `<button class="alpha-btn ${on ? 'on' : 'off'}" type="button"
              data-action="scroll-to-alpha" data-alpha="${l}"
              ${on ? '' : 'disabled aria-disabled="true"'}>${l}</button>`;
  }).join('');
}

function scrollToAlpha(letter) {
  const list = document.getElementById('player-list');
  if (!list) return;
  const target = list.querySelector('[data-alpha="' + letter + '"]');
  if (target) {
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    target.classList.add('pli-flash');
    setTimeout(() => target.classList.remove('pli-flash'), 900);
  }
}

function renderList() {
  const list = filteredPlayers();
  const summary = getCategorySummary(state.cat);
  q('#sb-count').textContent = CAT_LABELS[state.cat] + ' - ' + list.length + ' / ' + summary.count + ' joueurs';

  const rowsHtml = list.map(player => {
    const pid = player.name;
    const col = avCol(pid);
    const prof = state.data[state.cat][pid]?.profil;
    // v8.36.0 : plus de score eval → simplifie la sous-ligne (jonglerie ou "Aucune saisie")
    // v8.53.0 : équipe en premier (info utile), plus de "Aucune saisie" (faisait croire à un manque)
    const parts = [];
    if (prof?.team) parts.push(prof.team);
    if (player.seasons[state.season] != null) parts.push('Jonglerie ' + player.seasons[state.season]);
    const sub = parts.join(' · ');

    return `
      <button class="pli ${state.selPlayer === pid && state.view === 'player' ? 'on' : ''}" type="button" data-action="select-player" data-player="${h(pid)}" data-alpha="${h((pid.charAt(0) || '?').toUpperCase())}">
        <div class="pli-av" style="background:${col[0]};color:${col[1]}">
          ${prof?.photo ? `<img src="${prof.photo}" alt="${h(pid)}">` : `<span>${h(ini(pid))}</span>`}
        </div>
        <div class="pli-info">
          <div class="pli-name">${h(pid)}</div>
          ${sub ? `<div class="pli-sub">${h(sub)}</div>` : ''}
        </div>
      </button>
    `;
  }).join('');

  q('#player-list').innerHTML = rowsHtml
    ? rowsHtml
    : `<div class="empty-state" style="margin:12px;padding:2rem 1rem">
         <p>Aucun joueur ne correspond a la recherche ou au filtre actif.</p>
       </div>`;
}

function renderSyncBadge(supabaseConfig) {
  if (state.remoteStatus === 'refreshing') {
    return `<span class="sync-badge sync-refreshing">Actualisation...</span>`;
  }

  // Badge "Scraper FFF" : date du dernier scrape (issu de feeds.json côté GitHub)
  const scrapedAt = state.feedsScrapedAt;
  let scrapedBadge = '';
  if (scrapedAt) {
    const d = new Date(scrapedAt);
    const days = Math.floor((Date.now() - d.getTime()) / 86400000);
    const dateStr = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    const cls = days <= 2 ? 'sync-ok' : days <= 7 ? 'sync-warn' : 'sync-local';
    // v8.53.0 : libellés compréhensibles (plus de "scrape")
    const label = days === 0 ? 'Classements FFF à jour'
                : days === 1 ? 'Classements FFF d\'hier'
                : days <= 7 ? 'Classements FFF il y a ' + days + ' j'
                : 'Classements FFF du ' + dateStr;
    scrapedBadge = `<span class="sync-badge ${cls}" title="Dernière récupération automatique des classements FFF (chaque lundi)">📡 ${h(label)}</span>`;
  } else {
    scrapedBadge = `<span class="sync-badge sync-warn" title="Les classements FFF n'ont pas encore été récupérés">📡 Classements FFF indisponibles</span>`;
  }

  if (!supabaseConfig.configured) {
    return `${scrapedBadge}<span class="sync-badge sync-local" title="Synchro cloud désactivée : les données restent sur cet appareil">💾 Données sur cet appareil</span>`;
  }
  if (state.remoteClubData) {
    const label = state.lastRefreshAt
      ? 'Sync ' + new Date(state.lastRefreshAt).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' })
      : 'Supabase connecté';
    return `${scrapedBadge}<span class="sync-badge sync-ok">${h(label)}</span>`;
  }
  return `${scrapedBadge}<span class="sync-badge sync-warn">Sync en attente</span>`;
}

function renderDashEmptyState(message, hint) {
  return `
    <div class="dash-empty">
      <div class="dash-empty-msg">${h(message)}</div>
      ${hint ? `<div class="dash-empty-hint">${h(hint)}</div>` : ''}
    </div>`;
}

function renderStandingsCard(standings, availablePhases = [], selectedPhase = null) {
  // v8.24.0 : switch phases si plusieurs disponibles
  const phaseSwitch = availablePhases.length > 1 ? `
    <div class="standings-phase-switch">
      ${availablePhases.map(label => `
        <button class="standings-phase-btn ${selectedPhase === label ? 'on' : ''}" type="button"
                data-action="set-dash-phase" data-phase="${h(label)}">
          ${h(label)}
        </button>`).join('')}
    </div>` : '';

  if (!standings.length) {
    return `
    <section class="dashboard-card">
      <div class="card-head">
        <div><div class="card-kicker">Classement</div><h2>Classements</h2></div>
        ${phaseSwitch}
      </div>
      <div class="standings-list">${renderDashEmptyState('Classement non disponible', 'En attente de la synchronisation FFF.')}</div>
    </section>`;
  }

  // Grouper par championnat (ordre d'apparition)
  const groupMap = new Map();
  for (const item of standings) {
    const key = item.competition || 'Classement';
    if (!groupMap.has(key)) groupMap.set(key, { level: item.competitionLevel || 'district', rows: [] });
    groupMap.get(key).rows.push(item);
  }

  const groupsHtml = Array.from(groupMap.entries()).map(([label, g]) => {
    const rowsHtml = g.rows.map(item => `
      <tr class="${item.isOurTeam ? 'standings-row--ours' : ''}">
        <td class="st-rank">${h(item.rank)}</td>
        <td class="st-team">${h(item.team)}</td>
        <td class="st-pts">${h(item.points)}</td>
        <td>${h(item.played)}</td>
        <td>${h(item.won ?? '-')}</td>
        <td>${h(item.draw ?? '-')}</td>
        <td>${h(item.lost ?? '-')}</td>
        <td class="st-dif">${h(item.diff ?? '-')}</td>
      </tr>`).join('');
    const levelLabel = g.level === 'ligue' ? 'Ligue' : g.level === 'national' ? 'National' : 'District';
    return `
      <details class="standings-group" open>
        <summary class="standings-comp-header" data-level="${h(g.level)}">
          <span class="standings-comp-badge">${levelLabel}</span>
          <span class="standings-comp-name">${h(label)}</span>
          <span class="standings-comp-chevron">▾</span>
        </summary>
        <div class="standings-table-wrap">
          <table class="standings-table">
            <thead><tr>
              <th>Pl</th><th class="st-team">Équipe</th>
              <th>Pts</th><th>Jo</th><th>G</th><th>N</th><th>P</th><th>Dif</th>
            </tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </details>`;
  }).join('');

  return `
    <section class="dashboard-card">
      <div class="card-head">
        <div><div class="card-kicker">Classement</div><h2>Classements</h2></div>
        ${phaseSwitch}
      </div>
      <div class="standings-list">${groupsHtml}</div>
    </section>`;
}

function renderInfoCard(infos) {
  return `
    <section class="dashboard-card dash-card-info">
      <div class="card-head">
        <div><div class="card-kicker">Club</div><h2>Infos diverses</h2></div>
      </div>
      <div class="info-list">
        ${infos.length
          ? infos.map(info => `<div class="info-item">${h(info)}</div>`).join('')
          : renderDashEmptyState('Aucune info disponible')}
      </div>
    </section>`;
}

function renderCategoryAccessCard(categories) {
  return `
    <section class="dashboard-card">
      <div class="card-head">
        <div><div class="card-kicker">Catégories</div><h2>Effectifs par catégorie</h2></div>
      </div>
      <div class="category-cards">
        ${categories.map(cat => {
          const info = getCategorySummary(cat);
          return `
            <button class="category-card" type="button" data-action="open-category" data-cat="${cat}">
              <div class="category-card-top">
                <strong>${h(CAT_LABELS[cat])}</strong>
                <span>${info.teamsCount} équipes</span>
              </div>
              <div class="category-card-body">
                <div>${info.count} joueur${info.count > 1 ? 's' : ''}</div>
              </div>
            </button>`;
        }).join('')}
      </div>
    </section>`;
}

// PROTECTION #3 : si une pré-séance du jour existe mais que le Mode Terrain
// n'a pas été lancé (pas de startedAt), banner jaune bien visible pour éviter
// que l'éducateur oublie de démarrer et perde ses saisies (cf. bug 03/11/2026).
function renderPreseanceReminderBanner() {
  try {
    const store = JSON.parse(localStorage.getItem('cfb6_live_sessions_v1') || '{}');
    const today = new Date().toISOString().slice(0, 10);
    const pending = [];
    Object.keys(store).forEach(cat => {
      const s = store[cat]?.[today];
      if (!s) return;
      // Pré-séance remplie mais Mode Terrain jamais lancé
      if (s.preparation && !s.startedAt) {
        pending.push({ cat, label: (CAT_LABELS?.[cat] || cat).toUpperCase() });
      }
    });
    if (!pending.length) return '';
    const catList = pending.map(p => p.label).join(', ');
    const firstCat = pending[0].cat;
    return `
      <div class="preseance-banner" style="background:#fef3c7;border:2px solid #f59e0b;border-radius:12px;padding:14px 18px;margin-bottom:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <span style="font-size:28px">⚠️</span>
        <div style="flex:1;min-width:200px">
          <strong style="color:#92400e;display:block;font-size:15px">Pré-séance prête (${h(catList)})</strong>
          <span style="color:#78350f;font-size:13px">Pense à lancer le <strong>Mode Terrain</strong> au coup d'envoi — sinon jonglerie, objectifs et présences ne seront <u>pas</u> sauvegardés dans les bilans.</span>
        </div>
        <button class="btn" type="button" data-action="launch-terrain-from-banner" data-cat="${h(firstCat)}"
                style="background:#dc2626;color:white;font-weight:700;border:none;padding:10px 16px;border-radius:8px;box-shadow:0 2px 8px rgba(220,38,38,.35)">
          ⚽ Lancer Mode Terrain
        </button>
      </div>`;
  } catch (e) {
    console.warn('[preseance-banner]', e);
    return '';
  }
}

// v8.13.0 : système favoris catégories pour alléger le switcher
const FAVCATS_KEY = 'cfb6_fav_cats_v1';

function getFavCats() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVCATS_KEY) || 'null');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {}
  return ['u11', 'u13']; // Par défaut : les 2 cats que coache Axel
}

function setFavCats(list) {
  try { localStorage.setItem(FAVCATS_KEY, JSON.stringify(list)); } catch {}
}

function toggleFavCat(cat) {
  const favs = getFavCats();
  const idx = favs.indexOf(cat);
  if (idx >= 0) favs.splice(idx, 1);
  else favs.push(cat);
  if (favs.length === 0) favs.push('u13'); // garde-fou : au moins 1 favori
  setFavCats(favs);
}

function renderDashboard() {
  const summary = getClubSummary();
  const categories = Object.keys(CLUB_DATA.categories);
  const feeds = buildDashboardFeeds(state.cat);
  const currentIdentity = getClubIdentity(state.cat);
  const supabaseConfig = getSupabaseConfig();
  const isU13 = state.cat === 'u13';
  const identityBg = isU13 ? 'rgba(15,110,86,0.1)' : 'rgba(24,95,165,0.1)';
  const identityFg = isU13 ? '#0f6e56' : '#185fa5';
  const identityBorder = isU13 ? 'rgba(15,110,86,0.25)' : 'rgba(24,95,165,0.25)';

  const favs = getFavCats();
  const showAll = !!state.showAllCats;
  // L'onglet actif est toujours visible, même s'il n'est pas favori
  const visibleCats = showAll
    ? categories
    : categories.filter(c => favs.includes(c) || c === state.cat);

  return `
    <section class="dashboard-shell">

      ${renderPreseanceReminderBanner()}

      <!-- Switch catégorie : favoris uniquement par défaut, tout si showAllCats -->
      <nav class="dash-cat-switcher" role="tablist" aria-label="Choisir une catégorie">
        ${visibleCats.map(cat => {
          const active = state.cat === cat;
          const isFav = favs.includes(cat);
          return `
            <button class="dash-cat-chip ${active ? 'on' : ''}" type="button"
                    role="tab" aria-selected="${active}"
                    data-action="set-dashboard-cat" data-cat="${cat}">
              <span class="dash-cat-chip-label">${h(CAT_LABELS[cat] || cat.toUpperCase())}</span>
              ${showAll ? `<span class="dash-cat-chip-fav ${isFav ? 'on' : ''}" title="${isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}"
                                  data-action="toggle-fav-cat" data-cat="${cat}">${isFav ? '★' : '☆'}</span>` : ''}
            </button>`;
        }).join('')}
        <button class="dash-cat-chip-more" type="button"
                data-action="toggle-show-all-cats"
                title="${showAll ? 'Masquer les catégories non favorites' : 'Afficher toutes les catégories'}">
          ${showAll ? '− Moins' : `+ ${categories.length - visibleCats.length} autres`}
        </button>
      </nav>

      <!-- v8.20.0 : barre d'actions rapides pour accéder aux 2 workflows séance -->
      <div class="dash-quick-actions">
        <button class="dash-quick-btn preseance" type="button" data-action="open-pre-seance"
                title="Préparer la séance d'aujourd'hui : présents, groupes, principes, timing">
          <span class="dash-quick-icon">📝</span>
          <div class="dash-quick-txt">
            <strong>Préparer la séance</strong>
            <span>Groupes, principes, timing</span>
          </div>
        </button>
        <button class="dash-quick-btn terrain" type="button" data-action="live-training"
                title="Lancer le Mode Terrain : jonglerie + objectifs au bord du terrain">
          <span class="dash-quick-icon">⚽</span>
          <div class="dash-quick-txt">
            <strong>Mode Terrain</strong>
            <span>Jonglerie + objectifs</span>
          </div>
        </button>
      </div>

      <div class="dashboard-hero">
        <div class="dash-hero-main">
          <div class="dash-identity-badge" style="background:${identityBg};color:${identityFg};border:1px solid ${identityBorder}">${h(currentIdentity)}</div>
          <h1>${h(getClubDisplayName(state.cat))}</h1>
          ${renderSyncBadge(supabaseConfig)}
        </div>
        <!-- v8.23.0 : stats allégées — virées Joueuses (toujours 0) et Catégories (redondant) -->
        <div class="dashboard-stats">
          <div class="dash-stat"><span>Joueurs</span><strong>${summary.totalPlayers}</strong></div>
          <div class="dash-stat"><span>Équipes</span><strong>${summary.totalTeams}</strong></div>
        </div>
      </div>

      ${renderBirthdaysCard()}

      <!-- v8.23.0 : carte "Infos diverses" retirée (contenait depuis 6 mois le placeholder) -->
      <div class="dashboard-main-grid dashboard-main-grid-compact">
        ${renderCategoryAccessCard(categories)}
        ${renderStandingsCard(feeds.standings, feeds.availablePhases, feeds.selectedPhase)}
      </div>
    </section>
  `;
}

/* ── Widget anniversaires (aujourd'hui + 30 jours à venir) ── */
function renderBirthdaysCard() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const bdays = [];
  Object.keys(state.data || {}).forEach(cat => {
    const players = state.data[cat] || {};
    Object.keys(players).forEach(pid => {
      const prof = players[pid]?.profil;
      if (!prof || prof.left) return;
      if (!prof.naissance) return;
      const nais = new Date(prof.naissance);
      if (isNaN(nais.getTime())) return;
      // Prochain anniversaire à venir
      const next = new Date(today.getFullYear(), nais.getMonth(), nais.getDate());
      if (next < today) next.setFullYear(today.getFullYear() + 1);
      const daysUntil = Math.round((next.getTime() - today.getTime()) / 86400000);
      const age = next.getFullYear() - nais.getFullYear();
      const displayName = (prof.prenom && prof.nom) ? prof.prenom + ' ' + prof.nom : pid;
      bdays.push({ pid, cat, displayName, nais, daysUntil, age, month: nais.getMonth(), day: nais.getDate() });
    });
  });
  bdays.sort((a, b) => a.daysUntil - b.daysUntil);
  const upcoming = bdays.filter(b => b.daysUntil <= 30);
  const todays = upcoming.filter(b => b.daysUntil === 0);

  if (!upcoming.length) return '';

  return `
    <section class="dashboard-card birthday-card">
      <div class="card-head">
        <div><div class="card-kicker">Anniversaires</div><h2>🎂 À venir</h2></div>
      </div>
      ${todays.length ? `
        <div class="birthday-today">
          🎉 <strong>Aujourd'hui</strong> :
          ${todays.map(b => `<span class="bday-chip bday-chip-today">${h(b.displayName)} (${b.age} ans · ${b.cat.toUpperCase()})</span>`).join(' ')}
        </div>` : ''}
      <div class="birthday-list">
        ${upcoming.filter(b => b.daysUntil > 0).slice(0, 8).map(b => {
          const dateLbl = String(b.day).padStart(2, '0') + '/' + String(b.month + 1).padStart(2, '0');
          const inLbl = b.daysUntil === 1 ? 'demain' : 'dans ' + b.daysUntil + ' j';
          return `<div class="bday-row">
            <span class="bday-date">${dateLbl}</span>
            <span class="bday-name">${h(b.displayName)}</span>
            <span class="bday-cat">${h(b.cat.toUpperCase())}</span>
            <span class="bday-age">${b.age} ans</span>
            <span class="bday-in">${inLbl}</span>
          </div>`;
        }).join('')}
      </div>
    </section>`;
}
