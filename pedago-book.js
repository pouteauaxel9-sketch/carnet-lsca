/**
 * pedago-book.js — Carnet pédagogique annuel PDF (v8.52.0, Chemin 1 / C)
 *
 * Export de fin de saison pour l'éducateur suivant, par catégorie :
 *   1. Couverture  : chiffres clés + mot de transmission
 *   2. Principes   : tableau 9 principes FFF × mois + cycles prévu / réalisé
 *   3. Journal     : une ligne par séance (présents, principes, exos, objectif, bilan)
 *   4. Exercices   : fiches des exos utilisés dans la saison (avec schéma)
 *   5. Effectif    : présences + jonglerie (début → fin de saison)
 *
 * Données lues (aucune nouvelle saisie sauf le mot de transmission) :
 *   cfb6_live_sessions_v1, state.data[cat] (profils, juggleLog), state.data._exercises,
 *   state.data._seasonPlan[saison][cat] (cycles + transmission).
 *
 * Impression : même principe que la Fiche pré-séance (window.open + print()).
 *
 * Expose : window.PedagoBook.{ open, close, handleAction, collect, buildHtml }
 */
(function () {
  'use strict';

  const SESSIONS_KEY = 'cfb6_live_sessions_v1';
  const MONTHS = ['08','09','10','11','12','01','02','03','04','05','06','07'];
  const MONTH_LBL = { '08':'Aoû','09':'Sep','10':'Oct','11':'Nov','12':'Déc','01':'Jan','02':'Fév','03':'Mar','04':'Avr','05':'Mai','06':'Juin','07':'Juil' };
  const PRI = { 'prioritaire':'🟢', 'secondaire':'🟡', 'non-prioritaire':'⚪' };
  const SECTIONS = [
    { key:'principes', label:'Principes de jeu & cycles' },
    { key:'joueurs',   label:'Principes par joueur (vus / manqués)' },
    { key:'journal',   label:'Journal des séances' },
    { key:'exos',      label:'Exercices utilisés' },
    { key:'effectif',  label:'Effectif (présences, jonglerie)' },
  ];

  let modal = null; // { cat, sections:{}, photos:true }

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function toast(m) { utils().showToast && utils().showToast(m); }
  function catLabel(cat) { return (window.CAT_LABELS?.[cat] || cat).toUpperCase(); }
  function principles() { return window.FFF_PRINCIPLES || []; }
  function validNum(n) { n = Number(n); return Number.isInteger(n) && n >= 1 && n <= 9 ? n : null; }
  function safeImg(src) {
    if (typeof src !== 'string') return '';
    if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(src)) return src;
    // v8.72.0 : schémas dessinés (SVG encodé, sans guillemet double ni chevron)
    if (/^data:image\/svg\+xml;charset=utf-8,[^"<>]*$/i.test(src)) return src;
    return '';
  }
  function shortDate(iso) {
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { weekday:'short', day:'2-digit', month:'short' });
  }
  function clip(s, n) { s = String(s || '').trim().replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function loadSessions() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return {}; }
  }

  function seasonBounds(season) {
    return window.SeasonPlanModule?.seasonBounds?.(season) || { start:null, end:null };
  }

  function playerLabel(pid, cat) {
    const p = state().data?.[cat]?.[pid];
    const prof = p?.[state().season]?.profil || p?.profil;
    if (prof?.prenom && prof?.nom) return String(prof.prenom).trim() + ' ' + String(prof.nom).trim().toUpperCase();
    return pid;
  }

  function rosterPids(cat) {
    const players = state().data?.[cat] || {};
    const names = (window.JDATA?.[cat]?.players || []).map(p => p.name);
    return names.filter(pid => !players[pid]?.profil?.left);
  }

  function bestJuggle(e) {
    if (!e) return null;
    const v = [e.gauche ?? e.faible, e.droit ?? e.fort, e.deux]
      .filter(x => x != null && x !== '' && !isNaN(x)).map(Number);
    return v.length ? Math.max(...v) : null;
  }

  /* ── v8.67.0 : période (saison ou cycle) + principes par joueur ── */

  // Ne garde que les séances de la catégorie dans [start, end] (bornes incluses).
  function storeInPeriod(store, cat, start, end) {
    const out = {};
    Object.entries((store && store[cat]) || {}).forEach(([d, s]) => {
      if ((!start || d >= start) && (!end || d <= end)) out[d] = s;
    });
    return { [cat]: out };
  }

  // Pure (testée). Pour chaque joueur : principe par principe, séances vues / séances
  // de l'équipe (seules les séances avec principes ET appel comptent, cf. playerPrinciples).
  // late = principes prioritaires travaillés ≥ 2 fois et vus à moins de 50 %.
  function principleMatrix({ store, exLookup, cat, season, pids, labelOf, priorityNums }) {
    const SP = window.SeasonPlanModule;
    if (!SP?.playerPrinciples) return { worked: [], sessions: 0, players: [] };
    const prio = new Set((priorityNums || []).map(Number));
    const players = (pids || []).map(pid => {
      const d = SP.playerPrinciples(store, exLookup, cat, season, pid);
      const cells = {};
      Object.values(d.rows).forEach(r => { if (r.team) cells[r.num] = { seen: r.seen, team: r.team }; });
      const late = Object.entries(cells)
        .filter(([n, c]) => prio.has(Number(n)) && c.team >= 2 && c.seen / c.team < 0.5)
        .map(([n]) => Number(n)).sort((a, b) => a - b);
      return { pid, label: labelOf ? labelOf(pid) : pid, sessions: d.sessions, attended: d.attended, cells, late };
    }).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    const worked = [...new Set(players.flatMap(p => Object.keys(p.cells).map(Number)))].sort((a, b) => a - b);
    const sessions = players.reduce((m, p) => Math.max(m, p.sessions), 0);
    return { worked, sessions, players };
  }

  // Périodes proposées : la saison + chaque cycle du plan (repéré par ses dates).
  function periodsFor(cat, season) {
    const plan = state().data?._seasonPlan?.[season]?.[cat] || {};
    const cycles = (Array.isArray(plan.cycles) ? plan.cycles : [])
      .filter(c => c && c.start && c.end)
      .slice().sort((a, b) => a.start.localeCompare(b.start));
    return [{ key: 'season', label: 'Saison entière' }]
      .concat(cycles.map(c => ({ key: 'c:' + c.start + '|' + c.end, label: c.label || 'Cycle', start: c.start, end: c.end })));
  }

  /* ── Collecte (toutes les données du carnet) ────────── */

  function collect(cat, season, period) {
    const sb = seasonBounds(season);
    const start = period?.start || sb.start;
    const end = period?.end || sb.end;
    const inSeason = d => !start || (d >= start && d <= end);
    const store = storeInPeriod(loadSessions(), cat, start, end);
    const byDate = store[cat] || {};
    const lib = window.ExercisesLibrary;
    const exById = id => lib?.getById?.(id) || null;
    const plabel = n => principles().find(p => p.num === n)?.label || '';

    const sessions = Object.keys(byDate).filter(inSeason).sort().map(date => {
      const s = byDate[date] || {};
      const prep = s.preparation || {};
      const presents = (Array.isArray(s.presentPids) && s.presentPids.length ? s.presentPids : prep.presentPids) || [];
      const nums = new Set();
      (prep.selectedPrincipleNums || []).forEach(n => { n = validNum(n); if (n) nums.add(n); });
      const exos = (prep.exercises || []).map(exById).filter(Boolean);
      exos.forEach(ex => (ex.principes || []).forEach(n => { n = validNum(n); if (n) nums.add(n); }));
      (s.objectives || []).forEach(o => { const n = validNum(o.principleNum); if (n) nums.add(n); });
      return {
        date,
        presents,
        principes: [...nums].sort((a, b) => a - b),
        exos,
        objectif: prep.objectif || '',
        theme: prep.theme || '',
        bilan: s.bilan || null,
        hasContent: !!(s.preparation || (s.objectives || []).length || presents.length),
      };
    }).filter(s => s.hasContent);

    // Exos utilisés dans la saison, triés par fréquence
    const exUse = new Map();
    sessions.forEach(s => s.exos.forEach(ex => {
      const cur = exUse.get(ex.id) || { ex, count:0, last:null };
      cur.count++; cur.last = s.date;
      exUse.set(ex.id, cur);
    }));
    const exercises = [...exUse.values()].sort((a, b) => b.count - a.count || a.ex.title.localeCompare(b.ex.title, 'fr'));

    // Effectif : présences + jonglerie
    const presentCount = new Map();
    sessions.forEach(s => s.presents.forEach(pid => presentCount.set(pid, (presentCount.get(pid) || 0) + 1)));
    const pids = rosterPids(cat);
    const players = pids.map(pid => {
      const p = state().data?.[cat]?.[pid] || {};
      const log = (Array.isArray(p.juggleLog) ? p.juggleLog : [])
        .filter(e => e?.date && inSeason(e.date) && bestJuggle(e) != null) // relevés vides ignorés
        .sort((a, b) => a.date.localeCompare(b.date));
      const first = log.length ? bestJuggle(log[0]) : null;
      const last = log.length ? bestJuggle(log[log.length - 1]) : null;
      const best = log.reduce((m, e) => Math.max(m, bestJuggle(e) ?? 0), 0) || null;
      return {
        pid, label: playerLabel(pid, cat), team: p.profil?.team || '',
        presences: presentCount.get(pid) || 0,
        juggleFirst: first, juggleLast: last, juggleBest: best, juggleCount: log.length,
      };
    }).sort((a, b) => a.label.localeCompare(b.label, 'fr'));

    // Principes : agrégation partagée avec le Plan de saison
    const agg = window.SeasonPlanModule?.aggregate?.(store, exById, cat, season) || { rows:{}, sessionsCount:0, sessionsWithPrinciple:0 };
    const plan = state().data?._seasonPlan?.[season]?.[cat] || {};
    const cycles = (Array.isArray(plan.cycles) ? plan.cycles : []).slice()
      .filter(c => !period?.start || (c.start <= end && c.end >= start))
      .sort((a, b) => (a.start || '').localeCompare(b.start || ''))
      .map(c => ({
        ...c,
        done: (c.principes || []).map(Number).map(n => ({
          n, label: plabel(n),
          k: (agg.rows[n]?.dates || []).filter(d => d >= c.start && d <= c.end).length,
        })),
      }));

    const withPresents = sessions.filter(s => s.presents.length);
    const avgPresents = withPresents.length
      ? Math.round(withPresents.reduce((sum, s) => sum + s.presents.length, 0) / withPresents.length)
      : null;

    const matrix = principleMatrix({
      store, exLookup: exById, cat, season, pids,
      labelOf: pid => playerLabel(pid, cat),
      priorityNums: principles().filter(p => p.priority?.[cat] === 'prioritaire').map(p => p.num),
    });

    return {
      cat, season, matrix,
      levels: plan.levels && typeof plan.levels === 'object' ? plan.levels : {},
      levelsLog: Array.isArray(plan.levelsLog) ? plan.levelsLog : [],
      period: period?.start ? { label: period.label || 'Cycle', start, end } : null,
      educator: window.EducatorModule?.getEducatorName?.() || '',
      transmission: plan.transmission || '',
      sessions, exercises, players, agg, cycles,
      stats: {
        sessions: sessions.length,
        avgPresents,
        principesCovered: principles().filter(p => agg.rows[p.num]?.count > 0).length,
        exercises: exercises.length,
        players: players.length,
      },
    };
  }

  /* ── HTML imprimable ────────────────────────────────── */

  function buildHtml(data, opts) {
    opts = Object.assign({ sections:{ principes:true, joueurs:true, journal:true, exos:true, effectif:true }, photos:true, logoUrl:'' }, opts || {});
    const { cat, season, stats } = data;
    const S = opts.sections;
    const ps = principles();
    const edited = new Date().toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' });
    const plabel = n => ps.find(p => p.num === n)?.label || '';
    const LV = { decouverte: '🌱 Découverte', 'en-cours': '🔄 En cours', acquis: '✅ Acquis' };
    const levelCell = n => {
      const lv = data.levels?.[n];
      if (!lv || !LV[lv.level]) return '<span class="pb-muted">—</span>';
      return `${LV[lv.level]}<div class="pb-note">depuis le ${h(shortDate(lv.date))}</div>`;
    };
    let secNo = 0;
    const num = () => ++secNo + '. ';
    const periodLbl = data.period ? `${h(data.period.label)} · ${h(shortDate(data.period.start))} → ${h(shortDate(data.period.end))}` : '';

    const cover = `
      <section class="pb-page pb-cover">
        ${opts.logoUrl ? `<img class="pb-logo" src="${h(opts.logoUrl)}" alt="">` : ''}
        <div class="pb-kicker">Carnet pédagogique</div>
        <h1>${h(catLabel(cat))} · Saison ${h(season)}</h1>
        ${periodLbl ? `<div class="pb-period">${periodLbl}</div>` : ''}
        <div class="pb-sub">${data.educator ? 'Éducateur : ' + h(data.educator) + ' · ' : ''}Édité le ${h(edited)}</div>
        <div class="pb-stats">
          <div><strong>${stats.sessions}</strong><span>Séances</span></div>
          <div><strong>${stats.avgPresents ?? '—'}</strong><span>Présents / séance</span></div>
          <div><strong>${stats.principesCovered}/9</strong><span>Principes abordés</span></div>
          <div><strong>${stats.exercises}</strong><span>Exercices utilisés</span></div>
          <div><strong>${stats.players}</strong><span>Joueurs</span></div>
        </div>
        <div class="pb-transmission">
          <h2>✉ Pour l'éducateur suivant</h2>
          ${data.transmission
            ? `<p>${h(data.transmission)}</p>`
            : '<p class="pb-muted">(pas de mot de transmission)</p>'}
        </div>
        <ol class="pb-toc">
          ${SECTIONS.filter(s => S[s.key]).map(s => `<li>${h(s.label)}</li>`).join('')}
        </ol>
      </section>`;

    let principesHtml = '';
    if (S.principes) {
      const months = MONTHS.filter(m => (m !== '08' && m !== '07') || Object.values(data.agg.rows).some(r => r.byMonth?.[m]));
      const heat = n => !n ? '' : n === 1 ? 'h1' : n === 2 ? 'h2' : 'h3';
      principesHtml = `
        <section class="pb-page">
          <h2 class="pb-h2">${num()}Principes de jeu FFF</h2>
          <p class="pb-muted">Nombre de séances où chaque principe a été travaillé (principes cochés dans la fiche pré-séance, principes des exercices importés, objectifs Mode Terrain). Priorité FFF ${h(catLabel(cat))} : 🟢 prioritaire · 🟡 secondaire · ⚪ non prioritaire. Niveau du groupe (Plan de saison) : 🌱 découverte → 🔄 en cours → ✅ acquis.</p>
          <table class="pb-table pb-heat">
            <thead><tr><th class="l">Principe</th><th></th><th>Niveau</th>${months.map(m => `<th>${MONTH_LBL[m]}</th>`).join('')}<th>Total</th></tr></thead>
            <tbody>
              ${['avec', 'sans'].map(ph => `
                <tr class="pb-phase"><td colspan="${months.length + 4}">${ph === 'avec' ? '⚽ On a le ballon' : "🛡 On n'a pas le ballon"}</td></tr>
                ${ps.filter(p => p.phase === ph).map(p => {
                  const r = data.agg.rows[p.num] || { count:0, byMonth:{} };
                  return `<tr>
                    <td class="l"><b>#${p.num}</b> ${h(p.label)}</td>
                    <td>${PRI[p.priority?.[cat]] || ''}</td>
                    <td class="nowrap">${levelCell(p.num)}</td>
                    ${months.map(m => `<td class="${heat(r.byMonth[m])}">${r.byMonth[m] || ''}</td>`).join('')}
                    <td><b>${r.count}</b></td>
                  </tr>`;
                }).join('')}`).join('')}
            </tbody>
          </table>
          <p class="pb-muted">${data.agg.sessionsCount - data.agg.sessionsWithPrinciple} séance(s) sur ${data.agg.sessionsCount} sans principe renseigné.</p>

          <h3 class="pb-h3">Cycles prévus / réalisés</h3>
          ${data.cycles.length ? `
            <table class="pb-table">
              <thead><tr><th class="l">Cycle</th><th class="l">Période</th><th class="l">Principes ciblés (séances réalisées)</th></tr></thead>
              <tbody>
                ${data.cycles.map(c => `<tr>
                  <td class="l"><b>${h(c.label)}</b>${c.note ? `<div class="pb-note">${h(c.note)}</div>` : ''}</td>
                  <td class="l nowrap">${h(shortDate(c.start))} → ${h(shortDate(c.end))}</td>
                  <td class="l">${c.done.length ? c.done.map(x => `<span class="pb-chip ${x.k ? 'ok' : 'ko'}">#${x.n} ${h(x.label)} · ${x.k}×</span>`).join(' ') : '—'}</td>
                </tr>`).join('')}
              </tbody>
            </table>` : '<p class="pb-muted">Aucun cycle défini dans le Plan de saison.</p>'}
        </section>`;
    }

    let joueursHtml = '';
    const M = data.matrix;
    if (S.joueurs && M) {
      const cell = c => {
        if (!c) return '<td class="pm-none">·</td>';
        const r = c.seen / c.team;
        const cls = r >= 0.75 ? 'pm-ok' : r >= 0.5 ? 'pm-mid' : 'pm-low';
        return `<td class="${cls}">${c.seen}/${c.team}</td>`;
      };
      const shown = M.players.filter(p => p.attended > 0);
      const never = M.players.filter(p => !p.attended);
      const lates = shown.filter(p => p.late.length);
      joueursHtml = `
        <section class="pb-page">
          <h2 class="pb-h2">${num()}Principes par joueur</h2>
          ${M.worked.length ? `
          <p class="pb-muted">Pour chaque principe : séances où le joueur était présent / séances où l'équipe l'a travaillé (${M.sessions} séance(s) avec principes et appel). Vert ≥ 75 %, orange ≥ 50 %, rouge en dessous.</p>
          ${lates.length ? `<div class="pm-late"><b>⚠ À rattraper (principes prioritaires vus moins d'une fois sur deux)</b>
            <ul>${lates.map(p => `<li>${h(p.label)} : ${p.late.map(n => `<span class="pb-num" title="${h(plabel(n))}">#${n}</span> (${p.cells[n].seen}/${p.cells[n].team})`).join(', ')}</li>`).join('')}</ul></div>` : ''}
          <table class="pb-table pm-table">
            <thead><tr><th class="l">Joueur</th><th>Prés.</th>${M.worked.map(n => `<th title="${h(plabel(n))}">#${n}</th>`).join('')}</tr></thead>
            <tbody>
              ${shown.map(p => `<tr>
                <td class="l nowrap">${h(p.label)}</td>
                <td>${p.sessions ? p.attended + '/' + p.sessions : '—'}</td>
                ${M.worked.map(n => cell(p.cells[n])).join('')}
              </tr>`).join('')}
            </tbody>
          </table>
          ${never.length ? `<p class="pb-muted">Jamais présents sur la période (${never.length}) : ${never.map(p => h(p.label)).join(', ')}.</p>` : ''}
          <p class="pb-muted">${M.worked.map(n => `<b>#${n}</b> ${h(plabel(n))}`).join(' · ')}</p>`
          : '<p class="pb-muted">Aucune séance avec des principes renseignés et un appel des présents sur la période.</p>'}
        </section>`;
    }

    let journalHtml = '';
    if (S.journal) {
      journalHtml = `
        <section class="pb-page">
          <h2 class="pb-h2">${num()}Journal des séances (${data.sessions.length})</h2>
          ${data.sessions.length ? `
          <table class="pb-table pb-journal">
            <thead><tr><th class="l">Date</th><th>Prés.</th><th class="l">Principes</th><th class="l">Exercices</th><th class="l">Objectif · Bilan</th></tr></thead>
            <tbody>
              ${data.sessions.map(s => {
                const b = s.bilan;
                const bilan = b ? [
                  b.bienMarche ? '✅ ' + h(clip(b.bienMarche, 140)) : '',
                  b.moinsMarche ? '⚠ ' + h(clip(b.moinsMarche, 140)) : '',
                ].filter(Boolean).join('<br>') : '';
                return `<tr>
                  <td class="l nowrap">${h(shortDate(s.date))}</td>
                  <td>${s.presents.length || '—'}</td>
                  <td class="l">${s.principes.map(n => `<span class="pb-num" title="${h(plabel(n))}">#${n}</span>`).join(' ') || '<span class="pb-muted">—</span>'}</td>
                  <td class="l">${s.exos.map(ex => h(ex.title)).join('<br>') || '<span class="pb-muted">—</span>'}</td>
                  <td class="l">${s.objectif ? '🎯 ' + h(clip(s.objectif, 160)) : ''}${s.objectif && bilan ? '<br>' : ''}${bilan}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>` : '<p class="pb-muted">Aucune séance enregistrée sur la saison.</p>'}
        </section>`;
    }

    let exosHtml = '';
    if (S.exos) {
      exosHtml = `
        <section class="pb-page">
          <h2 class="pb-h2">${num()}Exercices utilisés (${data.exercises.length})</h2>
          ${data.exercises.length ? `<div class="pb-exos">
            ${data.exercises.map(({ ex, count }) => {
              const img = opts.photos ? safeImg(ex.photo) : '';
              return `<article class="pb-exo">
                <div class="pb-exo-head"><b>${h(ex.title)}</b><span>${h(ex.duree || '—')}' · ${count}×</span></div>
                ${ex.theme ? `<div class="pb-exo-theme">🎯 ${h(ex.theme)}</div>` : ''}
                ${(ex.principes || []).map(validNum).filter(Boolean).length
                  ? `<div class="pb-exo-pr">${(ex.principes || []).map(validNum).filter(Boolean).map(n => `<span class="pb-num">#${n}</span> ${h(plabel(n))}`).join(' · ')}</div>` : ''}
                ${img ? `<img class="pb-exo-img" src="${img}" alt="">` : ''}
                ${ex.consigne ? `<div class="pb-exo-txt"><i>Consigne</i> ${h(ex.consigne)}</div>` : ''}
                ${ex.variantes ? `<div class="pb-exo-txt"><i>Variantes</i> ${h(ex.variantes)}</div>` : ''}
                ${ex.materiel ? `<div class="pb-exo-txt"><i>Matériel</i> ${h(ex.materiel)}</div>` : ''}
              </article>`;
            }).join('')}
          </div>` : '<p class="pb-muted">Aucun exercice de la bibliothèque importé dans une fiche cette saison.</p>'}
        </section>`;
    }

    let effectifHtml = '';
    if (S.effectif) {
      const total = data.sessions.filter(s => s.presents.length).length;
      effectifHtml = `
        <section class="pb-page">
          <h2 class="pb-h2">${num()}Effectif (${data.players.length})</h2>
          <table class="pb-table">
            <thead><tr><th class="l">Joueur</th><th class="l">Équipe</th><th>Présences</th><th>Jonglerie début → fin</th><th>Record</th></tr></thead>
            <tbody>
              ${data.players.map(p => {
                const pct = total ? Math.round(p.presences / total * 100) : null;
                const jg = p.juggleCount
                  ? (p.juggleCount > 1 ? `${p.juggleFirst ?? '—'} → ${p.juggleLast ?? '—'}` : `${p.juggleFirst ?? '—'}`)
                  : '—';
                return `<tr>
                  <td class="l">${h(p.label)}</td>
                  <td class="l">${h(p.team)}</td>
                  <td>${p.presences}${pct != null ? ` <span class="pb-muted">(${pct}%)</span>` : ''}</td>
                  <td>${jg}</td>
                  <td>${p.juggleBest ?? '—'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
          <p class="pb-muted">Présences sur ${total} séance(s) avec appel. Jonglerie : meilleure valeur (G / D / 2 pieds) au premier et au dernier relevé de la saison.</p>
        </section>`;
    }

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Carnet pédagogique ${h(catLabel(cat))} ${h(season)}${data.period ? ' · ' + h(data.period.label) : ''}</title>
<style>${buildCss()}</style></head><body>
${cover}${principesHtml}${joueursHtml}${journalHtml}${exosHtml}${effectifHtml}
<script>window.addEventListener('load', () => setTimeout(() => window.print(), 500));<\/script>
</body></html>`;
  }

  function buildCss() {
    return `
      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0;
        -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      @page { size: A4 portrait; margin: 12mm; }
      html, body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; font-size: 10.5pt; }
      .pb-page { page-break-after: always; break-after: page; }
      .pb-page:last-of-type { page-break-after: auto; break-after: auto; }
      @media screen { body { max-width: 210mm; margin: 0 auto; padding: 12mm; background: #f1f5f9; }
        .pb-page { background: #fff; padding: 12mm; margin-bottom: 8mm; box-shadow: 0 1px 4px rgba(0,0,0,.1); } }
      .pb-cover { text-align: center; padding-top: 20mm !important; }
      .pb-logo { width: 32mm; height: 32mm; object-fit: contain; margin-bottom: 6mm; }
      .pb-kicker { color: #009640; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; font-size: 11pt; }
      .pb-cover h1 { font-size: 26pt; margin: 3mm 0; }
      .pb-sub { color: #64748b; }
      .pb-stats { display: flex; justify-content: center; gap: 4mm; margin: 12mm 0; flex-wrap: wrap; }
      .pb-stats div { border: 1px solid #e2e8f0; border-radius: 3mm; padding: 4mm 5mm; min-width: 28mm; }
      .pb-stats strong { display: block; font-size: 18pt; color: #009640; }
      .pb-stats span { font-size: 8.5pt; color: #64748b; }
      .pb-transmission { text-align: left; border-left: 3px solid #009640; background: #f0fdf4; padding: 5mm 6mm; margin: 0 6mm 10mm; border-radius: 2mm; }
      .pb-transmission h2 { font-size: 12pt; margin-bottom: 2mm; }
      .pb-transmission p { white-space: pre-wrap; line-height: 1.5; }
      .pb-toc { text-align: left; margin: 0 auto; width: 80mm; color: #334155; line-height: 1.8; }
      .pb-h2 { font-size: 15pt; color: #009640; border-bottom: 2px solid #009640; padding-bottom: 2mm; margin-bottom: 4mm; }
      .pb-h3 { font-size: 12pt; margin: 6mm 0 3mm; }
      .pb-muted { color: #64748b; font-size: 9pt; margin: 2mm 0; }
      .pb-table { width: 100%; border-collapse: collapse; font-size: 9pt; }
      .pb-table th { background: #f1f5f9; padding: 1.5mm; font-weight: 600; color: #334155; }
      .pb-table td { border-top: 1px solid #e2e8f0; padding: 1.5mm; text-align: center; vertical-align: top; }
      .pb-table tr { page-break-inside: avoid; break-inside: avoid; }
      .pb-table thead { display: table-header-group; }
      .pb-table .l { text-align: left; }
      .nowrap { white-space: nowrap; }
      .pb-phase td { background: #f8fafc; font-weight: 700; text-align: left; }
      .pb-heat td.h1 { background: #dcfce7; } .pb-heat td.h2 { background: #86efac; } .pb-heat td.h3 { background: #22c55e; color: #fff; font-weight: 700; }
      .pb-chip { display: inline-block; font-size: 8pt; padding: .5mm 2mm; border-radius: 2mm; margin: .5mm 0; }
      .pb-chip.ok { background: #dcfce7; color: #166534; } .pb-chip.ko { background: #fee2e2; color: #b91c1c; }
      .pb-note { color: #64748b; font-size: 8.5pt; white-space: pre-wrap; }
      .pb-num { display: inline-block; font-weight: 700; color: #185fa5; }
      .pb-journal td { font-size: 8.5pt; }
      .pb-period { display: inline-block; margin: 2mm 0 1mm; padding: 1mm 4mm; border-radius: 3mm; background: #e0f2fe; color: #075985; font-weight: 700; }
      .pm-table td, .pm-table th { font-size: 8pt; padding: 1mm 1.2mm; }
      .pm-table td.pm-ok { background: #dcfce7; color: #166534; }
      .pm-table td.pm-mid { background: #fef3c7; color: #92400e; }
      .pm-table td.pm-low { background: #fee2e2; color: #b91c1c; font-weight: 700; }
      .pm-table td.pm-none { color: #cbd5e1; }
      .pm-late { border-left: 3px solid #f59e0b; background: #fffbeb; padding: 2mm 4mm; margin: 2mm 0 4mm; font-size: 9pt; }
      .pm-late ul { margin: 1mm 0 0 5mm; }
      .pb-exos { columns: 2; column-gap: 5mm; }
      .pb-exo { break-inside: avoid; page-break-inside: avoid; border: 1px solid #e2e8f0; border-radius: 2mm; padding: 3mm; margin-bottom: 4mm; display: inline-block; width: 100%; }
      .pb-exo-head { display: flex; justify-content: space-between; gap: 2mm; margin-bottom: 1mm; }
      .pb-exo-head span { color: #64748b; font-size: 8.5pt; white-space: nowrap; }
      .pb-exo-theme, .pb-exo-pr { font-size: 8.5pt; color: #475569; margin-bottom: 1mm; }
      .pb-exo-img { display: block; max-width: 100%; max-height: 55mm; margin: 2mm auto; border-radius: 1mm; }
      .pb-exo-txt { font-size: 8.5pt; line-height: 1.4; margin-top: 1mm; white-space: pre-wrap; }
      .pb-exo-txt i { color: #009640; font-style: normal; font-weight: 700; margin-right: 1mm; }
    `;
  }

  /* ── Modal d'options ────────────────────────────────── */

  function planNode(cat, season, create) {
    const s = state();
    if (!s.data) return null;
    if (!create) return s.data._seasonPlan?.[season]?.[cat] || null;
    if (!s.data._seasonPlan || typeof s.data._seasonPlan !== 'object') s.data._seasonPlan = {};
    if (!s.data._seasonPlan[season]) s.data._seasonPlan[season] = {};
    if (!s.data._seasonPlan[season][cat]) s.data._seasonPlan[season][cat] = { cycles: [] };
    return s.data._seasonPlan[season][cat];
  }

  function open(cat) {
    modal = {
      cat: cat || state().cat || 'u13',
      sections: { principes:true, joueurs:true, journal:true, exos:true, effectif:true },
      photos: true,
      period: 'season',
    };
    render();
  }
  function close() { modal = null; render(); }

  function render() {
    let el = document.querySelector('#pedago-book-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pedago-book-root';
      document.body.appendChild(el);
    }
    el.innerHTML = modal ? renderModal() : '';
  }

  function currentPeriod(season) {
    const list = periodsFor(modal.cat, season);
    return list.find(p => p.key === modal.period) || list[0];
  }

  function renderModal() {
    const season = state().season || '';
    const periods = periodsFor(modal.cat, season);
    const period = currentPeriod(season);
    const data = collect(modal.cat, season, period);
    const transmission = planNode(modal.cat, season, false)?.transmission || '';
    const CATS = window.CATS || ['u13'];
    return `
      <div class="modal-overlay" data-book-action="close-backdrop">
        <div class="modal-box pb-modal-box">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Fin de saison · ${h(season)}</div>
              <h3>📘 Carnet pédagogique — ${h(catLabel(modal.cat))}</h3>
            </div>
            <button class="modal-close" type="button" data-book-action="close">×</button>
          </div>
          <div class="sp-body">
            <div class="ex-cat-filter">
              ${CATS.map(c => `<button class="ex-cat-chip ${modal.cat === c ? 'on' : ''}" type="button"
                  data-book-action="set-cat" data-cat="${h(c)}">${h(window.CAT_LABELS?.[c] || c.toUpperCase())}</button>`).join('')}
            </div>
            ${periods.length > 1 ? `
              <div class="ex-form-row ex-form-row-full" style="margin-bottom:10px">
                <label>Période</label>
                <div class="ex-cat-filter">
                  ${periods.map(p => `<button class="ex-cat-chip ${period.key === p.key ? 'on' : ''}" type="button"
                      data-book-action="set-period" data-key="${h(p.key)}"
                      title="${p.start ? h(shortDate(p.start) + ' → ' + shortDate(p.end)) : 'Toute la saison'}">${h(p.label)}</button>`).join('')}
                </div>
              </div>` : ''}
            <p class="pb-modal-sum">
              ${data.stats.sessions} séances · ${data.stats.principesCovered}/9 principes · ${data.stats.exercises} exercices · ${data.stats.players} joueurs
            </p>
            <div class="ex-form-row ex-form-row-full" style="margin-bottom:12px">
              <label>Sections</label>
              <div class="pb-checks">
                ${SECTIONS.map(s => `<label class="pb-check">
                  <input type="checkbox" data-book-action="toggle-section" data-key="${s.key}" ${modal.sections[s.key] ? 'checked' : ''}> ${h(s.label)}
                </label>`).join('')}
                <label class="pb-check">
                  <input type="checkbox" data-book-action="toggle-photos" ${modal.photos ? 'checked' : ''}> Inclure les schémas des exos
                </label>
              </div>
            </div>
            <div class="ex-form-row ex-form-row-full">
              <label>✉ Mot pour l'éducateur suivant <small>(enregistré automatiquement)</small></label>
              <textarea class="ex-textarea" rows="6" data-book-action="set-transmission"
                placeholder="Ce qui a marché, les points à reprendre, les joueurs à suivre, les habitudes du groupe…">${h(transmission)}</textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-ghost" type="button" data-book-action="close">Fermer</button>
            <button class="btn btn-primary" type="button" data-book-action="generate">📘 Générer le carnet PDF</button>
          </div>
        </div>
      </div>`;
  }

  function generate() {
    const season = state().season || '';
    const data = collect(modal.cat, season, currentPeriod(season));
    const html = buildHtml(data, {
      sections: modal.sections,
      photos: modal.photos,
      logoUrl: new URL('assets/logo-louverne-sports.png', location.href).href,
    });
    const win = window.open('', '_blank');
    if (!win) { toast('Popup bloquée — autorise les pop-ups pour ce site'); return; }
    win.document.write(html);
    win.document.close();
  }

  function handleAction(el, event) {
    if (!el?.dataset || !modal) return false;
    const a = el.dataset.bookAction;
    if (!a) return false;
    if (a === 'close') { close(); return true; }
    if (a === 'close-backdrop') {
      if (event && event.target === el) { close(); return true; }
      return false;
    }
    if (a === 'set-cat') { modal.cat = el.dataset.cat; modal.period = 'season'; render(); return true; }
    if (a === 'set-period') { modal.period = el.dataset.key || 'season'; render(); return true; }
    if (a === 'toggle-section') { modal.sections[el.dataset.key] = !!el.checked; return true; }
    if (a === 'toggle-photos') { modal.photos = !!el.checked; return true; }
    if (a === 'set-transmission') {
      const node = planNode(modal.cat, state().season || '', true);
      if (node) { node.transmission = el.value; utils().schedulePersist?.('Mot de transmission enregistré'); }
      return true;
    }
    if (a === 'generate') {
      if (!Object.values(modal.sections).some(Boolean)) { toast('⚠ Coche au moins une section'); return true; }
      generate();
      return true;
    }
    return false;
  }

  window.PedagoBook = { open, close, handleAction, collect, buildHtml, principleMatrix, storeInPeriod };

  // Clics : boutons seulement (les champs passent par input/change → pas de preventDefault parasite)
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-book-action]');
    if (!t || !modal) return;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'LABEL') return;
    if (handleAction(t, e)) e.preventDefault();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (modal && (t?.dataset?.bookAction === 'toggle-section' || t?.dataset?.bookAction === 'toggle-photos')) handleAction(t, e);
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (modal && t?.dataset?.bookAction === 'set-transmission') handleAction(t, e);
  });
})();
