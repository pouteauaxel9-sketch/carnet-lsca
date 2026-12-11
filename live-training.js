/**
 * live-training.js — Mode Terrain V2
 *
 * 2 onglets utiles :
 *  - ⚽ Jonglerie : saisie touches pied fort/faible par joueur présent,
 *                  historique et trend automatique.
 *  - 🎯 Objectifs séance : les principes de la Semaine en cours,
 *                          avec compteurs Réussite / Tentative / Acquis.
 *
 * Barre "Présents" en haut : sélection des joueurs vraiment là ce jour.
 * Filtre tous les onglets. Sauvegardé par séance (date).
 *
 * Store localStorage : cfb6_live_sessions_v1
 *   {
 *     [cat]: {
 *       [YYYY-MM-DD]: {
 *         startedAt, endedAt,
 *         presentPids: [pid, ...],
 *         objectives: [
 *           { id, source, label, principleNum?, reussites, tentatives, acquis, notes }
 *         ]
 *       }
 *     }
 *   }
 */
(function () {
  'use strict';

  const SESSIONS_KEY = 'cfb6_live_sessions_v1';

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s); }
  function toast(m) { utils().showToast && utils().showToast(m); }
  function haptic() { try { if (navigator.vibrate) navigator.vibrate(10); } catch {} }

  /* ── UI state ────────────────────────────────────────── */
  let visible = false;
  let activeTab = 'juggle';   // 'juggle' | 'objectifs'
  let presentPickerOpen = false;
  let searchQuery = '';
  let sunMode = false;
  // Mobile-first : état spécifique à la vue mobile
  let activeFoot = 'droit';   // 'droit' | 'gauche' | 'deux' (premier pied par défaut)
  let hideSaisi = false;      // Masquer les joueurs déjà saisis sur le pied actif
  // v8.16.0 : quels objectifs ont leur panneau "joueurs en difficulté" ouvert
  const expandedStruggling = {}; // { [objKey]: true }
  // v8.18.0 : filtre par groupe (défini en pré-séance). 'all' = tous les présents.
  let activeGroupe = 'all';      // 'all' | '0' | '1' | '2' ...

  // Helpers groupes
  function getGroupes() {
    const s = todaySession();
    const groupes = s?.preparation?.groupes;
    if (!Array.isArray(groupes)) return [];
    return groupes.map((g, i) => {
      const pids = [];
      (g.teams || []).forEach(t => (t || []).forEach(pid => { if (pid) pids.push(pid); }));
      return { idx: i, label: g.label || `Groupe ${i + 1}`, pids };
    }).filter(g => g.pids.length > 0);
  }
  function groupePids(groupeIdx) {
    const groupes = getGroupes();
    const g = groupes[Number(groupeIdx)];
    return g ? g.pids : [];
  }
  function filteredPresents() {
    const pres = presentPids();
    if (activeGroupe === 'all') return pres;
    const gpids = groupePids(activeGroupe);
    if (!gpids.length) return pres; // fallback : groupe vide → tous
    return pres.filter(pid => gpids.includes(pid));
  }

  function isMobileView() {
    return typeof window !== 'undefined' && window.innerWidth < 768;
  }

  /* ── Helpers ─────────────────────────────────────────── */

  function todayIso() { return new Date().toISOString().slice(0, 10); }

  function playerLabel(pid) {
    const cat = state().cat;
    const season = state().season;
    const prof = state().data?.[cat]?.[pid]?.[season]?.profil
              || state().data?.[cat]?.[pid]?.profil;
    if (prof?.prenom && prof?.nom) return prof.prenom + ' ' + prof.nom;
    if (prof?.prenom) return prof.prenom;
    return pid;
  }

  function playerTeam(pid) {
    const cat = state().cat;
    const season = state().season;
    const prof = state().data?.[cat]?.[pid]?.[season]?.profil
              || state().data?.[cat]?.[pid]?.profil;
    return prof?.team || '';
  }

  function sortedPlayers(cat) {
    const obj = state().data?.[cat] || {};
    // v8.77.0 : source = l'effectif (JDATA), comme la pré-séance. Avant : toutes les clés
    // de data[cat] → anciens noms « fantômes » et entrées techniques (_matchNotes) dans la
    // liste des présents ; une saisie sur un fantôme n'apparaissait pas sur le vrai joueur.
    const roster = (window.JDATA?.[cat]?.players || []).map(p => p.name);
    const ids = roster.length ? roster : Object.keys(obj).filter(k => !k.startsWith('_'));
    return ids.filter(pid => {
      const prof = obj[pid]?.profil;
      return !prof?.left; // exclure ceux marqués "partis"
    }).sort((a, b) =>
      playerLabel(a).localeCompare(playerLabel(b), 'fr', { sensitivity: 'base' }));
  }

  /* ── Store séance du jour ────────────────────────────── */

  function loadSessions() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function saveSessions(store) {
    try { localStorage.setItem(SESSIONS_KEY, JSON.stringify(store)); }
    catch (e) { console.warn(e); }
  }
  function todaySession() {
    const cat = state().cat;
    const store = loadSessions();
    return (store[cat] && store[cat][todayIso()]) || null;
  }
  function ensureSession() {
    const cat = state().cat;
    const iso = todayIso();
    const store = loadSessions();
    if (!store[cat]) store[cat] = {};
    if (!store[cat][iso]) store[cat][iso] = {};
    const s = store[cat][iso];
    // Init défensive des champs Mode Terrain (au cas où seule la préparation ait été
    // sauvée avant l'ouverture du Mode Terrain — évite les crash)
    if (!s.startedAt) s.startedAt = new Date().toISOString();
    if (s.endedAt === undefined) s.endedAt = null;

    // Sync présents depuis la pré-séance :
    // - À la première ouverture, pré-remplir depuis la préparation.
    // - Tant que l'éducateur n'a pas édité manuellement en Mode Terrain
    //   (flag `presentsEditedInMT`), on garde la liste alignée sur la prépa
    //   pour que les ajouts/retraits côté Fiche pré-séance soient visibles ici.
    const prep = s.preparation;
    const prepPresents = prep?.presentPids?.length
      ? prep.presentPids.slice()
      : (prep?.groupes
          ? (() => {
              const out = [];
              prep.groupes.forEach(g => (g.teams || []).forEach(t => (t || []).forEach(pid => out.push(pid))));
              return out;
            })()
          : null);

    if (!Array.isArray(s.presentPids)) {
      s.presentPids = prepPresents ? prepPresents : [];
    } else if (!s.presentsEditedInMT && prepPresents) {
      // L'éducateur n'a pas encore touché la liste depuis le Mode Terrain,
      // on re-synchronise depuis la pré-séance (ajouts/retraits visibles).
      s.presentPids = prepPresents;
    }
    if (!Array.isArray(s.objectives)) s.objectives = [];
    saveSessions(store);
    return s;
  }
  function setSession(mutator) {
    const cat = state().cat;
    const iso = todayIso();
    const store = loadSessions();
    if (!store[cat]) store[cat] = {};
    if (!store[cat][iso]) store[cat][iso] = ensureSession();
    mutator(store[cat][iso]);
    saveSessions(store);
    return store[cat][iso];
  }

  function presentPids() {
    const s = todaySession();
    return s?.presentPids || [];
  }
  function isPresent(pid) {
    return presentPids().includes(pid);
  }
  function togglePresent(pid) {
    setSession(s => {
      const idx = s.presentPids.indexOf(pid);
      if (idx === -1) s.presentPids.push(pid);
      else s.presentPids.splice(idx, 1);
      s.presentsEditedInMT = true; // stoppe la resync auto depuis la pré-séance
    });
  }
  function setAllPresent(all) {
    setSession(s => {
      s.presentPids = all ? sortedPlayers(state().cat) : [];
      s.presentsEditedInMT = true;
    });
  }

  /* ── Objectifs séance (sync avec principes Semaine) ── */

  // v8.51.0 : source = principes de la Fiche pré-séance du jour, sinon Plan de saison
  // (la vue Semaine / WeeklyFocusModule n'existe plus depuis v8.19.0 → plus rien n'était injecté).
  function currentWeekPrinciples() {
    const prepItems = todaySession()?.preparation?.principes;
    let items = Array.isArray(prepItems) && prepItems.length ? prepItems : null;
    if (!items) items = window.SeasonPlanModule?.getPrinciplesForDate?.(state().cat, todayIso()) || null;
    if (!items) {
      const w = window.WeeklyFocusModule?.getCurrentWeek?.(state().cat);
      items = w?.items || [];
    }
    return items.map(it => ({
      key: 'p' + (it.principleNum || 'c' + it.id),
      label: it.criterion,
      objective: it.objective || '',
      principleNum: it.principleNum,
      custom: it.custom,
      planned: !!it.planned,
    }));
  }

  function ensureObjectivesFromWeek() {
    const principles = currentWeekPrinciples();
    // Filtre selon la sélection définie dans la Fiche pré-séance (si présente)
    // Sinon (pas de fiche) : seulement les principes du cycle en cours (Plan de saison)
    const s0 = todaySession();
    const selected = s0?.preparation?.selectedPrincipleNums;
    let toInject;
    if (Array.isArray(selected)) {
      toInject = principles.filter(p => selected.includes(p.principleNum) || p.custom);
    } else {
      toInject = principles.filter(p => p.planned || p.custom);
    }
    setSession(s => {
      const existing = new Map(s.objectives.map(o => [o.key, o]));
      toInject.forEach(p => {
        if (!existing.has(p.key)) {
          s.objectives.push({
            id: 'obj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            key: p.key,
            source: p.custom ? 'custom' : 'principle',
            label: p.label,
            objective: p.objective || '',
            principleNum: p.principleNum,
            reussites: 0,
            tentatives: 0,
            acquis: false,
            notes: '',
          });
        } else {
          // Sync l'objectif si maj côté Semaine
          const o = existing.get(p.key);
          if (p.objective && o.objective !== p.objective) o.objective = p.objective;
        }
      });
    });
  }

  function bumpObjective(key, field) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (!o) return;
      o[field] = (o[field] || 0) + 1;
    });
    haptic();
  }
  function decObjective(key, field) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (!o) return;
      o[field] = Math.max(0, (o[field] || 0) - 1);
    });
  }
  function toggleAcquis(key) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (!o) return;
      o.acquis = !o.acquis;
    });
    haptic();
  }
  function setObjectiveNote(key, val) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (o) o.notes = val;
    });
  }
  function removeObjective(key) {
    setSession(s => {
      s.objectives = s.objectives.filter(o => o.key !== key);
    });
  }
  // v8.16.0 : flag "joueurs en difficulté" par exo — permet de marquer qui doit
  // retravailler l'exo, sans avoir à noter individuellement chaque joueur.
  function toggleStruggling(key, pid) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (!o) return;
      if (!Array.isArray(o.strugglingPids)) o.strugglingPids = [];
      const idx = o.strugglingPids.indexOf(pid);
      if (idx >= 0) o.strugglingPids.splice(idx, 1);
      else o.strugglingPids.push(pid);
    });
    haptic();
  }
  function clearStruggling(key) {
    setSession(s => {
      const o = s.objectives.find(x => x.key === key);
      if (o) o.strugglingPids = [];
    });
  }
  function addCustomObjective(label) {
    label = (label || '').trim();
    if (!label) return;
    setSession(s => {
      s.objectives.push({
        id: 'obj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        key: 'c_' + Date.now(),
        source: 'custom',
        label,
        reussites: 0,
        tentatives: 0,
        acquis: false,
        notes: '',
      });
    });
  }

  /* ── Jonglerie (juggleLog par joueur) ────────────────── */

  function loadJuggleLog(pid) {
    const cat = state().cat;
    const raw = state().data?.[cat]?.[pid]?.juggleLog;
    return Array.isArray(raw) ? raw : [];
  }

  function saveJuggle(pid, foot, val) {
    const cat = state().cat;
    if (!state().data[cat][pid]) state().data[cat][pid] = { profil: {} };
    if (!state().data[cat][pid].juggleLog) state().data[cat][pid].juggleLog = [];
    const log = state().data[cat][pid].juggleLog;
    const today = todayIso();
    let entry = log.find(e => e.date === today);
    if (!entry) {
      entry = { date: today, ts: new Date().toISOString(), gauche: null, droit: null, deux: null };
      log.push(entry);
    }
    if (foot === 'gauche') entry.gauche = val;
    if (foot === 'droit')  entry.droit = val;
    if (foot === 'deux')   entry.deux = val;
    entry.ts = new Date().toISOString();
    utils().schedulePersist && utils().schedulePersist();
  }

  /* ── Open / Close ────────────────────────────────────── */

  async function open() {
    visible = true;
    activeTab = 'juggle';
    searchQuery = '';

    // PROTECTION #3 : Pull Supabase AVANT d'ouvrir pour récupérer d'éventuelles
    // modifs faites sur un autre appareil (évite l'écrasement multi-device).
    // On ouvre l'overlay tout de suite pour que l'UI réagisse, puis on
    // re-render si le pull a changé quelque chose.
    ensureSession();
    ensureObjectivesFromWeek();
    renderOverlay();
    document.body.classList.add('live-training-active');

    try {
      if (window.SyncModule?.isConfigured?.() && navigator.onLine) {
        toast('☁ Récupération dernière version…');
        await window.SyncModule.bootstrap();
        // Après merge, re-render : les présents / objectifs / juggleLog ont pu bouger.
        ensureSession();
        ensureObjectivesFromWeek();
        if (visible) renderOverlay();
      }
    } catch (e) {
      console.warn('[live-training] pull Supabase échoué, on continue en local :', e);
    }
  }

  function close() {
    // Finaliser la séance : marquer endedAt
    setSession(s => { s.endedAt = new Date().toISOString(); });
    const s = todaySession();
    if (s) {
      const p = s.presentPids.length;
      const objDone = s.objectives.filter(o => o.acquis).length;
      const objTotal = s.objectives.length;
      if (p > 0 || objTotal > 0) {
        toast(`Séance : ${p} présent${p > 1 ? 's' : ''} · ${objDone}/${objTotal} objectif${objTotal > 1 ? 's' : ''} acquis`);
      }
    }
    visible = false;
    presentPickerOpen = false;
    document.body.classList.remove('live-training-active');
    const el = document.getElementById('live-training-overlay');
    if (el) el.remove();
    utils().renderAll?.();

    // PROTECTION #4 : force flush local + push Supabase IMMÉDIAT (pas d'attente du debounce 5s).
    // Garantit que juggleLog + session sont bien persistés avant qu'on ferme / change d'onglet.
    try { utils().schedulePersist?.(); } catch {}
    try { utils().flushPersist?.(); } catch {}
    if (window.SyncModule?.isConfigured?.() && navigator.onLine) {
      window.SyncModule.pushNow?.().then(r => {
        if (r?.ok) toast('☁ Séance sauvegardée dans le cloud');
        else if (r?.reason === 'offline') toast('📵 Offline — sync au retour réseau');
      }).catch(e => console.warn('[live-training] push échoué :', e));
    }
  }

  function isOpen() { return visible; }

  /* ── Render ──────────────────────────────────────────── */

  function renderOverlay() {
    let el = document.getElementById('live-training-overlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'live-training-overlay';
      document.body.appendChild(el);
    }
    // NB : le click sur les checkbox toggle-present est routé via le dispatcher
    // global d'app.js (MODULE_CLICK_SELECTOR). Ne PAS ajouter ici de listener
    // 'change' supplémentaire — sinon double toggle → l'état revient à zéro.
    const mobile = isMobileView();
    el.className = 'live-overlay' + (sunMode ? ' live-overlay-sun' : '') + (mobile ? ' live-overlay-mobile' : '');
    let body;
    if (mobile) {
      // v8.17.0 : sur mobile, toujours la vue mobile (jonglerie OU objectifs)
      body = activeTab === 'objectifs' ? renderObjectifsViewMobile() : renderJuggleViewMobile();
    } else {
      body = activeTab === 'objectifs' ? renderObjectifsView() : renderJuggleView();
    }
    el.innerHTML = body + (presentPickerOpen ? renderPresentPicker() : '');

    // Mobile : auto-focus sur le premier input non-saisi au render (jonglerie uniquement)
    if (mobile && activeTab === 'juggle') {
      requestAnimationFrame(() => {
        const first = el.querySelector('.live-mobile-input[data-filled="false"]');
        if (first && document.activeElement?.tagName !== 'INPUT') first.focus();
      });
    }
  }

  function renderHeader(subtitle) {
    const cat = state().cat;
    const nbPresents = presentPids().length;
    const nbTotal = sortedPlayers(cat).length;
    const teamFilter = state().selTeam || '';
    return `
      <header class="live-head">
        <button class="live-close" type="button" data-live-action="close" aria-label="Fermer">×</button>
        <div class="live-title">
          <div class="live-cat">Mode Terrain — ${h((window.CAT_LABELS?.[cat] || cat).toUpperCase())}</div>
          <div class="live-week">${h(subtitle || todayIsoLabel())}</div>
        </div>
        <div class="live-head-actions">
          <button class="live-presents-btn ${nbPresents > 0 ? 'has-selection' : ''}" type="button"
                  data-live-action="open-presents"
                  title="Sélectionner les joueurs présents">
            👥 ${nbPresents}/${nbTotal}
          </button>
          <button class="live-icon-btn ${sunMode ? 'on' : ''}" type="button"
                  data-live-action="toggle-sun" title="Mode plein soleil">☀</button>
          <button class="live-finish-btn" type="button"
                  data-live-action="finish-session"
                  title="Terminer la séance et proposer le bilan">
            ✅ Séance terminée
          </button>
        </div>
      </header>`;
  }

  function todayIsoLabel() {
    return new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' });
  }

  function renderTabs() {
    const tabs = [
      { key: 'juggle',    label: '⚽ Jonglerie' },
      { key: 'objectifs', label: '🎯 Objectifs séance' },
    ];
    return `
      <nav class="live-tabs" role="tablist">
        ${tabs.map(t => `
          <button class="live-tab ${activeTab === t.key ? 'on' : ''}" type="button"
                  data-live-action="set-tab" data-tab="${t.key}"
                  role="tab" aria-selected="${activeTab === t.key}">
            ${h(t.label)}
          </button>`).join('')}
      </nav>`;
  }

  /* ── Vue Jonglerie ── */

  function renderJuggleView() {
    const cat = state().cat;
    const pres = filteredPresents(); // v8.18.0 : filtré par groupe actif
    // On n'affiche QUE les présents (plus de fallback "tous les joueurs"
    // pour ne pas noyer l'éducateur avec les absents).
    let visibleP = sortedPlayers(cat).filter(p => pres.includes(p));
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      visibleP = visibleP.filter(pid => playerLabel(pid).toLowerCase().includes(q));
    }

    const legendText = pres.length === 0
      ? 'Aucun présent — clique 👥 pour cocher'
      : `${visibleP.length} présent${visibleP.length > 1 ? 's' : ''}`;

    return `
      <div class="live-shell">
        ${renderHeader('Jonglerie · ' + todayIsoLabel())}
        ${renderTabs()}
        <div class="live-toolbar">
          <input type="search" class="live-search" placeholder="🔍 Rechercher un joueur…"
                 value="${h(searchQuery)}" data-live-action="search" autocomplete="off">
          <span class="live-juggle-legend">${legendText}</span>
        </div>
        <div class="live-juggle-list">
          ${visibleP.length === 0
            ? '<p class="live-empty">Aucun joueur présent sélectionné.<br>Clique sur <strong>👥</strong> en haut à droite pour cocher les présents.</p>'
            : visibleP.map(pid => renderJuggleRow(pid)).join('')}
        </div>
      </div>`;
  }

  /* ── Vue Jonglerie MOBILE (optimisée bord de terrain, 1 main portrait) ──
     Workflow : sélectionner un pied → saisir tout le groupe sur ce pied → suivant.
     Un seul input visible par joueur. Enter = valide + auto-focus suivant non-saisi. */

  function renderJuggleViewMobile() {
    const cat = state().cat;
    const pres = filteredPresents(); // v8.18.0 : filtré par groupe actif
    let visibleP = sortedPlayers(cat).filter(p => pres.includes(p));
    const today = todayIso();

    // Compter les saisis / non-saisis pour le pied actif
    const isSaisi = pid => {
      const log = loadJuggleLog(pid);
      const entry = log.find(e => e.date === today);
      return entry && entry[activeFoot] != null && entry[activeFoot] !== '';
    };
    const nbSaisi = visibleP.filter(isSaisi).length;
    const nbTotal = visibleP.length;

    // Filtre recherche
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      visibleP = visibleP.filter(pid => playerLabel(pid).toLowerCase().includes(q));
    }
    // Filtre masquage
    if (hideSaisi) {
      visibleP = visibleP.filter(pid => !isSaisi(pid));
    }
    // Tri : non-saisis en premier, saisis à la fin
    visibleP.sort((a, b) => {
      const sa = isSaisi(a), sb = isSaisi(b);
      if (sa === sb) return playerLabel(a).localeCompare(playerLabel(b));
      return sa ? 1 : -1;
    });

    const footLabels = { droit: '🦶 Droit', gauche: '🦶 Gauche', deux: '🦶🦶 2 pieds' };
    const footTabs = ['droit', 'gauche', 'deux'].map(f => `
      <button class="live-mobile-foot-tab ${f === activeFoot ? 'on' : ''}" type="button"
              data-live-action="set-foot" data-foot="${f}">
        ${footLabels[f]}
      </button>`).join('');

    const rows = visibleP.length === 0
      ? `<p class="live-mobile-empty">${pres.length === 0
          ? 'Aucun présent. Clique 👥 en haut.'
          : hideSaisi
            ? '🎉 Tous saisis sur ce pied ! Décoche "Masquer déjà saisis" ou passe au pied suivant.'
            : 'Aucun joueur ne correspond à la recherche.'}</p>`
      : visibleP.map(pid => renderJuggleRowMobile(pid)).join('');

    return `
      <div class="live-shell live-shell-mobile">
        ${renderMobileHead(cat, nbSaisi, nbTotal)}

        <div class="live-mobile-foot-tabs">${footTabs}</div>

        <div class="live-mobile-toolbar">
          <input type="search" class="live-mobile-search" placeholder="🔍 Chercher un joueur…"
                 value="${h(searchQuery)}" data-live-action="search" autocomplete="off">
          <label class="live-mobile-hide-toggle">
            <input type="checkbox" ${hideSaisi ? 'checked' : ''} data-live-action="toggle-hide-saisi">
            Masquer déjà saisis
          </label>
        </div>

        <div class="live-mobile-list">
          ${rows}
        </div>
      </div>`;
  }

  // v8.17.0 : header mobile partagé entre vue Jonglerie et vue Objectifs
  // v8.18.0 : filtre par groupe (défini en pré-séance) sous le switch onglets
  function renderMobileHead(cat, nbSaisi, nbTotal) {
    const groupes = getGroupes();
    const groupeTabs = groupes.length > 0 ? `
      <div class="live-mobile-groupes">
        <button class="live-mobile-groupe-tab ${activeGroupe === 'all' ? 'on' : ''}" type="button"
                data-live-action="set-groupe" data-groupe="all">
          👥 Tous (${presentPids().length})
        </button>
        ${groupes.map(g => {
          const presentsInGroupe = g.pids.filter(pid => presentPids().includes(pid)).length;
          return `
            <button class="live-mobile-groupe-tab ${String(activeGroupe) === String(g.idx) ? 'on' : ''}" type="button"
                    data-live-action="set-groupe" data-groupe="${g.idx}">
              ${h(g.label)} (${presentsInGroupe})
            </button>`;
        }).join('')}
      </div>` : '';
    return `
      <header class="live-mobile-head">
        <button class="live-mobile-close" type="button" data-live-action="close" aria-label="Fermer">×</button>
        <div class="live-mobile-title">
          <span class="live-mobile-cat">${h((window.CAT_LABELS?.[cat] || cat).toUpperCase())}</span>
          <span class="live-mobile-presents" data-live-action="open-presents" title="Gérer les présents">
            👥 ${nbSaisi != null ? nbSaisi + '/' + nbTotal : presentPids().length}
          </span>
        </div>
        <button class="live-mobile-finish" type="button" data-live-action="finish-session" title="Terminer la séance">
          ✅
        </button>
      </header>
      <div class="live-mobile-tabs">
        <button class="live-mobile-tab ${activeTab === 'juggle' ? 'on' : ''}" type="button"
                data-live-action="set-tab" data-tab="juggle">⚽ Jonglerie</button>
        <button class="live-mobile-tab ${activeTab === 'objectifs' ? 'on' : ''}" type="button"
                data-live-action="set-tab" data-tab="objectifs">🎯 Objectifs</button>
      </div>
      ${groupeTabs}`;
  }

  // v8.17.0 : vue Objectifs mobile — objectifs scrollables avec compteurs tactiles
  function renderObjectifsViewMobile() {
    ensureObjectivesFromWeek();
    const cat = state().cat;
    const s = todaySession();
    const objectives = s?.objectives || [];
    const pres = filteredPresents(); // v8.18.0 : filtré par groupe actif

    const totalReussites = objectives.reduce((sum, o) => sum + (o.reussites || 0), 0);
    const totalTentatives = objectives.reduce((sum, o) => sum + (o.tentatives || 0), 0);
    const ratio = totalTentatives > 0 ? Math.round((totalReussites / totalTentatives) * 100) : null;
    const acquis = objectives.filter(o => o.acquis).length;

    const list = objectives.length === 0
      ? `<div class="live-mobile-empty">
           <p>Aucun objectif défini.</p>
           <p style="font-size:12px;color:#94a3b8;margin-top:8px">
             Ajoute-en un ci-dessous, ou définis les principes dans la pré-séance.
           </p>
         </div>`
      : `<div class="live-obj-list">${objectives.map(renderObjectiveCardMobile).join('')}</div>`;

    return `
      <div class="live-shell live-shell-mobile">
        ${renderMobileHead(cat, null, null)}

        <div class="live-obj-summary live-obj-summary-mobile">
          <div class="live-obj-stat"><strong>${pres.length}</strong><span>Présents</span></div>
          <div class="live-obj-stat"><strong>${acquis}/${objectives.length}</strong><span>Acquis</span></div>
          <div class="live-obj-stat"><strong>${ratio != null ? ratio + '%' : '—'}</strong><span>Ratio</span></div>
        </div>

        <div class="live-mobile-list">
          ${list}
          <form class="live-obj-add live-obj-add-mobile" onsubmit="return false;">
            <input type="text" placeholder="+ Ajouter un objectif"
                   maxlength="80" id="live-obj-new-input">
            <button class="btn btn-primary" type="button" data-live-action="add-custom-obj">+</button>
          </form>
        </div>
      </div>`;
  }

  // Carte objectif mobile — plus compacte que desktop
  function renderObjectiveCardMobile(o) {
    const ratio = o.tentatives > 0 ? Math.round((o.reussites / o.tentatives) * 100) : null;
    const ratioCol = ratio == null ? '#94a3b8' : ratio >= 75 ? '#16a34a' : ratio >= 50 ? '#d97706' : '#dc2626';
    const struggling = Array.isArray(o.strugglingPids) ? o.strugglingPids : [];
    const isOpen = !!expandedStruggling[o.key];
    const pres = filteredPresents(); // v8.18.0 : seulement les joueurs du groupe actif

    const strugglePanel = isOpen ? `
      <div class="live-obj-struggle-panel">
        <div class="live-obj-struggle-head">
          <strong>⚠ En difficulté</strong>
          <div style="display:flex;gap:6px">
            ${struggling.length ? `<button class="live-obj-struggle-clear" type="button" data-live-action="clear-struggling" data-key="${h(o.key)}">Vider</button>` : ''}
            <button class="live-obj-struggle-close" type="button" data-live-action="toggle-struggle-ui" data-key="${h(o.key)}">Fermer</button>
          </div>
        </div>
        ${pres.length === 0
          ? '<p class="live-struggle-empty">Aucun présent.</p>'
          : `<div class="live-struggle-chips">${pres.map(pid => {
              const on = struggling.includes(pid);
              return `<button class="live-struggle-chip ${on ? 'on' : ''}" type="button"
                              data-live-action="toggle-struggling" data-key="${h(o.key)}" data-pid="${h(pid)}">
                        ${on ? '⚠ ' : ''}${h(playerLabel(pid))}
                      </button>`;
            }).join('')}</div>`}
      </div>` : '';

    return `
      <article class="live-obj-card live-obj-card-mobile ${o.acquis ? 'is-acquis' : ''}" data-key="${h(o.key)}">
        <div class="live-obj-head">
          <div class="live-obj-title">
            ${o.principleNum ? `<span class="live-obj-num">#${o.principleNum}</span>` : ''}
            <span>${h(o.label)}</span>
          </div>
          <button class="live-obj-rm" type="button" data-live-action="remove-obj" data-key="${h(o.key)}" title="Retirer">×</button>
        </div>

        <div class="live-obj-counters-mobile">
          <button class="live-obj-btn-mobile dec" type="button" data-live-action="dec-obj" data-key="${h(o.key)}" data-field="reussites">−</button>
          <div class="live-obj-count-cell">
            <div class="live-obj-count-val">${o.reussites || 0}</div>
            <div class="live-obj-count-lbl">Réussies</div>
          </div>
          <button class="live-obj-btn-mobile inc reussite" type="button" data-live-action="inc-obj" data-key="${h(o.key)}" data-field="reussites">+</button>

          <button class="live-obj-btn-mobile dec" type="button" data-live-action="dec-obj" data-key="${h(o.key)}" data-field="tentatives">−</button>
          <div class="live-obj-count-cell">
            <div class="live-obj-count-val">${o.tentatives || 0}</div>
            <div class="live-obj-count-lbl">Tentatives</div>
          </div>
          <button class="live-obj-btn-mobile inc tentative" type="button" data-live-action="inc-obj" data-key="${h(o.key)}" data-field="tentatives">+</button>
        </div>

        <div class="live-obj-ratio-mobile" style="color:${ratioCol}">
          ${ratio != null ? ratio + '% de réussite' : 'Pas encore de tentatives'}
        </div>

        <div class="live-obj-actions live-obj-actions-mobile">
          <label class="live-obj-acquis-toggle">
            <input type="checkbox" ${o.acquis ? 'checked' : ''} data-live-action="toggle-acquis" data-key="${h(o.key)}">
            <span>✓ Acquis</span>
          </label>
          <button class="live-obj-struggle-toggle" type="button"
                  data-live-action="toggle-struggle-ui" data-key="${h(o.key)}">
            ⚠ Difficulté ${struggling.length ? `<span class="live-obj-struggle-count">${struggling.length}</span>` : ''}
          </button>
        </div>
        ${strugglePanel}
      </article>`;
  }

  function renderJuggleRowMobile(pid) {
    const log = loadJuggleLog(pid);
    const today = todayIso();
    const todayEntry = log.find(e => e.date === today) || {};
    const last = log.filter(e => e.date !== today)
                  .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    const cur = todayEntry[activeFoot];
    const prev = last?.[activeFoot];
    const filled = cur != null && cur !== '';

    // Initiale pour avatar
    const name = playerLabel(pid);
    const initial = (name[0] || '?').toUpperCase();

    return `
      <article class="live-mobile-row ${filled ? 'is-filled' : ''}" data-pid="${h(pid)}">
        <span class="live-mobile-avatar">${h(initial)}</span>
        <span class="live-mobile-name">${h(name)}</span>
        <input type="number" min="0" max="500" step="1" inputmode="numeric"
               class="live-mobile-input"
               value="${filled ? cur : ''}"
               placeholder="${prev != null ? prev : '—'}"
               data-filled="${filled ? 'true' : 'false'}"
               data-live-action="save-juggle-mobile"
               data-pid="${h(pid)}">
        ${filled ? '<span class="live-mobile-check">✓</span>' : ''}
      </article>`;
  }

  // Migration douce : anciennes entrées avec fort/faible → utiliser comme fallback affichage
  function migrateEntry(entry) {
    if (!entry) return {};
    const out = Object.assign({}, entry);
    // Pas d'écrasement : si gauche/droit/deux existent, ils gagnent. Sinon fort/faible utilisés en lecture seule.
    return out;
  }

  function renderJuggleRow(pid) {
    const log = loadJuggleLog(pid);
    const today = todayIso();
    const todayEntry = migrateEntry(log.find(e => e.date === today));
    const last = migrateEntry(log.filter(e => e.date !== today)
                    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]);

    const t = (cur, prev) => cur != null && prev != null ? cur - prev : null;
    const trendCls = v => v == null ? '' : v > 0 ? 'trend-up' : v < 0 ? 'trend-down' : 'trend-flat';
    const trendIco = v => v == null ? '' : v > 0 ? '↑' : v < 0 ? '↓' : '=';

    const feet = [
      { key: 'gauche', label: 'Pied gauche' },
      { key: 'droit',  label: 'Pied droit' },
      { key: 'deux',   label: 'Des 2 pieds' },
    ];

    const inputs = feet.map(f => {
      const cur = todayEntry[f.key];
      const prev = last?.[f.key];
      const trend = t(cur, prev);
      return `
        <label class="live-juggle-input-wrap">
          <span class="live-juggle-lbl">${h(f.label)}</span>
          <input type="number" min="0" max="500" step="1" inputmode="numeric"
                 class="live-juggle-input"
                 value="${cur != null ? cur : ''}"
                 placeholder="${prev != null ? prev : '—'}"
                 data-live-action="save-juggle" data-pid="${h(pid)}" data-foot="${f.key}">
          ${trend != null ? `<span class="live-juggle-trend ${trendCls(trend)}">${trendIco(trend)}${Math.abs(trend)}</span>` : ''}
        </label>`;
    }).join('');

    // Ligne de rappel : affiche G / D / 2P de la dernière séance
    let lastLine = 'Première mesure';
    if (last?.date) {
      const g = last.gauche ?? (last.faible ?? '—');
      const d = last.droit ?? (last.fort ?? '—');
      const b = last.deux ?? '—';
      lastLine = `Dernière (${h(last.date)}) — G:${g} · D:${d} · 2P:${b}`;
    }

    return `
      <article class="live-juggle-row" data-pid="${h(pid)}">
        <div class="live-juggle-name">${h(playerLabel(pid))}</div>
        <div class="live-juggle-inputs">${inputs}</div>
        <div class="live-juggle-last">${lastLine}</div>
      </article>`;
  }

  /* ── Vue Objectifs séance ── */

  function renderObjectifsView() {
    ensureObjectivesFromWeek();
    const s = todaySession();
    const objectives = s?.objectives || [];
    const pres = presentPids().length;

    // Résumé
    const totalReussites = objectives.reduce((sum, o) => sum + (o.reussites || 0), 0);
    const totalTentatives = objectives.reduce((sum, o) => sum + (o.tentatives || 0), 0);
    const ratio = totalTentatives > 0 ? Math.round((totalReussites / totalTentatives) * 100) : null;
    const acquis = objectives.filter(o => o.acquis).length;

    return `
      <div class="live-shell">
        ${renderHeader('Objectifs · ' + todayIsoLabel())}
        ${renderTabs()}
        <div class="live-obj-summary">
          <div class="live-obj-stat"><strong>${pres}</strong><span>Présents</span></div>
          <div class="live-obj-stat"><strong>${acquis}/${objectives.length}</strong><span>Acquis</span></div>
          <div class="live-obj-stat"><strong>${totalReussites}/${totalTentatives}</strong><span>Réussite</span></div>
          <div class="live-obj-stat"><strong>${ratio != null ? ratio + '%' : '—'}</strong><span>Ratio</span></div>
        </div>

        ${objectives.length === 0 ? `
          <div class="live-empty" style="padding: 40px 20px">
            <p>Aucun objectif défini pour cette séance.</p>
            <p style="font-size:12px;color:#94a3b8;margin-top:8px">
              Coche des principes dans la <strong>Fiche pré-séance</strong> (ou définis un cycle dans le <strong>Plan de saison</strong>) — ils apparaîtront ici automatiquement.
            </p>
          </div>
        ` : `<div class="live-obj-list">${objectives.map(renderObjectiveCard).join('')}</div>`}

        <form class="live-obj-add" onsubmit="return false;">
          <input type="text" placeholder="+ Ajouter un objectif custom (ex: coup-franc direct)"
                 maxlength="80" id="live-obj-new-input">
          <button class="btn btn-primary" type="button" data-live-action="add-custom-obj">Ajouter</button>
        </form>
      </div>`;
  }

  function renderObjectiveCard(o) {
    const ratio = o.tentatives > 0 ? Math.round((o.reussites / o.tentatives) * 100) : null;
    const badge = o.principleNum ? `<span class="live-obj-num">#${o.principleNum}</span>` : '';
    const custom = o.source === 'custom' ? '<span class="live-obj-tag">perso</span>' : '';
    const ratioCol = ratio == null ? '#94a3b8' : ratio >= 75 ? '#16a34a' : ratio >= 50 ? '#d97706' : '#dc2626';
    return `
      <article class="live-obj-card ${o.acquis ? 'is-acquis' : ''}" data-key="${h(o.key)}">
        <div class="live-obj-head">
          <div class="live-obj-title">
            ${badge}${custom}
            <span>${h(o.label)}</span>
          </div>
          <button class="live-obj-rm" type="button" data-live-action="remove-obj" data-key="${h(o.key)}"
                  title="Retirer">×</button>
        </div>
        ${o.objective ? `<div class="live-obj-objective">🎯 ${h(o.objective)}</div>` : ''}
        <div class="live-obj-counters">
          <div class="live-obj-counter">
            <div class="live-obj-counter-val">${o.reussites || 0}</div>
            <div class="live-obj-counter-lbl">Réussies</div>
            <div class="live-obj-counter-btns">
              <button class="live-obj-btn dec" type="button" data-live-action="dec-obj" data-key="${h(o.key)}" data-field="reussites">−</button>
              <button class="live-obj-btn inc reussite" type="button" data-live-action="inc-obj" data-key="${h(o.key)}" data-field="reussites">+ Réussite</button>
            </div>
          </div>
          <div class="live-obj-counter">
            <div class="live-obj-counter-val">${o.tentatives || 0}</div>
            <div class="live-obj-counter-lbl">Tentatives</div>
            <div class="live-obj-counter-btns">
              <button class="live-obj-btn dec" type="button" data-live-action="dec-obj" data-key="${h(o.key)}" data-field="tentatives">−</button>
              <button class="live-obj-btn inc tentative" type="button" data-live-action="inc-obj" data-key="${h(o.key)}" data-field="tentatives">+ Tentative</button>
            </div>
          </div>
          <div class="live-obj-ratio" style="color:${ratioCol}">
            <div class="live-obj-ratio-val">${ratio != null ? ratio + '%' : '—'}</div>
            <div class="live-obj-ratio-lbl">Ratio</div>
          </div>
        </div>
        <div class="live-obj-actions">
          <label class="live-obj-acquis-toggle">
            <input type="checkbox" ${o.acquis ? 'checked' : ''}
                   data-live-action="toggle-acquis" data-key="${h(o.key)}">
            <span>✓ Objectif acquis</span>
          </label>
          <input type="text" class="live-obj-note" placeholder="Note rapide (facultatif)…"
                 value="${h(o.notes || '')}"
                 data-live-action="obj-note" data-key="${h(o.key)}">
        </div>
        ${renderStrugglingSection(o)}
      </article>`;
  }

  // v8.16.0 : section joueurs en difficulté — collapsible pour pas encombrer
  function renderStrugglingSection(o) {
    const struggling = Array.isArray(o.strugglingPids) ? o.strugglingPids : [];
    const pres = filteredPresents(); // v8.18.0
    const isOpen = !!expandedStruggling[o.key];
    if (!isOpen) {
      return `
        <button class="live-obj-struggle-toggle" type="button"
                data-live-action="toggle-struggle-ui" data-key="${h(o.key)}"
                title="Marquer les joueurs qui ont eu du mal sur cet exo">
          ⚠ Joueurs en difficulté ${struggling.length > 0 ? `<span class="live-obj-struggle-count">${struggling.length}</span>` : ''}
        </button>`;
    }
    const chips = pres.map(pid => {
      const on = struggling.includes(pid);
      return `
        <button class="live-struggle-chip ${on ? 'on' : ''}" type="button"
                data-live-action="toggle-struggling" data-key="${h(o.key)}" data-pid="${h(pid)}">
          ${on ? '⚠ ' : ''}${h(playerLabel(pid))}
        </button>`;
    }).join('');
    return `
      <div class="live-obj-struggle-panel">
        <div class="live-obj-struggle-head">
          <strong>⚠ Joueurs en difficulté sur cet exo</strong>
          <div style="display:flex;gap:6px">
            ${struggling.length ? `<button class="live-obj-struggle-clear" type="button" data-live-action="clear-struggling" data-key="${h(o.key)}">Tout décocher</button>` : ''}
            <button class="live-obj-struggle-close" type="button" data-live-action="toggle-struggle-ui" data-key="${h(o.key)}">Fermer</button>
          </div>
        </div>
        ${pres.length === 0
          ? '<p class="live-struggle-empty">Aucun présent sélectionné.</p>'
          : `<div class="live-struggle-chips">${chips}</div>`}
      </div>`;
  }

  /* ── Modal Présents ── */

  function renderPresentPicker() {
    const cat = state().cat;
    const players = sortedPlayers(cat);
    const pres = presentPids();
    return `
      <div class="live-present-picker" data-live-action="close-presents-backdrop">
        <div class="live-present-box" data-live-action="noop">
          <header class="live-present-head">
            <h3>👥 Présents ce soir</h3>
            <button class="live-close" type="button" data-live-action="close-presents">×</button>
          </header>
          <div class="live-present-bulk">
            <span>${pres.length}/${players.length} sélectionnés</span>
            <button class="btn btn-ghost" type="button" data-live-action="select-all-presents">Tout cocher</button>
            <button class="btn btn-ghost" type="button" data-live-action="select-none-presents">Tout décocher</button>
          </div>
          <div class="live-present-list">
            ${players.map(pid => {
              const on = pres.includes(pid);
              return `
                <label class="live-present-row ${on ? 'on' : ''}">
                  <input type="checkbox" ${on ? 'checked' : ''}
                         data-live-action="toggle-present" data-pid="${h(pid)}">
                  <span>${h(playerLabel(pid))}</span>
                </label>`;
            }).join('')}
          </div>
          <footer class="live-present-foot">
            <button class="btn btn-primary" type="button" data-live-action="close-presents">Valider</button>
          </footer>
        </div>
      </div>`;
  }

  /* ── Actions ─────────────────────────────────────────── */

  function handleAction(el) {
    const action = el.dataset.liveAction;
    if (!action) return false;

    if (action === 'noop') { return true; }
    if (action === 'close') { close(); return true; }
    if (action === 'toggle-sun') { sunMode = !sunMode; renderOverlay(); return true; }
    if (action === 'finish-session') {
      const iso = todayIso();
      const cat = state().cat;
      const goToBilan = confirm(
        'Séance terminée ✅\n\n' +
        'Veux-tu faire le bilan de séance maintenant ?\n' +
        '(Ressenti, engagement, ce qui a marché…)\n\n' +
        'OK = ouvrir le bilan\nAnnuler = fermer juste le Mode Terrain'
      );
      close();
      if (goToBilan) {
        // Naviguer vers Bilans → Séances → détail de la séance du jour
        state().view = 'bilans';
        state().bilansTab = 'seances';
        state().historySessionDate = iso;
        utils().renderAll?.();
        // Petit délai pour scroller sur le bloc bilan
        setTimeout(() => {
          const bilanEl = document.querySelector('.sh-bilan-section');
          if (bilanEl) bilanEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 200);
      }
      return true;
    }
    if (action === 'set-tab') {
      // v8.28.0 : snapshot inputs jonglerie avant re-render (idem set-foot)
      document.querySelectorAll('.live-mobile-input').forEach(inp => {
        const pid = inp.dataset.pid;
        if (!pid) return;
        const raw = inp.value;
        const val = raw.trim() === '' ? null : Math.max(0, Math.min(500, parseInt(raw, 10) || 0));
        saveJuggle(pid, activeFoot, val);
      });
      activeTab = el.dataset.tab || 'juggle';
      renderOverlay();
      return true;
    }
    if (action === 'search') {
      searchQuery = el.value || '';
      // Mobile : re-render complet pour le tri non-saisi first
      if (isMobileView()) {
        renderOverlay();
        // Re-focus la barre search après re-render (sinon on perd le focus)
        requestAnimationFrame(() => {
          const s = document.querySelector('.live-mobile-search');
          if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
        });
        return true;
      }
      // Desktop : patch juste la liste pour préserver scroll
      const list = document.querySelector('.live-juggle-list');
      if (list) {
        const cat = state().cat;
        const pres = presentPids();
        let vp = sortedPlayers(cat).filter(p => pres.includes(p));
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          vp = vp.filter(pid => playerLabel(pid).toLowerCase().includes(q));
        }
        list.innerHTML = vp.length === 0
          ? '<p class="live-empty">Aucun joueur trouvé.</p>'
          : vp.map(pid => renderJuggleRow(pid)).join('');
      }
      return true;
    }
    if (action === 'save-juggle') {
      const pid = el.dataset.pid;
      const foot = el.dataset.foot;
      const val = el.value.trim() === '' ? null : Math.max(0, Math.min(500, parseInt(el.value, 10) || 0));
      saveJuggle(pid, foot, val);
      return true;
    }

    // ── Mode Terrain MOBILE ──────────────────────────────
    if (action === 'set-foot') {
      // v8.28.0 FIX : snapshot tous les inputs jonglerie en cours avant le re-render
      // pour que les frappes non-encore-sauvées (ex: tape 42, change pied sans Enter)
      // soient persistées. Évite la perte de data lors du switch Droit → Gauche.
      document.querySelectorAll('.live-mobile-input').forEach(inp => {
        const pid = inp.dataset.pid;
        if (!pid) return;
        const raw = inp.value;
        const val = raw.trim() === '' ? null : Math.max(0, Math.min(500, parseInt(raw, 10) || 0));
        saveJuggle(pid, activeFoot, val);
      });
      activeFoot = el.dataset.foot || 'droit';
      renderOverlay();
      return true;
    }
    if (action === 'toggle-hide-saisi') {
      hideSaisi = !!el.checked;
      renderOverlay();
      return true;
    }
    if (action === 'save-juggle-mobile') {
      const pid = el.dataset.pid;
      const val = el.value.trim() === '' ? null : Math.max(0, Math.min(500, parseInt(el.value, 10) || 0));
      saveJuggle(pid, activeFoot, val);
      // v8.28.0 : feedback visuel + flash vert "saved"
      const row = el.closest('.live-mobile-row');
      if (row && val != null) {
        row.classList.add('is-filled');
        el.dataset.filled = 'true';
        if (!row.querySelector('.live-mobile-check')) {
          const chk = document.createElement('span');
          chk.className = 'live-mobile-check';
          chk.textContent = '✓';
          row.appendChild(chk);
        }
        // Flash visuel bref
        el.classList.add('just-saved');
        clearTimeout(el._savedTimer);
        el._savedTimer = setTimeout(() => el.classList.remove('just-saved'), 600);
      } else if (row && val == null) {
        // Valeur effacée : retirer check et classe filled
        row.classList.remove('is-filled');
        el.dataset.filled = 'false';
        const chk = row.querySelector('.live-mobile-check');
        if (chk) chk.remove();
      }
      return true;
    }

    // Présents
    if (action === 'open-presents')  { presentPickerOpen = true; renderOverlay(); return true; }
    if (action === 'close-presents') { presentPickerOpen = false; renderOverlay(); return true; }
    if (action === 'close-presents-backdrop') {
      // Ferme uniquement si l'élément avec cette action est le backdrop lui-même
      // (pas remonté depuis un enfant qui n'a pas d'action propre)
      if (el.classList.contains('live-present-picker')) {
        presentPickerOpen = false;
        renderOverlay();
      }
      return true;
    }
    if (action === 'toggle-present') {
      togglePresent(el.dataset.pid);
      // Update just the row visual, no full re-render (préserve scroll)
      const row = el.closest('.live-present-row');
      if (row) row.classList.toggle('on', el.checked);
      // Update le compteur en haut
      const badge = document.querySelector('.live-presents-btn');
      const total = sortedPlayers(state().cat).length;
      if (badge) badge.textContent = `👥 ${presentPids().length}/${total}`;
      const cnt = document.querySelector('.live-present-bulk span');
      if (cnt) cnt.textContent = `${presentPids().length}/${total} sélectionnés`;
      return true;
    }
    if (action === 'select-all-presents')  { setAllPresent(true); renderOverlay(); return true; }
    if (action === 'select-none-presents') { setAllPresent(false); renderOverlay(); return true; }

    // Objectifs
    if (action === 'inc-obj')      { bumpObjective(el.dataset.key, el.dataset.field); renderOverlay(); return true; }
    if (action === 'dec-obj')      { decObjective(el.dataset.key, el.dataset.field); renderOverlay(); return true; }
    if (action === 'toggle-acquis'){ toggleAcquis(el.dataset.key); renderOverlay(); return true; }
    // v8.16.0 : flag joueurs en difficulté
    if (action === 'toggle-struggle-ui') {
      const k = el.dataset.key;
      expandedStruggling[k] = !expandedStruggling[k];
      renderOverlay();
      return true;
    }
    if (action === 'toggle-struggling') {
      toggleStruggling(el.dataset.key, el.dataset.pid);
      renderOverlay();
      return true;
    }
    if (action === 'clear-struggling') {
      clearStruggling(el.dataset.key);
      renderOverlay();
      return true;
    }
    // v8.18.0 : filtre groupe
    if (action === 'set-groupe') {
      // v8.28.0 : snapshot avant re-render pour ne pas perdre les frappes en cours
      document.querySelectorAll('.live-mobile-input').forEach(inp => {
        const pid = inp.dataset.pid;
        if (!pid) return;
        const raw = inp.value;
        const val = raw.trim() === '' ? null : Math.max(0, Math.min(500, parseInt(raw, 10) || 0));
        saveJuggle(pid, activeFoot, val);
      });
      activeGroupe = el.dataset.groupe === 'all' ? 'all' : el.dataset.groupe;
      renderOverlay();
      return true;
    }
    if (action === 'remove-obj')   {
      if (!confirm('Retirer cet objectif de la séance ?')) return true;
      removeObjective(el.dataset.key);
      renderOverlay();
      return true;
    }
    if (action === 'obj-note') {
      setObjectiveNote(el.dataset.key, el.value || '');
      return true;
    }
    if (action === 'add-custom-obj') {
      const input = document.getElementById('live-obj-new-input');
      addCustomObjective(input?.value || '');
      if (input) input.value = '';
      renderOverlay();
      return true;
    }

    return false;
  }

  /* ── API publique ────────────────────────────────────── */

  function isPlayerPresentToday(pid) { return isPresent(pid); }

  window.LiveTrainingModule = {
    open, close, isOpen, handleAction,
    isPlayerPresentToday,
  };

  // Raccourci clavier Shift+T pour ouvrir
  document.addEventListener('keydown', e => {
    if (e.shiftKey && e.key === 'T' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!visible) open();
      else close();
    }
  });

  // Mode Terrain mobile : Enter dans un input de jonglerie → save + focus suivant non-saisi
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const input = e.target;
    if (!input?.classList?.contains('live-mobile-input')) return;
    e.preventDefault();
    // 1) Déclenche le save (handler change natif)
    input.blur();
    // 2) Cherche le prochain input non-saisi
    const all = Array.from(document.querySelectorAll('.live-mobile-input'));
    const currentIdx = all.indexOf(input);
    // D'abord cherche après la position courante, puis en revenant au début
    const nextUnfilled = all.slice(currentIdx + 1).find(i => i.dataset.filled === 'false')
                      || all.slice(0, currentIdx).find(i => i.dataset.filled === 'false');
    if (nextUnfilled) {
      nextUnfilled.focus();
      nextUnfilled.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      toast('🎉 Tous les joueurs saisis sur ce pied ! Passe au suivant.');
    }
  });

  // Re-render à chaque resize (bascule portrait/paysage, orientation device)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!visible) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderOverlay(), 150);
  });
})();
