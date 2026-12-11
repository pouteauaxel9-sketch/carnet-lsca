/**
 * season-plan.js — Plan de saison pédagogique (v8.50.0, Chemin 1 / B)
 *
 * Répond à : « où en est-on des 9 principes FFF cette saison ? »
 *
 *  - RÉALISÉ (calculé, zéro saisie) : lu dans les fiches pré-séance
 *    (cfb6_live_sessions_v1[cat][date]) → principes cochés + principes des exos
 *    importés de la bibliothèque + objectifs Mode Terrain liés à un principe.
 *  - PRÉVU : des cycles (ex: « Cycle 1 · sept-oct ») avec dates + principes ciblés.
 *    Stocké dans state.data._seasonPlan[saison][cat] = { cycles:[{ id, label, start, end, principes, note }] }
 *  - Alimente la Fiche pré-séance : getPrinciplesForDate() renvoie les 9 principes,
 *    ceux du cycle en cours en tête (📌).
 *
 *  - v8.58.0 : suggestExercises / suggestForSession — exos de la bibliothèque qui
 *    couvrent les principes cochés, ceux du cycle et les prioritaires peu travaillés.
 *
 * Expose : window.SeasonPlanModule.{ open, close, handleAction, getPrinciplesForDate,
 *                                    aggregate, seasonBounds, seasonOfDate,
 *                                    suggestExercises, suggestForSession }
 */
(function () {
  'use strict';

  const SESSIONS_KEY = 'cfb6_live_sessions_v1';
  // v8.68.0 : niveau d'acquisition d'un principe par la catégorie
  const LEVELS = [
    { key: 'decouverte', label: 'Découverte', icon: '🌱' },
    { key: 'en-cours',   label: 'En cours',   icon: '🔄' },
    { key: 'acquis',     label: 'Acquis',     icon: '✅' },
  ];
  const FEW_SESSIONS = 3; // en dessous, un principe prioritaire est « peu travaillé »
  const MONTHS = ['08','09','10','11','12','01','02','03','04','05','06','07'];
  const MONTH_LBL = { '08':'Aoû','09':'Sep','10':'Oct','11':'Nov','12':'Déc','01':'Jan','02':'Fév','03':'Mar','04':'Avr','05':'Mai','06':'Juin','07':'Juil' };
  const PRI = {
    'prioritaire':     { icon:'🟢', label:'Prioritaire' },
    'secondaire':      { icon:'🟡', label:'Secondaire' },
    'non-prioritaire': { icon:'⚪', label:'Non prioritaire' },
  };
  const PHASES = [
    { key:'avec', label:'⚽ On a le ballon' },
    { key:'sans', label:"🛡 On n'a pas le ballon" },
  ];

  let modal = null; // { cat, mode:'view'|'cycle-form', draft, editId }

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function toast(m) { utils().showToast && utils().showToast(m); }
  function principles() { return window.FFF_PRINCIPLES || []; }
  function validNum(n) { n = Number(n); return Number.isInteger(n) && n >= 1 && n <= 9 ? n : null; }
  function todayIso() { return new Date().toISOString().slice(0, 10); }
  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day:'2-digit', month:'short' });
  }

  /* ── Saison ─────────────────────────────────────────── */

  // '2026-2027' → { start:'2026-08-01', end:'2027-07-31' }
  function seasonBounds(season) {
    const y = String(season || '').match(/(\d{4})/g) || [];
    if (y.length < 2) return { start:null, end:null };
    return { start: y[0] + '-08-01', end: y[1] + '-07-31' };
  }

  // '2026-11-12' → '2026-2027' ; '2027-03-01' → '2026-2027'
  function seasonOfDate(iso) {
    const y = Number(String(iso).slice(0, 4));
    const m = Number(String(iso).slice(5, 7));
    if (!y || !m) return '';
    return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
  }

  /* ── Agrégation (pure, testée dans tests/runner.html) ── */

  // Principes d'une séance : cochés dans la fiche + principes des exos importés
  // + objectifs Mode Terrain. Partagé par aggregate et playerPrinciples.
  function sessionPrinciples(s, exLookup) {
    const prep = s.preparation;
    const nums = new Set();
    (prep?.selectedPrincipleNums || []).forEach(n => { n = validNum(n); if (n) nums.add(n); });
    (prep?.exercises || []).forEach(id => {
      const ex = exLookup ? exLookup(id) : null;
      (ex?.principes || []).forEach(n => { n = validNum(n); if (n) nums.add(n); });
    });
    (s.objectives || []).forEach(o => { const n = validNum(o.principleNum); if (n) nums.add(n); });
    return nums;
  }

  // v8.62.0 : saisie rapide des principes (Bilans → séance).
  // selected = cochés à la main ; locked = apportés par les exos / objectifs (non décochables ici).
  function principleState(s, exLookupFn) {
    const prep = (s && s.preparation) || {};
    const selected = new Set();
    (prep.selectedPrincipleNums || []).forEach(n => { n = validNum(n); if (n) selected.add(n); });
    const locked = sessionPrinciples({ preparation: { exercises: prep.exercises || [] }, objectives: (s && s.objectives) || [] }, exLookupFn);
    return { selected, locked };
  }

  // Coche / décoche un principe dans preparation.selectedPrincipleNums (crée la prépa si absente).
  // Retourne true si le principe est coché après l'appel, null si numéro invalide.
  function toggleSessionPrinciple(s, n) {
    n = validNum(n);
    if (!n || !s || typeof s !== 'object') return null;
    if (!s.preparation || typeof s.preparation !== 'object') s.preparation = {};
    const cur = (Array.isArray(s.preparation.selectedPrincipleNums) ? s.preparation.selectedPrincipleNums : [])
      .map(validNum).filter(Boolean);
    const on = !cur.includes(n);
    const next = on ? cur.concat(n) : cur.filter(x => x !== n);
    s.preparation.selectedPrincipleNums = [...new Set(next)].sort((a, b) => a - b);
    return on;
  }

  // Présents d'une séance : pointage Mode Terrain s'il existe, sinon celui de la
  // fiche, + joueurs placés dans les groupes (même règle que l'Analyse des groupes).
  function sessionPresents(s) {
    const prep = s.preparation || {};
    const set = new Set((Array.isArray(s.presentPids) && s.presentPids.length ? s.presentPids : prep.presentPids) || []);
    (Array.isArray(prep.groupes) ? prep.groupes : []).forEach(g =>
      (g?.teams || []).forEach(t => (Array.isArray(t) ? t : []).forEach(pid => { if (pid) set.add(pid); })));
    return set;
  }

  // sessionsStore : contenu de cfb6_live_sessions_v1
  // exLookup      : id → exo (ou null)
  function aggregate(sessionsStore, exLookup, cat, season) {
    const { start, end } = seasonBounds(season);
    const byDate = (sessionsStore && sessionsStore[cat]) || {};
    const rows = {};
    principles().forEach(p => { rows[p.num] = { num:p.num, count:0, byMonth:{}, lastDate:null, dates:[] }; });
    // Si FFF_PRINCIPLES absent (tests isolés), on crée les lignes à la volée
    const rowFor = n => rows[n] || (rows[n] = { num:n, count:0, byMonth:{}, lastDate:null, dates:[] });

    let sessionsCount = 0, sessionsWithPrinciple = 0;
    Object.keys(byDate).sort().forEach(date => {
      if (start && (date < start || date > end)) return;
      const s = byDate[date] || {};
      const prep = s.preparation;
      if (!prep && !(s.objectives || []).length) return;
      sessionsCount++;

      const nums = sessionPrinciples(s, exLookup);

      if (nums.size) sessionsWithPrinciple++;
      const month = date.slice(5, 7);
      nums.forEach(n => {
        const r = rowFor(n);
        r.count++;
        r.byMonth[month] = (r.byMonth[month] || 0) + 1;
        r.dates.push(date);
        r.lastDate = date;
      });
    });
    return { sessionsCount, sessionsWithPrinciple, rows };
  }

  // v8.60.0 — Pure (testée) : pour un joueur, principe par principe, combien de
  // séances de l'équipe l'ont travaillé, combien il en a vu (présent), et les
  // dates manquées. Seules les séances avec au moins 1 principe comptent.
  // Une séance sans aucun pointage (ni présents ni groupes) est ignorée :
  // on ne peut pas savoir si le joueur était là.
  function playerPrinciples(sessionsStore, exLookup, cat, season, pid) {
    const { start, end } = seasonBounds(season);
    const byDate = (sessionsStore && sessionsStore[cat]) || {};
    const rows = {};
    principles().forEach(p => { rows[p.num] = { num: p.num, team: 0, seen: 0, missed: [] }; });
    const rowFor = n => rows[n] || (rows[n] = { num: n, team: 0, seen: 0, missed: [] });
    let sessions = 0, attended = 0;
    Object.keys(byDate).sort().forEach(date => {
      if (start && (date < start || date > end)) return;
      const s = byDate[date] || {};
      const nums = sessionPrinciples(s, exLookup);
      if (!nums.size) return;
      const presents = sessionPresents(s);
      if (!presents.size) return;
      sessions++;
      const here = presents.has(pid);
      if (here) attended++;
      nums.forEach(n => {
        const r = rowFor(n);
        r.team++;
        if (here) r.seen++; else r.missed.push(date);
      });
    });
    return { sessions, attended, rows };
  }

  // Widget « Principes » de la fiche joueur (onglet Suivi joueur)
  function renderPlayerPrinciplesWidget(pid, cat) {
    const season = state().season || '';
    const d = playerPrinciples(loadSessions(), exLookup, cat, season, pid);
    if (!d.sessions) {
      return '<p class="collapsible-empty">Aucune séance avec des principes et un pointage des présents cette saison.</p>';
    }
    const list = principles().map(p => ({ p, r: d.rows[p.num] }));
    const worked = list.filter(x => x.r.team > 0);
    const neverTeam = list.filter(x => !x.r.team && x.p.priority?.[cat] === 'prioritaire');
    const late = worked.filter(x => x.r.missed.length >= 2 && x.r.seen / x.r.team < 0.5);
    return `
      <div class="pp-widget">
        <p class="pp-intro">Présent à <strong>${d.attended}</strong> des <strong>${d.sessions}</strong> séances où des principes ont été travaillés.</p>
        ${late.length ? `<p class="pp-alert">⚠ À rattraper : ${late.map(x => '<strong>#' + x.p.num + '</strong> ' + h(x.p.label) + ' (vu ' + x.r.seen + '/' + x.r.team + ')').join(' · ')}</p>` : ''}
        <ul class="pp-list">
          ${worked.sort((a, b) => (a.r.seen / a.r.team) - (b.r.seen / b.r.team) || a.p.num - b.p.num).map(({ p, r }) => {
            const ratio = Math.round(r.seen / r.team * 100);
            const cls = ratio >= 75 ? 'ok' : ratio >= 50 ? 'mid' : 'low';
            return `<li class="pp-row">
              <div class="pp-row-head">
                <span class="pp-num">#${p.num}</span>
                <span class="pp-label">${h(p.label)}</span>
                <span class="pp-count ${cls}">${r.seen}/${r.team}</span>
              </div>
              <div class="pp-bar"><span class="${cls}" style="width:${ratio}%"></span></div>
              ${r.missed.length ? `<div class="pp-missed">Manqué : ${r.missed.slice(-4).map(fmtDate).join(', ')}${r.missed.length > 4 ? ' (+' + (r.missed.length - 4) + ')' : ''}</div>` : ''}
            </li>`;
          }).join('')}
        </ul>
        ${neverTeam.length ? `<p class="pp-muted">Pas encore travaillé avec l'équipe (prioritaire) : ${neverTeam.map(x => '#' + x.p.num).join(', ')}</p>` : ''}
      </div>`;
  }

  function countBetween(row, start, end) {
    return (row?.dates || []).filter(d => d >= start && d <= end).length;
  }

  /* ── v8.68.0 : niveaux d'acquisition (purs, testés) ─────────── */

  function levelInfo(key) { return LEVELS.find(l => l.key === key) || null; }

  // node = plan de la catégorie/saison ({ cycles, levels, levelsLog }).
  // Niveau suivant dans le cycle : aucun → Découverte → En cours → Acquis → aucun.
  function nextLevel(cur) {
    const i = LEVELS.findIndex(l => l.key === cur);
    return i < 0 ? LEVELS[0].key : i === LEVELS.length - 1 ? '' : LEVELS[i + 1].key;
  }

  // Fixe le niveau d'un principe à une date ('' = effacer). Garde l'historique
  // (levelsLog) : un seul changement par principe et par jour (le dernier gagne).
  function setLevel(node, num, level, date) {
    num = validNum(num);
    if (!node || !num) return null;
    if (level && !levelInfo(level)) return null;
    if (!node.levels || typeof node.levels !== 'object') node.levels = {};
    if (!Array.isArray(node.levelsLog)) node.levelsLog = [];
    if (level) node.levels[num] = { level, date };
    else delete node.levels[num];
    node.levelsLog = node.levelsLog.filter(e => !(e.num === num && e.date === date));
    node.levelsLog.push({ num, level: level || '', date });
    node.levelsLog.sort((a, b) => a.date.localeCompare(b.date) || a.num - b.num);
    return level || '';
  }

  function levelOf(node, num) {
    const l = node?.levels?.[validNum(num)];
    return l && levelInfo(l.level) ? l : null;
  }

  // Étapes successives d'un principe : [{ level, date }] (effacements exclus, doublons fusionnés)
  function levelTimeline(node, num) {
    num = validNum(num);
    const out = [];
    (node?.levelsLog || []).filter(e => e.num === num).forEach(e => {
      if (!e.level) { out.length = 0; return; }
      if (out.length && out[out.length - 1].level === e.level) return;
      out.push({ level: e.level, date: e.date });
    });
    return out;
  }

  /* ── Store plan ─────────────────────────────────────── */

  function planFor(cat, season) {
    const s = state();
    if (!s.data) return { cycles: [] };
    if (!s.data._seasonPlan || typeof s.data._seasonPlan !== 'object') s.data._seasonPlan = {};
    const root = s.data._seasonPlan;
    if (!root[season]) root[season] = {};
    if (!root[season][cat]) root[season][cat] = { cycles: [] };
    if (!Array.isArray(root[season][cat].cycles)) root[season][cat].cycles = [];
    return root[season][cat];
  }

  function readPlan(cat, season) {
    const p = state().data?._seasonPlan?.[season]?.[cat];
    return p && Array.isArray(p.cycles) ? p : { cycles: [] };
  }

  function sortedCycles(cat, season) {
    return readPlan(cat, season).cycles.slice().sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  }

  function cycleAt(cat, date) {
    return sortedCycles(cat, seasonOfDate(date)).find(c => c.start && c.end && date >= c.start && date <= c.end) || null;
  }

  function persist(msg) { utils().schedulePersist?.(msg || 'Plan de saison enregistré'); }

  function loadSessions() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return {}; }
  }

  function exLookup(id) { return window.ExercisesLibrary?.getById?.(id) || null; }

  /* ── API Fiche pré-séance ───────────────────────────── */

  // Les 9 principes au format attendu par pre-seance.js ({ principleNum, criterion, objective }),
  // ceux du cycle en cours en tête et marqués planned:true.
  function getPrinciplesForDate(cat, date) {
    const cycle = cycleAt(cat, date || todayIso());
    const planned = new Set((cycle?.principes || []).map(Number));
    const items = principles().map(p => ({
      principleNum: p.num,
      criterion: p.label,
      objective: '',
      planned: planned.has(p.num),
    }));
    items.sort((a, b) => (b.planned - a.planned) || (a.principleNum - b.principleNum));
    return items;
  }

  /* ── Suggestions d'exos (v8.58.0) ───────────────────── */

  const SUGGEST_WEIGHTS = { selected: 3, planned: 2, gap: 2 };
  const RECENT_DAYS = 14;
  const RECENT_PENALTY = 2;

  // Pure (testée). ctx = { exercises, cat, selected:[n], planned:[n], gaps:[n],
  //                        recentIds:[id], excludeIds:[id], limit }
  // Score par principe couvert : coché aujourd'hui +3 ; sinon du cycle +2 ;
  // prioritaire peu travaillé +2 (cumulable avec cycle). Exo utilisé ces
  // RECENT_DAYS derniers jours : −2 (on varie). Score ≤ 0 → pas suggéré.
  function suggestExercises(ctx) {
    const sel = new Set((ctx.selected || []).map(Number));
    const plan = new Set((ctx.planned || []).map(Number));
    const gaps = new Set((ctx.gaps || []).map(Number));
    const recent = new Set(ctx.recentIds || []);
    const exclude = new Set(ctx.excludeIds || []);
    const out = [];
    (ctx.exercises || []).forEach(ex => {
      if (!ex || exclude.has(ex.id)) return;
      if (ctx.cat && !(Array.isArray(ex.cat) && ex.cat.includes(ctx.cat))) return;
      const nums = [...new Set((ex.principes || []).map(validNum).filter(Boolean))];
      const reasons = [];
      let score = 0;
      nums.forEach(n => {
        if (sel.has(n)) { score += SUGGEST_WEIGHTS.selected; reasons.push({ type: 'selected', num: n }); }
        else if (plan.has(n)) { score += SUGGEST_WEIGHTS.planned; reasons.push({ type: 'planned', num: n }); }
        if (gaps.has(n)) { score += SUGGEST_WEIGHTS.gap; reasons.push({ type: 'gap', num: n }); }
      });
      if (!reasons.length) return;
      const isRecent = recent.has(ex.id);
      if (isRecent) score -= RECENT_PENALTY;
      if (score <= 0) return;
      out.push({ ex, score, reasons, recent: isRecent });
    });
    out.sort((a, b) => b.score - a.score
      || (a.ex.usedCount || 0) - (b.ex.usedCount || 0)
      || String(a.ex.title || '').localeCompare(String(b.ex.title || ''), 'fr'));
    return out.slice(0, ctx.limit || 5);
  }

  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }

  /* ── v8.66.0 : alertes « principe à reprendre » pour la Fiche pré-séance ── */
  const STALE_DAYS = 21;
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }

  // Pure (testée). Principes prioritaires (et ceux du cycle en cours) pas travaillés
  // depuis staleDays jours, ou jamais sur la saison — uniquement les séances AVANT date.
  // → [{ num, reason:'never'|'stale', lastDate, days, planned, priority }]
  function principleAlerts({ sessionsStore, exLookup, cat, date, season, priorityNums, plannedNums, selected, staleDays, acquiredNums }) {
    const before = {};
    Object.entries((sessionsStore && sessionsStore[cat]) || {}).forEach(([d, s]) => { if (d < date) before[d] = s; });
    const agg = aggregate({ [cat]: before }, exLookup, cat, season);
    const sel = new Set((selected || []).map(Number));
    (acquiredNums || []).forEach(n => sel.add(Number(n))); // v8.68.0 : un principe acquis ne déclenche plus d'alerte
    const planned = new Set((plannedNums || []).map(Number));
    const prio = new Set((priorityNums || []).map(Number));
    const lim = staleDays || STALE_DAYS;
    const out = [];
    new Set([...prio, ...planned]).forEach(num => {
      if (sel.has(num)) return;
      const last = agg.rows[num]?.lastDate || null;
      const days = last ? daysBetween(last, date) : null;
      if (last && days < lim) return;
      out.push({ num, reason: last ? 'stale' : 'never', lastDate: last, days, planned: planned.has(num), priority: prio.has(num) });
    });
    return out.sort((a, b) => (a.reason === b.reason ? (b.days || 0) - (a.days || 0) : a.reason === 'never' ? -1 : 1) || a.num - b.num);
  }

  function alertsForSession(cat, date, selected) {
    date = date || todayIso();
    return principleAlerts({
      sessionsStore: loadSessions(), exLookup, cat, date, season: seasonOfDate(date),
      priorityNums: principles().filter(p => p.priority?.[cat] === 'prioritaire').map(p => p.num),
      plannedNums: cycleAt(cat, date)?.principes || [],
      selected,
      acquiredNums: Object.entries(readPlan(cat, seasonOfDate(date)).levels || {})
        .filter(([, v]) => v?.level === 'acquis').map(([n]) => Number(n)),
    });
  }

  // Contexte réel pour une séance : cycle de la date, prioritaires peu travaillés
  // sur la saison, exos utilisés dans les RECENT_DAYS jours avant la date.
  function suggestForSession(cat, date, selected, excludeIds) {
    const lib = window.ExercisesLibrary;
    if (!lib?.getAll) return [];
    date = date || todayIso();
    const season = seasonOfDate(date);
    const store = loadSessions();
    const agg = aggregate(store, exLookup, cat, season);
    const gaps = principles()
      .filter(p => p.priority?.[cat] === 'prioritaire' && (agg.rows[p.num]?.count || 0) < FEW_SESSIONS)
      .map(p => p.num);
    const from = addDays(date, -RECENT_DAYS);
    const recentIds = [];
    Object.keys(store[cat] || {}).forEach(d => {
      if (d >= from && d < date) (store[cat][d]?.preparation?.exercises || []).forEach(id => recentIds.push(id));
    });
    return suggestExercises({
      exercises: lib.getAll({ cat }),
      cat,
      selected: selected || [],
      planned: cycleAt(cat, date)?.principes || [],
      gaps,
      recentIds,
      excludeIds,
    });
  }

  /* ── Modal ──────────────────────────────────────────── */

  function open(cat) {
    modal = { cat: cat || state().cat || 'u13', mode: 'view', draft: null, editId: null };
    render();
  }

  function close() {
    modal = null; render();
    if (state().view === 'pedago') utils().renderMain?.(); // v8.53.0 : rafraîchit la page Pédagogie
  }

  function render() {
    let el = document.querySelector('#season-plan-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'season-plan-root';
      document.body.appendChild(el);
    }
    el.innerHTML = modal ? renderOverlay() : '';
  }

  function renderOverlay() {
    const season = state().season || '';
    const body = modal.mode === 'cycle-form' ? renderCycleForm(season) : renderView(season);
    return `
      <div class="modal-overlay" data-plan-action="close-backdrop">
        <div class="modal-box sp-modal-box">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Pédagogie · Saison ${h(season)}</div>
              <h3>🗓 Plan de saison — ${h((window.CAT_LABELS?.[modal.cat] || modal.cat).toUpperCase())}</h3>
            </div>
            <button class="modal-close" type="button" data-plan-action="close">×</button>
          </div>
          ${body}
        </div>
      </div>`;
  }

  function renderCatChips() {
    const CATS = window.CATS || ['u13'];
    return `<div class="ex-cat-filter">
      ${CATS.map(c => `<button class="ex-cat-chip ${modal.cat === c ? 'on' : ''}" type="button"
              data-plan-action="set-cat" data-cat="${h(c)}">${h(window.CAT_LABELS?.[c] || c.toUpperCase())}</button>`).join('')}
    </div>`;
  }

  function cellClass(n) {
    if (!n) return '';
    if (n === 1) return 'sp-heat-1';
    if (n === 2) return 'sp-heat-2';
    return 'sp-heat-3';
  }

  function renderView(season) {
    const cat = modal.cat;
    const agg = aggregate(loadSessions(), exLookup, cat, season);
    const cycles = sortedCycles(cat, season);
    const today = todayIso();
    const current = cycles.find(c => today >= c.start && today <= c.end);

    // Mois à afficher : Sep→Juin toujours, Aoû/Juil seulement s'il y a des données
    const months = MONTHS.filter(m => {
      if (m !== '08' && m !== '07') return true;
      return Object.values(agg.rows).some(r => r.byMonth[m]);
    });
    const years = (String(season).match(/(\d{4})/g) || []).map(Number);
    const monthIso = m => (Number(m) >= 8 ? years[0] : years[1]) + '-' + m;
    // Mois où un principe est prévu par un cycle
    const plannedMonth = (num, m) => {
      if (!years.length) return false;
      const ms = monthIso(m) + '-01', me = monthIso(m) + '-31';
      return cycles.some(c => (c.principes || []).includes(num) && c.start <= me && c.end >= ms);
    };

    const ps = principles();
    const planNode = readPlan(cat, season);
    const priOf = p => p.priority?.[cat] || 'secondaire';
    const covered = ps.filter(p => agg.rows[p.num]?.count > 0).length;
    const gaps = ps.filter(p => priOf(p) === 'prioritaire' && (agg.rows[p.num]?.count || 0) < FEW_SESSIONS);

    const statusOf = (p, r) => {
      const c = r?.count || 0;
      if (priOf(p) === 'prioritaire' && c === 0) return '<span class="sp-flag sp-flag-red">Jamais</span>';
      if (priOf(p) === 'prioritaire' && c < FEW_SESSIONS) return '<span class="sp-flag sp-flag-orange">Peu</span>';
      return '';
    };

    const tableRows = PHASES.map(ph => {
      const list = ps.filter(p => p.phase === ph.key);
      return `
        <tr class="sp-phase-row"><td colspan="${months.length + 4}">${ph.label}</td></tr>
        ${list.map(p => {
          const r = agg.rows[p.num] || { count:0, byMonth:{} };
          const pri = PRI[priOf(p)] || PRI.secondaire;
          return `<tr>
            <td class="sp-princ">
              <span class="sp-num">#${p.num}</span>
              <span class="sp-princ-lbl">${h(p.label)}</span>
            </td>
            <td class="sp-pri" title="${h(pri.label)} en ${h((window.CAT_LABELS?.[cat] || cat).toUpperCase())}">${pri.icon}</td>
            <td class="sp-level-cell">${(() => {
              const lv = levelOf(planNode, p.num);
              const info = lv && levelInfo(lv.level);
              const steps = levelTimeline(planNode, p.num);
              const tip = (info ? info.label + ' depuis le ' + fmtDate(lv.date) : 'Pas encore évalué')
                + (steps.length > 1 ? ' — ' + steps.map(s => levelInfo(s.level)?.label + ' ' + fmtDate(s.date)).join(' → ') : '')
                + ' · touche pour changer';
              return `<button type="button" class="sp-level sp-level-${info ? info.key : 'none'}" data-plan-action="cycle-level" data-num="${p.num}" title="${h(tip)}">${info ? info.icon + ' ' + h(info.label) : '—'}</button>`;
            })()}</td>
            ${months.map(m => {
              const n = r.byMonth[m] || 0;
              const pl = plannedMonth(p.num, m);
              return `<td class="sp-cell ${cellClass(n)} ${pl ? 'sp-planned' : ''}"
                          title="${h(MONTH_LBL[m])} : ${n} séance${n > 1 ? 's' : ''}${pl ? ' · prévu' : ''}">${n || ''}</td>`;
            }).join('')}
            <td class="sp-total"><strong>${r.count}</strong> ${statusOf(p, r)}</td>
          </tr>`;
        }).join('')}`;
    }).join('');

    const cyclesHtml = cycles.length ? cycles.map(c => {
      const isCur = current && current.id === c.id;
      const planned = (c.principes || []).map(Number);
      const done = planned.map(n => ({ n, k: countBetween(agg.rows[n], c.start, c.end) }));
      const extra = ps.filter(p => !planned.includes(p.num))
        .map(p => ({ n:p.num, k: countBetween(agg.rows[p.num], c.start, c.end) }))
        .filter(x => x.k > 0);
      return `
        <article class="sp-cycle ${isCur ? 'is-current' : ''}">
          <div class="sp-cycle-head">
            <div>
              <strong>${h(c.label || 'Cycle')}</strong>
              ${isCur ? '<span class="sp-cycle-now">En cours</span>' : ''}
              <div class="sp-cycle-dates">${fmtDate(c.start)} → ${fmtDate(c.end)}</div>
            </div>
            <div class="sp-cycle-actions">
              <button class="ex-mini-btn" type="button" data-plan-action="edit-cycle" data-id="${h(c.id)}" title="Modifier">✏</button>
              <button class="ex-mini-btn danger" type="button" data-plan-action="delete-cycle" data-id="${h(c.id)}" title="Supprimer">🗑</button>
            </div>
          </div>
          <div class="sp-cycle-princ">
            ${done.length ? done.map(x => `<span class="sp-chip ${x.k ? 'ok' : 'todo'}" title="${x.k} séance${x.k > 1 ? 's' : ''} sur ce cycle">#${x.n} · ${x.k}×</span>`).join('')
                          : '<span class="sp-muted">Aucun principe ciblé</span>'}
            ${extra.length ? `<span class="sp-muted">· hors plan :</span> ${extra.map(x => `<span class="sp-chip extra">#${x.n} · ${x.k}×</span>`).join('')}` : ''}
          </div>
          ${c.note ? `<div class="sp-cycle-note">${h(c.note)}</div>` : ''}
        </article>`;
    }).join('') : `<p class="sp-muted">Aucun cycle défini. Un cycle = une période (4-6 semaines) + les principes que tu veux y travailler. Ils remonteront en tête dans la Fiche pré-séance.</p>`;

    return `
      <div class="sp-body">
        ${renderCatChips()}

        <section class="sp-summary">
          <div class="sp-stat"><div class="sp-stat-val">${agg.sessionsCount}</div><div class="sp-stat-lbl">Séances préparées</div></div>
          <div class="sp-stat"><div class="sp-stat-val">${covered}/9</div><div class="sp-stat-lbl">Principes abordés</div></div>
          <div class="sp-stat ${gaps.length ? 'warn' : 'good'}"><div class="sp-stat-val">${gaps.length}</div><div class="sp-stat-lbl">Prioritaires &lt; ${FEW_SESSIONS} séances</div></div>
          <div class="sp-stat"><div class="sp-stat-val">${agg.sessionsCount - agg.sessionsWithPrinciple}</div><div class="sp-stat-lbl">Séances sans principe</div></div>
        </section>

        <section class="sp-section">
          <div class="sp-section-head">
            <h4>Principes travaillés par mois</h4>
            <span class="sp-legend"><span class="sp-cell sp-heat-1"></span>1 <span class="sp-cell sp-heat-3"></span>3+ <span class="sp-cell sp-planned"></span>prévu</span>
          </div>
          <div class="sp-table-wrap">
            <table class="sp-table">
              <thead><tr>
                <th>Principe</th><th title="Priorité FFF pour la catégorie">Prio</th>
                <th title="Niveau d'acquisition du groupe — touche pour changer">Niveau</th>
                ${months.map(m => `<th>${MONTH_LBL[m]}</th>`).join('')}
                <th>Total</th>
              </tr></thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>
          <p class="sp-hint">Niveau : 🌱 Découverte → 🔄 En cours → ✅ Acquis (touche pour changer, la date est gardée). Un principe acquis ne remonte plus dans « À reprendre ».</p>
          <p class="sp-hint">Source : Fiches pré-séance (principes cochés + principes des exos importés) et objectifs Mode Terrain.</p>
        </section>

        <section class="sp-section">
          <div class="sp-section-head">
            <h4>Cycles prévus</h4>
            <button class="btn btn-primary" type="button" data-plan-action="new-cycle">+ Cycle</button>
          </div>
          ${cyclesHtml}
        </section>
      </div>
      <div class="modal-footer">
        <span class="ps-info">${cycles.length} cycle${cycles.length > 1 ? 's' : ''}</span>
        <button class="btn btn-ghost" type="button" data-plan-action="open-book">📘 Carnet PDF</button>
        <button class="btn btn-ghost" type="button" data-plan-action="close">Fermer</button>
      </div>`;
  }

  function renderCycleForm(season) {
    const d = modal.draft || {};
    const cat = modal.cat;
    const sel = (d.principes || []).map(Number);
    return `
      <div class="sp-body">
        <h4 style="margin-bottom:14px">${modal.editId ? '✏ Modifier le cycle' : '+ Nouveau cycle'}</h4>
        <div class="ex-form-grid">
          <div class="ex-form-row ex-form-row-full">
            <label>Nom du cycle</label>
            <input type="text" class="ex-input" value="${h(d.label || '')}" data-plan-action="set-draft" data-field="label"
                   placeholder="Ex: Cycle 2 · Conserver pour progresser">
          </div>
          <div class="ex-form-row">
            <label>Début</label>
            <input type="date" class="ex-input" value="${h(d.start || '')}" data-plan-action="set-draft" data-field="start">
          </div>
          <div class="ex-form-row">
            <label>Fin</label>
            <input type="date" class="ex-input" value="${h(d.end || '')}" data-plan-action="set-draft" data-field="end">
          </div>
          <div class="ex-form-row ex-form-row-full">
            <label>Principes ciblés (${sel.length})</label>
            <div class="sp-princ-pickers">
              ${principles().map(p => {
                const on = sel.includes(p.num);
                const pri = PRI[p.priority?.[cat]] || PRI.secondaire;
                return `<button class="sp-princ-picker ${on ? 'on' : ''}" type="button" data-plan-action="toggle-princ" data-num="${p.num}">
                  ${on ? '✓' : '☐'} <strong>#${p.num}</strong> ${h(p.label)} <span title="${h(pri.label)}">${pri.icon}</span>
                </button>`;
              }).join('')}
            </div>
          </div>
          <div class="ex-form-row ex-form-row-full">
            <label>Note (intention, comportements attendus…)</label>
            <textarea class="ex-textarea" rows="3" data-plan-action="set-draft" data-field="note"
                      placeholder="Ex: Prise d'info avant réception, appuis/soutiens">${h(d.note || '')}</textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" data-plan-action="cancel-cycle">Annuler</button>
        <button class="btn btn-primary" type="button" data-plan-action="save-cycle">${modal.editId ? '💾 Enregistrer' : '+ Créer le cycle'}</button>
      </div>`;
  }

  /* ── Actions ────────────────────────────────────────── */

  function defaultNewCycle(cat, season) {
    // Démarre au lendemain du dernier cycle (ou aujourd'hui), durée 6 semaines
    const cycles = sortedCycles(cat, season);
    const last = cycles[cycles.length - 1];
    const startD = last?.end ? new Date(last.end + 'T00:00:00') : new Date();
    if (last?.end) startD.setDate(startD.getDate() + 1);
    const endD = new Date(startD); endD.setDate(endD.getDate() + 41);
    const iso = d => d.toISOString().slice(0, 10);
    return { label: 'Cycle ' + (cycles.length + 1), start: iso(startD), end: iso(endD), principes: [], note: '' };
  }

  function handleAction(el, event) {
    if (!el?.dataset || !modal) return false;
    const a = el.dataset.planAction;
    if (!a) return false;
    const season = state().season || '';

    if (a === 'close') { close(); return true; }
    if (a === 'close-backdrop') {
      // Ne consommer le clic que si on ferme (sinon preventDefault sur labels & co)
      if (event && event.target === el && el.classList.contains('modal-overlay')) { close(); return true; }
      return false;
    }
    if (a === 'cycle-level') {
      const node = planFor(modal.cat, season);
      const cur = levelOf(node, el.dataset.num)?.level || '';
      const next = nextLevel(cur);
      setLevel(node, el.dataset.num, next, todayIso());
      persist(next ? `#${el.dataset.num} : ${levelInfo(next).label}` : `#${el.dataset.num} : niveau effacé`);
      render(); return true;
    }
    if (a === 'open-book') { const c = modal.cat; close(); window.PedagoBook?.open?.(c); return true; }
    if (a === 'set-cat') { modal.cat = el.dataset.cat; modal.mode = 'view'; render(); return true; }
    if (a === 'new-cycle') {
      modal.mode = 'cycle-form'; modal.editId = null;
      modal.draft = defaultNewCycle(modal.cat, season);
      render(); return true;
    }
    if (a === 'edit-cycle') {
      const c = readPlan(modal.cat, season).cycles.find(x => x.id === el.dataset.id);
      if (!c) return true;
      modal.mode = 'cycle-form'; modal.editId = c.id;
      modal.draft = JSON.parse(JSON.stringify(c));
      render(); return true;
    }
    if (a === 'delete-cycle') {
      const plan = planFor(modal.cat, season);
      const c = plan.cycles.find(x => x.id === el.dataset.id);
      if (!c || !confirm(`Supprimer le cycle "${c.label}" ?`)) return true;
      plan.cycles = plan.cycles.filter(x => x.id !== c.id);
      persist('Cycle supprimé');
      render(); return true;
    }
    if (a === 'set-draft') {
      if (!modal.draft) modal.draft = {};
      modal.draft[el.dataset.field] = el.value;
      return true;
    }
    if (a === 'toggle-princ') {
      const n = Number(el.dataset.num);
      const arr = (modal.draft.principes || []).map(Number);
      modal.draft.principes = arr.includes(n) ? arr.filter(x => x !== n) : arr.concat(n).sort((x, y) => x - y);
      render(); return true;
    }
    if (a === 'cancel-cycle') { modal.mode = 'view'; modal.draft = null; modal.editId = null; render(); return true; }
    if (a === 'save-cycle') {
      const d = modal.draft || {};
      if (!d.start || !d.end) { toast('⚠ Dates de début et fin obligatoires'); return true; }
      if (d.end < d.start) { toast('⚠ La fin est avant le début'); return true; }
      const plan = planFor(modal.cat, season);
      const clean = {
        label: String(d.label || '').trim() || 'Cycle',
        start: d.start, end: d.end,
        principes: (d.principes || []).map(Number).filter(validNum),
        note: String(d.note || '').trim(),
      };
      if (modal.editId) {
        const c = plan.cycles.find(x => x.id === modal.editId);
        if (c) Object.assign(c, clean, { updatedAt: new Date().toISOString() });
      } else {
        plan.cycles.push({ id: 'cy_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), ...clean, createdAt: new Date().toISOString() });
      }
      persist('Cycle enregistré');
      toast('✅ Cycle enregistré');
      modal.mode = 'view'; modal.draft = null; modal.editId = null;
      render(); return true;
    }
    return false;
  }

  /* ── Page « Pédagogie » (onglet de la barre du haut, v8.53.0) ── */

  // Regroupe les 3 outils pédagogiques (avant : cachés dans le menu ⋯)
  function renderHub(cat) {
    cat = cat || state().cat || 'u13';
    const season = state().season || '';
    const catLbl = (window.CAT_LABELS?.[cat] || cat).toUpperCase();
    const agg = aggregate(loadSessions(), exLookup, cat, season);
    const ps = principles();
    const covered = ps.filter(p => agg.rows[p.num]?.count > 0).length;
    const today = todayIso();
    const cycle = sortedCycles(cat, season).find(c => today >= c.start && today <= c.end);
    const nextCycle = !cycle && sortedCycles(cat, season).find(c => c.start > today);
    const neverPrio = ps.filter(p => p.priority?.[cat] === 'prioritaire' && !(agg.rows[p.num]?.count));
    const allEx = window.ExercisesLibrary?.getAll?.() || [];
    const catEx = allEx.filter(e => Array.isArray(e.cat) && e.cat.includes(cat)).length;
    const CATS = window.CATS || ['u13'];
    // v8.54.0 : stat de la carte Analyse des groupes
    let groupsStat = 'Groupes de la Fiche pré-séance';
    try {
      const ga = window.GroupsAnalysis?.analyze?.(loadSessions(), cat, season, exLookup);
      if (ga) groupsStat = `<strong>${ga.sessions.length}</strong> séance${ga.sessions.length > 1 ? 's' : ''} avec groupes · ${Object.keys(ga.groups).length} groupe${Object.keys(ga.groups).length > 1 ? 's' : ''}`;
    } catch (e) { console.warn(e); }

    const cycleHtml = cycle ? `
      <div class="pg-cycle">
        <div class="pg-cycle-head">
          <span class="pg-pill">Cycle en cours</span>
          <strong>${h(cycle.label)}</strong>
          <span class="pg-muted">${fmtDate(cycle.start)} → ${fmtDate(cycle.end)}</span>
        </div>
        <div class="pg-cycle-princ">
          ${(cycle.principes || []).length ? cycle.principes.map(n => {
            const p = ps.find(x => x.num === Number(n));
            const k = countBetween(agg.rows[n], cycle.start, cycle.end);
            return `<span class="sp-chip ${k ? 'ok' : 'todo'}">#${n} ${h(p?.label || '')} · ${k} séance${k > 1 ? 's' : ''}</span>`;
          }).join('') : '<span class="pg-muted">Aucun principe ciblé dans ce cycle.</span>'}
        </div>
        ${cycle.note ? `<p class="pg-muted" style="margin-top:6px">${h(cycle.note)}</p>` : ''}
      </div>` : `
      <div class="pg-cycle pg-cycle-empty">
        <strong>Aucun cycle en cours.</strong>
        <span class="pg-muted">${nextCycle ? `Prochain : ${h(nextCycle.label)} le ${fmtDate(nextCycle.start)}.` : 'Un cycle = une période + les principes à travailler. Ils remontent en tête dans la Fiche pré-séance.'}</span>
        <button class="btn btn-ghost" type="button" data-action="open-season-plan">🗓 Définir un cycle</button>
      </div>`;

    return `
      <div class="pg-shell">
        <header class="pg-head">
          <div>
            <div class="card-kicker">Saison ${h(season)}</div>
            <h1 class="pg-title">Pédagogie <span class="bilans-cat">${h(catLbl)}</span></h1>
            <p class="pg-sub">Tes exercices, les principes de jeu travaillés et le bilan de fin de saison.</p>
          </div>
          <nav class="pg-cats" aria-label="Catégorie">
            ${CATS.map(c => `<button class="ex-cat-chip ${c === cat ? 'on' : ''}" type="button"
                data-action="set-dashboard-cat" data-cat="${h(c)}">${h(window.CAT_LABELS?.[c] || c.toUpperCase())}</button>`).join('')}
          </nav>
        </header>

        ${cycleHtml}

        ${neverPrio.length ? `
          <div class="pg-alert">
            ⚠ Principes <strong>prioritaires en ${h(catLbl)}</strong> jamais travaillés cette saison :
            ${neverPrio.map(p => `<span class="sp-chip todo">#${p.num} ${h(p.label)}</span>`).join(' ')}
          </div>` : ''}

        <div class="pg-tools">
          <button class="pg-tool" type="button" data-action="open-exercises-library">
            <span class="pg-tool-icon">📚</span>
            <span class="pg-tool-name">Bibliothèque d'exercices</span>
            <span class="pg-tool-desc">Tes exos réutilisables : consigne, variantes, schéma, principes FFF. À importer dans la Fiche pré-séance.</span>
            <span class="pg-tool-stat"><strong>${allEx.length}</strong> exercice${allEx.length > 1 ? 's' : ''} · ${catEx} pour ${h(catLbl)}</span>
          </button>
          <button class="pg-tool" type="button" data-action="open-season-plan">
            <span class="pg-tool-icon">🗓</span>
            <span class="pg-tool-name">Plan de saison</span>
            <span class="pg-tool-desc">Les 9 principes de jeu FFF travaillés mois par mois, et tes cycles prévus.</span>
            <span class="pg-tool-stat"><strong>${covered}/9</strong> principes abordés · ${agg.sessionsCount} séance${agg.sessionsCount > 1 ? 's' : ''}</span>
          </button>
          <button class="pg-tool" type="button" data-action="open-groups-analysis">
            <span class="pg-tool-icon">👥</span>
            <span class="pg-tool-name">Analyse des groupes</span>
            <span class="pg-tool-desc">Qui travaille quoi, avec qui : groupes habituels, coéquipiers fréquents, noyau stable de chaque groupe.</span>
            <span class="pg-tool-stat">${groupsStat}</span>
          </button>
          <button class="pg-tool" type="button" data-action="open-pedago-book">
            <span class="pg-tool-icon">📘</span>
            <span class="pg-tool-name">Carnet pédagogique</span>
            <span class="pg-tool-desc">Le PDF de fin de saison à transmettre à l'éducateur suivant.</span>
            <span class="pg-tool-stat">Principes · séances · exos · effectif</span>
          </button>
        </div>
      </div>`;
  }

  /* ── Exports & hooks ────────────────────────────────── */

  window.SeasonPlanModule = {
    open, close, handleAction, getPrinciplesForDate, renderHub,
    aggregate, seasonBounds, seasonOfDate, suggestExercises, suggestForSession,
    playerPrinciples, renderPlayerPrinciplesWidget,
    principleState, toggleSessionPrinciple, sessionPrinciples, principleAlerts, alertsForSession,
    LEVELS, levelInfo, nextLevel, setLevel, levelOf, levelTimeline };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-plan-action]');
    if (!t || !modal) return;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
    if (handleAction(t, e)) e.preventDefault();
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (modal && t?.dataset?.planAction === 'set-draft') handleAction(t, e);
  });
})();
