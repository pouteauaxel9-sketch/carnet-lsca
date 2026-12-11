/**
 * pre-seance.js — Fiche pré-séance (v6.0)
 *
 * Modèle data : chaque groupe contient 2 équipes fixes
 *   - Équipe 1 : chasuble VERTE
 *   - Équipe 2 : chasuble BLEUE
 *
 * Éditeur : drag & drop HTML5 des joueurs entre pool / équipes.
 * PDF : layout selon la maquette user (header logo conditionnel + objectif + grille 2xN
 *       avec 2 équipes par groupe + colonne séance rotated pour landscape).
 *
 * Expose : window.PreSeanceModule.{ open, close, handleAction }
 */
(function () {
  'use strict';

  const TEAM_COLORS = [
    { key: 'vert', label: 'Équipe 1', bg: '#009640', text: '#fff' },
    { key: 'bleu', label: 'Équipe 2', bg: '#0284c7', text: '#fff' },
  ];

  // v8.37.3 : une couleur par groupe (max 6 groupes). L'équipe (1/2) reste indiquée par A/B.
  const GROUP_COLORS = [
    { bg: '#059669', text: '#fff', soft: 'rgba(5,150,105,0.08)' },  // G1 vert
    { bg: '#0284c7', text: '#fff', soft: 'rgba(2,132,199,0.08)' },  // G2 bleu
    { bg: '#d97706', text: '#fff', soft: 'rgba(217,119,6,0.08)' },  // G3 orange
    { bg: '#9333ea', text: '#fff', soft: 'rgba(147,51,234,0.08)' }, // G4 violet
    { bg: '#db2777', text: '#fff', soft: 'rgba(219,39,119,0.08)' }, // G5 rose
    { bg: '#0891b2', text: '#fff', soft: 'rgba(8,145,178,0.08)' },  // G6 cyan
  ];

  const SESSIONS_KEY = 'cfb6_live_sessions_v1';

  let draft = null;
  // v8.37.0 : équipe active pour le mode clic-rapide
  // { gi: 0, ti: 0 } = Groupe 1 - Équipe 1 · null = mode drag-and-drop classique
  let activeSlot = null;
  let saveTimer = null;
  let playerSearch = '';  // v8.65.0 : recherche joueur par nom
  let presenceView = '';  // v8.65.0 : '' tous · 'present' · 'absent'
  let teamFilter = '';   // '' = toutes équipes · sinon nom d'équipe (ex. 'U11 A')

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c])); }
  function toast(m) { utils().showToast?.(m); }

  /* ── Store : lire/écrire dans cfb6_live_sessions_v1[cat][date] ── */

  function loadSessions() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function saveSessions(store) {
    try { localStorage.setItem(SESSIONS_KEY, JSON.stringify(store)); } catch {}
  }

  // Sauvegarde le draft courant dans store[cat][date].preparation (débounce 400ms)
  function persistDraft() {
    if (!draft) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(writeDraft, 400);
  }
  // v8.75.0 : écriture immédiate si une sauvegarde est en attente (fermeture / arrière-plan)
  function flushDraft() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    writeDraft();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flushDraft);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushDraft(); });
  }
  function writeDraft() {
    saveTimer = null;
    if (!draft) return;
    {
      const store = loadSessions();
      if (!store[draft.cat]) store[draft.cat] = {};
      if (!store[draft.cat][draft.date]) store[draft.cat][draft.date] = {};
      store[draft.cat][draft.date].preparation = {
        objectif: draft.objectif,
        timing: draft.timing,
        rappels: draft.rappels,
        theme: draft.theme,
        principes: draft.principes,
        selectedPrincipleNums: draft.selectedPrincipleNums || [],
        nbGroupes: draft.nbGroupes,
        groupes: draft.groupes,
        pool: draft.pool,
        presentPids: draft.presentPids,
        contenuHtml: draft.contenuHtml,
        contenuFile: draft.contenuFile,
        exercises: Array.isArray(draft.exercises) ? draft.exercises : [],
        updatedAt: new Date().toISOString(),
      };
      saveSessions(store);
    }
  }

  function sortedPlayers(cat) {
    cat = cat || state().cat;
    const players = state().data?.[cat] || {};
    // Source de vérité unique : le roster courant JDATA[cat].players.
    // Si un joueur est supprimé du roster il disparaît partout, même si
    // state.data garde des traces (profil partiel, carnet de jonglerie…).
    const rosterNames = (window.JDATA?.[cat]?.players || []).map(p => p.name);
    const filtered = rosterNames.filter(pid => !players[pid]?.profil?.left);
    return filtered.sort((a, b) => playerLabel(a, cat).localeCompare(playerLabel(b, cat), 'fr'));
  }

  function playerLabel(pid, cat) {
    cat = cat || state().cat;
    const season = state().season;
    const prof = state().data?.[cat]?.[pid]?.[season]?.profil
              || state().data?.[cat]?.[pid]?.profil;
    if (prof?.prenom && prof?.nom) return prof.prenom + ' ' + prof.nom;
    if (prof?.prenom) return prof.prenom;
    return pid;
  }

  function playerTeam(pid, cat) {
    cat = cat || state().cat;
    return state().data?.[cat]?.[pid]?.profil?.team || '';
  }

  function playerPoste(pid, cat) {
    cat = cat || state().cat;
    return state().data?.[cat]?.[pid]?.profil?.poste1 || '';
  }

  // Abréviation courte du poste (max 3 caractères) pour affichage compact
  function posteShort(poste) {
    if (!poste) return '';
    const p = String(poste).trim();
    // Prend les initiales des mots (ex: "Milieu Défensif" → "MD")
    const words = p.split(/\s+/);
    if (words.length >= 2) return words.map(w => w[0]?.toUpperCase() || '').join('').slice(0, 3);
    return p.slice(0, 3).toUpperCase();
  }

  function todayIso() { return new Date().toISOString().slice(0, 10); }

  /* ── Ouverture / init ───────────────────────────────── */

  // v8.64.1 : open(date) pour éditer une séance passée (avant : toujours aujourd'hui)
  function open(dateArg) {
    const cat = state().cat;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(dateArg || '')) ? dateArg : todayIso();
    const week = window.WeeklyFocusModule?.getCurrentWeek?.(cat);
    // v8.50.0 : les principes viennent du Plan de saison (9 principes FFF, ceux du cycle en cours en tête).
    // L'ancienne vue Semaine (WeeklyFocusModule) n'existe plus depuis v8.19.0.
    const items = window.SeasonPlanModule?.getPrinciplesForDate?.(cat, date) || week?.items || [];

    // Existe-t-il déjà une préparation sauvegardée pour cette date ?
    const store = loadSessions();
    const existing = store[cat]?.[date]?.preparation;
    const livePresentPids = store[cat]?.[date]?.presentPids || [];

    // Whitelist des joueurs actuellement valides (exclut ceux marqués "left")
    const validPids = new Set(sortedPlayers(cat));
    const cleanArray = arr => Array.isArray(arr) ? arr.filter(pid => validPids.has(pid)) : [];

    if (existing) {
      // Recharger le draft existant (édition permanente)
      // On nettoie tous les tableaux de joueurs pour exclure les IDs "partis"
      const cleanedGroupes = (existing.groupes || []).map(g => ({
        teams: (g.teams || [[], []]).map(t => cleanArray(t))
      }));

      // v8.30.0 FIX : si la prépa existe mais que les groupes sont VIDES (0 assigné),
      // c'est souvent une prépa auto-créée (par ouverture du Mode Terrain sans passer
      // par la Fiche pré-séance). Dans ce cas on va chercher les groupes de la dernière
      // séance antérieure avec vrais groupes, pour éviter de refaire la compo.
      const totalAssigned = cleanedGroupes.reduce(
        (sum, g) => sum + (g.teams || []).reduce((s, t) => s + (t?.length || 0), 0),
        0
      );
      let finalGroupes = cleanedGroupes.length
        ? cleanedGroupes
        : Array.from({ length: existing.nbGroupes || 3 }, () => ({ teams: [[], []] }));
      let finalNbGroupes = existing.nbGroupes || 3;
      let reusedFromDate = null;

      const existingPresents = (existing.presentPids && existing.presentPids.length)
        ? cleanArray(existing.presentPids)
        : (livePresentPids.length ? cleanArray(livePresentPids) : sortedPlayers(cat));

      if (totalAssigned === 0) {
        const lastPrep = findLastPreparation(store, cat, date);
        if (lastPrep?.groupes?.length) {
          const presentSet = new Set(existingPresents);
          finalGroupes = lastPrep.groupes.map(g => ({
            teams: (g.teams || [[], []]).map(t =>
              (Array.isArray(t) ? t : []).filter(pid => validPids.has(pid) && presentSet.has(pid))
            )
          }));
          finalNbGroupes = lastPrep.nbGroupes || finalGroupes.length;
          reusedFromDate = lastPrep._date;
        }
      }

      const assignedSet = new Set();
      finalGroupes.forEach(g => g.teams.forEach(t => t.forEach(pid => assignedSet.add(pid))));
      const finalPool = reusedFromDate
        ? existingPresents.filter(pid => !assignedSet.has(pid))
        : cleanArray(existing.pool);

      draft = {
        cat, date,
        theme: existing.theme || week?.theme || '',
        principes: existing.principes || items,
        selectedPrincipleNums: Array.isArray(existing.selectedPrincipleNums) ? existing.selectedPrincipleNums : [],
        objectif: existing.objectif || '',
        presentPids: existingPresents,
        nbGroupes: finalNbGroupes,
        groupes: finalGroupes,
        pool: finalPool,
        contenuHtml: existing.contenuHtml || '',
        contenuFile: existing.contenuFile || '',
        exercises: Array.isArray(existing.exercises) ? existing.exercises.slice() : [],
        timing: existing.timing || 'Échauffement · 10 min\nAtelier 1 · 20 min\nAtelier 2 · 20 min\nJeu final · 15 min\nDébrief · 5 min',
        rappels: existing.rappels || '',
      };
      // Si l'utilisateur a modifié les principes de la semaine depuis, resynchroniser
      draft.principes = items;
      draft.theme = week?.theme || draft.theme;
      if (reusedFromDate) {
        toast(`📋 Groupes repris de la séance du ${formatDateFr(reusedFromDate)}`);
      } else {
        toast('📝 Préparation existante rechargée');
      }
    } else {
      // Nouvelle préparation : présents par défaut = Mode Terrain du jour, sinon (v8.66.0)
      // les présents de la dernière séance, sinon tout l'effectif (première séance).
      const last = lastPresents(store, cat, date);
      const lastClean = last ? cleanArray(last.pids) : [];
      let presentPids = livePresentPids.length ? cleanArray(livePresentPids)
        : lastClean.length ? lastClean
        : sortedPlayers(cat);
      const presentsFrom = !livePresentPids.length && lastClean.length ? last.date : null;

      // v8.29.0 : récupère les groupes de la DERNIÈRE pré-séance de cette catégorie
      // pour éviter de refaire la compo à chaque nouvelle séance.
      // On intersecte avec les présents du jour (si quelqu'un est absent aujourd'hui,
      // il est retiré ; les nouveaux présents restent à placer dans le pool).
      const lastPrep = findLastPreparation(store, cat, date);
      let defaultGroupes;
      let defaultNbGroupes = 3;
      let defaultPool = presentPids.slice();
      let reusedFromDate = null;
      if (lastPrep?.groupes?.length) {
        const presentSet = new Set(presentPids);
        const reusedGroupes = lastPrep.groupes.map(g => ({
          teams: (g.teams || [[], []]).map(t => cleanArray(t).filter(pid => presentSet.has(pid)))
        }));
        defaultGroupes = reusedGroupes;
        defaultNbGroupes = lastPrep.nbGroupes || reusedGroupes.length || 3;
        // Pool = présents du jour NON assignés aux groupes rechargés
        const assigned = new Set();
        reusedGroupes.forEach(g => g.teams.forEach(t => t.forEach(pid => assigned.add(pid))));
        defaultPool = presentPids.filter(pid => !assigned.has(pid));
        reusedFromDate = lastPrep._date;
      } else {
        defaultGroupes = Array.from({ length: 3 }, () => ({ teams: [[], []] }));
      }

      draft = {
        cat, date,
        theme: week?.theme || '',
        principes: items,
        selectedPrincipleNums: [], // rien coché par défaut → sélection consciente à faire
        objectif: '',
        presentPids,
        nbGroupes: defaultNbGroupes,
        groupes: defaultGroupes,
        pool: defaultPool,
        contenuHtml: '',
        contenuFile: '',
        exercises: [],
        timing: 'Échauffement · 10 min\nAtelier 1 · 20 min\nAtelier 2 · 20 min\nJeu final · 15 min\nDébrief · 5 min',
        rappels: '',
      };
      if (reusedFromDate || presentsFrom) {
        toast(`📋 ${presentsFrom ? 'Présents' : ''}${presentsFrom && reusedFromDate ? ' et groupes' : reusedFromDate ? 'Groupes' : ''} repris de la séance du ${formatDateFr(presentsFrom || reusedFromDate)}`);
      }
    }

    renderEditor();
  }

  // v8.66.0 (pure, testée) : présents de la dernière séance AVANT la date.
  // Priorité au pointage réel du Mode Terrain, sinon présents prévus dans la fiche.
  function lastPresents(store, cat, currentDate) {
    const byDate = (store && store[cat]) || {};
    const dates = Object.keys(byDate).filter(d => d < currentDate).sort((a, b) => b.localeCompare(a));
    for (const d of dates) {
      const s = byDate[d] || {};
      const live = Array.isArray(s.presentPids) ? s.presentPids.filter(Boolean) : [];
      const prep = Array.isArray(s.preparation?.presentPids) ? s.preparation.presentPids.filter(Boolean) : [];
      const pids = live.length ? live : prep;
      if (pids.length) return { date: d, pids: [...new Set(pids)], source: live.length ? 'terrain' : 'fiche' };
    }
    return null;
  }

  // Remplace la liste des présents (retire des groupes ceux qui ne sont plus là, ajoute les autres au pool).
  function setPresents(pids) {
    if (!draft) return;
    const valid = new Set(sortedPlayers(draft.cat));
    const next = [...new Set(pids)].filter(pid => valid.has(pid));
    const keep = new Set(next);
    draft.presentPids = next;
    draft.groupes = draft.groupes.map(g => ({ ...g, teams: (g.teams || [[], []]).map(tm => (tm || []).filter(pid => keep.has(pid))) }));
    const assigned = new Set();
    draft.groupes.forEach(g => g.teams.forEach(tm => tm.forEach(pid => assigned.add(pid))));
    draft.pool = next.filter(pid => !assigned.has(pid));
    renderEditor();
  }

  // v8.29.0 : trouve la préparation la plus récente antérieure à la date actuelle,
  // pour pouvoir réutiliser ses groupes dans la nouvelle séance.
  function findLastPreparation(store, cat, currentDate) {
    const byDate = store[cat] || {};
    const dates = Object.keys(byDate)
      .filter(d => d < currentDate && byDate[d]?.preparation?.groupes?.length)
      .sort((a, b) => b.localeCompare(a)); // plus récent en premier
    if (!dates.length) return null;
    const last = byDate[dates[0]].preparation;
    return { ...last, _date: dates[0] };
  }

  function formatDateFr(iso) {
    try {
      const d = new Date(iso);
      if (isNaN(d)) return iso;
      return d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
    } catch { return iso; }
  }

  function close() {
    flushDraft(); // v8.75.0 : ne pas perdre la dernière modif (sauvegarde différée de 400 ms)
    draft = null;
    teamFilter = '';
    playerSearch = '';
    presenceView = '';
    const root = document.querySelector('#pre-seance-root');
    if (root) root.innerHTML = '';
  }

  /* ── Manipulations data ─────────────────────────────── */

  function setNbGroupes(n) {
    if (!draft) return;
    const old = draft.groupes || [];
    // Récupérer tous les joueurs affectés dans les groupes en trop
    const overflow = [];
    for (let i = n; i < old.length; i++) {
      old[i].teams.forEach(t => overflow.push(...t));
    }
    const newGroupes = Array.from({ length: n }, (_, i) => old[i] || { teams: [[], []] });
    draft.nbGroupes = n;
    draft.groupes = newGroupes;
    draft.pool = (draft.pool || []).concat(overflow);
    renderEditor();
  }

  function movePlayer(pid, targetGroupIdx, targetTeamIdx) {
    if (!draft) return;
    removePlayerFromAll(pid);
    if (targetGroupIdx === -1) {
      if (!draft.pool.includes(pid)) draft.pool.push(pid);
    } else {
      const g = draft.groupes[targetGroupIdx];
      if (g && g.teams[targetTeamIdx] && !g.teams[targetTeamIdx].includes(pid)) {
        g.teams[targetTeamIdx].push(pid);
      }
    }
    renderEditor();
  }

  /* ── Gestion des présents (dans la préparation) ── */

  function togglePresent(pid) {
    if (!draft) return;
    // v8.37.0 : si une équipe est active, clic joueur = place/retire dans cette équipe
    // + marque présent automatiquement.
    if (activeSlot) {
      const { gi, ti } = activeSlot;
      const g = draft.groupes[gi];
      if (g && g.teams[ti]) {
        const inSlot = g.teams[ti].indexOf(pid);
        if (inSlot >= 0) {
          // Déjà dans cette équipe active : on l'enlève du groupe (reste présent dans le pool)
          g.teams[ti].splice(inSlot, 1);
          if (!draft.pool.includes(pid)) draft.pool.push(pid);
        } else {
          // Marquer présent + retirer d'autres équipes/pool + placer ici
          if (!draft.presentPids.includes(pid)) draft.presentPids.push(pid);
          removePlayerFromAll(pid);
          g.teams[ti].push(pid);
        }
        if (!refreshPresence(pid)) renderEditor();
        return;
      }
    }
    // Mode classique : toggle présent/absent
    const idx = draft.presentPids.indexOf(pid);
    if (idx >= 0) {
      draft.presentPids.splice(idx, 1);
      removePlayerFromAll(pid);
    } else {
      draft.presentPids.push(pid);
      if (!draft.pool.includes(pid)) draft.pool.push(pid);
    }
    if (!refreshPresence(pid)) renderEditor();
  }

  /* ── v8.66.0 : ligne joueur (réutilisée pour la mise à jour sans re-render) ── */
  function renderPlayerRow(pid) {
    // Build options du dropdown : 1 par (groupe, équipe)
    const slotOptions = [];
    draft.groupes.forEach((g, gi) => {
      [0, 1].forEach(ti => {
        slotOptions.push({ gi, ti });
      });
    });
      const present = draft.presentPids.includes(pid);
      const slot = present ? findPlayerSlot(pid) : null;
      const selectVal = slot ? `g${slot.gi}t${slot.ti}` : (present ? 'pool' : 'nonplace');
      let bgStyle = '';
      let borderStyle = '';
      if (slot) {
        const groupC = GROUP_COLORS[slot.gi % GROUP_COLORS.length];
        bgStyle = `background:${groupC.soft};`;
        borderStyle = `border-left:4px solid ${groupC.bg};`;
      } else if (present) {
        borderStyle = 'border-left:3px solid #94a3b8;';
      }
      const label = playerLabel(pid, draft.cat);
      const hidden = playerSearch && !matchPlayer(pid, label, playerSearch);
      return `
        <div class="ps-player-row ${present ? 'is-present' : ''}" style="${bgStyle}${borderStyle}"
             data-search="${h(normName(label + ' ' + pid))}" ${hidden ? 'hidden' : ''}>
          <button type="button" class="ps-player-toggle" aria-pressed="${present}"
                  title="${present ? 'Marquer absent' : 'Marquer présent'}"
                  data-pre-action="toggle-present" data-pid="${h(pid)}">
            <span class="ps-player-check">${present ? '✓' : ''}</span>
            <span class="ps-player-name">${h(label)}</span>
          </button>
          <select class="ps-player-slot-sel ${slot ? 'sel-g' + slot.gi : ''}"
                  data-pre-action="set-player-slot" data-pid="${h(pid)}">
            <option value="nonplace" ${selectVal === 'nonplace' ? 'selected' : ''}>Absent</option>
            <option value="pool" ${selectVal === 'pool' ? 'selected' : ''}>Présent</option>
            ${slotOptions.map(o => {
              const label = `G${o.gi + 1}·${o.ti === 0 ? 'A' : 'B'}`;
              const key = `g${o.gi}t${o.ti}`;
              return `<option value="${key}" ${selectVal === key ? 'selected' : ''}>${label}</option>`;
            }).join('')}
          </select>
        </div>`;

  }

  function renderGroupsSection() {
    return `
              <h4>Groupes (${draft.nbGroupes})</h4>
              <div class="ps-groups-grid ps-groups-grid-${draft.nbGroupes}">
                ${draft.groupes.map((g, gi) => renderGroupCard(g, gi)).join('')}
              </div>`;
  }

  // Après un changement de statut d'un joueur : on ne remplace que sa ligne, les
  // compteurs et la grille des groupes (plus de re-render complet : la liste garde
  // son défilement, pas de clignotement). Retourne false → re-render complet.
  function refreshPresence(pid) {
    const root = document.querySelector('#pre-seance-root');
    const btn = root && [...root.querySelectorAll('.ps-player-toggle')].find(b => b.dataset.pid === pid);
    const row = btn?.closest('.ps-player-row');
    const groups = root?.querySelector('.ps-groups-section');
    if (!row || !groups) return false;
    persistDraft();
    const tpl = document.createElement('template');
    tpl.innerHTML = renderPlayerRow(pid).trim();
    const fresh = tpl.content.firstElementChild;
    if (presenceView && (presenceView === 'present') !== draft.presentPids.includes(pid)) fresh.hidden = true;
    row.replaceWith(fresh);
    groups.innerHTML = renderGroupsSection();
    const total = sortedPlayers(draft.cat).length;
    const cnt = root.querySelector('.ps-presents-count');
    if (cnt) cnt.textContent = `${draft.presentPids.length}/${total}`;
    const info = root.querySelector('.modal-footer .ps-info');
    if (info) info.textContent = `${draft.presentPids.length} présent${draft.presentPids.length > 1 ? 's' : ''} · ${checkedPrincipesCount()} principe${checkedPrincipesCount() > 1 ? 's' : ''} FFF`;
    attachDnD();
    return true;
  }

  /* ── v8.65.0 : recherche joueur par nom ─────────────── */
  function normName(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
  // Tous les mots tapés doivent apparaître (prénom/nom dans n'importe quel ordre).
  function matchPlayer(pid, label, q) {
    const hay = normName(label + ' ' + pid);
    return normName(q).split(' ').filter(Boolean).every(w => hay.includes(w));
  }
  function visiblePlayerRows() {
    return [...document.querySelectorAll('#pre-seance-root .ps-player-row')].filter(r => !r.hidden);
  }
  // Masque/affiche les lignes sans re-render (le champ garde le focus pendant la frappe).
  function applyPlayerSearch() {
    const words = normName(playerSearch).split(' ').filter(Boolean);
    const rows = document.querySelectorAll('#pre-seance-root .ps-player-row');
    rows.forEach(r => { const hay = r.dataset.search || ''; r.hidden = !words.every(w => hay.includes(w)); });
    const list = document.querySelector('#pre-seance-root .ps-players-fast-list');
    let empty = list?.querySelector('.ps-search-empty');
    const none = rows.length && !visiblePlayerRows().length;
    if (none && list && !empty) list.insertAdjacentHTML('beforeend', '<div class="ps-pool-empty ps-search-empty">Aucun joueur ne correspond.</div>');
    if (!none && empty) empty.remove();
  }
  // Entrée dans la recherche : s'il reste un seul joueur, on le coche présent et on vide le champ.
  function onPlayerSearchEnter() {
    const rows = visiblePlayerRows();
    if (rows.length !== 1 || !draft) return false;
    const pid = rows[0].querySelector('[data-pid]')?.dataset.pid;
    if (!pid) return false;
    const wasPresent = draft.presentPids.includes(pid);
    if (!wasPresent) togglePresent(pid); // marque présent (+ pool) et re-render
    playerSearch = '';
    renderEditor();
    const inp = document.querySelector('#pre-seance-root .ps-player-search');
    inp?.focus();
    toast(wasPresent ? `✓ ${playerLabel(pid, draft.cat)} déjà présent` : `✓ ${playerLabel(pid, draft.cat)} présent`);
    return true;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.target?.dataset?.preAction !== 'player-search') return;
      e.preventDefault();
      onPlayerSearchEnter();
    });
  }

  // v8.37.1 : helper pour trouver l'équipe/groupe d'un joueur (ou null si non assigné)
  function findPlayerSlot(pid) {
    if (!draft) return null;
    for (let gi = 0; gi < draft.groupes.length; gi++) {
      const g = draft.groupes[gi];
      if (!g || !g.teams) continue;
      for (let ti = 0; ti < g.teams.length; ti++) {
        if (Array.isArray(g.teams[ti]) && g.teams[ti].includes(pid)) {
          return { gi, ti };
        }
      }
    }
    return null;
  }

  // v8.38.0 : set-player-slot — change la place d'un joueur via dropdown
  // Valeurs : 'nonplace' (absent, hors présents) · 'pool' (présent non placé) · 'g{gi}t{ti}' (groupe/équipe)
  function setPlayerSlotFromDropdown(pid, value) {
    if (!draft) return;
    if (value === 'nonplace') {
      // Retirer des présents + nettoyer groupes et pool
      const idx = draft.presentPids.indexOf(pid);
      if (idx >= 0) draft.presentPids.splice(idx, 1);
      removePlayerFromAll(pid);
    } else if (value === 'pool') {
      // Marquer présent + dans pool, retirer des groupes
      if (!draft.presentPids.includes(pid)) draft.presentPids.push(pid);
      removePlayerFromAll(pid);
      if (!draft.pool.includes(pid)) draft.pool.push(pid);
    } else {
      // Format g{gi}t{ti}
      const m = String(value).match(/^g(\d+)t(\d+)$/);
      if (!m) return;
      const gi = parseInt(m[1], 10);
      const ti = parseInt(m[2], 10);
      const g = draft.groupes[gi];
      if (!g || !g.teams[ti]) return;
      if (!draft.presentPids.includes(pid)) draft.presentPids.push(pid);
      removePlayerFromAll(pid);
      g.teams[ti].push(pid);
    }
    if (!refreshPresence(pid)) renderEditor();
  }

  // v8.37.0 : activer / désactiver une équipe pour le mode clic-rapide
  function setActiveSlot(gi, ti) {
    if (activeSlot && activeSlot.gi === gi && activeSlot.ti === ti) {
      activeSlot = null; // reclic sur même slot → désactive
    } else {
      activeSlot = { gi: Number(gi), ti: Number(ti) };
    }
    renderEditor();
  }

  function togglePrincipe(num) {
    if (!draft) return;
    if (!Array.isArray(draft.selectedPrincipleNums)) draft.selectedPrincipleNums = [];
    const idx = draft.selectedPrincipleNums.indexOf(num);
    if (idx >= 0) draft.selectedPrincipleNums.splice(idx, 1);
    else draft.selectedPrincipleNums.push(num);
    renderEditor();
  }
  function setAllPrincipes(all) {
    if (!draft) return;
    draft.selectedPrincipleNums = all
      ? draft.principes.map(p => p.principleNum).filter(Boolean)
      : [];
    renderEditor();
  }

  function setAllPresents(present) {
    if (!draft) return;
    const all = sortedPlayers(draft.cat);
    if (present) {
      draft.presentPids = all.slice();
      // Ajouter au pool ceux qui n'y sont pas déjà ET pas dans un groupe
      const assigned = new Set();
      draft.groupes.forEach(g => g.teams.forEach(t => t.forEach(pid => assigned.add(pid))));
      draft.pool = all.filter(pid => !assigned.has(pid));
    } else {
      draft.presentPids = [];
      draft.pool = [];
      draft.groupes = draft.groupes.map(() => ({ teams: [[], []] }));
    }
    renderEditor();
  }

  function removePlayerFromAll(pid) {
    draft.pool = draft.pool.filter(x => x !== pid);
    draft.groupes.forEach(g => {
      g.teams = g.teams.map(t => t.filter(x => x !== pid));
    });
  }

  function resetRepartition() {
    if (!draft) return;
    draft.groupes = Array.from({ length: draft.nbGroupes }, () => ({ teams: [[], []] }));
    draft.pool = draft.presentPids.slice();
    renderEditor();
  }

  function applyRandom() {
    if (!draft) return;
    const pool = draft.presentPids.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const groupes = Array.from({ length: draft.nbGroupes }, () => ({ teams: [[], []] }));
    pool.forEach((pid, i) => {
      const gIdx = i % draft.nbGroupes;
      const tIdx = Math.floor(i / draft.nbGroupes) % 2;
      groupes[gIdx].teams[tIdx].push(pid);
    });
    draft.groupes = groupes;
    draft.pool = [];
    renderEditor();
  }

  function applyByTeam() {
    if (!draft) return;
    const byTeam = {};
    draft.presentPids.forEach(pid => {
      const t = playerTeam(pid, draft.cat) || '—';
      if (!byTeam[t]) byTeam[t] = [];
      byTeam[t].push(pid);
    });
    const teams = Object.keys(byTeam);
    const groupes = Array.from({ length: draft.nbGroupes }, () => ({ teams: [[], []] }));
    teams.forEach((t, i) => {
      byTeam[t].forEach((pid, j) => {
        const gIdx = i % draft.nbGroupes;
        const tIdx = j % 2;
        groupes[gIdx].teams[tIdx].push(pid);
      });
    });
    draft.groupes = groupes;
    draft.pool = [];
    renderEditor();
  }

  // v8.29.0 : reprend les groupes de la dernière séance antérieure.
  // Utilisable à tout moment (notamment quand une prépa existe déjà aujourd'hui vide).
  function applyReuseLast() {
    if (!draft) return;
    const store = loadSessions();
    const lastPrep = findLastPreparation(store, draft.cat, draft.date);
    if (!lastPrep || !lastPrep.groupes?.length) {
      toast('Aucune séance précédente avec des groupes à reprendre.');
      return;
    }
    const validPids = new Set(sortedPlayers(draft.cat));
    const presentSet = new Set(draft.presentPids);
    const reusedGroupes = lastPrep.groupes.map(g => ({
      teams: (g.teams || [[], []]).map(t =>
        (Array.isArray(t) ? t : []).filter(pid => validPids.has(pid) && presentSet.has(pid))
      )
    }));
    const assigned = new Set();
    reusedGroupes.forEach(g => g.teams.forEach(t => t.forEach(pid => assigned.add(pid))));
    draft.groupes = reusedGroupes;
    draft.nbGroupes = reusedGroupes.length || draft.nbGroupes;
    draft.pool = draft.presentPids.filter(pid => !assigned.has(pid));
    toast(`📋 Groupes repris de la séance du ${formatDateFr(lastPrep._date)}`);
    renderEditor();
  }

  /* ── Import image séance ────────────────────────────── */

  // v8.55.0 : redimensionne (côté max 1600px, lisible en A4), fond blanc, WebP/JPEG.
  // Renvoie l'original si la compression ne fait pas gagner au moins 10 %.
  const IMG_MAX_SIDE = 1600;
  const IMG_QUALITY = 0.82;
  function compressDataUrl(dataUrl) {
    return new Promise(resolve => {
      if (!/^data:image\//.test(dataUrl || '')) return resolve(dataUrl);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth, hh = img.naturalHeight;
          if (!w || !hh) return resolve(dataUrl);
          const r = Math.min(1, IMG_MAX_SIDE / Math.max(w, hh));
          w = Math.round(w * r); hh = Math.round(hh * r);
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = hh;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, hh);
          ctx.drawImage(img, 0, 0, w, hh);
          // WebP d'abord (~45 % de gain sur les captures), JPEG en repli (Safari
          // n'encode pas le WebP et renvoie du PNG) → on garde le plus léger.
          let best = dataUrl;
          ['image/webp', 'image/jpeg'].forEach(type => {
            const out = canvas.toDataURL(type, IMG_QUALITY);
            if (out.startsWith('data:' + type) && out.length < best.length) best = out;
          });
          resolve(best.length < dataUrl.length * 0.9 ? best : dataUrl);
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // v8.55.0 : migration unique — compresse les captures déjà stockées dans
  // cfb6_live_sessions_v1 (≈ 4,8 Mo sur 5,1 avant). Idempotent : ne traite que
  // les images ni JPEG ni WebP, ou > 400 Ko. Écriture en compare-and-swap : si la fiche
  // a changé pendant la compression, on ne touche pas.
  const LIVE_KEY = 'cfb6_live_sessions_v1';
  const IMG_SRC_RE = /src="(data:image\/[^"]+)"/;
  function needsCompression(src) {
    return !/^data:image\/(jpeg|webp)/.test(src) || src.length > 400000;
  }
  async function compressStoredImages() {
    let store;
    try { store = JSON.parse(localStorage.getItem(LIVE_KEY) || '{}') || {}; } catch { return { done: 0 }; }
    const jobs = [];
    Object.keys(store).forEach(cat => {
      Object.keys(store[cat] || {}).forEach(date => {
        const html = store[cat][date]?.preparation?.contenuHtml;
        const m = typeof html === 'string' && html.match(IMG_SRC_RE);
        if (m && needsCompression(m[1])) jobs.push({ cat, date, html, src: m[1] });
      });
    });
    if (!jobs.length) return { done: 0 };
    const results = [];
    for (const j of jobs) {
      const out = await compressDataUrl(j.src);
      if (out !== j.src) results.push({ ...j, newHtml: j.html.replace(j.src, out) });
    }
    if (!results.length) return { done: 0 };
    // Relecture fraîche juste avant écriture
    let fresh;
    try { fresh = JSON.parse(localStorage.getItem(LIVE_KEY) || '{}') || {}; } catch { return { done: 0 }; }
    let done = 0, saved = 0;
    results.forEach(r => {
      const prep = fresh[r.cat]?.[r.date]?.preparation;
      if (prep && prep.contenuHtml === r.html) {
        prep.contenuHtml = r.newHtml;
        saved += r.html.length - r.newHtml.length;
        done++;
      }
    });
    if (done) localStorage.setItem(LIVE_KEY, JSON.stringify(fresh));
    return { done, saved };
  }
  function scheduleImageMigration() {
    // Après le bootstrap sync (pull) pour compresser la version à jour
    setTimeout(() => {
      compressStoredImages().then(r => {
        if (r.done) console.info(`[pre-seance] ${r.done} capture(s) compressée(s), −${Math.round(r.saved / 1024)} Ko`);
      }).catch(e => console.warn('[pre-seance] compression images :', e))
        // v8.71.0 : puis sortie des images vers IndexedDB (libère localStorage)
        .then(() => window.ImageStore?.migrateLocal?.())
        .then(r => { if (r?.moved) console.info(`[images] ${r.moved} image(s) déplacée(s) vers IndexedDB, −${Math.round((r.saved || 0) / 1024)} Ko`); })
        .catch(e => console.warn('[images] migration :', e))
        // v8.74.0 : le bandeau « presque plein » affiché au démarrage peut ne plus être vrai
        .then(() => window.BackupModule?.refreshStorageBanner?.())
        // v8.74.0 : nettoyage hebdo des images orphelines
        .then(() => window.ImageStore?.maybeCleanup?.())
        .then(r => { if (r?.deleted) console.info(`[images] ${r.deleted} image(s) orpheline(s) supprimée(s), −${Math.round((r.freed || 0) / 1024)} Ko`); })
        .catch(e => console.warn('[images] nettoyage :', e));
    }, 4000);
  }

  async function importImage(file) {
    if (!file || !draft) return;
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|gif|webp)$/i.test(file.name)) {
      toast('Format non supporté — utilise une image (PNG/JPG)');
      return;
    }
    draft.contenuFile = file.name;
    try {
      const rawUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      // v8.55.0 : compression (PNG brut = jusqu'à 500 Ko/séance → sync Supabase en 500)
      const dataUrl = await compressDataUrl(rawUrl);
      const inlineHtml = `<div class="ps-pdf-content-image"><img src="${dataUrl}" alt="Séance"></div>`;
      // v8.71.0 : l'image va dans IndexedDB, la fiche ne garde qu'une référence
      draft.contenuHtml = window.ImageStore ? await window.ImageStore.externalizeHtml(inlineHtml) : inlineHtml;
      toast('Image importée (' + file.name + ')');
      renderEditor();
    } catch (e) {
      toast('Import impossible : ' + e.message);
    }
  }

  function setObjectif(txt) {
    if (!draft) return;
    draft.objectif = txt || '';
    persistDraft();
  }
  function setTiming(txt) {
    if (!draft) return;
    draft.timing = txt || '';
    persistDraft();
  }

  // v8.44.0 : picker d'exercice depuis la bibliothèque
  let exPickerOpen = false;
  let exPickerSearch = '';
  let exPickerProc = '';   // v8.65.0 : filtre procédé ('' = tous)
  let exPickerTheme = '';  // v8.65.0 : filtre thème ('p:5' principe FFF · 't:tag')

  function openExPicker(theme) {
    exPickerOpen = true;
    exPickerSearch = '';
    exPickerProc = '';
    exPickerTheme = theme || '';
    renderExPicker();
  }

  // v8.66.0 : « À reprendre » — prioritaires / cycle pas travaillés depuis 3 semaines (ou jamais).
  function renderPrincipleAlerts() {
    if (!draft || !window.SeasonPlanModule?.alertsForSession) return '';
    let alerts = [];
    try { alerts = window.SeasonPlanModule.alertsForSession(draft.cat, draft.date, draft.selectedPrincipleNums || []); }
    catch (e) { console.warn('[pre-seance] alertes principes', e); return ''; }
    if (!alerts.length) return '';
    return `
      <div class="ps-pr-alerts">
        <div class="ps-pr-alerts-head">⚠ À reprendre</div>
        ${alerts.map(a => `
          <div class="ps-pr-alert">
            <div class="ps-pr-alert-txt">
              <strong>#${a.num}</strong> ${h(principleLabelOf(a.num))}
              <small>${a.reason === 'never' ? 'pas encore travaillé cette saison' : `dernière fois il y a ${a.days} j (${h(formatDateFr(a.lastDate))})`}${a.priority ? ' · prioritaire' : ''}${a.planned ? ' · 📌 cycle' : ''}</small>
            </div>
            <div class="ps-pr-alert-btns">
              <button class="ps-btn" type="button" data-pre-action="toggle-principe" data-num="${a.num}">☐ Cocher</button>
              <button class="ps-btn" type="button" data-pre-action="open-ex-picker" data-theme="p:${a.num}">📚 Exos</button>
            </div>
          </div>`).join('')}
      </div>`;
  }

  function closeExPicker() {
    exPickerOpen = false;
    const el = document.getElementById('ex-picker-root');
    if (el) el.innerHTML = '';
  }

  // v8.58.0 : exos suggérés (principes cochés, cycle, prioritaires peu travaillés)
  function draftSuggestions() {
    if (!draft) return [];
    try {
      return window.SeasonPlanModule?.suggestForSession?.(
        draft.cat, draft.date, draft.selectedPrincipleNums || [], draft.exercises || []) || [];
    } catch (e) { console.warn('[pre-seance] suggestions :', e); return []; }
  }
  function principleLabelOf(n) {
    return (window.FFF_PRINCIPLES || []).find(p => p.num === Number(n))?.label || '';
  }
  function renderSuggestReasons(sg) {
    const chip = (cls, txt, n) => `<span class="ex-sugg-chip ex-sugg-chip--${cls}" title="${h('#' + n + ' ' + principleLabelOf(n))}">${txt}</span>`;
    const parts = sg.reasons.map(r =>
      r.type === 'selected' ? chip('sel', '✓ #' + r.num + ' coché', r.num)
      : r.type === 'planned' ? chip('plan', '📌 #' + r.num + ' cycle', r.num)
      : chip('gap', '⚠ #' + r.num + ' peu travaillé', r.num));
    if (sg.recent) parts.push('<span class="ex-sugg-chip ex-sugg-chip--recent" title="Déjà utilisé ces 2 dernières semaines">↺ récent</span>');
    return `<div class="ex-sugg-reasons">${parts.join('')}</div>`;
  }

  function renderExPicker() {
    let el = document.getElementById('ex-picker-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ex-picker-root';
      document.body.appendChild(el);
    }
    if (!exPickerOpen) { el.innerHTML = ''; return; }

    const lib = window.ExercisesLibrary;
    if (!lib) {
      el.innerHTML = '<div class="modal-overlay" data-pre-action="close-ex-picker"><div class="modal-box" style="max-width:400px"><div class="modal-head"><h3>Bibliothèque indisponible</h3></div><p style="padding:20px">Le module bibliothèque n\'est pas chargé.</p></div></div>';
      return;
    }
    const cat = draft?.cat;
    const catAll = lib.getAll({ cat });
    const procs = lib.PROCEDES || [];
    const themes = lib.themeOptions ? lib.themeOptions(catAll) : [];
    const procCount = k => catAll.filter(e => lib.procedeOf(e) === k).length;
    const pr = window.FFF_PRINCIPLES || [];

    el.innerHTML = `
      <div class="modal-overlay" data-pre-action="close-ex-picker-backdrop">
        <div class="modal-box" style="max-width:640px;max-height:86vh;display:flex;flex-direction:column"
             data-pre-action="noop">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Bibliothèque</div>
              <h3>📚 Choisis un exercice</h3>
            </div>
            <button class="modal-close" type="button" data-pre-action="close-ex-picker">×</button>
          </div>
          <div class="ex-pick-filters">
            <input type="search" class="ex-search" placeholder="🔍 Rechercher (titre, consigne, thème)…"
                   value="${h(exPickerSearch)}" data-pre-action="ex-picker-search" autocomplete="off">
            <div class="ex-pick-procs" role="group" aria-label="Procédé">
              <button type="button" class="ex-pick-chip ${exPickerProc ? '' : 'on'}" data-pre-action="ex-picker-proc" data-val="">Tous</button>
              ${procs.map(p => {
                const n = procCount(p.key);
                return `<button type="button" class="ex-pick-chip ${exPickerProc === p.key ? 'on' : ''}" ${n ? '' : 'disabled'}
                          data-pre-action="ex-picker-proc" data-val="${p.key}">${p.icon} ${h(p.label)} <small>${n}</small></button>`;
              }).join('')}
            </div>
            <select class="ex-pick-theme" data-pre-action="ex-picker-theme" aria-label="Thème">
              <option value="">🎯 Tous les thèmes</option>
              <optgroup label="Principes FFF">
                ${pr.map(p => `<option value="p:${p.num}" ${exPickerTheme === 'p:' + p.num ? 'selected' : ''}>#${p.num} ${h(p.label)}</option>`).join('')}
              </optgroup>
              ${themes.length ? `<optgroup label="Thèmes">
                ${themes.map(o => `<option value="t:${h(o.key)}" ${exPickerTheme === 't:' + o.key ? 'selected' : ''}>${h(o.label)} (${o.count})</option>`).join('')}
              </optgroup>` : ''}
            </select>
          </div>
          <div style="flex:1;overflow-y:auto" id="ex-pick-results">${exPickerResultsHtml()}</div>
          <div class="modal-footer">
            <span class="ps-info" id="ex-pick-count"></span>
            <button class="btn btn-ghost" type="button" data-pre-action="close-ex-picker">Annuler</button>
          </div>
        </div>
      </div>`;
    updateExPickerCount();
  }

  function exPickerFiltered() {
    const lib = window.ExercisesLibrary;
    const all = lib.getAll({ cat: draft?.cat, search: exPickerSearch });
    return lib.filterExercises ? lib.filterExercises(all, { procede: exPickerProc, theme: exPickerTheme }) : all;
  }
  function updateExPickerCount() {
    const c = document.getElementById('ex-pick-count');
    if (!c) return;
    const n = exPickerFiltered().length;
    const cat = draft?.cat;
    c.textContent = `${n} exo${n > 1 ? 's' : ''} ${cat ? '(' + ((window.CAT_LABELS?.[cat] || cat).toUpperCase()) + ')' : ''}`;
  }
  // Recherche : on ne remplace que la liste → le champ garde le focus pendant la frappe.
  function refreshExPickerResults() {
    const box = document.getElementById('ex-pick-results');
    if (!box) return renderExPicker();
    box.innerHTML = exPickerResultsHtml();
    updateExPickerCount();
  }

  function exPickerResultsHtml() {
    const lib = window.ExercisesLibrary;
    const all = exPickerFiltered();
    const filtering = !!(exPickerSearch || exPickerProc || exPickerTheme);
    const sugg = filtering ? [] : draftSuggestions();
    const suggHtml = filtering || !all.length ? '' : sugg.length ? `
      <div class="ex-sugg">
        <div class="ex-sugg-head">💡 Suggérés pour aujourd'hui
          <small>d'après les principes cochés, le cycle en cours et les prioritaires peu travaillés</small></div>
        <div class="ex-picker-list">
          ${sugg.map(sg => `
            <button type="button" class="ex-picker-item ex-picker-item--sugg"
                    data-pre-action="ex-picker-select" data-id="${h(sg.ex.id)}">
              <div class="ex-picker-item-head">
                <strong>${h(sg.ex.title)}</strong>
                <span class="ex-picker-item-duree">${sg.ex.duree || '—'}'</span>
              </div>
              ${renderSuggestReasons(sg)}
            </button>`).join('')}
        </div>
      </div>
      <div class="ex-sugg-all">Toute la bibliothèque</div>`
    : `<p class="ex-sugg-empty">💡 Pas de suggestion : coche les principes du jour (ou définis un cycle dans le Plan de saison) et renseigne les principes FFF de tes exos.</p>`;

    if (!all.length) {
      return `<div style="padding:30px 20px;text-align:center;color:#64748b">
        ${filtering
          ? 'Aucun exo ne correspond à ces filtres.' + (exPickerProc || exPickerTheme ? '<br><br><button class="btn btn-ghost" type="button" data-pre-action="ex-picker-reset">Effacer les filtres</button>' : '')
          : 'Aucun exercice en bibliothèque pour cette catégorie.<br><br>Ajoute-en depuis le menu ⋯ → 📚 Bibliothèque.'}
      </div>`;
    }
    return suggHtml + `
      <div class="ex-picker-list">
        ${all.map(ex => `
          <button type="button" class="ex-picker-item"
                  data-pre-action="ex-picker-select" data-id="${h(ex.id)}">
            <div class="ex-picker-item-head">
              ${ex.photo ? `<img class="ex-picker-thumb" src="${ex.photo}" alt="">` : ''}
              <strong>${h(ex.title)}</strong>
              <span class="ex-picker-item-duree">${ex.duree || '—'}'</span>
            </div>
            <div class="ex-picker-item-meta">
              ${lib.procedeBadge ? lib.procedeBadge(ex) : ''}
              ${(ex.principes || []).map(n => `<span class="ex-picker-pr" title="${h(principleLabelOf(n))}">#${n}</span>`).join('')}
              ${ex.theme ? `<span class="ex-picker-item-theme">${h(ex.theme)}</span>` : ''}
            </div>
            ${ex.consigne ? `<div class="ex-picker-item-consigne">${h(ex.consigne.slice(0, 120))}${ex.consigne.length > 120 ? '…' : ''}</div>` : ''}
          </button>
        `).join('')}
      </div>`;
  }

  function importExerciseToTiming(id) {
    if (!draft) return;
    const lib = window.ExercisesLibrary;
    if (!lib) return;
    const ex = lib.getById(id);
    if (!ex) return;
    // Ajoute une ligne dans timing : "Titre : durée min"
    const line = (ex.title || 'Exercice') + ' · ' + (ex.duree || 20) + ' min';
    draft.timing = draft.timing
      ? draft.timing.replace(/\s*$/, '') + '\n' + line
      : line;
    // v8.49.0 : stocke aussi l'ID dans draft.exercises pour affichage détaillé dans la fiche
    if (!Array.isArray(draft.exercises)) draft.exercises = [];
    draft.exercises.push(id);
    lib.markAsUsed(id);
    persistDraft();
    renderEditor();
    toast('📚 Exercice importé : ' + ex.title);
  }

  function removeImportedExercise(index) {
    if (!draft || !Array.isArray(draft.exercises)) return;
    draft.exercises.splice(index, 1);
    persistDraft();
    renderEditor();
    toast('🗑 Exercice retiré');
  }
  function setRappels(txt) {
    if (!draft) return;
    draft.rappels = txt || '';
    persistDraft();
  }

  /* ── Éditeur (modal) avec drag & drop ───────────────── */

  function renderEditor() {
    // Auto-save à chaque render (donc à chaque modification)
    persistDraft();

    let root = document.querySelector('#pre-seance-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'pre-seance-root';
      document.body.appendChild(root);
    }
    if (!draft) { root.innerHTML = ''; return; }

    // Sauvegarder position de scroll avant re-render (sinon retour tout en haut à chaque clic)
    const prevScroll = root.querySelector('.ps-scroll')?.scrollTop || 0;
    const prevListScroll = root.querySelector('.ps-players-fast-list')?.scrollTop || 0;

    const cat = draft.cat;
    const catLbl = (window.CAT_LABELS?.[cat] || cat).toUpperCase();

    root.innerHTML = `
      <div class="modal-overlay" data-pre-action="close-if-backdrop">
        <div class="modal-box modal-box--xl ps-box">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Préparation ${h(catLbl)}</div>
              <h3>🖨 Fiche pré-séance — ${h(draft.date)}</h3>
            </div>
            <button class="modal-close" type="button" data-pre-action="close">×</button>
          </div>

          <div class="ps-scroll">

            <!-- Barre de config compacte en haut -->
            <section class="ps-config-bar">
              <div class="ps-config-row">
                <label class="ps-label">Groupes</label>
                <div class="ps-btn-group">
                  ${[2,3,4,5,6].map(n => `
                    <button class="ps-btn ${draft.nbGroupes === n ? 'on' : ''}"
                            type="button" data-pre-action="set-nb" data-n="${n}">${n}</button>
                  `).join('')}
                </div>
                <span class="ps-config-sep">·</span>
                <label class="ps-label">Répartition</label>
                <div class="ps-btn-group">
                  <button class="ps-btn" type="button" data-pre-action="reset">Vider</button>
                  <button class="ps-btn" type="button" data-pre-action="random">🎲 Aléatoire</button>
                  <button class="ps-btn" type="button" data-pre-action="by-team">👥 Par équipe</button>
                  <button class="ps-btn ps-btn-reuse" type="button" data-pre-action="reuse-last"
                          title="Reprend la composition des groupes de la dernière séance">
                    📋 Reprendre dernière séance
                  </button>
                </div>
                <span class="ps-config-sep">·</span>
                <label class="ps-file-btn ps-file-btn-inline">
                  📸 Image de séance
                  <input type="file" accept="image/*" hidden data-pre-action="import-image">
                </label>
                ${draft.contenuFile ? `<span class="ps-file-info">🖼 ${h(draft.contenuFile)}</span>` : ''}
              </div>
              <p class="ps-hint">💡 <strong>Mode rapide</strong> : clique sur une Équipe (A verte ou B bleue) dans un groupe → elle devient active → clique les joueurs à ajouter. Ou glisse-dépose classique.</p>
            </section>

            <!-- Grille 4 champs 2x2 -->
            <!-- v8.66.1 : à gauche objectif + timing + rappels, à droite principes -->
            <div class="ps-fields-grid">
              <div class="ps-fields-col">
                <section class="ps-panel ps-field-panel ps-field-objectif">
                  <h4>🎯 Objectif spécifique</h4>
                  <textarea class="ps-textarea" rows="2"
                            placeholder="Ex: Améliorer la circulation du ballon en supériorité numérique..."
                            data-pre-action="set-objectif">${h(draft.objectif)}</textarea>
                </section>

                <section class="ps-panel ps-field-panel ps-field-timing">
                  <h4>⏱ Timing de la séance
                    <button class="ps-btn ps-btn-import-ex" type="button"
                            data-pre-action="open-ex-picker"
                            title="Importer un exercice depuis ta bibliothèque">
                      📚 Importer un exo${(() => { const n = draftSuggestions().length; return n ? ` <span class="ps-sugg-badge" title="${n} exo${n > 1 ? 's' : ''} de ta bibliothèque couvre${n > 1 ? 'nt' : ''} les principes visés">💡 ${n}</span>` : ''; })()}
                    </button>
                  </h4>
                  <textarea class="ps-textarea" rows="5"
                            placeholder="Une phase par ligne, ex: Échauffement · 10 min"
                            data-pre-action="set-timing">${h(draft.timing)}</textarea>
                  ${(() => {
                    const ids = Array.isArray(draft.exercises) ? draft.exercises : [];
                    if (!ids.length || !window.ExercisesLibrary) return '';
                    const lib = window.ExercisesLibrary;
                    const exs = ids.map((id, i) => ({ ex: lib.getById(id), i })).filter(x => x.ex);
                    if (!exs.length) return '';
                    return `
                      <div class="ps-imported-exos">
                        <div class="ps-imported-exos-label">📚 Exos importés (apparaîtront sur la fiche) :</div>
                        <ul class="ps-imported-exos-list">
                          ${exs.map(({ ex, i }) => `
                            <li>
                              <span class="ps-imported-exo-title">${h(ex.title)}</span>
                              <span class="ps-imported-exo-duree">${ex.duree || '—'}'</span>
                              ${ex.photo ? '<span class="ps-imported-exo-photo-flag" title="Photo incluse">📸</span>' : ''}
                              <button class="ps-imported-exo-remove" type="button"
                                      data-pre-action="remove-imported-ex" data-idx="${i}"
                                      title="Retirer cet exo de la fiche">×</button>
                            </li>`).join('')}
                        </ul>
                      </div>`;
                  })()}
                </section>

                <section class="ps-panel ps-field-panel ps-field-rappels">
                  <h4>⚠ Rappels du jour</h4>
                  <textarea class="ps-textarea" rows="3"
                            placeholder="Ex: Rendre les nouveaux maillots, penser au retour de blessure de X..."
                            data-pre-action="set-rappels">${h(draft.rappels)}</textarea>
                </section>
              </div>

              <section class="ps-panel ps-field-panel ps-field-principes">
                <h4>🎯 Principes travaillés ${draft.date < todayIso() ? '' : 'aujourd\'hui'}
                  <small>(${(draft.selectedPrincipleNums || []).length}/${draft.principes.length})</small>
                </h4>
                ${renderPrincipleAlerts()}
                ${draft.principes.length ? `
                  <div class="ps-principes-actions">
                    <button class="ps-btn" type="button" data-pre-action="all-principes">Tout cocher</button>
                    <button class="ps-btn" type="button" data-pre-action="none-principes">Tout décocher</button>
                  </div>
                  <ul class="ps-principes-toggle-list">
                    ${draft.principes.map(it => {
                      const num = it.principleNum;
                      const on = (draft.selectedPrincipleNums || []).includes(num);
                      return `<li>
                        <button class="ps-principe-toggle ${on ? 'on' : ''}" type="button"
                                data-pre-action="toggle-principe" data-num="${num}">
                          ${on ? '✓' : '☐'} <strong>#${num || '?'}</strong>
                          <span class="ps-principe-toggle-label">${h(it.criterion || it.label || '')}</span>
                          ${it.planned ? '<span class="ps-principe-planned" title="Prévu dans le cycle en cours">📌 cycle</span>' : ''}
                          ${it.objective ? `<div class="ps-principe-toggle-obj">🎯 ${h(it.objective)}</div>` : ''}
                        </button>
                      </li>`;
                    }).join('')}
                  </ul>
                ` : `
                  <p class="ps-hint">Aucun principe disponible.</p>
                `}
                <button class="ps-btn" type="button" data-pre-action="open-season-plan"
                        title="Voir les principes prévus / travaillés sur la saison">🗓 Plan de saison</button>
              </section>
            </div>

            <!-- v8.37.0 : bandeau Équipe active quand mode clic-rapide -->
            ${activeSlot ? `
              <div class="ps-active-banner">
                <span>🎯 Équipe active : <strong>Groupe ${activeSlot.gi + 1} · ${TEAM_COLORS[activeSlot.ti]?.label || 'Équipe'}</strong> — clique les joueurs ci-dessous pour les ajouter</span>
                <button class="ps-active-cancel" type="button" data-pre-action="set-active-slot" data-group="${activeSlot.gi}" data-team="${activeSlot.ti}">Désactiver</button>
              </div>
            ` : ''}

            <!-- Sélection des présents (tous les joueurs de la catégorie, toggle) -->
            <section class="ps-presents-section">
              <div class="ps-presents-head">
                <h4>👥 Joueurs présents à la séance <span class="ps-presents-count">${draft.presentPids.length}/${sortedPlayers(draft.cat).length}</span></h4>
                <div class="ps-presents-actions">
                  <button class="ps-btn" type="button" data-pre-action="all-presents">Tout cocher</button>
                  <button class="ps-btn" type="button" data-pre-action="none-presents">Tout décocher</button>
                  ${(() => {
                    const lp = lastPresents(loadSessions(), draft.cat, draft.date);
                    return lp ? `<button class="ps-btn" type="button" data-pre-action="last-presents"
                      title="Cocher les ${lp.pids.length} présents de la séance du ${h(formatDateFr(lp.date))}${lp.source === 'terrain' ? ' (pointage Mode Terrain)' : ''}">↺ Comme le ${h(formatDateFr(lp.date))}</button>` : '';
                  })()}
                </div>
              </div>
              <div class="ps-presents-tools">
                <input type="search" class="ps-player-search" placeholder="🔍 Chercher un joueur (Entrée = le cocher)"
                       value="${h(playerSearch)}" data-pre-action="player-search" autocomplete="off" enterkeyhint="done">
                <div class="ps-presence-view" role="group" aria-label="Afficher">
                  ${[['', 'Tous'], ['present', '✓ Présents'], ['absent', '○ Absents']].map(([k, l]) =>
                    `<button type="button" class="ps-team-chip ${presenceView === k ? 'on' : ''}" data-pre-action="presence-view" data-val="${k}">${l}</button>`).join('')}
                </div>
              </div>
              <p class="ps-hint ps-presents-hint">Touche le nom d'un joueur pour le marquer présent / absent. Le menu à droite le place dans un groupe.</p>
              ${(() => {
                const teams = (window.CLUB_DATA?.categories?.[draft.cat]?.teams) || [];
                if (!teams.length) return '';
                return `
                  <div class="ps-team-filter" role="tablist" aria-label="Filtrer par équipe">
                    <button class="ps-team-chip ${teamFilter === '' ? 'on' : ''}" type="button"
                            data-pre-action="filter-team" data-team="">Toutes</button>
                    ${teams.map(t => `
                      <button class="ps-team-chip ${teamFilter === t ? 'on' : ''}" type="button"
                              data-pre-action="filter-team" data-team="${h(t)}">${h(t)}</button>`).join('')}
                    <button class="ps-team-chip ps-team-chip-nt ${teamFilter === '__none__' ? 'on' : ''}" type="button"
                            data-pre-action="filter-team" data-team="__none__" title="Joueurs sans équipe renseignée">Sans équipe</button>
                  </div>`;
              })()}
              <!-- v8.38.0 : liste joueurs avec dropdown rapide (option 3) -->
              <div class="ps-players-fast-list">
                ${(() => {
                  const all = sortedPlayers(draft.cat);
                  const byTeam = teamFilter === '' ? all
                    : teamFilter === '__none__' ? all.filter(pid => !playerTeam(pid, draft.cat))
                    : all.filter(pid => playerTeam(pid, draft.cat) === teamFilter);
                  const filtered = byTeam.filter(pid => presenceView === ''
                    || (presenceView === 'present') === draft.presentPids.includes(pid));
                  if (!filtered.length) {
                    return `<div class="ps-pool-empty">Aucun joueur dans ce filtre.</div>`;
                  }
                  // (la recherche masque les lignes sans re-render : voir applyPlayerSearch)
                  return filtered.map(renderPlayerRow).join('');
                })()}
              </div>
            </section>

            <!-- v8.38.1 : section "Pool non affectés" retirée - redondante avec le dropdown
                 par joueur (option "👥 Présent (pool)"). Les joueurs non affectés restent
                 visibles dans la liste principale avec le dropdown correspondant. -->

            <!-- Grille des groupes -->
            <section class="ps-groups-section">${renderGroupsSection()}
            </section>

          </div>

          <div class="modal-footer ps-footer" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
            <span class="ps-info">${draft.presentPids.length} présent${draft.presentPids.length > 1 ? 's' : ''} · ${checkedPrincipesCount()} principe${checkedPrincipesCount() > 1 ? 's' : ''} FFF</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-ghost" type="button" data-pre-action="close">Annuler</button>
              <button class="btn btn-primary" type="button" data-pre-action="print">🖨 Générer le PDF</button>
              ${draft.date < todayIso() ? '' : `<button class="btn" type="button" data-pre-action="launch-terrain"
                      style="background:#dc2626;color:white;font-weight:700;border:none;box-shadow:0 2px 8px rgba(220,38,38,.35)"
                      title="Démarre la séance au coup d'envoi — obligatoire pour que la jonglerie, les objectifs et les présences soient sauvegardés dans les bilans">
                ⚽ Au coup d'envoi : Lancer Mode Terrain
              </button>`}
            </div>
          </div>
        </div>
      </div>`;

    // Attacher les listeners drag & drop (une fois par render)
    attachDnD();

    // Restaurer la position de scroll (évite le retour en haut à chaque clic)
    const scrollEl = root.querySelector('.ps-scroll');
    if (scrollEl && prevScroll > 0) scrollEl.scrollTop = prevScroll;
    const listEl = root.querySelector('.ps-players-fast-list');
    if (listEl && prevListScroll > 0) listEl.scrollTop = prevListScroll;
  }

  function renderDraggableChip(pid, source, slotPoste) {
    // slotPoste : poste imposé par la compo tactique selon la position du joueur
    // dans l'équipe (ex: 1er = GB, 2e = DC, 3e = DC… pour 1-2-4-1).
    // Pour les joueurs du pool ou si pas de compo, slotPoste est vide.
    const posteTag = slotPoste
      ? `<span class="ps-chip-poste">${h(slotPoste)}</span>` : '';
    return `<div class="ps-dnd-chip" draggable="true"
              data-pid="${h(pid)}" data-source="${h(source)}">
      ${posteTag}<span class="ps-chip-name">${h(playerLabel(pid, draft.cat))}</span>
    </div>`;
  }

  /* ── Compositions tactiques (foot à 8 pour U11/U13) ─────────── */

  const FORMATIONS = {
    '1-2-4-1': { label: '1-2-4-1', postes: ['GB','DC','DC','MD','MG','MC','MC','BU'] },
    '1-2-3-2': { label: '1-2-3-2', postes: ['GB','DC','DC','MD','MG','MC','BU','BU'] },
    '1-3-3-1': { label: '1-3-3-1', postes: ['GB','DCD','DC','DCG','MD','MG','MC','BU'] },
  };

  function getFormation(gi, ti) {
    const g = draft.groupes[gi];
    if (!g.formations) g.formations = {};
    return g.formations[ti] || '';
  }
  function setFormation(gi, ti, key) {
    const g = draft.groupes[gi];
    if (!g.formations) g.formations = {};
    g.formations[ti] = key || '';
    persistDraft();
    renderEditor();
  }

  function renderGroupCard(g, gi) {
    // v8.37.3 : couleur distincte par groupe dans le header
    const groupC = GROUP_COLORS[gi % GROUP_COLORS.length];
    return `
      <article class="ps-group-card" style="border-top:4px solid ${groupC.bg}">
        <header class="ps-group-head" style="background:${groupC.soft}">
          <strong style="color:${groupC.bg}">Groupe ${gi + 1}</strong>
          <span class="ps-group-count">${g.teams[0].length + g.teams[1].length} joueur${(g.teams[0].length + g.teams[1].length) > 1 ? 's' : ''}</span>
        </header>
        <div class="ps-group-teams">
          ${g.teams.map((team, ti) => {
            const c = TEAM_COLORS[ti];
            const showFormation = draft.cat === 'u11' || draft.cat === 'u13';
            const curFormation = showFormation ? getFormation(gi, ti) : '';
            const slotPostes = (showFormation && curFormation && FORMATIONS[curFormation])
              ? FORMATIONS[curFormation].postes : [];
            const formationPicker = showFormation ? `
              <div class="ps-formation-row">
                <label class="ps-formation-label">Compo :</label>
                <select class="ps-formation-sel" data-pre-action="set-formation"
                        data-group="${gi}" data-team="${ti}">
                  <option value="">Libre</option>
                  ${Object.keys(FORMATIONS).map(k => `
                    <option value="${k}" ${curFormation === k ? 'selected' : ''}>${h(FORMATIONS[k].label)}</option>`).join('')}
                </select>
              </div>
            ` : '';
            // v8.37.0 : équipe cliquable → active le mode clic-rapide
            const isActive = activeSlot && activeSlot.gi === gi && activeSlot.ti === ti;
            return `
              <div class="ps-team-box ps-team-${c.key} ${isActive ? 'ps-team-active' : ''}"
                   data-drop-zone="team" data-group="${gi}" data-team="${ti}"
                   data-pre-action="set-active-slot"
                   style="background:${c.bg}20; border-color:${isActive ? '#10b981' : c.bg}; ${isActive ? 'box-shadow:0 0 0 3px #10b981, 0 4px 12px rgba(16,185,129,0.25);' : ''}">
                <div class="ps-team-head" style="background:${c.bg}; color:${c.text}">
                  ${c.label} <span class="ps-team-count">(${team.length})</span>
                  ${isActive ? '<span class="ps-team-active-badge">🎯 Active</span>' : ''}
                </div>
                ${formationPicker}
                <div class="ps-team-chips">
                  ${team.map((pid, pi) => renderDraggableChip(pid, 'team-' + gi + '-' + ti, slotPostes[pi] || '')).join('') ||
                    (isActive ? '<div class="ps-team-empty">✅ Clique les joueurs</div>' : '<div class="ps-team-empty">Dépose ici</div>')}
                </div>
              </div>`;
          }).join('')}
        </div>
      </article>`;
  }

  /* ── Drag & drop ────────────────────────────────────── */

  let draggedPid = null;

  function attachDnD() {
    const root = document.querySelector('#pre-seance-root');
    if (!root) return;

    // Sur chaque chip draggable
    root.querySelectorAll('.ps-dnd-chip').forEach(chip => {
      if (chip.dataset.dndBound) return;
      chip.dataset.dndBound = '1';
      chip.addEventListener('dragstart', e => {
        draggedPid = chip.dataset.pid;
        e.dataTransfer.effectAllowed = 'move';
        chip.classList.add('dragging');
      });
      chip.addEventListener('dragend', () => {
        draggedPid = null;
        chip.classList.remove('dragging');
        root.querySelectorAll('.drop-hover').forEach(el => el.classList.remove('drop-hover'));
      });
    });

    // Sur chaque zone de drop
    root.querySelectorAll('[data-drop-zone]').forEach(zone => {
      if (zone.dataset.dndBound) return;
      zone.dataset.dndBound = '1';
      zone.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        zone.classList.add('drop-hover');
      });
      zone.addEventListener('dragleave', () => {
        zone.classList.remove('drop-hover');
      });
      zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('drop-hover');
        if (!draggedPid) return;
        const kind = zone.dataset.dropZone;
        if (kind === 'pool') {
          movePlayer(draggedPid, -1, 0);
        } else if (kind === 'team') {
          movePlayer(draggedPid, parseInt(zone.dataset.group, 10), parseInt(zone.dataset.team, 10));
        }
      });
    });
  }

  /* ── Actions dispatcher ─────────────────────────────── */

  function handleAction(el, e) {
    if (!draft && el.dataset.preAction !== 'open') return false;
    const a = el.dataset.preAction;
    if (!a) return false;

    if (a === 'close') { close(); return true; }
    if (a === 'close-if-backdrop') { if (e && e.target === el) close(); return true; }
    if (a === 'launch-terrain') {
      // PROTECTION #2 : ferme la pré-séance et ouvre le Mode Terrain d'un clic.
      // Garantit que startedAt sera écrit et que la séance comptera dans les bilans.
      close();
      setTimeout(() => window.LiveTrainingModule?.open?.(), 100);
      return true;
    }
    if (a === 'set-nb') { setNbGroupes(parseInt(el.dataset.n, 10)); return true; }
    if (a === 'reset') { resetRepartition(); return true; }
    if (a === 'random') { applyRandom(); return true; }
    if (a === 'by-team') { applyByTeam(); return true; }
    if (a === 'reuse-last') { applyReuseLast(); return true; }
    if (a === 'toggle-present') { togglePresent(el.dataset.pid); return true; }
    if (a === 'set-player-slot') {
      // v8.38.0 : dropdown rapide — change le groupe/équipe ou l'absence d'un joueur
      setPlayerSlotFromDropdown(el.dataset.pid, el.value);
      return true;
    }
    if (a === 'set-active-slot') {
      // v8.37.0 : clic sur une Équipe (A ou B) d'un groupe = l'active pour placer les joueurs
      // On évite la propagation si on clic sur un chip joueur à l'intérieur
      if (el.closest('.ps-chip-drag') || el.closest('.ps-formation-sel')) return false;
      const gi = el.dataset.group;
      const ti = el.dataset.team;
      if (gi !== undefined && ti !== undefined) {
        setActiveSlot(gi, ti);
        return true;
      }
      return false;
    }
    if (a === 'all-presents') { setAllPresents(true); return true; }
    if (a === 'none-presents') { setAllPresents(false); return true; }
    if (a === 'last-presents') {
      const lp = lastPresents(loadSessions(), draft.cat, draft.date);
      if (lp) { setPresents(lp.pids); toast(`↺ ${draft.presentPids.length} présents repris du ${formatDateFr(lp.date)}`); }
      return true;
    }
    if (a === 'player-search') {
      playerSearch = el.value || '';
      applyPlayerSearch();
      return true;
    }
    if (a === 'presence-view') {
      presenceView = el.dataset.val || '';
      renderEditor();
      return true;
    }
    if (a === 'filter-team') {
      teamFilter = el.dataset.team || '';
      renderEditor();
      return true;
    }
    if (a === 'set-formation') {
      const gi = parseInt(el.dataset.group, 10);
      const ti = parseInt(el.dataset.team, 10);
      setFormation(gi, ti, el.value);
      return true;
    }
    if (a === 'toggle-principe') { togglePrincipe(parseInt(el.dataset.num, 10)); return true; }
    if (a === 'all-principes') { setAllPrincipes(true); return true; }
    if (a === 'none-principes') { setAllPrincipes(false); return true; }
    // v8.50.0 : ouvre le Plan de saison par-dessus la fiche
    if (a === 'open-season-plan') { window.SeasonPlanModule?.open?.(draft?.cat); return true; }
    if (a === 'set-objectif') { setObjectif(el.value); return true; }
    if (a === 'set-timing') { setTiming(el.value); return true; }
    // v8.44.0 : picker exo biblio depuis la section timing de la pré-séance
    if (a === 'open-ex-picker') {
      openExPicker(el.dataset.theme || '');
      return true;
    }
    if (a === 'close-ex-picker') {
      closeExPicker();
      return true;
    }
    if (a === 'close-ex-picker-backdrop') {
      // Pattern live-training : si closest a remonté au modal-box (noop), on arrive pas ici.
      // Si on arrive ici, c'est que le clic est bien sur le backdrop lui-même.
      if (el.classList.contains('modal-overlay')) closeExPicker();
      return true;
    }
    if (a === 'noop') { return true; }
    if (a === 'ex-picker-search') {
      exPickerSearch = el.value || '';
      refreshExPickerResults();
      return true;
    }
    if (a === 'ex-picker-proc') {
      exPickerProc = exPickerProc === el.dataset.val ? '' : (el.dataset.val || '');
      renderExPicker();
      return true;
    }
    if (a === 'ex-picker-theme') {
      exPickerTheme = el.value || '';
      refreshExPickerResults();
      return true;
    }
    if (a === 'ex-picker-reset') {
      exPickerProc = ''; exPickerTheme = '';
      renderExPicker();
      return true;
    }
    if (a === 'ex-picker-select') {
      const id = el.dataset.id;
      importExerciseToTiming(id);
      closeExPicker();
      return true;
    }
    if (a === 'remove-imported-ex') {
      removeImportedExercise(parseInt(el.dataset.idx, 10));
      return true;
    }
    if (a === 'set-rappels') { setRappels(el.value); return true; }
    if (a === 'import-image') {
      const file = el.files?.[0];
      if (file) importImage(file);
      return true;
    }
    if (a === 'print') { generatePDF(); return true; }
    return false;
  }

  /* ── Génération PDF ─────────────────────────────────── */

  function generatePDF() {
    if (!draft) return;
    const cat = draft.cat;
    const catLbl = (window.CAT_LABELS?.[cat] || cat).toUpperCase();
    const dateLabel = new Date(draft.date + 'T00:00:00').toLocaleDateString('fr-FR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric'
    });

    // Logo conditionnel : U13 → GJ LSCA, sinon Louverné
    // v8.56.0 : fichiers assets/ (pdf-logos.js n'est plus chargé depuis v8.32 →
    // le logo était remplacé par un texte). URL absolue car la fenêtre d'impression
    // est un about:blank rempli par document.write.
    const logoFile = cat === 'u13' ? 'assets/logo-gj-lsca.png' : 'assets/logo-louverne-sports.png';
    const logoSrc = new URL(logoFile, location.href).href;
    const logoName = cat === 'u13' ? 'GJ LSCA' : 'Louverné Sports';

    // Groupes → HTML avec 2 équipes chacun + compo tactique + postes (U11/U13)
    const showPoste = cat === 'u11' || cat === 'u13';
    const groupesHtml = draft.groupes.map((g, gi) => {
      const totalJoueurs = g.teams[0].length + g.teams[1].length;
      return `<div class="ps-pdf-group">
        <div class="ps-pdf-group-head">Groupe ${gi + 1} <span>(${totalJoueurs})</span></div>
        <div class="ps-pdf-group-teams">
          ${g.teams.map((team, ti) => {
            const c = TEAM_COLORS[ti];
            const formKey = showPoste ? (g.formations?.[ti] || '') : '';
            const formation = formKey ? FORMATIONS[formKey] : null;
            const slotPostes = formation ? formation.postes : [];
            const formationHead = formation ? `
              <div class="ps-pdf-team-formation">
                <span class="ps-pdf-formation-name">${h(formation.label)}</span>
              </div>` : '';
            const players = team.map((pid, pi) => {
              const posteTag = slotPostes[pi]
                ? `<span class="ps-pdf-player-poste">${h(slotPostes[pi])}</span>`
                : '';
              return `<div class="ps-pdf-player">${posteTag}<span class="ps-pdf-player-name">${h(playerLabel(pid, cat))}</span></div>`;
            }).join('');
            return `<div class="ps-pdf-team" style="background:${c.bg}15; border-color:${c.bg}">
              <div class="ps-pdf-team-head" style="background:${c.bg}; color:${c.text}">${c.label}</div>
              ${formationHead}
              <div class="ps-pdf-team-list">${players || '<div class="ps-pdf-team-empty">—</div>'}</div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }).join('');

    // v8.49.0 : si pas de capture mais des exos importés, les afficher en cartes
    let contenuHtml;
    let exoPageHtml = '';
    if (draft.contenuHtml) {
      contenuHtml = draft.contenuHtml;
    } else if (Array.isArray(draft.exercises) && draft.exercises.length && window.ExercisesLibrary) {
      const lib = window.ExercisesLibrary;
      const exs = draft.exercises.map(id => lib.getById(id)).filter(Boolean);
      if (exs.length) {
        // v8.75.0 : si au moins un exo a une image → page 2 en A4 entière avec les schémas
        // en grand, EN PLUS de la demi-feuille pliée (qui garde ses images).
        const withImages = exs.some(exoImageSrc);
        const grid = (withPhoto) => `<div class="ps-pdf-exos" style="grid-template-columns: repeat(${exoGridCols(exs.length)}, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr)">
          ${exs.map((ex, i) => exoCardHtml(ex, i, withPhoto)).join('')}
        </div>`;
        contenuHtml = withImages
          ? grid(true) + '<div class="ps-pdf-see-p2">🖼 Schémas en grand en page 2</div>'
          : grid(true);
        if (withImages) {
          exoPageHtml = `
  <div class="ps-exo-page">
    <div class="ps-exo-page-head">
      <span class="ps-pdf-kicker">📝 Séance · ${h(catLbl)} · ${h(dateLabel)}</span>
      <span class="ps-exo-page-obj">${draft.objectif ? '🎯 ' + h(draft.objectif) : ''}</span>
    </div>
    <div class="ps-exo-page-body">${grid(true)}</div>
  </div>`;
        }
      } else {
        contenuHtml = `<div class="ps-pdf-empty-content">Aucune image de séance importée.<br>💡 Importe une capture d'écran de ta séance depuis l'éditeur.</div>`;
      }
    } else {
      contenuHtml = `<div class="ps-pdf-empty-content">Aucune image de séance importée.<br>💡 Importe une capture d'écran de ta séance ou des exos de la bibliothèque depuis l'éditeur.</div>`;
    }

    // Choix du nb de colonnes selon nb de groupes
    let gridCols = 2;
    if (draft.nbGroupes >= 5) gridCols = 3;
    if (draft.nbGroupes >= 7) gridCols = 4;

    const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Fiche pré-séance ${draft.date}</title>
<style>${buildPdfCss(gridCols)}</style></head>
<body>

  <div class="ps-fold-sheet">

    <!-- ═══ COLONNE GAUCHE : 4 blocs empilés (logo / header+objectif / groupes / timing+rappels) ═══ -->
    <div class="ps-fold-half ps-fold-left">

      <!-- Bloc 1 : LOGO en bandeau, plus grand -->
      <div class="ps-block ps-block-logo">
        ${logoSrc
          ? `<img src="${logoSrc}" class="ps-block-logo-img" alt="${h(logoName)}">`
          : `<div class="ps-block-logo-placeholder">${h(logoName)}</div>`}
        <div class="ps-block-logo-name">${h(logoName)}</div>
      </div>

      <!-- Bloc 2 : ENTÊTE + OBJECTIF + PRINCIPES FFF -->
      <div class="ps-block ps-block-head">
        <div class="ps-block-head-top">
          <div class="ps-block-head-title">
            <div class="ps-pdf-kicker">${h(logoName)} · ${h(catLbl)}</div>
            <h1>Fiche pré-séance</h1>
            <div class="ps-pdf-date">${h(dateLabel)}${draft.theme ? ' · <strong style="color:#009640">' + h(draft.theme) + '</strong>' : ''}</div>
          </div>
          <div class="ps-pdf-stats">
            <div class="ps-pdf-stat"><strong>${draft.presentPids.length}</strong><span>Prés.</span></div>
            <div class="ps-pdf-stat"><strong>${draft.nbGroupes}</strong><span>Grp.</span></div>
            <div class="ps-pdf-stat"><strong>${checkedPrincipesCount()}</strong><span>Prin.</span></div>
          </div>
        </div>

        <div class="ps-pdf-objectif-block">
          <div class="ps-pdf-objectif-icon">🎯</div>
          <div class="ps-pdf-objectif-body">
            <div class="ps-pdf-objectif-label">Objectif spécifique de la séance</div>
            <div class="ps-pdf-objectif-value">${h(draft.objectif) || '<em style="color:#d1fae5">Non défini</em>'}</div>
          </div>
        </div>

        ${(() => {
          const sel = draft.selectedPrincipleNums || [];
          const shown = draft.principes.filter(it => sel.includes(it.principleNum));
          if (!shown.length) return '';
          return `
            <div class="ps-pdf-principes-block">
              <div class="ps-pdf-principes-label">🎯 Principes travaillés aujourd'hui</div>
              <ul class="ps-pdf-principes-list">
                ${shown.map(it => `
                  <li>
                    <span class="ps-pdf-principe-num">#${it.principleNum || '?'}</span>
                    <span class="ps-pdf-principe-crit">${h(it.criterion || it.label || '')}</span>
                    ${it.objective ? `<div class="ps-pdf-principe-obj">→ ${h(it.objective)}</div>` : ''}
                  </li>
                `).join('')}
              </ul>
            </div>`;
        })()}
      </div>

      <!-- Bloc 3 : GROUPES -->
      <div class="ps-block ps-block-groups">
        <div class="ps-block-label">👥 Composition des groupes</div>
        <div class="ps-pdf-groups-grid" style="grid-template-columns: repeat(${gridCols}, 1fr)">
          ${groupesHtml}
        </div>
      </div>

      <!-- Bloc 4 : TIMING + RAPPELS -->
      ${(draft.timing || draft.rappels) ? `
        <div class="ps-block ps-block-extras">
          <div class="ps-pdf-extras">
            ${draft.timing ? `
              <div class="ps-pdf-extra-block ps-pdf-timing">
                <div class="ps-pdf-extra-label">⏱ Timing de la séance</div>
                <ul class="ps-pdf-timing-list">
                  ${draft.timing.split('\n').filter(Boolean).map(line => {
                    const m = line.match(/^(.+?)\s*·\s*(.+)$/);
                    if (m) return `<li><span class="ps-pdf-timing-phase">${h(m[1].trim())}</span><span class="ps-pdf-timing-dur">${h(m[2].trim())}</span></li>`;
                    return `<li><span class="ps-pdf-timing-phase">${h(line.trim())}</span></li>`;
                  }).join('')}
                </ul>
              </div>
            ` : ''}
            ${draft.rappels ? `
              <div class="ps-pdf-extra-block ps-pdf-rappels">
                <div class="ps-pdf-extra-label">⚠ Rappels du jour</div>
                <ul class="ps-pdf-rappels-list">
                  ${draft.rappels.split('\n').filter(Boolean).map(line => `<li>${h(line.trim())}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        </div>
      ` : ''}

      <footer class="ps-pdf-foot">
        Carnet Formation · Axel Pouteau
      </footer>
    </div>

    <!-- ═══ Ligne de pli verticale ═══ -->
    <div class="ps-fold-line"><span class="ps-fold-icon">✂ Plier ici ✂</span></div>

    <!-- ═══ COLONNE DROITE : Séance rotated pour landscape ═══ -->
    <div class="ps-fold-half ps-fold-right">
      <div class="ps-rotated-content">
        <div class="ps-fold-landscape-head">
          <span class="ps-pdf-kicker">📝 Séance · ${h(dateLabel)}</span>
          <span class="ps-fold-panel-date">↻ Tourner la feuille</span>
        </div>
        <div class="ps-fold-landscape-body">
          ${contenuHtml}
        </div>
      </div>
    </div>

  </div>

${exoPageHtml}

  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 400));</script>
</body></html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup bloquée — autorise les pop-ups pour ce site'); return; }
    // v8.71.0 : la fenêtre s'ouvre tout de suite (anti pop-up), les images IndexedDB sont remises ensuite
    const write = full => { win.document.write(full); win.document.close(); };
    if (window.ImageStore) window.ImageStore.inlineHtml(html).then(write, () => write(html));
    else write(html);
    close();
  }

  // v8.75.0 : nombre de principes COCHÉS pour la séance (avant : les 9 de la liste)
  function checkedPrincipesCount() {
    const sel = (draft && draft.selectedPrincipleNums) || [];
    return ((draft && draft.principes) || []).filter(it => sel.includes(it.principleNum)).length;
  }

  // v8.75.0 : disposition des cartes exos selon leur nombre (moitié de feuille A4 tournée)
  // → le schéma occupe toute la place libre de sa carte.
  function exoGridCols(n) {
    if (n <= 3) return Math.max(1, n);
    if (n === 4) return 2;
    return 3;
  }

  // v8.75.0 : image d'un exo pour l'impression (schéma dessiné recadré, sinon photo)
  function exoImageSrc(ex) {
    if (ex && ex.schema && window.SchemaEditor) {
      try { return window.SchemaEditor.toPhoto(ex.schema, { crop: true }); } catch {}
    }
    return (ex && ex.photo) || '';
  }

  function exoCardHtml(ex, i, withPhoto) {
    const src = withPhoto ? exoImageSrc(ex) : '';
    return `
            <div class="ps-pdf-exo-card">
              <div class="ps-pdf-exo-head">
                <span class="ps-pdf-exo-num">${i + 1}</span>
                <div class="ps-pdf-exo-titleline">
                  <div class="ps-pdf-exo-title">${h(ex.title)}</div>
                  ${ex.theme ? `<div class="ps-pdf-exo-theme">🎯 ${h(ex.theme)}</div>` : ''}
                </div>
                <span class="ps-pdf-exo-duree">${ex.duree || '—'}'</span>
              </div>
              ${src ? `<div class="ps-pdf-exo-photo"><img src="${src}" alt="${h(ex.title)}"></div>` : ''}
              ${ex.consigne ? `<div class="ps-pdf-exo-consigne"><strong>Consigne :</strong> ${h(ex.consigne)}</div>` : ''}
              ${ex.variantes ? `<div class="ps-pdf-exo-variantes"><strong>Variantes :</strong> ${h(ex.variantes)}</div>` : ''}
              ${ex.materiel ? `<div class="ps-pdf-exo-materiel"><strong>Matériel :</strong> ${h(ex.materiel)}</div>` : ''}
            </div>`;
  }

  function buildPdfCss(gridCols) {
    return `
      *, *::before, *::after {
        box-sizing: border-box; margin: 0; padding: 0;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      @page { size: A4 landscape; margin: 0; }
      html, body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; }
      body { font-size: 11px; line-height: 1.4; }

      /* Feuille A4 paysage, pli vertical au milieu */
      .ps-fold-sheet {
        width: 297mm; height: 210mm;
        display: grid;
        grid-template-columns: 1fr 8mm 1fr;
        position: relative;
        overflow: hidden;
      }
      .ps-fold-half { overflow: hidden; position: relative; }
      .ps-fold-left {
        padding: 8mm 6mm;
        display: flex; flex-direction: column;
        background: #fff;
      }
      .ps-fold-right { background: #fff; }

      /* Pli vertical */
      .ps-fold-line {
        display: flex; align-items: center; justify-content: center;
        border-left: 1px dashed #94a3b8;
        border-right: 1px dashed #94a3b8;
        background: #f8fafc;
        writing-mode: vertical-rl;
      }
      .ps-fold-icon {
        color: #64748b; font-size: 9px; font-weight: 700;
        letter-spacing: .3em; text-transform: uppercase;
      }

      /* ── Layout 4 blocs empilés (vertical) ── */
      .ps-fold-left {
        display: flex; flex-direction: column;
        gap: 5px;
      }
      .ps-block {
        border-radius: 6px;
        overflow: hidden;
      }

      /* Bloc 1 : LOGO + nom club, en bandeau stylé */
      .ps-block-logo {
        display: flex; align-items: center; justify-content: center;
        gap: 14px;
        padding: 6px 12px;
        background: linear-gradient(90deg, #fff 0%, #f0fdf4 50%, #fff 100%);
        border-radius: 8px;
        border: 1px solid #d1fae5;
        box-shadow: 0 1px 3px rgba(0,150,64,0.08);
      }
      .ps-block-logo-img {
        max-height: 75px;
        width: auto;
        object-fit: contain;
        filter: drop-shadow(0 2px 4px rgba(0,150,64,0.15));
      }
      .ps-block-logo-placeholder {
        padding: 10px 18px;
        background: #009640; color: #fff;
        font-size: 14px; font-weight: 800;
        border-radius: 8px;
      }
      .ps-block-logo-name {
        font-size: 18px; font-weight: 800; color: #009640;
        letter-spacing: -0.2px;
        text-transform: uppercase;
      }

      /* Bloc 2 : entête + objectif */
      .ps-block-head {
        border: 1.5px solid #009640;
        background: #fff;
        padding: 8px 10px;
      }
      .ps-block-head-top {
        display: flex; align-items: center; gap: 10px;
        padding-bottom: 6px; margin-bottom: 6px;
        border-bottom: 2px solid #f0fdf4;
      }
      .ps-block-head-title { flex: 1; min-width: 0; }
      .ps-pdf-kicker {
        font-size: 9px; text-transform: uppercase; color: #009640;
        font-weight: 800; letter-spacing: .1em;
      }
      h1 {
        font-size: 20px; margin: 2px 0 2px;
        color: #0f172a; letter-spacing: -0.4px;
        font-weight: 800;
      }
      .ps-pdf-date {
        color: #475569; font-size: 10px;
        text-transform: capitalize;
      }

      /* Stats en mini-cartes */
      .ps-pdf-stats { display: flex; gap: 3px; flex-shrink: 0; }
      .ps-pdf-stat {
        text-align: center; padding: 4px 8px; min-width: 38px;
        background: #f0fdf4; border-radius: 6px;
        border: 1.5px solid #009640;
      }
      .ps-pdf-stat strong {
        display: block; font-size: 16px; color: #009640;
        line-height: 1; font-weight: 800;
      }
      .ps-pdf-stat span {
        font-size: 7px; text-transform: uppercase; color: #475569;
        font-weight: 700; letter-spacing: .05em;
      }

      /* Bloc 3 : groupes */
      .ps-block-groups {
        border: 1.5px solid #e5e7eb;
        background: #fafafa;
        padding: 6px 8px;
      }
      .ps-block-label {
        font-size: 9px; text-transform: uppercase; color: #009640;
        font-weight: 800; letter-spacing: .08em;
        margin-bottom: 4px;
      }

      /* Bloc 4 : extras */
      .ps-block-extras {
        /* pas de border, laisse les blocs internes se styler */
      }

      /* ── Bloc Objectif (icône + texte) ── */
      .ps-pdf-objectif-block {
        display: flex; align-items: center; gap: 10px;
        background: linear-gradient(90deg, #009640 0%, #16a34a 100%);
        color: #fff !important;
        padding: 8px 12px;
        border-radius: 6px;
        box-shadow: 0 2px 4px rgba(0,150,64,0.2);
      }
      .ps-pdf-objectif-icon {
        font-size: 22px;
        flex-shrink: 0;
      }
      .ps-pdf-objectif-body { flex: 1; }
      .ps-pdf-objectif-label {
        font-size: 8px; text-transform: uppercase; color: #d1fae5 !important;
        font-weight: 800; letter-spacing: .08em;
      }
      .ps-pdf-objectif-value {
        color: #fff !important; font-size: 13px; margin-top: 2px;
        font-weight: 600; line-height: 1.3;
      }
      .ps-pdf-objectif-value em { color: #d1fae5 !important; }

      /* ── Bloc Principes FFF (compact) ── */
      .ps-pdf-principes-block {
        background: #f8fafc;
        border: 1px solid #e5e7eb;
        border-radius: 4px;
        padding: 5px 10px;
        margin-top: 6px;
      }
      .ps-pdf-principes-label {
        font-size: 9px; text-transform: uppercase; color: #009640;
        font-weight: 800; letter-spacing: .08em; margin-bottom: 4px;
      }
      .ps-pdf-principes-list {
        list-style: none; padding: 0; margin: 0;
        display: flex; flex-direction: column; gap: 3px;
      }
      .ps-pdf-principes-list li {
        display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px;
        font-size: 10px;
      }
      .ps-pdf-principe-num {
        background: #009640; color: #fff !important;
        font-weight: 700; padding: 1px 6px; border-radius: 8px; font-size: 8px;
        flex-shrink: 0;
      }
      .ps-pdf-principe-crit { color: #0f172a; font-weight: 600; }
      .ps-pdf-principe-obj {
        width: 100%; padding-left: 22px;
        color: #475569; font-style: italic; font-size: 9px;
      }

      /* ── Grille groupes ── */
      .ps-pdf-groups-grid {
        display: grid;
        gap: 4px;
        align-content: start;
      }
      .ps-pdf-group {
        border: 1.5px solid #009640;
        border-radius: 5px;
        overflow: hidden;
        display: flex; flex-direction: column;
        page-break-inside: avoid;
      }
      .ps-pdf-group-head {
        background: #009640; color: #fff !important;
        padding: 3px 8px; font-weight: 800; font-size: 10px;
        flex-shrink: 0;
      }
      .ps-pdf-group-head span {
        color: #d1fae5 !important; font-weight: 500; font-size: 9px;
      }
      .ps-pdf-group-teams {
        display: grid; grid-template-columns: 1fr 1fr; gap: 2px;
        padding: 2px;
      }
      .ps-pdf-team {
        border-radius: 3px;
        border: 1px solid;
        display: flex; flex-direction: column;
        overflow: hidden;
      }
      .ps-pdf-team-head {
        font-size: 8px; font-weight: 800; padding: 2px 4px;
        text-align: center;
        flex-shrink: 0;
      }
      .ps-pdf-team-list {
        padding: 2px 4px;
      }
      .ps-pdf-player {
        font-size: 8px; padding: 0 2px; color: #0f172a;
        line-height: 1.4;
        display: flex; align-items: center; gap: 3px;
      }
      .ps-pdf-player-poste {
        display: inline-block;
        min-width: 14px;
        padding: 0 3px;
        background: #0f172a; color: #fff;
        border-radius: 2px;
        font-size: 7px; font-weight: 800;
        text-align: center; letter-spacing: .3px;
      }
      .ps-pdf-player-name { font-weight: 500; }
      .ps-pdf-team-empty {
        font-size: 7px; color: #94a3b8; font-style: italic; text-align: center;
        padding: 2px;
      }

      /* ── Compo tactique affichée en entête d'équipe (PDF) ── */
      .ps-pdf-team-formation {
        padding: 2px 4px;
        border-bottom: 1px dashed rgba(0,0,0,0.15);
        background: rgba(255,255,255,0.5);
      }
      .ps-pdf-formation-name {
        font-size: 7px; font-weight: 800; color: #0f172a;
        letter-spacing: .3px;
      }
      .ps-pdf-formation-slots {
        display: flex; flex-wrap: wrap; gap: 2px; margin-top: 2px;
      }
      .ps-pdf-formation-slot {
        display: inline-block;
        padding: 0 3px;
        background: #0f172a; color: #fff;
        border-radius: 2px;
        font-size: 6px; font-weight: 700;
        letter-spacing: .3px;
      }

      /* ── Extras (timing + rappels côte à côte) ── */
      .ps-pdf-extras {
        display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
      }
      .ps-pdf-extra-block {
        border-radius: 4px; padding: 5px 8px;
        font-size: 9px;
      }
      .ps-pdf-timing {
        background: #f0f9ff; border-left: 3px solid #0284c7;
      }
      .ps-pdf-rappels {
        background: #fef3c7; border-left: 3px solid #f59e0b;
      }
      .ps-pdf-extra-label {
        font-size: 8px; text-transform: uppercase;
        font-weight: 800; letter-spacing: .06em;
        margin-bottom: 3px;
      }
      .ps-pdf-timing .ps-pdf-extra-label { color: #0284c7; }
      .ps-pdf-rappels .ps-pdf-extra-label { color: #b45309; }
      .ps-pdf-timing-list {
        list-style: none; padding: 0; margin: 0;
      }
      .ps-pdf-timing-list li {
        display: flex; justify-content: space-between;
        align-items: baseline;
        padding: 1px 0;
        border-bottom: 1px dotted rgba(2, 132, 199, .2);
      }
      .ps-pdf-timing-list li:last-child { border-bottom: none; }
      .ps-pdf-timing-phase { color: #0f172a; font-weight: 500; }
      .ps-pdf-timing-dur {
        color: #0284c7; font-weight: 700; font-size: 9px;
        white-space: nowrap;
      }
      .ps-pdf-rappels-list {
        list-style: disc; padding-left: 14px; margin: 0;
      }
      .ps-pdf-rappels-list li {
        color: #0f172a; padding: 1px 0;
      }

      /* Footer */
      .ps-pdf-foot {
        padding-top: 3px;
        font-size: 7px; color: #cbd5e1; text-align: center;
      }

      /* ── Colonne droite : contenu ROTATED 90° pour affichage landscape ── */
      .ps-rotated-content {
        width: 210mm; height: 148mm;
        position: absolute;
        top: 50%; left: 50%;
        transform: translate(-50%, -50%) rotate(90deg);
        transform-origin: center center;
        padding: 6mm;
        box-sizing: border-box;
        display: flex; flex-direction: column;
        justify-content: flex-start;
      }
      .ps-fold-landscape-head {
        display: flex; justify-content: space-between; align-items: center;
        padding-bottom: 6px; margin-bottom: 8px;
        border-bottom: 2px solid #009640;
        flex-shrink: 0;
      }
      .ps-fold-landscape-body {
        flex: 1; display: flex; align-items: center; justify-content: center;
        overflow: hidden;
      }
      .ps-fold-panel-date { font-size: 9px; color: #64748b; font-weight: 600; }

      /* Image séance dans zone landscape (210x148 logique) */
      .ps-pdf-content-image {
        width: 100%; height: 100%;
        display: flex; align-items: center; justify-content: center;
      }
      .ps-pdf-content-image img {
        max-width: 100%; max-height: 130mm;
        width: auto; height: auto;
        object-fit: contain;
      }
      .ps-pdf-empty-content {
        color: #94a3b8; font-style: italic; text-align: center;
        padding: 40px 20px; font-size: 12px;
      }

      /* v8.49.0 — Cartes exos de la bibliothèque dans le panneau Séance */
      .ps-pdf-exos {
        width: 100%; height: 100%;
        display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(0, 1fr);
        gap: 3mm; padding: 1mm;
        overflow: hidden;
      }
      .ps-pdf-exo-card {
        border: 1.5px solid #009640; border-radius: 6px;
        padding: 2mm; background: #f0fdf4;
        display: flex; flex-direction: column; gap: 2mm;
        overflow: hidden; font-size: 10px; line-height: 1.35;
      }
      .ps-pdf-exo-head {
        display: flex; align-items: flex-start; gap: 2mm;
        border-bottom: 1px dashed #86efac; padding-bottom: 2mm;
      }
      .ps-pdf-exo-num {
        background: #009640; color: #fff;
        width: 20px; height: 20px; border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        font-size: 11px; font-weight: 700; flex-shrink: 0;
      }
      .ps-pdf-exo-titleline { flex: 1; min-width: 0; }
      .ps-pdf-exo-title {
        font-size: 12px; font-weight: 700; color: #065f46;
        line-height: 1.2;
      }
      .ps-pdf-exo-theme {
        font-size: 9px; color: #047857; margin-top: 1px;
      }
      .ps-pdf-exo-duree {
        background: #009640; color: #fff;
        padding: 1px 6px; border-radius: 10px;
        font-size: 10px; font-weight: 700; flex-shrink: 0;
      }
      /* v8.75.0 : le schéma prend toute la hauteur libre de la carte (avant : 30 mm max) */
      .ps-pdf-exo-photo {
        flex: 1 1 0; min-height: 28mm;
        display: flex; justify-content: center; align-items: center;
        overflow: hidden;
      }
      .ps-pdf-exo-photo img {
        width: 100%; height: 100%;
        object-fit: contain; border-radius: 4px;
      }
      .ps-pdf-exo-head, .ps-pdf-exo-consigne, .ps-pdf-exo-variantes, .ps-pdf-exo-materiel { flex: 0 0 auto; }
      .ps-pdf-exo-consigne, .ps-pdf-exo-variantes, .ps-pdf-exo-materiel {
        font-size: 9.5px; color: #0f172a;
      }
      .ps-pdf-exo-consigne strong, .ps-pdf-exo-variantes strong, .ps-pdf-exo-materiel strong {
        color: #009640;
      }
      /* v8.75.0 : page 2 — exos en grand sur une A4 paysage entière */
      .ps-fold-landscape-body { flex-direction: column; }
      .ps-pdf-see-p2 { flex: 0 0 auto; margin-top: 2mm; font-size: 9px; color: #047857; font-weight: 600; text-align: right; width: 100%; }
      .ps-exo-page {
        width: 297mm; height: 210mm; padding: 8mm;
        display: flex; flex-direction: column;
        break-before: page; page-break-before: always;
        overflow: hidden;
      }
      .ps-exo-page-head {
        display: flex; justify-content: space-between; align-items: baseline; gap: 6mm;
        padding-bottom: 6px; margin-bottom: 4mm;
        border-bottom: 2px solid #009640; flex: 0 0 auto;
      }
      .ps-exo-page-obj { font-size: 11px; font-weight: 700; color: #065f46; text-align: right; }
      .ps-exo-page-body { flex: 1 1 auto; min-height: 0; display: flex; }
      .ps-exo-page .ps-pdf-exos { gap: 5mm; padding: 0; }
      .ps-exo-page .ps-pdf-exo-card { font-size: 11px; padding: 3mm; gap: 2.5mm; }
      .ps-exo-page .ps-pdf-exo-title { font-size: 14px; }
      .ps-exo-page .ps-pdf-exo-theme { font-size: 10.5px; }
      .ps-exo-page .ps-pdf-exo-num { width: 24px; height: 24px; font-size: 13px; }
      .ps-exo-page .ps-pdf-exo-duree { font-size: 12px; }
      .ps-exo-page .ps-pdf-exo-consigne, .ps-exo-page .ps-pdf-exo-variantes, .ps-exo-page .ps-pdf-exo-materiel { font-size: 10.5px; }
      /* consigne / variantes / matériel d'abord, puis le schéma qui prend toute la place restante */
      .ps-exo-page .ps-pdf-exo-photo { min-height: 50mm; align-items: flex-start; order: 10; margin-top: 1mm; }
      .ps-exo-page .ps-pdf-exo-photo img { height: auto; max-height: 100%; }
    `;
  }

  window.PreSeanceModule = { open, close, handleAction, compressDataUrl, compressStoredImages, matchPlayer, lastPresents };
  if (typeof document !== 'undefined' && !window.__PS_NO_MIGRATION) scheduleImageMigration();
})();
