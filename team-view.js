/**
 * team-view.js — Vue Équipe : bilan saison, top performances, compo, comparaison.
 *
 * Une équipe est définie par (cat, teamLabel). Les joueurs d'une équipe sont
 * ceux dont `profil.team === teamLabel`. Les matchs d'une équipe sont dérivés
 * des observations match de ses joueurs, groupées par (date_match, adversaire,
 * domicile).
 *
 * Expose : window.TeamModule.{
 *   listTeams(cat)               -> ['U13 A', 'U13 B', …]
 *   teamPlayers(cat, team)       -> [playerName, …]
 *   teamMatches(cat, team, season) -> [{ key, date, adversaire, domicile,
 *                                        score, ourGoals, theirGoals,
 *                                        result: 'W'|'D'|'L', obs: [...] }]
 *   teamSummary(cat, team, season) -> { played, won, draw, lost, gf, ga,
 *                                       goalDiff, streak, points, leaders }
 *   renderListBody(cat)          -> HTML vue liste équipes
 *   renderTeamBody(cat, team)    -> HTML page équipe
 *   renderCompare(cat)           -> HTML comparaison de toutes les équipes
 *   handleAction(target)         -> bool
 * }
 */
(function () {
  'use strict';

  function h(t) {
    // v8.43.0 : ajout de l'échappement ' → &#39; pour éviter les bugs d'attributs HTML
    // avec adversaires contenant apostrophe (ex: L'ALLIANCE, D'ORLEANS).
    return String(t ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const state = () => window.appState;
  const utils = () => window.appUtils;
  const CAT_LABELS = () => window.CAT_LABELS || {};
  const club = () => window.CLUB_DATA;

  /* ── Equipes / joueurs ────────────────────────────────── */

  function listTeams(cat) {
    return (club()?.categories?.[cat]?.teams) || [];
  }

  function teamPlayers(cat, team) {
    if (!team) return [];
    const players = window.JDATA?.[cat]?.players || [];
    return players.filter(p => state()?.data?.[cat]?.[p.name]?.profil?.team === team).map(p => p.name);
  }

  function unassignedPlayers(cat) {
    const players = window.JDATA?.[cat]?.players || [];
    return players.filter(p => !state()?.data?.[cat]?.[p.name]?.profil?.team).map(p => p.name);
  }

  /* ── Matchs dérivés ───────────────────────────────────── */

  function matchKey(o) {
    return [o.date_match || '?', (o.adversaire || '').trim().toLowerCase(), o.domicile === false ? 'A' : 'H'].join('|');
  }

  function parseScore(score, domicile) {
    if (!score) return null;
    const m = String(score).match(/(\d+)\s*[-–:]\s*(\d+)/);
    if (!m) return null;
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    if (isNaN(a) || isNaN(b)) return null;
    // Convention : "a-b" = "domicile-extérieur"
    const isHome = domicile !== false;
    const ourGoals   = isHome ? a : b;
    const theirGoals = isHome ? b : a;
    return { ourGoals, theirGoals };
  }

  function teamMatches(cat, team, season) {
    if (!team) return [];
    // v8.7.0 : teamMatches construit à partir des observations post-match retiré.
    // Les matchs réels viennent maintenant du scrape FFF (state.fffStandingsByCat).
    // Fonction conservée pour compat API (TeamModule.teamMatches reste exporté).
    return [];
    // eslint-disable-next-line no-unreachable
    const playerNames = teamPlayers(cat, team);
    const map = new Map();
    playerNames.forEach(pid => {
      const obsList = [];
      obsList.forEach(o => {
        // Filtre par team : si obs.team set et différent, on skip
        if (o.team && o.team !== team) return;
        const k = matchKey(o);
        if (!map.has(k)) map.set(k, { obs: [], dates: new Set() });
        const m = map.get(k);
        m.obs.push({ ...o, pid });
        if (o.date_match) m.dates.add(o.date_match);
      });
    });
    const matches = Array.from(map.entries()).map(([key, v]) => {
      const ref = v.obs[0];
      const sc = parseScore(ref.score_match, ref.domicile);
      let result = null;
      if (sc) {
        if (sc.ourGoals > sc.theirGoals) result = 'W';
        else if (sc.ourGoals < sc.theirGoals) result = 'L';
        else result = 'D';
      }
      return {
        key,
        date: ref.date_match || '',
        adversaire: ref.adversaire || '',
        domicile: ref.domicile !== false,
        competition: ref.competition || '',
        score: ref.score_match || '',
        ourGoals: sc?.ourGoals ?? null,
        theirGoals: sc?.theirGoals ?? null,
        result,
        obs: v.obs,
      };
    });
    matches.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return matches;
  }

  /* ── Synthèse ─────────────────────────────────────────── */

  // Charge les résultats FFF scrapés pour une équipe (cat + label)
  function fffMatchesForTeam(cat, teamLabel) {
    if (!teamLabel) return [];
    let feeds = {};
    try { feeds = JSON.parse(localStorage.getItem('cfb6_feeds') || '{}') || {}; } catch {}
    const f = feeds[cat];
    if (!f?.past) return [];
    return f.past.filter(m => {
      if (!m) return false;
      if (m.team && String(m.team) === teamLabel) return true;
      const lbl = teamLabel.toLowerCase();
      if (m.home && String(m.home).toLowerCase().includes(lbl)) return true;
      if (m.away && String(m.away).toLowerCase().includes(lbl)) return true;
      return false;
    });
  }

  // Renvoie true si c'est notre club (LSCA / LOUVERNE) qui joue à domicile dans ce match
  function isOurClubHome(m) {
    const home = String(m.home || '').toUpperCase();
    return home.includes('LSCA') || home.includes('LOUVERNE') || home.includes('LOUVERNÉ');
  }

  // Convertit un match FFF en stats { result, ourGoals, theirGoals }
  function fffResultFor(m) {
    if (!m?.score || m.score === '-') return null;
    const mt = String(m.score).match(/(\d+)\s*[-–:]\s*(\d+)/);
    if (!mt) return null;
    const a = parseInt(mt[1], 10);
    const b = parseInt(mt[2], 10);
    if (isNaN(a) || isNaN(b)) return null;
    const homeUs = isOurClubHome(m);
    const ourGoals   = homeUs ? a : b;
    const theirGoals = homeUs ? b : a;
    let result;
    if (ourGoals > theirGoals) result = 'W';
    else if (ourGoals < theirGoals) result = 'L';
    else result = 'D';
    return {
      key: 'fff|' + (m.date || '') + '|' + (m.team || ''),
      date: m.date || '',
      adversaire: homeUs ? (m.away || '?') : (m.home || '?'),
      domicile: homeUs,
      competition: m.competition || '',
      score: m.score,
      ourGoals, theirGoals, result,
      source: 'fff',
      obs: [],
    };
  }

  function teamSummary(cat, team, season) {
    // Source 1 : observations match saisies (avec stats individuelles buteurs/passeurs)
    const obsMatches = teamMatches(cat, team, season);
    // Source 2 : résultats FFF scrapés
    const fffMatchesRaw = fffMatchesForTeam(cat, team);
    const fffMatches = fffMatchesRaw.map(fffResultFor).filter(Boolean);

    // Fusion par clé date+adversaire pour éviter les doublons
    const byKey = new Map();
    obsMatches.forEach(m => {
      const k = (m.date || '') + '|' + (m.adversaire || '').toLowerCase();
      byKey.set(k, { ...m });
    });
    fffMatches.forEach(m => {
      const k = (m.date || '') + '|' + (m.adversaire || '').toLowerCase();
      if (byKey.has(k)) {
        // Compléter l'observation existante avec le score FFF si manquant
        const existing = byKey.get(k);
        if (!existing.result && m.result) {
          existing.result = m.result;
          existing.ourGoals = m.ourGoals;
          existing.theirGoals = m.theirGoals;
          existing.score = m.score;
          existing.source = 'merged';
        }
      } else {
        byKey.set(k, m);
      }
    });

    const matches = Array.from(byKey.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    let won = 0, draw = 0, lost = 0, gf = 0, ga = 0, playedFromFff = null, pts = 0;

    // v8.35.0 : CUMUL Phase 1 + Phase 2 (bilan saison complet).
    // Priorité au JSON scrapé car il contient TOUTES les phases proprement séparées.
    // Fallback fetchStandings live (une seule phase) puis observations si rien.
    const CFG_s = window.TEAM_SOURCE_CONFIG || {};
    const teamKey_s = Object.keys(CFG_s).find(k => CFG_s[k].teamLabel === team);
    const fffEntry  = teamKey_s && window.appState?.fffStandingsByCat?.[cat]?.[teamKey_s];
    const officialName = CFG_s[teamKey_s]?.officialName;

    function findOurRow(standings) {
      if (!Array.isArray(standings)) return null;
      return standings.find(r =>
        (officialName && r.team === officialName) ||
        /lsca|louverne/i.test(r.team || '')
      );
    }

    // Priorité 1 : agréger toutes les phases du JSON scrapé
    const scrapedJson = window.appState?.__standingsJsonData;
    const scrapedEntry = teamKey_s && scrapedJson?.teams?.[teamKey_s];
    const rowsAcrossPhases = [];
    let ourRow = null; // On garde une "row de référence" pour teamCode (série en cours)
    if (scrapedEntry?.phases) {
      Object.keys(scrapedEntry.phases).forEach(label => {
        const row = findOurRow(scrapedEntry.phases[label]?.standings);
        if (row) rowsAcrossPhases.push(row);
      });
    } else if (scrapedEntry?.standings) {
      const row = findOurRow(scrapedEntry.standings);
      if (row) rowsAcrossPhases.push(row);
    }

    if (rowsAcrossPhases.length) {
      rowsAcrossPhases.forEach(r => {
        playedFromFff = (playedFromFff || 0) + (r.played || 0);
        won  += r.won  || 0;
        draw += r.draw || 0;
        lost += r.lost || 0;
        gf   += r.goalsFor  || 0;
        ga   += r.goalsAgst || 0;
        pts  += r.pts || r.points || 0;
      });
      ourRow = rowsAcrossPhases[rowsAcrossPhases.length - 1]; // dernière phase pour teamCode
    } else {
      // Priorité 2 : fetchStandings live (une seule phase)
      const liveRow = findOurRow(fffEntry?.standings);
      if (liveRow) {
        playedFromFff = liveRow.played || 0;
        won  = liveRow.won  || 0;
        draw = liveRow.draw || 0;
        lost = liveRow.lost || 0;
        gf   = liveRow.goalsFor  || 0;
        ga   = liveRow.goalsAgst || 0;
        pts  = liveRow.pts || liveRow.points || 0;
        ourRow = liveRow;
      } else {
        // Priorité 3 : observations manuelles (fallback ultime)
        matches.forEach(m => {
          if (m.result === 'W') won++;
          else if (m.result === 'D') draw++;
          else if (m.result === 'L') lost++;
          if (m.ourGoals != null)  gf += m.ourGoals;
          if (m.theirGoals != null) ga += m.theirGoals;
        });
      }
    }

    // v8.34.0 : série en cours — même fusion de sources que ci-dessus
    let streak = { kind: null, count: 0 };
    const allFffMatches = [];
    if (Array.isArray(fffEntry?.matches)) allFffMatches.push(...fffEntry.matches);
    const scrapedJson2 = window.appState?.__standingsJsonData;
    const scrapedEntry2 = teamKey_s && scrapedJson2?.teams?.[teamKey_s];
    if (scrapedEntry2?.phases) {
      Object.values(scrapedEntry2.phases).forEach(p => {
        if (Array.isArray(p.matches)) allFffMatches.push(...p.matches);
      });
    } else if (Array.isArray(scrapedEntry2?.matches)) {
      allFffMatches.push(...scrapedEntry2.matches);
    }
    const fffMatchesForStreak = allFffMatches;
    if (fffMatchesForStreak.length) {
      // Trier par date desc, ne garder que ceux de notre équipe avec score
      const ourCode = ourRow?.teamCode;
      const myMatches = fffMatchesForStreak
        .filter(m => m.homeScore != null && m.awayScore != null)
        .filter(m => m.homeCode === ourCode || m.awayCode === ourCode
                  || /lsca|louverne/i.test(m.homeTeam) || /lsca|louverne/i.test(m.awayTeam))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      for (const m of myMatches) {
        const atHome = m.homeCode === ourCode || /lsca|louverne/i.test(m.homeTeam);
        const myS = atHome ? m.homeScore : m.awayScore;
        const opS = atHome ? m.awayScore : m.homeScore;
        const r = myS > opS ? 'W' : myS < opS ? 'L' : 'D';
        if (!streak.kind) { streak.kind = r; streak.count = 1; }
        else if (streak.kind === r) streak.count++;
        else break;
      }
    } else {
      for (const m of matches) {
        if (!m.result) continue;
        if (!streak.kind) { streak.kind = m.result; streak.count = 1; }
        else if (streak.kind === m.result) streak.count++;
        else break;
      }
    }

    // Leaders : agrégation des matchStats (saisis via le modal "Stats du match"
    // sur chaque match FFF cliquable). On ne prend QUE les stats des matchs
    // de cette équipe (via la liste des matchs FFF scrapés, matchKey = date|home|away).
    //
    // Fallback legacy : si pas encore de matchStats, on garde les anciennes
    // observations post-match pour ne rien casser.
    const CFG = window.TEAM_SOURCE_CONFIG || {};
    const teamKey = Object.keys(CFG).find(k => CFG[k].teamLabel === team);

    // v8.27.0 FIX : agréger les matchs de TOUTES les phases disponibles pour cette équipe.
    // Avant : seule la source live fetchStandings était lue → les matchs Phase 2 scrapés
    // par GitHub Actions dans data/standings.json étaient ignorés.
    const allTeamFffMatches = [];
    // Source 1 : cache live fetchStandings (généralement Phase 1 via URL TEAM_SOURCE_CONFIG)
    const liveCache = teamKey && window.appState?.fffStandingsByCat?.[cat]?.[teamKey]?.matches;
    if (Array.isArray(liveCache)) allTeamFffMatches.push(...liveCache);
    // Source 2 : JSON scrapé par GitHub Actions (toutes les phases)
    // v8.35.1 FIX : renommé pour éviter le conflit avec scrapedJson/scrapedEntry déjà
    // déclarés plus haut dans la même fonction (SyntaxError → module crashe).
    const scrapedJsonLeaders = window.appState?.__standingsJsonData;
    const scrapedEntryLeaders = teamKey && scrapedJsonLeaders?.teams?.[teamKey];
    if (scrapedEntryLeaders?.phases) {
      Object.values(scrapedEntryLeaders.phases).forEach(p => {
        if (Array.isArray(p.matches)) allTeamFffMatches.push(...p.matches);
      });
    } else if (Array.isArray(scrapedEntryLeaders?.matches)) {
      allTeamFffMatches.push(...scrapedEntryLeaders.matches);
    }

    const myMatchKeys = new Set();
    if (window.MatchStatsModule?.matchKey) {
      allTeamFffMatches.forEach(m => myMatchKeys.add(window.MatchStatsModule.matchKey(m)));
    }

    const data = window.appState?.data?.[cat] || {};
    const teamPlayerNames = teamPlayers(cat, team);
    const leadersNew = teamPlayerNames.map(pid => {
      const stats = data[pid]?.matchStats || {};
      let played = 0, buts = 0, passes_d = 0, minutes = 0, notes = [];
      Object.keys(stats).forEach(mk => {
        // Si on a la liste FFF, on filtre sur les matchs de cette équipe
        if (myMatchKeys.size && !myMatchKeys.has(mk)) return;
        const s = stats[mk];
        if (s?.played === false) return;
        played++;
        buts     += (+s.buts    || 0);
        passes_d += (+s.passes  || 0);
        minutes  += (+s.minutes || 0);
        if (s.note != null && s.note !== '' && !isNaN(+s.note)) notes.push(+s.note);
      });
      return {
        pid,
        matches:   played,
        buts, passes_d, minutes, notes,
        noteAvg:   notes.length ? +(notes.reduce((a, b) => a + b, 0) / notes.length).toFixed(2) : null,
        implications: buts + passes_d,
      };
    });

    // Legacy fallback si rien de nouveau
    const hasNewStats = leadersNew.some(l => l.matches > 0 || l.buts > 0 || l.passes_d > 0 || l.noteAvg != null);
    let leaders;
    if (hasNewStats) {
      leaders = leadersNew;
    } else {
      // Ancien système (observations)
      const perPlayer = new Map();
      matches.forEach(m => {
        m.obs.forEach(o => {
          if (!perPlayer.has(o.pid)) perPlayer.set(o.pid, { matches: 0, buts: 0, passes_d: 0, minutes: 0, notes: [] });
          const r = perPlayer.get(o.pid);
          r.matches++;
          r.buts     += Number(o.stats?.buts) || 0;
          r.passes_d += Number(o.stats?.passes_d) || 0;
          r.minutes  += Number(o.temps_jeu) || 0;
          if (o.note_match != null && o.note_match !== '') r.notes.push(Number(o.note_match));
        });
      });
      leaders = Array.from(perPlayer.entries()).map(([pid, r]) => ({
        pid, ...r,
        noteAvg: r.notes.length ? +(r.notes.reduce((a, b) => a + b, 0) / r.notes.length).toFixed(2) : null,
        implications: r.buts + r.passes_d,
      }));
    }

    const topButeurs   = leaders.filter(l => l.buts > 0).sort((a, b) => b.buts - a.buts).slice(0, 5);
    const topPasseurs  = leaders.filter(l => l.passes_d > 0).sort((a, b) => b.passes_d - a.passes_d).slice(0, 5);
    const topNotes     = leaders.filter(l => l.noteAvg != null).sort((a, b) => b.noteAvg - a.noteAvg).slice(0, 5);
    const topMinutes   = leaders.filter(l => l.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 10);

    return {
      matches,
      played: playedFromFff != null ? playedFromFff : matches.filter(m => m.result).length,
      won, draw, lost,
      gf, ga,
      goalDiff: gf - ga,
      points: won * 3 + draw, // convention 3pts victoire
      streak,
      leaders, topButeurs, topPasseurs, topNotes, topMinutes,
      effectif: teamPlayers(cat, team).length,
    };
  }

  /* ── Rendu : liste des équipes ────────────────────────── */

  function renderListBody(cat) {
    const teams = listTeams(cat);
    const unassigned = unassignedPlayers(cat);

    const cards = teams.map(t => {
      const s = teamSummary(cat, t, state().season);
      const winPct = s.played ? Math.round((s.won / s.played) * 100) : 0;
      const streakLabel = s.streak.count
        ? (s.streak.kind === 'W' ? s.streak.count + ' V' : s.streak.kind === 'D' ? s.streak.count + ' N' : s.streak.count + ' D')
        : '—';
      const streakClass = s.streak.kind === 'W' ? 'streak-win' : s.streak.kind === 'D' ? 'streak-draw' : s.streak.kind === 'L' ? 'streak-loss' : '';
      return `
        <button class="team-card" type="button" data-action="open-team" data-team="${h(t)}">
          <div class="team-card-head">
            <strong>${h(t)}</strong>
            <span class="team-card-effectif">${s.effectif} joueur${s.effectif > 1 ? 's' : ''}</span>
          </div>
          <div class="team-card-stats">
            <div><span>Joués</span><strong>${s.played}</strong></div>
            <div><span>V/N/D</span><strong>${s.won}/${s.draw}/${s.lost}</strong></div>
            <div><span>BP – BC</span><strong>${s.gf} – ${s.ga}</strong></div>
            <div><span>Pts</span><strong>${s.points}</strong></div>
          </div>
          <div class="team-card-footer">
            <span class="team-winpct">${winPct}% victoires</span>
            <span class="team-streak ${streakClass}">${streakLabel}</span>
          </div>
        </button>`;
    }).join('');

    const unassignedBlock = unassigned.length ? `
      <section class="dashboard-card">
        <div class="card-head">
          <div><div class="card-kicker">À assigner</div><h2>Joueurs sans équipe (${unassigned.length})</h2></div>
        </div>
        <div class="unassigned-list">
          ${unassigned.slice(0, 30).map(pid =>
            `<button class="unassigned-chip" type="button" data-action="select-player" data-player="${h(pid)}">${h(pid)}</button>`
          ).join('')}
          ${unassigned.length > 30 ? `<span class="unassigned-more">+ ${unassigned.length - 30} autres</span>` : ''}
        </div>
        <p class="info-text">Ouvre la fiche d'un joueur et sélectionne son équipe principale dans « Profil sportif » pour qu'il apparaisse dans la vue Équipe.</p>
      </section>` : '';

    if (!teams.length) {
      return `<div class="dashboard-card">
        <div class="card-head"><div><div class="card-kicker">Aucune équipe</div><h2>Pas d'équipes définies</h2></div></div>
        <p class="info-text">Aucune équipe n'est configurée pour la catégorie ${h(CAT_LABELS()[cat] || cat.toUpperCase())}.</p>
      </div>`;
    }

    return `
      <div class="team-list-grid">${cards}</div>
      ${unassignedBlock}
    `;
  }

  /* ── Rendu : page équipe ──────────────────────────────── */

  function renderTeamBody(cat, team) {
    // v8.33.0 : variables winPct/streakLabel/streakClass retirées — calculées mais jamais
    // affichées dans le JSX de cette vue (restes de code mort). Infos toujours visibles
    // dans la carte de la liste d'équipes (renderTeamListShell).
    const s = teamSummary(cat, team, state().season);
    const players = teamPlayers(cat, team);

    // Est-ce qu'on a des matchs FFF pour cette équipe ? Si oui, on cache
    // la carte "Derniers matchs" (observations) pour éviter la double info.
    const CFG0 = window.TEAM_SOURCE_CONFIG || {};
    const teamKey0 = Object.keys(CFG0).find(k => CFG0[k].teamLabel === team);
    const hasFffMatchesForTeam = teamKey0
      ? !!(window.appState?.fffStandingsByCat?.[cat]?.[teamKey0]?.matches?.length)
      : false;

    // v8.26.0 : la carte "Derniers matchs" (observations manuelles legacy) n'apparaît
    // QUE si la phase FFF active pour cette équipe est 'Phase 1' (= ancien championnat).
    // Pour les autres phases (Phase 2 D1 Elite, etc.) elle est cachée car ces matchs
    // historiques n'ont rien à voir avec la nouvelle phase.
    let showLegacyMatches = false;
    try {
      const sel = JSON.parse(localStorage.getItem('cfb6_fff_phase_sel') || '{}');
      const CFG = window.TEAM_SOURCE_CONFIG || {};
      const teamKey = Object.keys(CFG).find(k => CFG[k].teamLabel === team);
      const activePhase = teamKey ? sel[teamKey] : null;
      // Affiche si Phase 1 explicite OU si pas de phase sélectionnée (fallback = Phase 1)
      showLegacyMatches = !activePhase || /phase\s*1/i.test(activePhase);
    } catch { showLegacyMatches = true; }

    return `
      <section class="team-shell">
        <!-- v8.25.0 : bouton "Composer l'équipe" retiré (jamais utilisé) -->
        <div class="team-toolbar">
          <button class="btn" type="button" data-action="back-teams">← Retour aux équipes</button>
        </div>

        <div class="team-hero">
          <div>
            <div class="card-kicker">Équipe</div>
            <h1>${h(team)}</h1>
            <p>Effectif de ${players.length} joueur${players.length > 1 ? 's' : ''} · Saison ${h(state().season)}.</p>
          </div>
        </div>

        ${renderFFFSection(cat, team)}

        <div class="team-grid">
          ${renderLeadersCard('Top buteurs', s.topButeurs, 'buts')}
          ${renderLeadersCard('Top passeurs', s.topPasseurs, 'passes_d')}
          ${renderLeadersCard('Top notes', s.topNotes, 'noteAvg')}
          ${renderMinutesCard(s.topMinutes)}
          ${hasFffMatchesForTeam || !showLegacyMatches ? '' : renderRecentMatchesCard(s.matches)}
          ${renderEffectifCard(players, cat)}
        </div>
      </section>`;
  }

  // Section FFF : classement + matchs à venir + résultats filtrés sur cette équipe
  function renderFFFSection(cat, teamLabel) {
    const utils = window.appUtils;
    if (!utils?.buildDashboardFeeds) return '';
    const feeds = utils.buildDashboardFeeds(cat);
    if (!feeds) return '';

    // Filtrer les matchs sur le label de l'équipe (présent dans m.team ou m.home/away)
    const matchesTeam = (m) => {
      if (!m) return false;
      const lbl = (teamLabel || '').toLowerCase();
      if (m.team && String(m.team).toLowerCase() === lbl) return true;
      if (m.home && String(m.home).toLowerCase().includes(lbl)) return true;
      if (m.away && String(m.away).toLowerCase().includes(lbl)) return true;
      return false;
    };

    const upcoming = (feeds.upcoming || []).filter(matchesTeam);
    const past = (feeds.past || []).filter(matchesTeam);

    // On construit un classement spécifique à CETTE équipe uniquement en lisant
    // directement le cache FffApi (évite tous les problèmes de filtre par label
    // de compétition). On trouve la clé du team dans TEAM_SOURCE_CONFIG, puis
    // on lit state.fffStandingsByCat[cat][key].
    const CFG = window.TEAM_SOURCE_CONFIG || {};
    const teamKey = Object.keys(CFG).find(k => CFG[k].teamLabel === teamLabel);
    const teamConfig = teamKey ? CFG[teamKey] : null;
    const compLabel = teamConfig
      ? (teamConfig.division || teamConfig.officialName || teamLabel)
      : teamLabel;

    // Détecte toutes les phases disponibles pour cette équipe + choix actif.
    // Source 1 : data/standings.json (phases scrapées par GitHub Actions)
    // Source 2 : overrides locaux de la Config FFF (phases ajoutées mais pas encore scrapées)
    const standingsData = window.appState?.__standingsJsonData || {};
    const teamEntryJson = standingsData.teams?.[teamKey];
    const scrapedPhases = teamEntryJson?.phases
      ? Object.keys(teamEntryJson.phases)
      : (teamEntryJson?.standings ? ['Phase 1'] : []);
    const configPhases = Array.isArray(teamConfig?.fffPhases)
      ? teamConfig.fffPhases.map(p => p.label).filter(Boolean)
      : [];
    // Union, ordre : phases scrapées d'abord, puis config phases pas encore scrapées
    const availablePhases = Array.from(new Set([...scrapedPhases, ...configPhases]));

    const PHASE_SEL_KEY = 'cfb6_fff_phase_sel';
    let selectedPhases = {};
    try { selectedPhases = JSON.parse(localStorage.getItem(PHASE_SEL_KEY) || '{}') || {}; } catch (_) {}
    const defaultPhase = teamEntryJson?.defaultPhase
                      || availablePhases[availablePhases.length - 1]
                      || '';
    const activePhase = (selectedPhases[teamKey] && availablePhases.includes(selectedPhases[teamKey]))
      ? selectedPhases[teamKey]
      : defaultPhase;
    const activePhaseIsScraped = scrapedPhases.includes(activePhase);

    let standings = [];
    let fffMatches = [];                 // matchs scrapés depuis FFF (si dispo)
    let pouleNameFromFff = '';
    if (teamConfig && teamKey) {
      const fffCache = window.appState?.fffStandingsByCat?.[cat] || {};
      const entry   = fffCache[teamKey];

      // Si l'entrée a plusieurs phases → on prend celle active
      let effectiveStandings = entry?.standings;
      let effectiveMatches   = entry?.matches;
      let effectivePouleName = entry?.pouleName;
      if (teamEntryJson?.phases && activePhase) {
        const phaseData = teamEntryJson.phases[activePhase];
        if (phaseData?.standings) {
          effectiveStandings = phaseData.standings;
          effectiveMatches   = phaseData.matches || [];
          effectivePouleName = phaseData.pouleName || '';
        }
      }
      const effectiveEntry = { standings: effectiveStandings, matches: effectiveMatches, pouleName: effectivePouleName };

      if (effectiveStandings && effectiveStandings.length) {
        standings = effectiveStandings.map(row => ({
          rank:    row.rank,
          team:    row.team,
          points:  row.pts,
          played:  row.played,
          won:     row.won,
          draw:    row.draw,
          lost:    row.lost,
          diff:    row.diff,
          teamCode: row.teamCode,
          competition: compLabel + (effectivePouleName ? ' — ' + effectivePouleName : '') + (activePhase ? ' · ' + activePhase : ''),
          competitionLevel: 'district',
          isOurTeam:  row.team === teamConfig.officialName
                   || /lsca|louverne/i.test(row.team),
        }));
        pouleNameFromFff = effectivePouleName || '';
      } else if (teamConfig.fffUrl) {
        const isFetching = window.appState?.fffFetchingFor?.[cat];
        standings = [{
          rank: isFetching ? '…' : '-',
          team: teamLabel + (isFetching ? ' — chargement…' : ''),
          points: '-', played: '-', diff: '-',
          competition: compLabel,
          competitionLevel: 'district',
          isOurTeam: true,
        }];
      }
      // Matchs FFF filtrés sur notre équipe (via code club ou nom)
      if (Array.isArray(effectiveMatches) && effectiveMatches.length) {
        const ourCode  = standings.find(r => r.isOurTeam)?.teamCode;
        const ourLabel = teamConfig.officialName || '';
        fffMatches = effectiveMatches.filter(m =>
          m.homeCode === ourCode || m.awayCode === ourCode
          || (ourLabel && (m.homeTeam === ourLabel || m.awayTeam === ourLabel))
          || /lsca|louverne/i.test(m.homeTeam) || /lsca|louverne/i.test(m.awayTeam)
        );
      }
    }

    // Si rien de pertinent, on cache la section
    if (!upcoming.length && !past.length && !standings.length && !fffMatches.length) return '';

    // Rendu matchs FFF (plus riches : date + domicile/exterieur + score + vs adversaire)
    const now = Date.now();
    const splitMatches = (ms) => {
      const upcoming = [], past = [];
      ms.forEach(m => {
        const t = m.date ? new Date(m.date).getTime() : null;
        if (t == null || isNaN(t)) past.push(m);
        else if (t >= now) upcoming.push(m);
        else past.push(m);
      });
      return { upcoming: upcoming.slice(0, 6), past: past.slice(-8).reverse() };
    };
    const fff = splitMatches(fffMatches);

    const renderMatchRow = (m, done) => {
      const dt = m.date ? new Date(m.date) : null;
      const dateStr = dt && !isNaN(dt) ? dt.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) : '—';
      const atHome = /lsca|louverne/i.test(m.homeTeam) || m.homeCode === standings.find(r => r.isOurTeam)?.teamCode;
      const opp    = atHome ? m.awayTeam : m.homeTeam;
      const scoreT = (m.homeScore != null && m.awayScore != null) ? (atHome ? `${m.homeScore}-${m.awayScore}` : `${m.awayScore}-${m.homeScore}`) : '—';
      let cls = ''; let badge = '?';
      if (done && m.homeScore != null && m.awayScore != null) {
        const diff = (atHome ? m.homeScore - m.awayScore : m.awayScore - m.homeScore);
        if (diff > 0) { cls = 'fixture-win';  badge = 'V'; }
        else if (diff < 0) { cls = 'fixture-loss'; badge = 'D'; }
        else { cls = 'fixture-draw'; badge = 'N'; }
      }
      // Nombre de joueurs déjà notés pour ce match (si module Stats disponible)
      let statsBadge = '';
      if (done && window.MatchStatsModule) {
        const mkey = window.MatchStatsModule.matchKey(m);
        const data = window.appState?.data?.[cat] || {};
        const nb = Object.values(data).filter(p => p?.matchStats?.[mkey]?.played).length;
        if (nb > 0) statsBadge = `<span class="fx-stats-ok" title="${nb} joueur${nb > 1 ? 's' : ''} not${nb > 1 ? 'és' : 'é'}">📊 ${nb}</span>`;
      }
      const clickable = done ? 'data-match-click="1"' : '';
      // v8.43.0 FIX : utiliser guillemets doubles comme délimiteurs car h() échappe " en &quot;
      // mais PAS ' → les adversaires avec apostrophe (L'ALLIANCE, D'ORLEANS) cassaient l'attribut
      // → JSON.parse échouait silencieusement → clic sans effet sur certains matchs.
      const mPayload  = done ? `data-match-json="${h(JSON.stringify(m))}"` : '';
      return `
        <div class="fixture-row ${cls} ${done ? 'fixture-clickable' : ''}" ${clickable} ${mPayload}>
          <span class="fx-date">${h(dateStr)}</span>
          <span class="fx-loc">${atHome ? 'Dom.' : 'Ext.'}</span>
          <span class="fx-opp">vs ${h(opp)}</span>
          <span class="fx-score">${h(scoreT)}</span>
          ${done ? `<span class="fx-badge fx-${badge}">${badge}</span>` : ''}
          ${statsBadge}
        </div>`;
    };

    const fffMatchesCard = (fff.upcoming.length || fff.past.length) ? `
      <section class="dashboard-card">
        <div class="card-head">
          <div><div class="card-kicker">Calendrier FFF</div><h2>Matchs ${h(teamLabel)}</h2></div>
        </div>
        <div class="fixture-list">
          ${fff.upcoming.length ? '<div class="fixture-group-head">📅 À venir</div>' + fff.upcoming.map(m => renderMatchRow(m, false)).join('') : ''}
          ${fff.past.length     ? '<div class="fixture-group-head">✅ Résultats</div>' + fff.past.map(m => renderMatchRow(m, true)).join('') : ''}
        </div>
      </section>` : '';

    const hasFffMatches = fffMatches.length > 0;

    // Sélecteur de phase (onglets) uniquement si > 1 phase
    const phaseSelector = (availablePhases.length > 1) ? `
      <div class="fff-phase-switcher">
        <span class="fff-phase-label">📅 Phase :</span>
        <div class="fff-phase-tabs" role="tablist">
          ${availablePhases.map(p => {
            const scraped = scrapedPhases.includes(p);
            return `
              <button class="fff-phase-tab ${p === activePhase ? 'on' : ''} ${scraped ? '' : 'fff-phase-pending'}" type="button"
                      role="tab" aria-selected="${p === activePhase}"
                      title="${scraped ? '' : 'Phase configurée mais pas encore scrapée — push data/fff-urls.json sur GitHub'}"
                      data-fff-phase="${h(p)}" data-fff-team-key="${h(teamKey || '')}">
                ${h(p)}${scraped ? '' : ' ⏳'}
              </button>`;
          }).join('')}
        </div>
        ${!activePhaseIsScraped ? `<span class="fff-phase-note">⏳ Phase ajoutée mais pas encore scrapée — copie le JSON de Config FFF et pousse-le sur GitHub pour voir les données.</span>` : ''}
      </div>
    ` : '';

    return `
      <div class="team-fff-section">
        <h3 class="team-section-title">📡 Données FFF</h3>
        ${phaseSelector}
        <div class="team-fff-grid">
          ${standings.length ? utils.renderStandingsCard(standings) : ''}
          ${fffMatchesCard}
          ${!hasFffMatches && upcoming.length ? utils.renderMatchCard('Matchs à venir (obs.)', `${teamLabel}`, upcoming.slice(0, 5), true) : ''}
          ${!hasFffMatches && past.length ? utils.renderMatchCard('Résultats récents (obs.)', `${teamLabel}`, past.slice(0, 8), false) : ''}
        </div>
      </div>
    `;
  }

  function renderLeadersCard(title, rows, key) {
    const body = rows.length
      ? `<table class="leader-table">
          <thead><tr><th></th><th>Joueur</th><th>${key === 'buts' ? 'Buts' : key === 'passes_d' ? 'Passes' : 'Note ⌀'}</th><th>M.</th></tr></thead>
          <tbody>
            ${rows.map((r, i) => `<tr>
              <td class="rank-cell">${i + 1}</td>
              <td><button class="player-link" type="button" data-action="select-player" data-player="${h(r.pid)}">${h(r.pid)}</button></td>
              <td><strong>${key === 'noteAvg' ? (r.noteAvg?.toFixed(1) ?? '—') : r[key]}</strong></td>
              <td>${r.matches}</td>
            </tr>`).join('')}
          </tbody>
        </table>`
      : `<div class="dash-empty"><div class="dash-empty-msg">Pas encore de données</div></div>`;

    return `<section class="dashboard-card">
      <div class="card-head"><div><div class="card-kicker">Saison</div><h2>${h(title)}</h2></div></div>
      ${body}
    </section>`;
  }

  function renderMinutesCard(rows) {
    if (!rows.length) {
      return `<section class="dashboard-card">
        <div class="card-head"><div><div class="card-kicker">Rotation</div><h2>Temps de jeu cumulé</h2></div></div>
        <div class="dash-empty"><div class="dash-empty-msg">Pas encore de minutes saisies</div>
        <div class="dash-empty-hint">Le temps de jeu se saisit dans les observations match.</div></div>
      </section>`;
    }
    const max = Math.max(...rows.map(r => r.minutes));
    return `<section class="dashboard-card span-2">
      <div class="card-head"><div><div class="card-kicker">Rotation / équité</div><h2>Temps de jeu cumulé</h2></div></div>
      <div class="minutes-list">
        ${rows.map(r => {
          const pct = max ? Math.round((r.minutes / max) * 100) : 0;
          return `<div class="minutes-row">
            <button class="minutes-name" type="button" data-action="select-player" data-player="${h(r.pid)}">${h(r.pid)}</button>
            <div class="minutes-bar-bg"><div class="minutes-bar-fill" style="width:${pct}%"></div></div>
            <span class="minutes-value">${r.minutes}′ <span class="minutes-meta">/ ${r.matches} m.</span></span>
          </div>`;
        }).join('')}
      </div>
      <p class="info-text">L'équité de la rotation : écart entre le joueur le plus utilisé et les autres.</p>
    </section>`;
  }

  function renderRecentMatchesCard(matches) {
    // v8.26.0 : clarifie que ces données viennent des anciennes observations manuelles,
    // d'où le titre "Historique Phase 1" — ne s'affiche que quand Phase 1 est active.
    if (!matches.length) {
      return `<section class="dashboard-card">
        <div class="card-head"><div><div class="card-kicker">Historique Phase 1</div><h2>Derniers matchs saisis</h2></div></div>
        <div class="dash-empty"><div class="dash-empty-msg">Aucun match observé</div></div>
      </section>`;
    }
    return `<section class="dashboard-card span-2">
      <div class="card-head"><div><div class="card-kicker">Historique Phase 1</div><h2>Derniers matchs saisis (${matches.length})</h2></div></div>
      <div class="team-matches-list">
        ${matches.slice(0, 10).map(m => {
          const dateStr = m.date ? new Date(m.date).toLocaleDateString('fr-FR') : '—';
          const cls = m.result === 'W' ? 'fixture-win' : m.result === 'L' ? 'fixture-loss' : m.result === 'D' ? 'fixture-draw' : '';
          const badge = m.result === 'W' ? 'V' : m.result === 'L' ? 'D' : m.result === 'D' ? 'N' : '?';
          return `<div class="team-match-row ${cls}">
            <span class="tm-date">${h(dateStr)}</span>
            <span class="tm-loc">${m.domicile ? 'Dom.' : 'Ext.'}</span>
            <span class="tm-opp">vs ${h(m.adversaire || '—')}</span>
            <span class="tm-score">${h(m.score || '—')}</span>
            <span class="tm-badge">${badge}</span>
            <span class="tm-obs">${m.obs.length} obs.</span>
          </div>`;
        }).join('')}
      </div>
    </section>`;
  }

function renderEffectifCard(players, cat) {
    if (!players.length) {
      return `<section class="dashboard-card team-card-section">
        <div class="card-head"><div><div class="card-kicker">Effectif</div><h2>Joueurs de l'equipe</h2></div></div>
        <div class="dash-empty"><div class="dash-empty-msg">Aucun joueur affecte a cette equipe.</div></div>
      </section>`;
    }
    return `
      <section class="dashboard-card team-card-section">
        <div class="card-head"><div><div class="card-kicker">Effectif</div><h2>${players.length} joueurs</h2></div></div>
        <ul class="team-effectif-list">
          ${players.map(pid => {
            const prof = state()?.data?.[cat]?.[pid]?.profil || {};
            const name = (prof.prenom && prof.nom) ? prof.prenom + ' ' + prof.nom : pid;
            const poste = prof.poste1 || '';
            return `<li>
              <button class="player-link" type="button" data-action="select-player" data-player="${h(pid)}">${h(name)}</button>
              ${poste ? `<span class="effectif-poste">${h(poste)}</span>` : ''}
            </li>`;
          }).join('')}
        </ul>
      </section>`;
  }

  // ⚠️ v8.1.6 — ancienne 2e déclaration de renderFFFSection supprimée.
  // Elle écrasait la bonne (ligne ~362) qui filtre par équipe spécifique,
  // ce qui faisait apparaître TOUS les classements des équipes de la cat.
  // Désormais seule la version plus haut est utilisée.

  // Handler global : clic sur un onglet de phase FFF → mémorise + re-render
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-fff-phase]');
    if (!btn) return;
    const phase = btn.dataset.fffPhase;
    const key   = btn.dataset.fffTeamKey;
    if (!key) return;
    try {
      const stored = JSON.parse(localStorage.getItem('cfb6_fff_phase_sel') || '{}');
      stored[key] = phase;
      localStorage.setItem('cfb6_fff_phase_sel', JSON.stringify(stored));
    } catch (_) {}
    window.appUtils?.renderAll?.();
  });

  // Bloc "Comparaison Equipes de U13" supprimé en v7.8.2 — données issues
  // d'observations de la saison précédente, conflit avec les classements FFF live.

  window.TeamModule = {
    listTeams: listTeams,
    teamPlayers: teamPlayers,
    teamMatches: teamMatches,
    teamSummary: teamSummary,
    fffMatchesForTeam: fffMatchesForTeam,
    renderListBody: renderListBody,
    renderTeamBody: renderTeamBody,
  };
})();
