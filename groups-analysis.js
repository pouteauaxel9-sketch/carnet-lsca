/**
 * groups-analysis.js — Analyse par groupe (v8.54.0, Chemin 1 / D)
 *
 * « Qui travaille quoi, avec qui » à partir des groupes des Fiches pré-séance
 * (cfb6_live_sessions_v1[cat][date].preparation.groupes = [{ teams:[[pid],[pid]] }]).
 *
 *  - Par joueur : séances placé, répartition par groupe, groupe habituel + stabilité,
 *                 principes FFF des séances où il était (présent ou placé)
 *  - Fiche joueur : coéquipiers fréquents (même équipe), même groupe, principes prioritaires jamais vus
 *  - Par groupe : noyau stable (≥ 50 % des séances du groupe) + joueurs de passage
 *
 *
 * v8.57.0 : noms des séances absents de l'effectif (joueur renommé avant v8.57
 * ou parti) → signalés « hors effectif » + « Rattacher à… » (suggestion par
 * similarité de nom, validée par l'éducateur) via RosterModule.relinkSessionsPid.
 *
 * Expose : window.GroupsAnalysis.{ open, close, handleAction, analyze, suggestMatch }
 */
(function () {
  'use strict';

  const SESSIONS_KEY = 'cfb6_live_sessions_v1';
  const CORE_RATIO = 0.5;
  const GROUP_COLORS = ['#059669', '#0284c7', '#d97706', '#7c3aed', '#db2777', '#475569'];

  let modal = null; // { cat, tab:'players'|'groups', pid, search }

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function principles() { return window.FFF_PRINCIPLES || []; }
  function validNum(n) { n = Number(n); return Number.isInteger(n) && n >= 1 && n <= 9 ? n : null; }
  function gColor(g) { return GROUP_COLORS[(g - 1) % GROUP_COLORS.length]; }
  function catLabel(cat) { return (window.CAT_LABELS?.[cat] || cat).toUpperCase(); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function loadSessions() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function seasonBounds(season) {
    if (window.SeasonPlanModule?.seasonBounds) return window.SeasonPlanModule.seasonBounds(season);
    const y = String(season || '').match(/(\d{4})/g) || [];
    return y.length < 2 ? { start:null, end:null } : { start: y[0] + '-08-01', end: y[1] + '-07-31' };
  }
  function playerLabel(pid, cat) {
    const p = state().data?.[cat]?.[pid];
    const prof = p?.[state().season]?.profil || p?.profil;
    if (prof?.prenom && prof?.nom) return String(prof.prenom).trim() + ' ' + String(prof.nom).trim().toUpperCase();
    return pid;
  }
  function inc(obj, k, n) { obj[k] = (obj[k] || 0) + (n || 1); }
  function rosterNames(cat) { return (window.JDATA?.[cat]?.players || []).map(p => p.name).filter(Boolean); }
  function principleLabel(n) { return principles().find(x => x.num === Number(n))?.label || ''; }

  /* ── Suggestion de rattachement (pure, testée) ─────────
     Mots normalisés (sans accents/casse/tirets) ; un mot de l'ancien nom
     « correspond » s'il est égal, préfixe (≥ 3 lettres) ou à ≤ 2 fautes
     (≤ 1 si mot court) d'un mot du candidat. Meilleur score ≥ 1, sinon null.
     Égalité de score → null (ambigu, on ne devine pas). */
  function words(x) {
    return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function wordMatch(a, b) {
    if (a === b) return true;
    if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
    const tol = Math.min(a.length, b.length) <= 5 ? 1 : 2;
    return lev(a, b) <= tol;
  }
  function suggestMatch(oldName, candidates) {
    const ow = words(oldName);
    let best = null, bestScore = 0, tie = false;
    (candidates || []).forEach(c => {
      const cw = words(c);
      const score = ow.filter(w => cw.some(x => wordMatch(w, x))).length;
      if (score > bestScore) { best = c; bestScore = score; tie = false; }
      else if (score === bestScore && score > 0) tie = true;
    });
    return bestScore >= 1 && !tie ? best : null;
  }

  /* ── Analyse (pure, testée dans tests/runner.html) ──── */

  function analyze(sessionsStore, cat, season, exLookup) {
    const { start, end } = seasonBounds(season);
    const byDate = (sessionsStore && sessionsStore[cat]) || {};
    const players = {};   // pid → stats
    const groups = {};    // n° groupe → { sessions, members:{pid:n} }
    const sessions = [];

    const P = pid => players[pid] || (players[pid] = {
      pid, placed: 0, attended: 0, byGroup: {}, principes: {}, mates: {}, groupMates: {}, lastDate: null,
    });

    Object.keys(byDate).sort().forEach(date => {
      if (start && (date < start || date > end)) return;
      const s = byDate[date] || {};
      const prep = s.preparation || {};
      const gList = (Array.isArray(prep.groupes) ? prep.groupes : [])
        .map((g, i) => ({ n: i + 1, teams: (g?.teams || []).map(t => (Array.isArray(t) ? t : []).filter(Boolean)) }))
        .filter(g => g.teams.some(t => t.length));
      if (!gList.length) return; // pas de groupes renseignés → séance ignorée

      // Principes de la séance (mêmes sources que le Plan de saison)
      const nums = new Set();
      (prep.selectedPrincipleNums || []).forEach(n => { n = validNum(n); if (n) nums.add(n); });
      (prep.exercises || []).forEach(id => (exLookup?.(id)?.principes || []).forEach(n => { n = validNum(n); if (n) nums.add(n); }));
      (s.objectives || []).forEach(o => { const n = validNum(o.principleNum); if (n) nums.add(n); });

      const placedSet = new Set();
      gList.forEach(g => {
        const G = groups[g.n] || (groups[g.n] = { n: g.n, sessions: 0, members: {} });
        G.sessions++;
        const all = g.teams.flat();
        all.forEach(pid => {
          if (placedSet.has(pid)) return; // doublon (joueur dans 2 groupes) → 1re place gardée
          placedSet.add(pid);
          const p = P(pid);
          p.placed++;
          inc(p.byGroup, g.n);
          inc(G.members, pid);
          all.forEach(o => { if (o !== pid) inc(p.groupMates, o); });
        });
        g.teams.forEach(team => team.forEach(pid => team.forEach(o => { if (o !== pid) inc(P(pid).mates, o); })));
      });

      // Présence = placé dans un groupe OU coché présent (Mode Terrain / fiche)
      const presents = new Set([...placedSet,
        ...((Array.isArray(s.presentPids) && s.presentPids.length ? s.presentPids : prep.presentPids) || [])]);
      presents.forEach(pid => {
        const p = P(pid);
        p.attended++;
        p.lastDate = date;
        nums.forEach(n => inc(p.principes, n));
      });

      sessions.push({ date, groups: gList.length, placed: placedSet.size, principes: [...nums] });
    });

    // Groupe habituel + stabilité
    Object.values(players).forEach(p => {
      let main = null, best = 0;
      Object.entries(p.byGroup).forEach(([g, n]) => { if (n > best) { best = n; main = Number(g); } });
      p.mainGroup = main;
      p.stability = p.placed ? pct(best, p.placed) : 0;
    });

    // Noyau de chaque groupe
    Object.values(groups).forEach(G => {
      const entries = Object.entries(G.members).sort((a, b) => b[1] - a[1]);
      G.core = entries.filter(([, n]) => n / G.sessions >= CORE_RATIO).map(([pid, n]) => ({ pid, n }));
      G.passing = entries.filter(([, n]) => n / G.sessions < CORE_RATIO).map(([pid, n]) => ({ pid, n }));
      G.distinct = entries.length;
    });

    return { sessions, players, groups };
  }

  function topEntries(obj, k) {
    return Object.entries(obj || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr')).slice(0, k);
  }

  /* ── Modal ──────────────────────────────────────────── */

  function open(cat) {
    modal = { cat: cat || state().cat || 'u13', tab: 'players', pid: null, search: '' };
    render();
  }
  function close() {
    modal = null; render();
    if (state().view === 'pedago') utils().renderMain?.();
  }
  function render() {
    let el = document.querySelector('#groups-analysis-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'groups-analysis-root';
      document.body.appendChild(el);
    }
    el.innerHTML = modal ? renderOverlay() : '';
  }

  function data() {
    const lib = window.ExercisesLibrary;
    return analyze(loadSessions(), modal.cat, state().season || '', id => lib?.getById?.(id) || null);
  }

  function groupBadge(g, txt) {
    return `<span class="ga-gbadge" style="background:${gColor(g)}">${h(txt || 'G' + g)}</span>`;
  }

  function renderOverlay() {
    const d = data();
    const season = state().season || '';
    let body;
    if (modal.pid) body = renderPlayer(d);
    else if (modal.tab === 'groups') body = renderGroups(d);
    else body = renderPlayers(d);
    const nbGroups = Object.keys(d.groups).length;

    return `
      <div class="modal-overlay" data-ga-action="close-backdrop">
        <div class="modal-box sp-modal-box">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Pédagogie · Saison ${h(season)}</div>
              <h3>👥 Analyse des groupes — ${h(catLabel(modal.cat))}</h3>
            </div>
            <button class="modal-close" type="button" data-ga-action="close">×</button>
          </div>
          <div class="sp-body">
            <div class="ex-cat-filter">
              ${(window.CATS || ['u13']).map(c => `<button class="ex-cat-chip ${modal.cat === c ? 'on' : ''}" type="button"
                  data-ga-action="set-cat" data-cat="${h(c)}">${h(window.CAT_LABELS?.[c] || c.toUpperCase())}</button>`).join('')}
            </div>
            ${d.sessions.length ? `
              <p class="ga-intro">
                <strong>${d.sessions.length}</strong> séance${d.sessions.length > 1 ? 's' : ''} avec groupes ·
                <strong>${Object.keys(d.players).length}</strong> joueurs · ${nbGroups} groupe${nbGroups > 1 ? 's' : ''}.
                Source : les groupes de la Fiche pré-séance.
              </p>
              ${modal.pid ? '' : `
                <nav class="ga-tabs">
                  <button class="ga-tab ${modal.tab === 'players' ? 'on' : ''}" type="button" data-ga-action="set-tab" data-tab="players">Par joueur</button>
                  <button class="ga-tab ${modal.tab === 'groups' ? 'on' : ''}" type="button" data-ga-action="set-tab" data-tab="groups">Par groupe</button>
                </nav>`}
              ${body}
            ` : `<p class="sp-muted">Aucune séance avec des groupes renseignés pour ${h(catLabel(modal.cat))} cette saison. Les groupes se font dans la <strong>Fiche pré-séance</strong>.</p>`}
          </div>
          <div class="modal-footer">
            ${modal.pid ? '<button class="btn btn-ghost" type="button" data-ga-action="back">← Tous les joueurs</button>' : '<span></span>'}
            <button class="btn btn-ghost" type="button" data-ga-action="close">Fermer</button>
          </div>
        </div>
      </div>`;
  }

  function renderPlayers(d) {
    const cat = modal.cat;
    const q = modal.search.trim().toLowerCase();
    const groupNums = Object.keys(d.groups).map(Number).sort((a, b) => a - b);
    const roster = rosterNames(cat);
    const inRoster = new Set(roster);
    const orphans = roster.length ? Object.values(d.players).filter(p => !inRoster.has(p.pid)) : [];
    const list = Object.values(d.players)
      .map(p => ({ ...p, label: playerLabel(p.pid, cat) }))
      .filter(p => !q || p.label.toLowerCase().includes(q) || p.pid.toLowerCase().includes(q))
      .sort((a, b) => (a.mainGroup || 99) - (b.mainGroup || 99) || a.label.localeCompare(b.label, 'fr'));

    return `
      ${orphans.length && !q ? renderOrphans(orphans, roster) : ''}
      <input type="search" class="ex-search ga-search" placeholder="🔍 Rechercher un joueur…"
             value="${h(modal.search)}" data-ga-action="search" autocomplete="off">
      <div class="sp-table-wrap">
        <table class="sp-table ga-table">
          <thead><tr>
            <th>Joueur</th>
            <th title="Séances où le joueur était placé dans un groupe">Séances</th>
            <th>Répartition</th>
            <th title="Groupe le plus fréquent · % des séances dans ce groupe">Groupe habituel</th>
            <th title="Les 4 principes les plus vus · ×N = nombre de séances où il était là">Principes travaillés</th>
          </tr></thead>
          <tbody>
            ${list.map(p => `
              <tr class="ga-row" data-ga-action="open-player" data-pid="${h(p.pid)}">
                <td class="sp-princ"><span class="ga-link">${h(p.label)}</span>${roster.length && !inRoster.has(p.pid) ? ' <span class="ga-off" title="Ce nom n\'existe plus dans l\'effectif (joueur renommé ou parti)">hors effectif</span>' : ''}</td>
                <td><strong>${p.placed}</strong></td>
                <td class="ga-bar-cell">
                  <div class="ga-bar" title="${groupNums.map(g => 'G' + g + ' : ' + (p.byGroup[g] || 0)).join(' · ')}">
                    ${groupNums.filter(g => p.byGroup[g]).map(g =>
                      `<span style="width:${pct(p.byGroup[g], p.placed)}%;background:${gColor(g)}"></span>`).join('')}
                  </div>
                </td>
                <td>${p.mainGroup ? groupBadge(p.mainGroup) + ` <span class="sp-muted">${p.stability}%</span>` : '—'}</td>
                <td class="ga-pr">${topEntries(p.principes, 4).map(([n, k]) => `<span class="sp-chip extra" title="#${n} ${h(principleLabel(n))} — vu ${k} fois">#${n} <small>×${k}</small></span>`).join(' ') || '<span class="sp-muted">—</span>'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="sp-hint">Clique un joueur pour voir avec qui il joue le plus. Barre = part des séances dans chaque groupe.</p>`;
  }

  function renderOrphans(orphans, roster) {
    const sorted = roster.slice().sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
    return `
      <details class="ga-orphans" ${modal.orphansOpen ? 'open' : ''} data-ga-orphans>
        <summary><strong>⚠ ${orphans.length} nom${orphans.length > 1 ? 's' : ''} hors effectif</strong> — joueur renommé ou parti. <span class="ga-orphans-cta">Voir / rattacher</span></summary>
        <p>Ces noms apparaissent dans des séances mais plus dans l'effectif ${h(catLabel(modal.cat))}. Si c'est un joueur <strong>renommé</strong>, rattache-le pour fusionner son historique ; si c'est un joueur <strong>parti</strong>, laisse tel quel.</p>
        ${orphans.sort((a, b) => b.attended - a.attended).map(p => {
          const sug = suggestMatch(p.pid, roster);
          return `<div class="ga-orphan">
            <span class="ga-orphan-name">${h(p.pid)} <small class="sp-muted">${p.attended} séance${p.attended > 1 ? 's' : ''}</small></span>
            <span class="ga-orphan-arrow">→</span>
            <select class="ga-orphan-select" data-ga-relink-for="${h(p.pid)}">
              <option value="">— laisser tel quel —</option>
              ${sorted.map(n => `<option value="${h(n)}" ${n === sug ? 'selected' : ''}>${h(n)}${n === sug ? ' (suggéré)' : ''}</option>`).join('')}
            </select>
            <button class="btn btn-ghost btn-sm" type="button" data-ga-action="relink" data-pid="${h(p.pid)}">Rattacher</button>
          </div>`;
        }).join('')}
      </details>`;
  }

  function renderPlayer(d) {
    const cat = modal.cat;
    const p = d.players[modal.pid];
    if (!p) return '<p class="sp-muted">Joueur introuvable dans les groupes de la saison.</p>';
    const groupNums = Object.keys(p.byGroup).map(Number).sort((a, b) => a - b);
    const ps = principles();
    // v8.60.0 : principes sur toutes les séances de la saison (cf. fiche joueur)
    const pp = window.SeasonPlanModule?.playerPrinciples?.(loadSessions(),
      id => window.ExercisesLibrary?.getById?.(id) || null, cat, state().season || '', p.pid);
    const seenOf = n => pp?.rows?.[n] ? pp.rows[n].seen : (p.principes[n] || 0);
    const neverPrio = ps.filter(x => x.priority?.[cat] === 'prioritaire' && !seenOf(x.num));
    // Distinguer : l'équipe ne l'a jamais travaillé  vs  l'équipe oui, mais lui l'a manqué
    const teamOf = n => pp?.rows?.[n] ? pp.rows[n].team : null;
    const missedPrio = neverPrio.filter(x => teamOf(x.num));
    const teamNeverPrio = neverPrio.filter(x => !teamOf(x.num));
    const mates = topEntries(p.mates, 8);
    const gMates = topEntries(p.groupMates, 8);
    const nameOf = pid => h(playerLabel(pid, cat));

    return `
      <div class="ga-player-head">
        <h2>${h(playerLabel(p.pid, cat))}</h2>
        <span class="sp-muted">${p.placed} séance${p.placed > 1 ? 's' : ''} en groupe · ${p.attended} présence${p.attended > 1 ? 's' : ''}${p.lastDate ? ' · dernière le ' + new Date(p.lastDate + 'T00:00:00').toLocaleDateString('fr-FR', { day:'2-digit', month:'short' }) : ''}</span>
      </div>

      <section class="sp-section">
        <h4>Dans quels groupes</h4>
        <div class="ga-groups-line">
          ${groupNums.map(g => `${groupBadge(g, 'Groupe ' + g)} <strong>${p.byGroup[g]}×</strong> <span class="sp-muted">(${pct(p.byGroup[g], p.placed)}%)</span>`).join(' &nbsp; ')}
        </div>
      </section>

      <div class="ga-cols">
        <section class="sp-section">
          <h4>Avec qui (même équipe)</h4>
          ${mates.length ? `<ol class="ga-list">${mates.map(([pid, n]) => `<li><button class="ga-link" type="button" data-ga-action="open-player" data-pid="${h(pid)}">${nameOf(pid)}</button> <span class="sp-muted">${n}×</span></li>`).join('')}</ol>` : '<p class="sp-muted">—</p>'}
        </section>
        <section class="sp-section">
          <h4>Même groupe</h4>
          ${gMates.length ? `<ol class="ga-list">${gMates.map(([pid, n]) => `<li><button class="ga-link" type="button" data-ga-action="open-player" data-pid="${h(pid)}">${nameOf(pid)}</button> <span class="sp-muted">${n}×</span></li>`).join('')}</ol>` : '<p class="sp-muted">—</p>'}
        </section>
      </div>

      <section class="sp-section">
        <h4>Principes : vus / travaillés par l'équipe</h4>
        <div class="sp-cycle-princ">
          ${(() => {
            // v8.60.0 : mêmes chiffres que l'onglet « Principes » de la fiche joueur
            return ps.map(x => {
              const r = pp?.rows?.[x.num];
              const k = r ? r.seen : (p.principes[x.num] || 0);
              const team = r ? r.team : null;
              const cls = k ? (team && k < team / 2 ? 'todo' : 'ok') : (x.priority?.[cat] === 'prioritaire' ? 'todo' : 'extra');
              const title = team != null ? `#${x.num} ${x.label} — vu ${k} fois sur ${team} séance${team > 1 ? 's' : ''} de l'équipe` : `#${x.num} ${x.label} — vu ${k} fois`;
              return `<span class="sp-chip ${cls}" title="${h(title)}">#${x.num} <small>${team != null ? k + '/' + team : '×' + k}</small></span>`;
            }).join(' ');
          })()}
        </div>
        ${missedPrio.length ? `<p class="pg-alert" style="margin-top:8px">⚠ Manqué par lui alors que l'équipe l'a travaillé (prioritaire en ${h(catLabel(cat))}) : ${missedPrio.map(x => '#' + x.num + ' ' + h(x.label) + ' (0/' + teamOf(x.num) + ')').join(' · ')}</p>` : ''}
        ${teamNeverPrio.length ? `<p class="sp-muted" style="margin-top:8px">Pas encore travaillé avec l'équipe (prioritaire) : ${teamNeverPrio.map(x => '#' + x.num + ' ' + h(x.label)).join(' · ')}</p>` : ''}
      </section>`;
  }

  function renderGroups(d) {
    const cat = modal.cat;
    const nameOf = pid => h(playerLabel(pid, cat));
    return `<div class="ga-groups">
      ${Object.values(d.groups).sort((a, b) => a.n - b.n).map(G => `
        <article class="ga-group" style="border-top-color:${gColor(G.n)}">
          <header>
            ${groupBadge(G.n, 'Groupe ' + G.n)}
            <span class="sp-muted">${G.sessions} séance${G.sessions > 1 ? 's' : ''} · ${G.distinct} joueurs différents</span>
          </header>
          <h4>Noyau stable <small class="sp-muted">(≥ ${Math.round(CORE_RATIO * 100)} % des séances)</small></h4>
          <div class="ga-names">
            ${G.core.length ? G.core.map(x => `<button class="ga-name" type="button" data-ga-action="open-player" data-pid="${h(x.pid)}">${nameOf(x.pid)} <span>${pct(x.n, G.sessions)}%</span></button>`).join('') : '<span class="sp-muted">Aucun — groupe très changeant.</span>'}
          </div>
          ${G.passing.length ? `
            <h4>De passage</h4>
            <div class="ga-names ga-names-light">
              ${G.passing.map(x => `<button class="ga-name" type="button" data-ga-action="open-player" data-pid="${h(x.pid)}">${nameOf(x.pid)} <span>${x.n}×</span></button>`).join('')}
            </div>` : ''}
        </article>`).join('')}
    </div>`;
  }

  /* ── Actions ────────────────────────────────────────── */

  function handleAction(el, event) {
    if (!el?.dataset || !modal) return false;
    const a = el.dataset.gaAction;
    if (!a) return false;
    if (a === 'close') { close(); return true; }
    if (a === 'close-backdrop') {
      if (event && event.target === el) { close(); return true; }
      return false;
    }
    if (a === 'set-cat') { modal.cat = el.dataset.cat; modal.pid = null; render(); return true; }
    if (a === 'set-tab') { modal.tab = el.dataset.tab; render(); return true; }
    if (a === 'open-player') { modal.pid = el.dataset.pid; render(); document.querySelector('#groups-analysis-root .sp-body')?.scrollTo(0, 0); return true; }
    if (a === 'back') { modal.pid = null; render(); return true; }
    if (a === 'relink') {
      const oldPid = el.dataset.pid;
      const sel = Array.from(document.querySelectorAll('#groups-analysis-root [data-ga-relink-for]'))
        .find(x => x.dataset.gaRelinkFor === oldPid);
      const target = sel?.value;
      if (!target) { utils().showToast?.('Choisis d\'abord le joueur de l\'effectif'); return true; }
      if (!window.RosterModule?.relinkSessionsPid) { utils().showToast?.('Module effectif indisponible'); return true; }
      const ok = window.confirm(`Rattacher « ${oldPid} » à « ${target} » ?\n\nToutes les séances ${catLabel(modal.cat)} où apparaît « ${oldPid} » (présences, groupes, objectifs) seront mises au nom de « ${target} ».\nPour annuler ensuite, il faudra restaurer une sauvegarde JSON.`);
      if (!ok) return true;
      const n = window.RosterModule.relinkSessionsPid(modal.cat, oldPid, target);
      modal.orphansOpen = true;
      utils().showToast?.(n ? `✅ ${n} séance${n > 1 ? 's' : ''} rattachée${n > 1 ? 's' : ''} à ${target}` : 'Aucune séance modifiée');
      render();
      return true;
    }
    if (a === 'search') {
      modal.search = el.value || '';
      const pos = el.selectionStart;
      render();
      const inp = document.querySelector('#groups-analysis-root .ga-search');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
      return true;
    }
    return false;
  }

  window.GroupsAnalysis = { open, close, handleAction, analyze, suggestMatch };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-ga-action]');
    if (!t || !modal) return;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return; // champs → listener input
    if (handleAction(t, e)) e.preventDefault();
  });
  // Mémorise l'ouverture du bloc « hors effectif » entre deux re-render
  document.addEventListener('toggle', e => {
    if (modal && e.target?.matches?.('[data-ga-orphans]')) modal.orphansOpen = e.target.open;
  }, true);
  document.addEventListener('input', e => {
    const t = e.target;
    if (modal && t?.dataset?.gaAction === 'search') handleAction(t, e);
  });
})();
