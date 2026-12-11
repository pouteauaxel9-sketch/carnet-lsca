// app-render-player.js — Fiche joueur, vue équipe, bilans, renderMain/renderAll, graphiques radar/historique.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

function getLastObsDate(pid, season = state.season) {
  // v8.7.0 : observations post-match désactivées
  const obs = [];
  if (!obs.length) return null;
  const sorted = [...obs].sort((a, b) => new Date(b.date_match) - new Date(a.date_match));
  return sorted[0]?.date_match || null;
}

// v8.40.0 : renderCategoryPlayerTable / insightsMarkup retirés — fonctions mortes
// (jamais appelées depuis la suppression de l'eval). ~85 lignes retirées.

// v8.40.0 : evolutionCard / quickViewBody retirées (fonctions mortes, ~60 lignes).

// v8.21.0 : agrégation des stats matchs d'un joueur depuis state.data[cat][pid].matchStats
// Résultat : { matchs, V, N, D, buts, passes, minutes, noteMoy, matchesList }
function getPlayerMatchStats(cat, pid) {
  const matchStats = state.data?.[cat]?.[pid]?.matchStats || {};
  const out = {
    matchs: 0, V: 0, N: 0, D: 0,
    buts: 0, passes: 0, minutes: 0,
    noteSum: 0, noteCount: 0,
    matchesList: []  // pour affichage détaillé
  };
  Object.keys(matchStats).forEach(mkey => {
    const s = matchStats[mkey];
    if (!s || !s.played) return;
    out.matchs++;
    out.buts   += Number(s.buts || 0);
    out.passes += Number(s.passes || 0);
    out.minutes += Number(s.minutes || 0);
    if (s.note != null && s.note !== '' && !isNaN(Number(s.note))) {
      out.noteSum += Number(s.note);
      out.noteCount++;
    }
    const m = s.match || {};
    if (m.homeScore != null && m.awayScore != null && m.homeTeam && m.awayTeam) {
      const isHome = /lsca|louverne/i.test(m.homeTeam);
      const myScore = isHome ? m.homeScore : m.awayScore;
      const oppScore = isHome ? m.awayScore : m.homeScore;
      let res = '';
      if (myScore > oppScore) { out.V++; res = 'V'; }
      else if (myScore < oppScore) { out.D++; res = 'D'; }
      else { out.N++; res = 'N'; }
      out.matchesList.push({
        date: m.date, oppTeam: isHome ? m.awayTeam : m.homeTeam,
        myScore, oppScore, isHome, res,
        buts: s.buts || 0, passes: s.passes || 0, minutes: s.minutes || 0, note: s.note
      });
    }
  });
  out.noteMoy = out.noteCount > 0 ? +(out.noteSum / out.noteCount).toFixed(1) : null;
  // Tri des matchs par date desc
  out.matchesList.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return out;
}

function renderPlayerMatchStatsWidget(pid) {
  const s = getPlayerMatchStats(state.cat, pid);
  if (s.matchs === 0) {
    return `<p class="collapsible-empty">Aucun match joué cette saison. Les stats apparaîtront après saisie dans le modal stats match.</p>`;
  }
  const winPct = s.matchs > 0 ? Math.round((s.V / s.matchs) * 100) : 0;
  const rows = s.matchesList.slice(0, 15).map(m => {
    const resCol = m.res === 'V' ? '#16a34a' : m.res === 'D' ? '#dc2626' : '#d97706';
    const dateStr = m.date ? new Date(m.date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) : '—';
    return `
      <tr>
        <td style="color:#64748b;font-size:12px">${h(dateStr)}</td>
        <td><strong style="color:${resCol}">${m.res}</strong> ${m.myScore}-${m.oppScore}</td>
        <td style="font-size:13px;color:#475569">${m.isHome ? '🏠' : '✈'} ${h(m.oppTeam)}</td>
        <td style="text-align:center">${m.buts || '—'}</td>
        <td style="text-align:center">${m.passes || '—'}</td>
        <td style="text-align:center">${m.minutes ? m.minutes + '\'' : '—'}</td>
        <td style="text-align:center">${m.note != null && m.note !== '' ? m.note + '/10' : '—'}</td>
      </tr>`;
  }).join('');
  return `
    <div class="player-match-stats">
      <div class="pms-summary">
        <div class="pms-stat"><strong>${s.matchs}</strong><span>Matchs</span></div>
        <div class="pms-stat pms-stat-v"><strong>${s.V}</strong><span>Victoires</span></div>
        <div class="pms-stat pms-stat-n"><strong>${s.N}</strong><span>Nuls</span></div>
        <div class="pms-stat pms-stat-d"><strong>${s.D}</strong><span>Défaites</span></div>
        <div class="pms-stat"><strong>${winPct}%</strong><span>% Victoire</span></div>
      </div>
      <div class="pms-summary">
        <div class="pms-stat"><strong>${s.buts}</strong><span>⚽ Buts</span></div>
        <div class="pms-stat"><strong>${s.passes}</strong><span>🎯 Passes D.</span></div>
        <div class="pms-stat"><strong>${s.minutes}'</strong><span>⏱ Minutes</span></div>
        <div class="pms-stat"><strong>${s.noteMoy != null ? s.noteMoy + '/10' : '—'}</strong><span>⭐ Note moy.</span></div>
      </div>
      <div class="pms-table-wrap">
        <table class="pms-table">
          <thead>
            <tr><th>Date</th><th>Résultat</th><th>Adversaire</th><th>⚽</th><th>🎯</th><th>⏱</th><th>⭐</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        ${s.matchesList.length > 15 ? `<p class="pms-more">+ ${s.matchesList.length - 15} matchs plus anciens</p>` : ''}
      </div>
    </div>
  `;
}

function profileBody(pid) {
  const prof = getProf(pid);
  const gap = getGapToIdeal(pid);
  const strongest = strongestPillar(pid);
  const weakest = getMainWeakness(pid);
  const completion = getCompletion(pid);
  const insights = getInsights(pid);
  const objectifs = Array.isArray(prof.objectifs) && prof.objectifs.length ? prof.objectifs : [''];

  const objRows = objectifs.map((item, index) => `
    <div class="obj-row">
      <input class="obj-input" type="text" placeholder="Objectif ${index + 1}..." value="${h(item || '')}" data-action="update-obj" data-index="${index}">
      <button class="obj-del" type="button" data-action="delete-obj" data-index="${index}" aria-label="Supprimer l'objectif ${index + 1}">x</button>
    </div>
  `).join('');

  // Bloc Suivi joueur (mini-onglets : Jonglerie / Matchs / Assiduité)
  // v8.21.0 : ajout onglet Matchs (stats V/N/D + buts + passes depuis matchStats)
  let followup = state.selFollowup || 'juggle';
  if (followup === 'injury' || followup === 'weekly') followup = 'juggle'; // migration
  const followupTabs = [
    { key: 'juggle',     label: 'Jonglerie',      icon: '⚽' },
    { key: 'matchs',     label: 'Matchs',         icon: '🏆' },
    { key: 'attendance', label: 'Assiduité',      icon: '📅' },
    { key: 'principes',  label: 'Principes',      icon: '🎯' }, // v8.60.0
  ];
  let followupContent = '';
  if (followup === 'juggle')          followupContent = window.SessionsHistoryModule?.renderPlayerJuggleWidget?.(pid, state.cat) || '<p class="collapsible-empty">Aucune mesure enregistrée.</p>';
  else if (followup === 'matchs')     followupContent = renderPlayerMatchStatsWidget(pid);
  else if (followup === 'attendance') followupContent = window.AttendanceModule?.renderWidget?.(pid) || '<p class="collapsible-empty">Aucun pointage.</p>';
  else if (followup === 'principes')  followupContent = window.SeasonPlanModule?.renderPlayerPrinciplesWidget?.(pid, state.cat) || '<p class="collapsible-empty">Plan de saison indisponible.</p>';

  const followupBlock = `
    <section class="player-followup">
      <div class="player-followup-header">
        <div class="card-kicker">Suivi joueur</div>
        <nav class="player-followup-tabs" role="tablist" aria-label="Suivi du joueur">
          ${followupTabs.map(t => `
            <button class="player-followup-tab ${followup === t.key ? 'on' : ''}"
                    type="button"
                    data-action="set-followup" data-followup="${t.key}"
                    role="tab" aria-selected="${followup === t.key}">
              <span class="pft-icon">${t.icon}</span>
              <span class="pft-label">${h(t.label)}</span>
            </button>
          `).join('')}
        </nav>
      </div>
      <div class="player-followup-body">${followupContent}</div>
    </section>`;

  return `
    <div class="form-section-title">Fiche joueur</div>
    <div class="form-grid form-grid-3col">
      <div class="field-group"><label class="field-label" for="pf-nom">Nom</label><input class="field-input" id="pf-nom" type="text" value="${h(prof.nom)}" data-field="nom"></div>
      <div class="field-group"><label class="field-label" for="pf-prenom">Prenom</label><input class="field-input" id="pf-prenom" type="text" value="${h(prof.prenom)}" data-field="prenom"></div>
      <div class="field-group"><label class="field-label" for="pf-birth">Date de naissance</label><input class="field-input" id="pf-birth" type="date" value="${h(prof.naissance)}" data-field="naissance"></div>
      <div class="field-group"><label class="field-label" for="pf-licence">N° licence</label><input class="field-input" id="pf-licence" type="text" value="${h(prof.licence)}" data-field="licence"></div>
      <div class="field-group"><label class="field-label" for="pf-years">Années au club</label><input class="field-input" id="pf-years" type="number" min="0" max="20" value="${h(prof.annees_club)}" data-field="annees_club"></div>
      <div class="field-group">
        <label class="field-label" for="pf-club">Club d'origine</label>
        <select class="field-input" id="pf-club" data-field="club_origine">
          <option value="">— Choisir —</option>
          ${(window.CLUBS_ORIGINE || []).map(c =>
            `<option value="${h(c.key)}" ${prof.club_origine === c.key ? 'selected' : ''}>${h(c.label)}</option>`).join('')}
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="pf-team">Équipe</label>
        <select class="field-input" id="pf-team" data-field="team">
          <option value="">— Non assigné —</option>
          ${(CLUB_DATA.categories[state.cat]?.teams || []).map(t =>
            `<option value="${h(t)}" ${prof.team === t ? 'selected' : ''}>${h(t)}</option>`).join('')}
        </select>
      </div>
      ${state.cat !== 'u9' && state.cat !== 'u7' ? `
      <div class="field-group">
        <label class="field-label" for="pf-poste1">Poste principal</label>
        <select class="field-input" id="pf-poste1" data-field="poste1">
          <option value="">Choisir</option>
          ${POSTES.map(poste => `<option value="${h(poste)}" ${prof.poste1 === poste ? 'selected' : ''}>${h(poste)}</option>`).join('')}
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="pf-poste2">Poste secondaire</label>
        <select class="field-input" id="pf-poste2" data-field="poste2">
          <option value="">Optionnel</option>
          ${POSTES.map(poste => `<option value="${h(poste)}" ${prof.poste2 === poste ? 'selected' : ''}>${h(poste)}</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="field-group full">
        <div class="field-label">Pied fort</div>
        <div class="foot-row">
          ${[['droit', 'Droit'],['gauche', 'Gauche'],['ambidextre', 'Les deux']].map(([value, label]) => `
            <button class="foot-btn ${prof.pied === value ? 'on' : ''}" type="button" data-action="set-foot" data-value="${value}">
              <div class="foot-icon">Pied</div><div>${h(label)}</div>
            </button>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- v8.36.0 : blocs Lecture coach / Axe principal / Evolution du score / Écart poste
         retirés — ils dépendaient de l'évaluation 40 critères (supprimée en v8.15) et
         affichaient systématiquement "A définir / Pas d'alerte / Pas assez de saisons". -->
    ${followupBlock}

    <div class="form-section-title">Objectifs de saison</div>
    <div class="obj-list">${objRows}<button class="add-obj" type="button" data-action="add-obj">+ Ajouter un objectif</button></div>

    <div class="form-footer"><span class="save-hint">Autosauvegarde active</span><button class="btn btn-primary" type="button" data-action="save-player">Sauvegarder maintenant</button></div>
  `;
}

function renderMorphoHistory(prof) {
  const history = Array.isArray(prof.history) ? prof.history : [];
  if (!history.length) {
    return `<div class="morpho-history-card">
      <div class="card-kicker">Évolution morphologique</div>
      <p class="info-text">Aucune mesure datée pour le moment. Renseigne la taille/poids actuels puis clique sur « Enregistrer la mesure du jour » pour démarrer le suivi.</p>
    </div>`;
  }
  const sorted = [...history].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const maxT = Math.max(...sorted.map(m => Number(m.taille) || 0));
  const maxW = Math.max(...sorted.map(m => Number(m.poids)  || 0));
  const minT = Math.min(...sorted.filter(m => m.taille).map(m => Number(m.taille)), maxT);
  const minW = Math.min(...sorted.filter(m => m.poids).map(m => Number(m.poids)),  maxW);

  const rows = sorted.slice().reverse().map(m => {
    const dateStr = m.date ? new Date(m.date).toLocaleDateString('fr-FR') : '—';
    return `<div class="morpho-row">
      <span class="morpho-date">${h(dateStr)}</span>
      <span class="morpho-val">${m.taille ? m.taille + ' cm' : '—'}</span>
      <span class="morpho-val">${m.poids ? m.poids + ' kg' : '—'}</span>
      ${m.imc ? `<span class="morpho-imc">IMC ${m.imc}</span>` : ''}
      <button class="att-del" type="button"
        data-action="remove-morpho" data-date="${h(m.date)}"
        aria-label="Supprimer la mesure">×</button>
    </div>`;
  }).join('');

  // Petite frise SVG taille/poids
  const w = 320, hh = 110, pad = 20;
  function points(field, min, max) {
    if (max <= min) return '';
    return sorted.map((m, i) => {
      const v = Number(m[field]);
      if (!v) return null;
      const x = pad + (sorted.length === 1 ? (w - 2 * pad) / 2 : (i * (w - 2 * pad) / (sorted.length - 1)));
      const y = hh - pad - ((v - min) / (max - min)) * (hh - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).filter(Boolean).join(' ');
  }
  const tPoints = maxT > minT ? points('taille', minT, maxT) : '';
  const wPoints = maxW > minW ? points('poids',  minW, maxW) : '';
  const svg = (tPoints || wPoints) ? `
    <svg viewBox="0 0 ${w} ${hh}" class="morpho-spark" xmlns="http://www.w3.org/2000/svg" aria-label="Évolution taille / poids">
      ${tPoints ? `<polyline fill="none" stroke="#185fa5" stroke-width="2" points="${tPoints}"/>` : ''}
      ${wPoints ? `<polyline fill="none" stroke="#854f0b" stroke-width="2" stroke-dasharray="4 3" points="${wPoints}"/>` : ''}
    </svg>
    <div class="morpho-legend">
      <span><span class="morpho-dot" style="background:#185fa5"></span>Taille</span>
      <span><span class="morpho-dot" style="background:#854f0b"></span>Poids</span>
    </div>` : '';

  return `<div class="morpho-history-card">
    <div class="card-kicker">Évolution morphologique</div>
    <h3>${history.length} mesure${history.length > 1 ? 's' : ''}</h3>
    ${svg}
    <div class="morpho-list">${rows}</div>
  </div>`;
}

// v8.40.0 : renderCategoryComparison + evaluationBody retirées (fonctions mortes, ~130 lignes).

function renderPlayerView() {
  // v8.15.0 : l'évaluation complète (40 critères + score + niveau + radar + comparateur)
  // est retirée de la UI. On garde uniquement Profil + Séances (jonglerie + stats matchs).
  // Le code eval reste en place dans app.js pour ne pas casser career.
  const pid = state.selPlayer;
  ensureData(state.cat, pid, state.season);

  // Migration : anciennes sections obsolètes
  if (state.selSection === 'jonglerie') state.selSection = 'seance';
  if (state.selSection === 'observation') state.selSection = 'profil';
  if (state.selSection === 'evaluation') state.selSection = 'seance';

  const prof = getProf(pid);
  const displayName = (prof.prenom && prof.nom) ? (prof.prenom + ' ' + prof.nom) : pid;
  const piedLabel = prof.pied === 'droit' ? 'Pied droit' : prof.pied === 'gauche' ? 'Pied gauche' : prof.pied === 'ambidextre' ? 'Ambidextre' : null;
  const profileTone = getPlayerTone(pid);

  // 2 onglets : Profil + Séances (évaluation retirée en v8.15.0)
  const sectionTabs = [
    ['profil', 'Profil'],
    ['seance', 'Séances'],
  ].map(([key, label]) => `<button class="stab ${state.selSection === key ? 'on' : ''}" type="button" data-action="set-section" data-section="${key}">${label}</button>`).join('');

  let body = '';
  if (state.selSection === 'profil') body = profileBody(pid);
  else body = window.SeanceModule?.renderBody?.(pid) ?? '<p>Module séances non chargé.</p>';

  // v8.42.0 : breadcrumb Fiche joueur
  const bcCrumbs = [
    { label: '🏠 Accueil', action: 'set-view', data: { view: 'dashboard' } },
    { label: '👥 ' + (CAT_LABELS[state.cat] || state.cat).toUpperCase(), action: 'back-to-category' },
    { label: h(displayName) },
  ];

  return `
    <div class="profile-card" style="--player-accent:${profileTone}">
      ${renderBreadcrumb(bcCrumbs)}
      <div class="profile-hero">
        <div class="hero-photo-wrap">
          <div class="hero-photo">${prof.photo ? `<img src="${prof.photo}" alt="${h(displayName)}">` : `<div class="hero-photo-hint">Ajouter une photo du joueur</div>`}</div>
          <label class="hero-photo-badge" for="photo-input" title="Changer la photo">+</label>
          <input id="photo-input" class="sr-only" type="file" accept="image/*">
        </div>
        <div class="hero-body">
          <div class="hero-topline">
            <div>
              <div class="hero-name">${h(displayName)}</div>
              <div class="hero-tags">
                <span class="hero-tag">${h(CAT_LABELS[state.cat])}</span>
                <span class="hero-tag">Saison ${h(state.season)}</span>
                ${piedLabel ? `<span class="hero-tag">${h(piedLabel)}</span>` : ''}
              </div>
            </div>
            <div class="hero-actions">
              <!-- v8.32.0 : bouton "Bilan joueur" PDF retiré (jamais utilisé) -->
              <button class="btn" type="button" data-action="back-to-category">Retour catégorie</button>
              <button class="btn" type="button" data-action="open-career" data-pid="${h(pid)}">📅 Carrière</button>
            </div>
          </div>
          <div class="hero-postes"><span class="poste-main">${h(prof.poste1 || 'Poste non défini')}</span>${prof.poste2 ? `<span class="poste-sec">${h(prof.poste2)}</span>` : ''}</div>
        </div>
      </div>

      <div class="toolbar toolbar-top">
        <div class="section-tabs">${sectionTabs}</div>
        <div class="toolbar-right">
          ${prof.photo ? `<button class="btn" type="button" data-action="clear-player-photo">Supprimer la photo</button>` : ''}
        </div>
      </div>
      <div class="sec-body">${body}</div>
    </div>
  `;
}

function renderTeamListShell() {
  const teams = window.TeamModule?.listTeams(state.cat) || [];
  const catLabel = CAT_LABELS[state.cat] || state.cat.toUpperCase();
  return `
    <section class="team-shell">
      <div class="team-toolbar">
        <div class="view-switcher">
          ${Object.keys(CAT_LABELS).map(cat => `
            <button class="view-chip ${state.cat === cat ? 'on' : ''}" type="button" data-action="switch-category" data-cat="${cat}">
              ${h(CAT_LABELS[cat])}
            </button>
          `).join('')}
        </div>
        <div class="toolbar-right"></div>
      </div>
      <div class="team-listing-hero">
        <div>
          <div class="card-kicker">Équipes • ${h(catLabel)}</div>
          <h1>${teams.length} équipe${teams.length > 1 ? 's' : ''}</h1>
          <p>Bilan saison ${h(state.season)} dérivé des observations match de chaque joueur.
          ${teams.length === 0 ? ' Aucune équipe configurée pour cette catégorie.' : ''}</p>
        </div>
      </div>
      ${window.TeamModule?.renderListBody(state.cat) || ''}
    </section>`;
}

function renderPlayerEmptyState() {
  const cat = state.cat;
  const players = Object.keys(state.data?.[cat] || {});
  const total = players.length;
  // Top 3 derniers consultés (via ux state) ou alphabétique
  let recent = [];
  try {
    const ux = JSON.parse(localStorage.getItem('cfb6_ux_state') || '{}');
    if (ux.lastPlayer && state.data[cat]?.[ux.lastPlayer]) recent.push(ux.lastPlayer);
  } catch {}
  // Compléter avec 3 joueurs en alphabétique
  players.sort().forEach(p => {
    if (recent.length < 4 && !recent.includes(p)) recent.push(p);
  });
  const recentBtns = recent.slice(0, 4).map(pid => {
    const prof = state.data[cat][pid]?.[state.season]?.profil || {};
    const name = (prof.prenom && prof.nom) ? prof.prenom + ' ' + prof.nom : pid;
    return `<button class="quick-player-btn" type="button" data-action="select-player" data-player="${h(pid)}">
      <span class="quick-player-initials">${h(name.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase())}</span>
      <span>${h(name)}</span>
    </button>`;
  }).join('');

  return `
    <div class="empty-state empty-state-rich">
      <div class="empty-icon">👤</div>
      <h2 style="margin:8px 0 4px">Sélectionne un joueur</h2>
      <p>Choisis un joueur dans la liste à gauche pour voir sa fiche : profil, présences, jonglerie, stats de match.</p>
      ${recent.length ? `
        <div class="empty-recent">
          <div class="empty-recent-title">Accès rapide${recent.length > 1 ? 's' : ''} :</div>
          <div class="quick-players">${recentBtns}</div>
        </div>
      ` : ''}
      <div class="empty-shortcuts">
        <div class="empty-shortcut-title">Raccourcis</div>
        <div class="empty-shortcuts-list">
          <button class="btn btn-ghost" type="button" data-action="open-pre-seance">📝 Préparer séance</button>
          <button class="btn btn-ghost" type="button" data-action="live-training">⚡ Mode Terrain</button>
          <button class="btn btn-ghost" type="button" data-roster-action="open-create">+ Ajouter un joueur</button>
        </div>
        <div class="empty-tip">💡 Astuce : tape <kbd>/</kbd> ou <kbd>Ctrl+K</kbd> pour rechercher un joueur</div>
      </div>
    </div>
  `;
}

// v8.42.0 : breadcrumb central pour toutes les vues imbriquées.
// Chaque item est { label, action, data } où action est un data-action existant.
// Le dernier item est le "current" (non cliquable, en gras).
function renderBreadcrumb(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const parts = items.map((item, i) => {
    const isLast = i === items.length - 1;
    if (isLast || !item.action) {
      return '<span class="breadcrumb-current">' + h(item.label) + '</span>';
    }
    const dataAttrs = Object.entries(item.data || {})
      .map(([k, v]) => 'data-' + k + '="' + h(v) + '"').join(' ');
    return '<button class="breadcrumb-link" type="button" data-action="' + h(item.action) + '" ' + dataAttrs + '>' +
             h(item.label) +
           '</button>';
  });
  return '<nav class="breadcrumb" aria-label="Fil d\'Ariane">' +
           parts.join('<span class="breadcrumb-sep">›</span>') +
         '</nav>';
}

function renderBilansMegaView() {
  // v8.11.0 : onglets Analyses + Direction retirés (modules morts : AdvancedStats, Transverse, Directeur)
  const sub = state.bilansTab || 'equipes';
  const cat = state.cat;
  const catLabel = (CAT_LABELS[cat] || cat).toUpperCase();
  const tabs = [
    { key: 'equipes',   label: 'Équipes' },
    { key: 'seances',   label: '📝 Séances' },
  ];
  // Reset si on arrive sur un ancien onglet qui n'existe plus
  if (sub !== 'equipes' && sub !== 'seances') state.bilansTab = 'equipes';
  const effectiveSub = state.bilansTab || 'equipes';

  let body = '';
  if (effectiveSub === 'equipes') {
    const teamModule = window.TeamModule;
    if (!teamModule) body = '<p>Module équipes non chargé.</p>';
    else if (state.selTeam) body = teamModule.renderTeamBody(cat, state.selTeam);
    else body = renderTeamListShell();
  } else if (effectiveSub === 'seances') {
    body = window.SessionsHistoryModule?.renderBody?.(cat) || '<p>Module Séances non chargé.</p>';
  }

  // v8.42.0 : breadcrumb Bilans › (Équipes | Séances) › [équipe sélectionnée]
  const crumbs = [
    { label: '🏠 Accueil', action: 'set-view', data: { view: 'dashboard' } },
    { label: '📊 Bilans ' + catLabel },
  ];
  if (effectiveSub === 'equipes' && state.selTeam) {
    crumbs[1] = { label: '📊 Bilans ' + catLabel, action: 'back-teams' };
    crumbs.push({ label: '🏆 ' + state.selTeam });
  } else if (effectiveSub === 'seances' && state.historySessionDate) {
    crumbs[1] = { label: '📊 Bilans ' + catLabel, action: 'set-bilans-tab', data: { tab: 'seances' } };
    crumbs.push({ label: '📝 Séance ' + state.historySessionDate });
  }

  return `
    <div class="bilans-shell">
      ${renderBreadcrumb(crumbs)}
      <header class="bilans-head">
        <div>
          <h1 class="bilans-title">Bilans <span class="bilans-cat">${h(catLabel)}</span></h1>
          <p class="bilans-sub">Toutes les analyses et vues d'ensemble en un seul endroit.</p>
        </div>
      </header>
      <nav class="bilans-subtabs" role="tablist" aria-label="Sous-onglets Bilans">
        ${tabs.map(t => `
          <button class="bilans-subtab ${sub === t.key ? 'on' : ''}"
                  type="button"
                  data-action="set-bilans-tab" data-tab="${t.key}"
                  role="tab" aria-selected="${sub === t.key}">
            ${h(t.label)}
          </button>
        `).join('')}
      </nav>
      <div class="bilans-body">
        ${body}
      </div>
    </div>
  `;
}

function renderMain() {
  const el = q('#main-content');
  if (state.view === 'dashboard') el.innerHTML = renderDashboard();
  else if (state.view === 'player' && state.selPlayer) {
    try {
      el.innerHTML = renderPlayerView();
    } catch (err) {
      console.error('[Fiche joueur] erreur de rendu:', err);
      el.innerHTML = `<div class="empty-state">
        <h2 style="color:#dc2626">⚠ Erreur d'affichage de la fiche</h2>
        <p>${h(err.message || String(err))}</p>
        <p style="font-size:12px;color:#64748b">Ouvre la console (F12) pour voir la stack complète, puis envoie-moi une capture.</p>
      </div>`;
    }
  }
  else if (state.view === 'player' && !state.selPlayer) el.innerHTML = renderPlayerEmptyState();
  else if (state.view === 'team') {
    const teamModule = window.TeamModule;
    if (!teamModule) el.innerHTML = '<p>Module équipes non chargé.</p>';
    else if (state.selTeam) el.innerHTML = teamModule.renderTeamBody(state.cat, state.selTeam);
    else el.innerHTML = renderTeamListShell();
  }
  else if (state.view === 'weekly') {
    // v8.19.0 : vue Semaine retirée, redirection vers dashboard
    state.view = 'dashboard';
    el.innerHTML = renderDashboard();
  }
  else if (state.view === 'bilans') {
    el.innerHTML = renderBilansMegaView();
  }
  else if (state.view === 'pedago') {
    el.innerHTML = window.SeasonPlanModule?.renderHub?.(state.cat) || '<p>Module pédagogie non chargé.</p>';
  }
  else el.innerHTML = renderDashboard();

  if (state.view === 'player' && state.selPlayer) {
    const values = pillars().map(pillar => getPillarPercent(state.cat, state.selPlayer, pillar.key));
    const compareValues = state.comparePlayer ? pillars().map(pillar => getPillarPercent(state.cat, state.comparePlayer, pillar.key)) : [];
    const hasRadar = values.some(value => value > 0) || compareValues.some(value => value > 0);
    if (hasRadar) drawRadar(state.selPlayer, values, compareValues);
    drawHistoryChart(state.selPlayer);
    // Modules afterRender (graphes séances / observations)
    if (state.selSection !== 'seance') window.SeanceModule?.destroyCharts?.();
    if (state.selSection !== 'observation') window.ObsModule?.destroyCharts?.();
    window.SeanceModule?.afterRender?.(state.selPlayer);
    window.ObsModule?.afterRender?.(state.selPlayer);
  } else {
    if (rchart) { rchart.destroy(); rchart = null; }
    if (historyChart) { historyChart.destroy(); historyChart = null; }
    window.SeanceModule?.destroyCharts?.();
    window.ObsModule?.destroyCharts?.();
  }
}

function drawRadar(pid, values, compareValues = []) {
  const canvas = q('#rc');
  if (!canvas) return;
  if (rchart) { rchart.destroy(); rchart = null; }

  const datasets = [{
    label:pid,
    data:values,
    backgroundColor:'rgba(255,255,255,0.18)',
    borderColor:'rgba(255,255,255,0.9)',
    borderWidth:1.8,
    pointBackgroundColor:'#fff',
    pointBorderColor:'#0c447c',
    pointRadius:2.5
  }];

  if (state.comparePlayer && compareValues.some(value => value > 0)) {
    datasets.push({
      label:state.comparePlayer,
      data:compareValues,
      backgroundColor:'rgba(215,221,232,0.12)',
      borderColor:'rgba(221,228,239,0.75)',
      borderWidth:1.4,
      pointBackgroundColor:'#d9dee7',
      pointBorderColor:'#6c7381',
      pointRadius:2
    });
  }

  rchart = new Chart(canvas, {
    type:'radar',
    data:{ labels:pillars().map(item => item.label), datasets },
    options:{
      responsive:false,
      plugins:{ legend:{ display:datasets.length > 1, labels:{ color:'#fff', boxWidth:10 } } },
      scales:{
        r:{
          min:0,max:100,
          ticks:{ stepSize:25, backdropColor:'transparent', color:'rgba(255,255,255,0.55)', font:{ size:8 } },
          grid:{ color:'rgba(255,255,255,0.24)' },
          angleLines:{ color:'rgba(255,255,255,0.2)' },
          pointLabels:{ color:'rgba(255,255,255,0.88)', font:{ size:9, family:'Outfit' } }
        }
      }
    }
  });
}

function drawHistoryChart(pid) {
  const canvas = q('#history-chart');
  if (!canvas) {
    if (historyChart) { historyChart.destroy(); historyChart = null; }
    return;
  }

  const series = getSeasonSeries(pid);
  if (historyChart) { historyChart.destroy(); historyChart = null; }
  if (!series.length) return;

  historyChart = new Chart(canvas, {
    type:'line',
    data:{
      labels:series.map(item => item.season),
      datasets:[{
        label:'Score global',
        data:series.map(item => item.score),
        borderColor:getPlayerTone(pid),
        backgroundColor:'rgba(24,95,165,0.08)',
        fill:true,
        tension:0.32,
        pointRadius:3,
        pointHoverRadius:4
      }]
    },
    options:{
      maintainAspectRatio:false,
      plugins:{ legend:{ display:false } },
      scales:{
        x:{ ticks:{ color:'#5e5b54' }, grid:{ display:false } },
        y:{ min:0, max:100, ticks:{ color:'#5e5b54', callback:value => value + '%' }, grid:{ color:'rgba(0,0,0,0.08)' } }
      }
    }
  });
}

function renderAll() {
  const layout = q('.main-layout');
  layout.classList.toggle('dashboard-mode', state.view === 'dashboard');
  // La sidebar joueurs n'est utile que sur la vue Joueurs
  layout.classList.toggle('no-sidebar', state.view !== 'player');
  updateNavLogo();
  renderPrimaryNav();
  renderSeasonOptions();
  renderSidebar();
  renderMain();
  q('#sb-search').value = state.search;
  q('#refresh-btn').textContent = state.remoteStatus === 'refreshing' ? '🔄 Actualisation…' : '🔄 Actualiser les classements FFF';
  q('#refresh-btn').disabled = state.remoteStatus === 'refreshing';
}

// Change le logo de la nav selon la catégorie active
// U13 → GJ LSCA · toutes les autres → Louverné Sports
function updateNavLogo() {
  const img  = document.getElementById('nav-logo-img');
  const link = document.getElementById('nav-logo');
  if (!img) return;
  const isLsca = state.cat === 'u13';
  const nextSrc  = isLsca ? 'assets/logo-gj-lsca.png' : 'assets/logo-louverne-sports.png';
  const nextAlt  = isLsca ? 'GJ LSCA' : 'Louverné Sports';
  // N'actualise le src que si différent (évite reflow + requête inutile)
  const curBase = img.getAttribute('src') || '';
  if (!curBase.endsWith(nextSrc.split('/').pop())) img.src = nextSrc;
  if (img.alt !== nextAlt) img.alt = nextAlt;
  if (link) link.setAttribute('aria-label', 'Accueil ' + nextAlt);
}
