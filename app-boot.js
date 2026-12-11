// app-boot.js — Démarrage : loadAll, window.appUtils, dispatchers des modules, écouteurs globaux, init.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

function loadAll() {
  state.remoteSources = createInitialRemoteSources();
  try {
    const raw = localStorage.getItem(APP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.data = {};
        CATS.forEach(cat => { state.data[cat] = parsed[cat] || {}; });
        // v8.47.0 : préserver les clés top-level hors catégories (ex: _exercises de la bibliothèque)
        Object.keys(parsed).forEach(k => {
          if (!CATS.includes(k) && !(k in state.data)) state.data[k] = parsed[k];
        });
      }
    }
  } catch (error) {
    console.error(error);
  }

  CATS.forEach(cat => {
    JDATA[cat].players.forEach(player => ensureData(cat, player.name, state.season));
  });

  renderAll();
  loadGithubFeeds();
  if (supabaseApi && supabaseApi.isConfigured()) {
    state.remoteStatus = 'refreshing';
    renderAll();
    loadSupabaseDashboardData()
      .then(() => {
        state.remoteStatus = 'idle';
        renderAll();
        showToast('Supabase connecte');
      })
      .catch(error => {
        console.error(error);
        state.remoteStatus = 'idle';
        renderAll();
        showToast('Lecture Supabase impossible');
      });
  }
}

// Exposer les utilitaires pour les modules externes
window.appUtils = {
  h, q, qq, showToast, schedulePersist, flushPersist, flushPendingPersist,
  renderMain, renderAll, saveAppState,
  buildDashboardFeeds, renderStandingsCard,
};

// Listener dédié aux actions des modules (data-seance-action, data-obs-action, etc.)
/* ══════════════════════════════════════════════════════════
   Registre unique des dispatchers de modules
   ══════════════════════════════════════════════════════════
   Ajouter un module = 1 ligne ici (pas de duplication de code).
   dataAttr = clé camelCase dans dataset (ex 'liveAction' pour data-live-action)
   module   = nom global window.XxxModule qui expose handleAction(el)
   ────────────────────────────────────────────────────────── */
const MODULE_DISPATCHERS = [
  { dataAttr: 'seanceAction',     module: 'SeanceModule' },
  { dataAttr: 'obsAction',        module: 'ObsModule' },
  { dataAttr: 'educatorAction',   module: 'EducatorModule' },
  { dataAttr: 'rosterAction',     module: 'RosterModule' },
  { dataAttr: 'attendanceAction', module: 'AttendanceModule' },
  // injuryAction / InjuryModule retiré v8.11.0 (module mort)
  { dataAttr: 'careerAction',     module: 'CareerModule' },
  // weeklyAction / WeeklyFocusModule retiré v8.19.0 (module desactivé)
  { dataAttr: 'liveAction',       module: 'LiveTrainingModule' },
  // planAction / SeasonPlanModule retiré v8.19.0 (module desactivé)
  // advstatsAction / AdvancedStatsModule retiré v8.11.0 (module mort)
  { dataAttr: 'stxAction',        module: 'SeasonTransitionModule' },
  { dataAttr: 'historyAction',    module: 'SessionsHistoryModule' },
  { dataAttr: 'preAction',        module: 'PreSeanceModule' },
];

// Sélecteur combiné généré automatiquement (data-xxx-action + data-obs-dim)
const MODULE_CLICK_SELECTOR = MODULE_DISPATCHERS
  .map(d => `[data-${d.dataAttr.replace(/([A-Z])/g, '-$1').toLowerCase()}]`)
  .concat('[data-obs-dim]')
  .join(',');

document.addEventListener('click', event => {
  const mt = event.target.closest(MODULE_CLICK_SELECTOR);
  if (!mt) return;
  // Les <select>, <input text/number>, <textarea> gèrent leurs propres événements (change / input).
  // MAIS les checkbox/radio doivent passer par le click dispatcher.
  if (mt.tagName === 'SELECT' || mt.tagName === 'TEXTAREA') return;
  if (mt.tagName === 'INPUT' && mt.type !== 'checkbox' && mt.type !== 'radio') return;

  for (const { dataAttr, module } of MODULE_DISPATCHERS) {
    if (mt.dataset[dataAttr] && window[module]?.handleAction?.(mt)) return;
  }
  // Cas spécial : ObsModule expose aussi handleDimClick pour les dim des piliers
  if (mt.dataset.obsDim) window.ObsModule?.handleDimClick?.(mt);
});

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  // Idem : on laisse passer click sur les selects/inputs texte/textarea (change/input les gèrent).
  // Checkbox et radio doivent recevoir le click.
  if (target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
  if (target.tagName === 'INPUT' && target.type !== 'checkbox' && target.type !== 'radio') return;
  const action = target.dataset.action;

  if (action === 'set-view') {
    const next = target.dataset.view;
    if (next === 'player')      state.view = state.selPlayer ? 'player' : 'player';
    else if (next === 'team')   { state.view = 'bilans'; state.bilansTab = 'equipes'; state.selTeam = null; }
    // 'plan', 'analyses', 'direction' redirigés vers bilans équipes (modules retirés v8.11.0/v8.19.0)
    else if (next === 'plan' || next === 'analyses' || next === 'direction') { state.view = 'bilans'; state.bilansTab = 'equipes'; }
    else if (next === 'categories') { state.view = 'bilans'; state.bilansTab = 'equipes'; state.selTeam = null; }
    else                         state.view = next;
    if (state.view !== 'player') state.selPlayer = null;
    if (state.view !== 'bilans') state.selTeam = null;
    renderAll();
    return;
  }

  if (action === 'set-bilans-tab') {
    state.bilansTab = target.dataset.tab || 'equipes';
    state.selTeam = null;
    renderAll();
    return;
  }

  if (action === 'open-team') {
    state.view = 'bilans';
    state.bilansTab = 'equipes';
    state.selTeam = target.dataset.team || null;
    renderAll();
    return;
  }

  if (action === 'open-career') {
    window.CareerModule?.open?.(target.dataset.pid || state.selPlayer);
    return;
  }

  // Sélection joueur depuis le dashboard direction (change aussi de catégorie)
  if (action === 'select-player-cat') {
    const cat = target.dataset.cat;
    const pid = target.dataset.player;
    if (cat) state.cat = cat;
    state.selPlayer = pid;
    state.view = 'player';
    state.selSection = 'profil';
    state.selPillar = 0;
    renderAll();
    return;
  }

  if (action === 'snapshot-morpho') {
    if (!state.selPlayer) return;
    const prof = getProf(state.selPlayer);
    const taille = Number(prof.taille) || null;
    const poids  = Number(prof.poids)  || null;
    if (!taille && !poids) { showToast('Renseigne d\'abord taille ou poids'); return; }
    if (!Array.isArray(prof.history)) prof.history = [];
    const today = new Date().toISOString().split('T')[0];
    const imc = (taille && poids) ? +(poids / Math.pow(taille / 100, 2)).toFixed(1) : null;
    // Remplace la mesure du jour si elle existe déjà
    const idx = prof.history.findIndex(m => m.date === today);
    const entry = { date: today, taille, poids, imc };
    if (idx >= 0) prof.history[idx] = entry; else prof.history.push(entry);
    schedulePersist('Mesure enregistrée');
    showToast('Mesure du jour enregistrée');
    renderMain();
    return;
  }
  if (action === 'remove-morpho') {
    if (!state.selPlayer) return;
    const prof = getProf(state.selPlayer);
    if (!Array.isArray(prof.history)) return;
    const d = target.dataset.date;
    const idx = prof.history.findIndex(m => m.date === d);
    if (idx >= 0) {
      prof.history.splice(idx, 1);
      schedulePersist('Mesure supprimée');
      showToast('Mesure supprimée');
      renderMain();
    }
    return;
  }
  if (action === 'back-teams') {
    state.selTeam = null;
    renderAll();
    return;
  }
  // v8.25.0 : handler 'open-team-compo' retiré (bouton supprimé, feature jamais aboutie)

  if (action === 'open-category' || action === 'switch-category') {
    state.cat = target.dataset.cat;
    state.selPlayer = null;
    state.view = 'bilans';
    state.bilansTab = 'equipes';
    state.selTeam = null;
    state.comparePlayer = '';
    renderAll();
    return;
  }

  if (action === 'set-dashboard-cat') {
    // Change juste la catégorie active en gardant la vue dashboard
    state.cat = target.dataset.cat;
    state.selPlayer = null;
    state.selTeam = null;
    renderAll();
    return;
  }

  // v8.24.0 : changement de phase affichée sur la carte Classements du dashboard
  if (action === 'set-dash-phase') {
    state.dashPhase = target.dataset.phase || null;
    renderMain();
    return;
  }

  // v8.13.0 : gestion des favoris de catégories dans le switcher dashboard
  if (action === 'toggle-show-all-cats') {
    state.showAllCats = !state.showAllCats;
    renderMain();
    return;
  }
  if (action === 'toggle-fav-cat') {
    event?.stopPropagation?.(); // empêche le clic de basculer aussi la catégorie
    toggleFavCat(target.dataset.cat);
    renderMain();
    return;
  }

  if (action === 'set-filter') {
    state.filt = target.dataset.filter;
    renderSidebar();
    return;
  }

  if (action === 'select-player') {
    state.selPlayer = target.dataset.player;
    state.view = 'player';
    state.selSection = 'profil';
    state.selPillar = 0;
    renderAll();
    return;
  }

  if (action === 'back-to-category') {
    state.view = 'bilans';
    state.bilansTab = 'equipes';
    state.selTeam = null;
    renderAll();
    return;
  }

  if (action === 'set-section') { state.selSection = target.dataset.section; renderMain(); return; }
  if (action === 'set-followup') { state.selFollowup = target.dataset.followup || 'weekly'; renderMain(); return; }
  if (action === 'set-view-mode') { state.viewMode = target.dataset.viewMode; renderMain(); return; }
  if (action === 'set-pillar') { state.selPillar = Number(target.dataset.index); renderMain(); return; }
  if (action === 'set-foot') { setFoot(target.dataset.value); return; }
  if (action === 'add-obj') { addObj(); return; }
  if (action === 'delete-obj') { deleteObj(Number(target.dataset.index)); return; }
  if (action === 'set-rating') { setRating(target.dataset.pillar, Number(target.dataset.index), Number(target.dataset.value)); return; }
  // v8.14.0 : mode d'évaluation rapide / détaillé
  if (action === 'set-eval-mode') {
    state.evalMode = target.dataset.mode || 'quick';
    renderMain();
    return;
  }
  if (action === 'set-pillar-quick') {
    // Note rapide : applique la même note à tous les critères du pilier
    const pillarKey = target.dataset.pillar;
    const value = Number(target.dataset.value);
    const pillar = pillars().find(p => p.key === pillarKey);
    if (!pillar) return;
    ensureData(state.cat, state.selPlayer, state.season);
    const seasonData = state.data[state.cat][state.selPlayer][state.season];
    if (!seasonData.ratings[pillarKey]) seasonData.ratings[pillarKey] = [];
    // Si on reclique sur la même note : reset à 0
    const currentAvg = (() => {
      const r = seasonData.ratings[pillarKey].filter(v => v > 0);
      return r.length ? Math.round(r.reduce((s,v)=>s+v,0) / r.length) : 0;
    })();
    const newVal = currentAvg === value ? 0 : value;
    for (let i = 0; i < pillar.criteria.length; i++) {
      seasonData.ratings[pillarKey][i] = newVal;
    }
    schedulePersist('Note rapide enregistrée');
    renderMain();
    return;
  }
  if (action === 'save-player') { savePlayerNow(); return; }
  // v8.32.0 : handler 'print-report' retiré (bouton supprimé, module en sommeil)
  if (action === 'clear-player-photo') { clearPlayerPhoto(); return; }

  // Menu actions secondaires (Importer JSON / Exporter JSON / Imprimer / Config FFF)
  // v8.44.0 : bibliothèque d'exercices (Chemin 1 pédagogique)
  if (action === 'open-exercises-library') {
    toggleMoreMenu(false);
    window.ExercisesLibrary?.open?.();
    return;
  }
  // v8.50.0 : plan de saison pédagogique (Chemin 1 / B)
  if (action === 'open-season-plan') {
    toggleMoreMenu(false);
    window.SeasonPlanModule?.open?.(state.cat);
    return;
  }
  // v8.52.0 : carnet pédagogique annuel PDF (Chemin 1 / C)
  // v8.54.0 : analyse par groupe (Chemin 1 / D)
  if (action === 'open-groups-analysis') {
    toggleMoreMenu(false);
    window.GroupsAnalysis?.open?.(state.cat);
    return;
  }
  if (action === 'open-pedago-book') {
    toggleMoreMenu(false);
    window.PedagoBook?.open?.(state.cat);
    return;
  }
  if (action === 'open-config-fff') {
    toggleMoreMenu(false);
    if (window.ConfigFffModule?.open) window.ConfigFffModule.open();
    else showToast('Module config FFF indisponible');
    return;
  }
  if (action === 'clear-old-observations') {
    toggleMoreMenu(false);
    const seasonLabel = state.season || '?';
    let totalObs = 0, totalPlayers = 0;
    Object.values(state.data || {}).forEach(catData => {
      Object.values(catData || {}).forEach(p => {
        const list = p?.observations?.[state.season];
        if (Array.isArray(list) && list.length) { totalObs += list.length; totalPlayers++; }
      });
    });
    if (!totalObs) {
      showToast('Aucune observation à nettoyer pour ' + seasonLabel);
      return;
    }
    const ok = confirm(
      '⚠️ Supprimer définitivement TOUTES les observations post-match ' +
      'de la saison ' + seasonLabel + ' ?\n\n' +
      '• ' + totalObs + ' observations seront effacées (sur ' + totalPlayers + ' joueurs)\n' +
      '• Les stats de match saisies via la nouvelle grille (matchStats) sont CONSERVÉES\n' +
      '• Les saisons précédentes ne sont pas touchées\n\n' +
      'Cette action est irréversible (sauf si tu as un export JSON de secours).'
    );
    if (!ok) return;
    Object.keys(state.data || {}).forEach(cat => {
      Object.keys(state.data[cat] || {}).forEach(pid => {
        const p = state.data[cat][pid];
        if (p?.observations?.[state.season]) {
          delete p.observations[state.season];
          // Nettoyage : si observations devient vide, on retire la clé
          if (p.observations && Object.keys(p.observations).length === 0) {
            delete p.observations;
          }
        }
      });
    });
    saveAppState();
    renderAll();
    showToast('🧹 ' + totalObs + ' observations ' + seasonLabel + ' supprimées');
    return;
  }
  if (action === 'trigger-import') {
    toggleMoreMenu(false);
    q('#import-file').click();
    return;
  }
  if (action === 'open-backups') {
    toggleMoreMenu(false);
    window.BackupModule?.open?.();
    return;
  }
  if (action === 'trigger-export-json') {
    toggleMoreMenu(false);
    exportData();
    return;
  }
  if (action === 'open-pre-seance') {
    // v8.64.1 : data-date = édition d'une séance passée (Bilans → séance) ; sinon séance du jour
    window.PreSeanceModule?.open?.(target.dataset.date || undefined);
    return;
  }

  if (action === 'open-sync-config') {
    toggleMoreMenu(false);
    openSyncConfigModal();
    return;
  }
  if (action === 'sync-save-config') {
    const url = q('#sync-url-input')?.value || '';
    const key = q('#sync-key-input')?.value || '';
    try {
      window.SyncModule.configure(url, key);
      showToast('Configuration enregistrée — test en cours...');
      window.SyncModule.testConnection().then(r => {
        if (r.ok) {
          showToast('☁ Sync opérationnelle');
          window.SyncModule.bootstrap();
          closeSyncConfigModal();
        } else {
          showToast('Erreur : ' + r.error);
        }
      });
    } catch (e) {
      showToast(e.message);
    }
    return;
  }
  if (action === 'sync-close-config') { closeSyncConfigModal(); return; }
  if (action === 'sync-forget') {
    if (!confirm('Supprimer la config sync ? Les données locales restent intactes.')) return;
    window.SyncModule.forgetConfig();
    showToast('Sync désactivée');
    closeSyncConfigModal();
    return;
  }
  if (action === 'sync-push-now') {
    window.SyncModule.pushNow().then(r => {
      showToast(r.ok ? '☁ Envoyé' : 'Erreur : ' + (r.error || r.reason));
    });
    return;
  }
  if (action === 'sync-pull-now') {
    window.SyncModule.bootstrap().then(() => showToast('☁ Synchronisé'));
    return;
  }

  if (action === 'dismiss-backup') {
    // Snooze de 3 jours : on décale la "date de dernière sauvegarde" pour laisser du répit
    const soon = new Date(Date.now() - (BACKUP_DAYS - 3) * 86400000);
    try { localStorage.setItem(BACKUP_KEY, soon.toISOString()); } catch {}
    updateBackupBanner();
    return;
  }
  if (action === 'trigger-print') {
    toggleMoreMenu(false);
    window.print();
    return;
  }

  if (action === 'live-training') {
    toggleMoreMenu(false);
    window.LiveTrainingModule?.open?.();
    return;
  }

  // PROTECTION #3 : lancement du Mode Terrain depuis le banner dashboard,
  // en bascule sur la bonne catégorie d'abord.
  if (action === 'launch-terrain-from-banner') {
    const targetCat = target.dataset.cat;
    if (targetCat && state.cat !== targetCat) {
      state.cat = targetCat;
      try { localStorage.setItem('cfb6_active_cat', targetCat); } catch {}
    }
    window.LiveTrainingModule?.open?.();
    return;
  }


  // Effectif
  if (action === 'open-season-transition') {
    window.SeasonTransitionModule?.open?.();
    return;
  }

  if (action === 'scroll-to-alpha') {
    scrollToAlpha(target.dataset.alpha);
    return;
  }

  if (action === 'open-roster-create') {
    window.RosterModule?.openCreate?.(target.dataset.cat || state.cat);
    return;
  }
  if (action === 'open-roster-manage') {
    window.RosterModule?.openManage?.(target.dataset.cat || state.cat);
    return;
  }

  // (open-postmatch supprimé en v8.7.0 — stats de match se saisissent via le modal
  //  qui s'ouvre au clic sur un match passé dans la carte "Calendrier FFF")

  // Tri tableau catégorie
  if (action === 'sort-cat-table') {
    const key = target.dataset.sortKey;
    if (state.sortBy === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else { state.sortBy = key; state.sortDir = 'desc'; }
    renderMain();
    return;
  }

  // Filtres avancés sidebar
  if (action === 'set-poste-filter') { state.filtPoste = target.dataset.poste || ''; renderSidebar(); return; }
  if (action === 'set-pied-filter')  { state.filtPied  = target.dataset.pied  || ''; renderSidebar(); return; }
  if (action === 'toggle-sort')      {
    if (state.sortBy === target.dataset.sortKey) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else { state.sortBy = target.dataset.sortKey; state.sortDir = 'desc'; }
    renderSidebar();
    return;
  }
  if (action === 'reset-filters') {
    state.filt = 'tous';
    state.filtPoste = '';
    state.filtPied = '';
    state.sortBy = 'name';
    state.sortDir = 'asc';
    state.search = '';
    q('#sb-search').value = '';
    renderSidebar();
    return;
  }

  if (action === 'save-player') { savePlayerNow(); return; }
  // v8.32.0 : handler 'print-report' retiré (bouton supprimé, module en sommeil)
  if (action === 'clear-player-photo') { clearPlayerPhoto(); return; }
  if (action === 'snapshot-morpho') {
    if (typeof snapshotMorphoNow === 'function') snapshotMorphoNow();
    return;
  }

  // NOTE : les handlers set-crit-comment / set-main-comment / set-self-comment
  // et data-field sont dans le listener 'input' plus bas (pas 'click').
});

q('#season-sel').addEventListener('change', event => {
  state.season = event.target.value;
  if (state.selPlayer) ensureData(state.cat, state.selPlayer, state.season);
  renderAll();
  toggleMoreMenu(false);
});

// Menu ⋯ : ouverture/fermeture + fermeture au clic hors du menu
function toggleMoreMenu(force) {
  const menu = q('#more-menu');
  const btn = q('#more-actions-btn');
  if (!menu || !btn) return;
  const willOpen = force === undefined ? menu.hidden : !!force;
  menu.hidden = !willOpen;
  btn.setAttribute('aria-expanded', String(willOpen));
}
q('#more-actions-btn')?.addEventListener('click', e => {
  e.stopPropagation();
  toggleMoreMenu();
});
document.addEventListener('click', e => {
  const menu = q('#more-menu');
  if (!menu || menu.hidden) return;
  if (!e.target.closest('#more-menu') && !e.target.closest('#more-actions-btn')) {
    toggleMoreMenu(false);
  }
});

q('#refresh-btn').addEventListener('click', () => {
  toggleMoreMenu(false);
  refreshRemoteData();
});

q('#export-xlsx-btn')?.addEventListener('click', () => {
  toggleMoreMenu(false);
  if (state.view === 'dashboard') window.ExcelExportModule?.exportAll?.(state.season);
  else window.ExcelExportModule?.exportCategory?.(state.cat, state.season);
});

q('#search-clear').addEventListener('click', () => {
  state.search = '';
  q('#sb-search').value = '';
  renderList();
});

q('#import-file').addEventListener('change', event => {
  importData(event.target.files?.[0]);
  event.target.value = '';
});

document.addEventListener('change', event => {
  const target = event.target;
  if (target.id === 'compare-select') { state.comparePlayer = target.value; renderMain(); return; }
  if (target.id === 'photo-input') { uploadPhoto(target.files?.[0]); target.value = ''; return; }
  if (target.dataset?.action === 'set-poste-filter-select') {
    state.filtPoste = target.value || '';
    renderSidebar();
    return;
  }
  if (target.dataset?.weeklyAction) {
    window.WeeklyFocusModule?.handleAction(target);
    return;
  }
  // Fiche pré-séance : selects (assign-to/move-to) et input file (import-word)
  if (target.dataset?.preAction) {
    window.PreSeanceModule?.handleAction(target);
    return;
  }
});

/* Registre des actions transitant par l'event 'input' (text / number)
   Chaque entrée liste les valeurs d'action qui doivent être routées vers le module. */
const INPUT_DISPATCHERS = [
  // v8.28.0 FIX : 'save-juggle-mobile' + 'obj-note' ajoutés (manquaient → save perdu au re-render)
  { dataAttr: 'liveAction',    module: 'LiveTrainingModule',    actions: ['search', 'save-juggle', 'save-juggle-mobile', 'obj-note'] },
  { dataAttr: 'historyAction', module: 'SessionsHistoryModule', actions: ['edit-juggle', 'set-obj-past', 'set-bilan-note'] },
  { dataAttr: 'weeklyAction',  module: 'WeeklyFocusModule',     actions: ['set-theme', 'set-note', 'edit-item-objective'] },
  { dataAttr: 'preAction',     module: 'PreSeanceModule',       actions: ['set-contenu', 'set-objectif', 'set-timing', 'set-rappels', 'set-formation', 'set-player-slot', 'ex-picker-search', 'player-search'] },
];

document.addEventListener('input', event => {
  const target = event.target;

  // 1) Actions module (routage via registre)
  for (const { dataAttr, module, actions } of INPUT_DISPATCHERS) {
    const val = target.dataset?.[dataAttr];
    if (val && actions.includes(val)) {
      window[module]?.handleAction?.(target);
      return;
    }
  }

  // 2) Champs profil joueur (Nom, Prénom, etc.)
  const field = target.dataset?.field;
  if (field && state.selPlayer) {
    updateProfileField(field, target.value);
    return;
  }

  // 3) Commentaires évaluation (critère, coach, auto)
  const action = target.dataset?.action;
  if (action === 'set-crit-comment') {
    setCritComment(target.dataset.pillar, Number(target.dataset.index), target.value);
    return;
  }
  if (action === 'set-main-comment') { setMainComment(target.value); return; }
  if (action === 'set-self-comment') { setSelfComment(target.value); return; }
});

// Change listener pour les <select> profil (poste1, poste2, team)
document.addEventListener('change', event => {
  const target = event.target;
  const field = target.dataset?.field;
  if (field && state.selPlayer && target.tagName === 'SELECT') {
    updateProfileField(field, target.value);
  }
});

// v8.77.0 : ne pas perdre la dernière saisie quand le téléphone se verrouille / l'app se ferme
window.addEventListener('pagehide', flushPendingPersist);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPendingPersist(); });

loadAll();
migrateRatings1to5();
updateBackupBanner();
// La sync cloud s'auto-boot depuis sync-supabase.js (après chargement du script)

// Exposé pour SyncModule.bootstrap : recharge le state depuis localStorage sans full reload
window.reloadAppFromStorage = function reloadAppFromStorage() {
  try {
    const raw = localStorage.getItem(APP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.data = {};
        CATS.forEach(cat => { state.data[cat] = parsed[cat] || {}; });
        // v8.47.0 : préserver les clés top-level hors catégories (ex: _exercises de la bibliothèque)
        Object.keys(parsed).forEach(k => {
          if (!CATS.includes(k) && !(k in state.data)) state.data[k] = parsed[k];
        });
      }
    }
    CATS.forEach(cat => {
      JDATA[cat].players.forEach(player => ensureData(cat, player.name, state.season));
    });
    renderAll();
  } catch (err) {
    console.error('[reloadAppFromStorage]', err);
  }
};

// Migration one-shot : ancien 3 → 4, ancien 4 → 5 (échelle 1-4 vers 1-5)
function migrateRatings1to5() {
  const KEY = 'cfb6_ratings_migrated_1to5';
  if (localStorage.getItem(KEY) === 'done') return;
  let changed = 0;
  try {
    Object.keys(state.data || {}).forEach(cat => {
      const players = state.data[cat] || {};
      Object.keys(players).forEach(pid => {
        const pdata = players[pid] || {};
        Object.keys(pdata).forEach(season => {
          const ratings = pdata[season]?.ratings;
          if (!ratings || typeof ratings !== 'object') return;
          Object.keys(ratings).forEach(pillarKey => {
            const arr = ratings[pillarKey];
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
              if (arr[i] === 3) { arr[i] = 4; changed++; }
              else if (arr[i] === 4) { arr[i] = 5; changed++; }
            }
          });
        });
      });
    });
    if (changed > 0) {
      saveAppState();
      showToast(`Migration : ${changed} note(s) mise(s) à l'échelle 1-5`);
    }
    localStorage.setItem(KEY, 'done');
  } catch (err) {
    console.error('[migration 1→5]', err);
  }
}

// Retire le splash screen une fois l'app rendue (attendre un frame pour la fluidité)
requestAnimationFrame(() => {
  const splash = document.getElementById('boot-splash');
  if (splash) {
    splash.classList.add('is-hidden');
    setTimeout(() => splash.remove(), 400);
  }
});
