// app-feeds.js — Données distantes : flux GitHub/manuels, classements FFF, lecture Supabase, rafraîchissement.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

async function loadGithubFeeds(opts = {}) {
  if (!GITHUB_DATA_URL) {
    if (opts.verbose) showToast('Aucune URL GitHub configurée');
    return { ok: false, reason: 'no-url' };
  }
  try {
    const res = await fetch(GITHUB_DATA_URL + '?t=' + Date.now()); // cache-bust
    if (!res.ok) {
      if (opts.verbose) showToast('Échec HTTP ' + res.status + ' lors de la sync GitHub');
      return { ok: false, reason: 'http-' + res.status };
    }
    const json = await res.json();
    if (!json.feeds || !Object.keys(json.feeds).length) {
      if (opts.verbose) showToast('Le scraper n\'a rien remonté (feeds.json vide)');
      state.feedsScrapedAt = json.lastUpdated || null;
      renderAll();
      return { ok: false, reason: 'empty' };
    }
    saveManualFeeds(json.feeds);
    // Date de génération du JSON (côté scraper) — distincte de notre "refresh"
    state.feedsScrapedAt = json.lastUpdated || null;
    state.lastRefreshAt = new Date().toISOString();

    // Compteur : combien de matchs ramenés
    let upCount = 0, pastCount = 0, stdCount = 0;
    Object.values(json.feeds).forEach(c => {
      upCount   += (c.upcoming || []).length;
      pastCount += (c.past     || []).length;
      stdCount  += (c.standings|| []).length;
    });
    renderAll();
    if (opts.verbose) {
      showToast(`Sync OK : ${stdCount} classements · ${upCount} matchs à venir · ${pastCount} résultats`);
    } else {
      showToast('Données FFF mises à jour');
    }
    return { ok: true, upcoming: upCount, past: pastCount, standings: stdCount };
  } catch (e) {
    console.warn('GitHub feeds:', e.message);
    if (opts.verbose) showToast('Erreur réseau : ' + (e.message || 'inconnue'));
    return { ok: false, reason: 'fetch-error', error: e.message };
  }
}

function loadManualFeeds() {
  try { return JSON.parse(localStorage.getItem(MANUAL_FEEDS_KEY) || 'null') || {}; }
  catch { return {}; }
}

function saveManualFeeds(data) {
  localStorage.setItem(MANUAL_FEEDS_KEY, JSON.stringify(data));
}

function getClubSummary() {
  const totalPlayers = Object.keys(JDATA).reduce((sum, cat) => sum + JDATA[cat].players.length, 0);
  const totalTeams = Object.values(CLUB_DATA.categories).reduce((sum, item) => sum + item.teams.length, 0);
  return {
    totalPlayers,
    femalePlayers:CLUB_DATA.femalePlayers,
    totalTeams,
    categories:Object.keys(CLUB_DATA.categories).length
  };
}

function getRefreshLabel() {
  if (state.remoteStatus === 'refreshing') return 'Actualisation en cours...';
  if (state.lastRefreshAt) return 'Maj ' + new Date(state.lastRefreshAt).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
  return 'Jamais actualise';
}

function buildDashboardFeeds(cat = state.cat) {
  // v8.24.0 : lit directement le JSON scrapé (state.__standingsJsonData) pour pouvoir
  // afficher les phases (Phase 1 / Phase 2 / ...). Fallback sur l'ancien cache pour
  // les équipes qui ne sont pas dans le JSON.
  const teams = getConfiguredTeamsForCategory(cat);
  const fffCache = state.fffStandingsByCat?.[cat] || {};
  const scrapedJson = state.__standingsJsonData;
  const isFetching = state.fffFetchingFor?.[cat];
  const standings = [];

  // Liste globale des phases disponibles dans la catégorie (toutes équipes confondues)
  const phasesSet = new Set();
  if (scrapedJson?.teams) {
    teams.forEach(team => {
      const entry = scrapedJson.teams[team.key];
      if (entry?.phases) {
        Object.keys(entry.phases).forEach(label => phasesSet.add(label));
      } else if (entry?.standings) {
        phasesSet.add('Phase 1');
      }
    });
  }
  const availablePhases = Array.from(phasesSet);

  // Phase sélectionnée : state.dashPhase (par défaut la plus récente)
  let selectedPhase = state.dashPhase;
  if (!selectedPhase || !availablePhases.includes(selectedPhase)) {
    selectedPhase = availablePhases[availablePhases.length - 1] || null;
  }

  teams.forEach(team => {
    const compLabel = team.division || team.officialName || team.teamLabel;

    // Essaie d'abord le JSON scrapé pour la phase sélectionnée
    const scrapedEntry = scrapedJson?.teams?.[team.key];
    let phaseData = null;
    if (scrapedEntry) {
      if (scrapedEntry.phases) {
        phaseData = scrapedEntry.phases[selectedPhase];
        // Si cette équipe n'a pas la phase sélectionnée, prendre la plus récente qu'elle a
        if (!phaseData) {
          const labels = Object.keys(scrapedEntry.phases);
          phaseData = scrapedEntry.phases[labels[labels.length - 1]];
        }
      } else if (scrapedEntry.standings && (selectedPhase === 'Phase 1' || !selectedPhase)) {
        phaseData = {
          standings: scrapedEntry.standings,
          matches: scrapedEntry.matches,
          pouleName: scrapedEntry.pouleName,
          label: 'Phase 1',
        };
      }
    }

    // Fallback sur le cache fetchStandings
    const fffData = phaseData || (team.fffUrl ? fffCache[team.key] : null);

    if (fffData && Array.isArray(fffData.standings) && fffData.standings.length) {
      const phaseSuffix = phaseData?.label ? ' · ' + phaseData.label : '';
      fffData.standings.forEach(row => {
        const isOurs = String(row.teamCode) === String(team.key).toUpperCase()
                    || isSameTeam(row.team, team.officialName);
        standings.push({
          rank: row.rank,
          team: row.team,
          points: row.pts,
          played: row.played,
          won: row.won, draw: row.draw, lost: row.lost,
          diff: row.diff,
          competition: compLabel + (fffData.pouleName ? ' — ' + fffData.pouleName : '') + phaseSuffix,
          competitionLevel: 'district',
          isOurTeam: isOurs,
        });
      });
    } else if (fffData && fffData.error) {
      standings.push({
        rank: '!', team: '⚠ ' + team.teamLabel + ' — ' + fffData.error,
        points: '-', played: '-', diff: '-',
        competition: compLabel, competitionLevel: 'district',
      });
    } else if (team.fffUrl && isFetching) {
      standings.push({
        rank: '…', team: team.teamLabel + ' — chargement…',
        points: '…', played: '…', diff: '…',
        competition: compLabel, competitionLevel: 'district',
      });
    } else {
      standings.push({
        rank: '-', team: team.teamLabel + (team.fffUrl ? '' : ' (pas d\'URL FFF)'),
        points: '-', played: '-', diff: '-',
        competition: compLabel, competitionLevel: 'district',
        isOurTeam: true,
      });
    }
  });

  ensureFffStandings(cat);

  return { standings, availablePhases, selectedPhase };
}

// Compare 2 noms d'équipe (normalisation : minuscules, sans accents, sans ponctuation)
function isSameTeam(a, b) {
  const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
                .toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const na = n(a); const nb = n(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

// Fetch FFF en arrière-plan, re-render quand les données arrivent
async function ensureFffStandings(cat) {
  if (!window.FffApiModule) return;
  state.fffFetchingFor = state.fffFetchingFor || {};
  if (state.fffFetchingFor[cat]) return;      // déjà en cours
  // Charge le JSON brut une fois pour toutes (pour accéder aux phases dans team-view)
  if (!state.__standingsJsonData && window.FffApiModule.loadStandingsJson) {
    state.__standingsJsonData = await window.FffApiModule.loadStandingsJson();
  }
  const teams = getConfiguredTeamsForCategory(cat).filter(t => t.fffUrl);
  if (!teams.length) return;
  // Si on a déjà toutes les data en mémoire (ou en cache localStorage valide), rien à faire
  const cache = state.fffStandingsByCat?.[cat] || {};
  const missing = teams.filter(t => !cache[t.key]);
  if (!missing.length) return;

  state.fffFetchingFor[cat] = true;
  try {
    const results = await window.FffApiModule.fetchStandingsForTeams(missing);
    state.fffStandingsByCat = state.fffStandingsByCat || {};
    state.fffStandingsByCat[cat] = Object.assign({}, cache, results);
    // Re-render pour afficher les classements fraîchement arrivés.
    // On re-render toute vue qui affiche des classements FFF :
    // - dashboard (carte Classements)
    // - team (vue équipe avec sa poule)
    // - bilans (vue par équipes)
    if (['dashboard', 'team', 'bilans', 'pedago'].includes(state.view)) renderAll();
  } finally {
    state.fffFetchingFor[cat] = false;
  }
}

async function tryFetchTeamSource(team) {
  if (!team.sources) return { status:'pending', error:'Source non renseignee' };
  try {
    await Promise.all(Object.values(team.sources).map(url => fetch(url, { method:'GET', mode:'cors' })));
    return { status:'connected', error:null };
  } catch (error) {
    return { status:'configured', error:'Connexion directe bloquee pour le moment, structure prete pour integration.' };
  }
}

async function loadSupabaseDashboardData() {
  if (!supabaseApi || !supabaseApi.isConfigured()) return false;

  const config = getSupabaseConfig();
  const data = await supabaseApi.fetchDashboardData(config.clubCode || 'louverne-lsca', config.season || state.season);
  state.remoteClubData = data;
  state.lastRefreshAt = new Date().toISOString();

  if (Array.isArray(data.teamSources)) {
    data.teamSources.forEach(source => {
      const team = data.teams?.find(item => item.id === source.team_id);
      if (team?.code) {
        state.remoteSources[team.code] = {
          ...(state.remoteSources[team.code] || {}),
          status:source.status || 'configured',
          lastSync:source.last_sync_at || source.last_success_at || null,
          error:source.last_error || null
        };
      }
    });
  }

  return true;
}

async function refreshRemoteData() {
  state.remoteStatus = 'refreshing';
  renderAll();

  if (supabaseApi && supabaseApi.isConfigured()) {
    try {
      const syncResult = await supabaseApi.triggerSync();
      await loadSupabaseDashboardData();
      state.remoteStatus = 'idle';
      renderAll();
      showToast(syncResult.ok ? 'Supabase actualise' : 'Connexion Supabase mise a jour');
      return;
    } catch (error) {
      console.error(error);
      state.remoteStatus = 'idle';
      renderAll();
      showToast('Erreur de lecture Supabase');
      return;
    }
  }

  // En mode sans Supabase, on prend les feeds GitHub (alimentés par le scraper hebdo)
  // avec mode verbose pour diagnostic.
  const result = await loadGithubFeeds({ verbose: true });

  // Tentative complémentaire de connexion directe FFF (best effort, souvent bloqué CORS)
  const entries = Object.values(TEAM_SOURCE_CONFIG);
  for (const team of entries) {
    const r = await tryFetchTeamSource(team);
    state.remoteSources[team.key] = {
      ...(state.remoteSources[team.key] || {}),
      status:r.status,
      error:r.error,
      lastSync:new Date().toISOString()
    };
  }

  state.lastRefreshAt = new Date().toISOString();
  state.remoteStatus = 'idle';
  renderAll();
  if (!result?.ok) {
    // Toast déjà émis par loadGithubFeeds avec verbose:true
  }
}
