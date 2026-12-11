/**
 * exercises-library.js — Bibliothèque d'exercices réutilisables (v8.46.0 + seed)
 *
 * Stocke les exos que tu as utilisés avec consigne, variantes, durée, principes FFF.
 * Permet de les réutiliser d'une séance à l'autre sans réinventer la roue.
 *
 * Stockage : state.data._exercises = [{ id, title, cat, theme, principes, duree, consigne,
 *                                       variantes, materiel, photo, tags, createdAt, usedCount }]
 *
 * Expose : window.ExercisesLibrary.{ open, close, handleAction, getAll, getById,
 *                                    createExercise, updateExercise, deleteExercise,
 *                                    markAsUsed, packMissing, importPack }
 *
 * v8.59.0 : import du pack d'exos U11/U13 (exercises-pack.js → window.EXERCISES_PACK)
 */
(function () {
  'use strict';

  const STORAGE_KEY_LEGACY = 'cfb6_exercises_v1'; // fallback si pas dans state
  let modal = null;
  // modal = { mode: 'list' | 'create' | 'edit' | 'view', currentId, filter, searchQuery, draft }

  function state() { return window.appState || {}; }
  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function toast(m) { utils().showToast && utils().showToast(m); }

  /* ── CRUD ─────────────────────────────────────────────── */

  function getStore() {
    const s = state();
    if (!s.data) return [];
    if (!Array.isArray(s.data._exercises)) s.data._exercises = [];
    return s.data._exercises;
  }

  function saveStore() {
    utils().schedulePersist?.('Exercice enregistré');
  }

  function uid() {
    return 'ex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  /* ── v8.65.0 : procédé (échauffement / exercice / situation / jeu) + thèmes ── */

  const PROCEDES = [
    { key: 'echauffement', label: 'Échauffement', icon: '🔥' },
    { key: 'exercice',     label: 'Exercice',     icon: '🎯' },
    { key: 'situation',    label: 'Situation',    icon: '🧩' },
    { key: 'jeu',          label: 'Jeu',          icon: '⚽' },
  ];
  const PROC_WORDS = [
    ['echauffement', /echauffement/],
    ['situation', /situation|duel|\b1c1\b/],
    ['exercice', /exercice|circuit|technique|motricite|jonglerie/],
    ['jeu', /\bjeux?\b|match|rondo|toro|conservation|opposition/],
  ];
  const HIDDEN_TAGS = new Set(['pack', 'mes-fiches']);

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  // Procédé d'un exo : champ procede s'il est renseigné, sinon déduit du thème puis du titre
  // (le mot-clé qui apparaît en premier gagne : « Situation / Jeu » → situation).
  function procedeOf(ex) {
    if (!ex) return '';
    if (PROCEDES.some(p => p.key === ex.procede)) return ex.procede;
    for (const src of [ex.theme, ex.title]) {
      const s = norm(src);
      let best = '', at = Infinity;
      PROC_WORDS.forEach(([k, re]) => { const m = s.match(re); if (m && m.index < at) { at = m.index; best = k; } });
      if (best) return best;
    }
    return '';
  }

  // Thèmes = tags des exos (hors tags techniques), triés par fréquence.
  function themeOptions(list) {
    const n = {};
    (list || []).forEach(e => (e.tags || []).forEach(tg => { if (tg && !HIDDEN_TAGS.has(tg)) n[tg] = (n[tg] || 0) + 1; }));
    return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b))
      .map(key => ({ key, count: n[key], label: (key.charAt(0).toUpperCase() + key.slice(1)).replace(/-/g, ' ') }));
  }

  // Filtre : procede = clé PROCEDES ('' = tous) ; theme = 'p:5' (principe FFF) ou 't:conservation' (tag).
  function filterExercises(list, { procede, theme } = {}) {
    let out = (list || []).slice();
    if (procede) out = out.filter(e => procedeOf(e) === procede);
    if (theme && theme.startsWith('p:')) {
      const n = Number(theme.slice(2));
      out = out.filter(e => (e.principes || []).map(Number).includes(n));
    } else if (theme && theme.startsWith('t:')) {
      const tg = theme.slice(2);
      out = out.filter(e => (e.tags || []).includes(tg));
    }
    return out;
  }

  function getAll({ cat, tag, search } = {}) {
    let all = getStore().slice();
    if (cat) all = all.filter(e => Array.isArray(e.cat) && e.cat.includes(cat));
    if (tag) all = all.filter(e => Array.isArray(e.tags) && e.tags.includes(tag));
    if (search) {
      const q = search.toLowerCase();
      const qn = norm(q);
      all = all.filter(e => norm(e.title).includes(qn)
                         || norm(e.theme).includes(qn)
                         || norm(e.consigne).includes(qn)
                         || (e.tags || []).some(tg => norm(tg).includes(qn)));
    }
    return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  function getById(id) {
    return getStore().find(e => e.id === id) || null;
  }

  function createExercise(data) {
    const now = new Date().toISOString();
    const ex = {
      id: uid(),
      title: String(data.title || '').trim() || 'Exercice sans titre',
      cat: Array.isArray(data.cat) ? data.cat : (data.cat ? [data.cat] : [state().cat]),
      theme: String(data.theme || '').trim(),
      procede: PROCEDES.some(p => p.key === data.procede) ? data.procede : procedeOf(data),
      principes: Array.isArray(data.principes) ? data.principes : [],
      duree: Number(data.duree) || 20,
      consigne: String(data.consigne || '').trim(),
      variantes: String(data.variantes || '').trim(),
      materiel: String(data.materiel || '').trim(),
      photo: data.photo || null,
      schema: data.schema || null, // v8.72.0 : dessin re-modifiable (schema-editor.js)
      tags: Array.isArray(data.tags) ? data.tags : [],
      createdAt: now,
      updatedAt: now,
      usedCount: 0,
    };
    getStore().push(ex);
    saveStore();
    return ex;
  }

  function updateExercise(id, patch) {
    const ex = getById(id);
    if (!ex) return null;
    Object.assign(ex, patch, { updatedAt: new Date().toISOString() });
    saveStore();
    return ex;
  }

  function deleteExercise(id) {
    const store = getStore();
    const idx = store.findIndex(e => e.id === id);
    if (idx === -1) return false;
    store.splice(idx, 1);
    saveStore();
    return true;
  }

  function markAsUsed(id) {
    const ex = getById(id);
    if (ex) {
      ex.usedCount = (ex.usedCount || 0) + 1;
      ex.lastUsedAt = new Date().toISOString();
      saveStore();
    }
  }

  /* ── Pack d'exos (v8.59.0) ─────────────────────────────── */

  // v8.64.0 : plusieurs packs — 'u11u13' (pack rédigé) et 'axel' (exos tirés des fiches séance)
  function getPack(key) {
    if (key === 'axel') return window.EXERCISES_PACK_AXEL || { exercises: [] };
    return window.EXERCISES_PACK || { exercises: [] };
  }

  // Pure (testée) : rattache les exos aux séances passées listées par le pack.
  // Ajoute les ids (présents dans haveIds) à preparation.exercises, sans doublon.
  // Retourne le nombre de séances modifiées.
  function linkPackSessions(sessionsStore, pack, haveIds) {
    let touched = 0;
    const have = haveIds instanceof Set ? haveIds : new Set(haveIds || []);
    Object.entries((pack && pack.sessions) || {}).forEach(([k, ids]) => {
      const [cat, date] = k.split('|');
      const s = sessionsStore?.[cat]?.[date];
      if (!s || typeof s !== 'object') return;
      if (!s.preparation || typeof s.preparation !== 'object') s.preparation = {};
      const cur = Array.isArray(s.preparation.exercises) ? s.preparation.exercises : [];
      const add = (ids || []).filter(id => have.has(id) && !cur.includes(id));
      if (!add.length) return;
      s.preparation.exercises = cur.concat(add);
      touched++;
    });
    return touched;
  }

  // Nombre de séances où chaque exo du pack a été fait (→ usedCount à l'import).
  function packUsage(pack) {
    const n = {};
    Object.values((pack && pack.sessions) || {}).forEach(ids => (ids || []).forEach(id => { n[id] = (n[id] || 0) + 1; }));
    return n;
  }

  // Schémas du pack (assets/exos/*.jpg) → data URL, pour qu'ils voyagent avec l'exo (sync, PDF).
  async function fetchPackPhotos(pack, ids) {
    const out = {};
    await Promise.all(((pack && pack.exercises) || []).filter(e => e.photoUrl && ids.includes(e.id)).map(async e => {
      try {
        const res = await fetch(e.photoUrl);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        // Type forcé : certains serveurs renvoient application/octet-stream pour les .jpg
        const blob = new Blob([await res.arrayBuffer()], { type: 'image/jpeg' });
        out[e.id] = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
      } catch (err) { console.warn('[pack] schéma indisponible', e.id, err); }
    }));
    return out;
  }

  function linkSessionsInStorage(pack) {
    const KEY = 'cfb6_live_sessions_v1';
    let store;
    try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return 0; }
    const have = new Set(getStore().map(e => e && e.id));
    const n = linkPackSessions(store, pack, have);
    if (n) localStorage.setItem(KEY, JSON.stringify(store));
    return n;
  }

  // Pure (testée) : exos du pack absents du store (comparaison par id stable).
  function packMissing(store, pack) {
    const have = new Set((store || []).map(e => e && e.id));
    return ((pack && pack.exercises) || []).filter(e => e && e.id && !have.has(e.id));
  }

  // Ajoute les exos manquants (copies propres) ; renvoie le nombre ajouté.
  function importPack(key, photos) {
    const pack = getPack(key);
    const missing = packMissing(getStore(), pack);
    if (!missing.length) return 0;
    const now = new Date().toISOString();
    const usage = packUsage(pack);
    missing.forEach(p => {
      getStore().push({
        id: p.id,
        title: p.title,
        cat: (p.cat || []).slice(),
        theme: p.theme || '',
        principes: (p.principes || []).slice(),
        duree: Number(p.duree) || 20,
        consigne: p.consigne || '',
        variantes: p.variantes || '',
        materiel: p.materiel || '',
        photo: (photos && photos[p.id]) || null,
        tags: (p.tags || []).slice(),
        createdAt: now,
        updatedAt: now,
        usedCount: usage[p.id] || 0,
        pack: key === 'axel' ? 'axel-' + (pack.version || 1) : (pack.version || 1),
      });
    });
    utils().schedulePersist?.(`${missing.length} exercices du pack ajoutés`);
    return missing.length;
  }

  function packButton() {
    const nA = packMissing(getStore(), getPack('axel')).length;
    const n = packMissing(getStore(), getPack()).length;
    return (nA ? `<button class="btn btn-ghost ex-pack-btn" type="button" data-ex-action="import-pack" data-pack="axel"
              title="Les exercices de tes fiches séance, avec leur schéma, reliés aux principes — modifiables ensuite">
              📒 Mes fiches (${nA})</button>` : '')
      + (n ? `<button class="btn btn-ghost ex-pack-btn" type="button" data-ex-action="import-pack"
              title="Exercices U11/U13 prêts à l'emploi, reliés aux principes FFF — modifiables ensuite">
              📦 Pack U11/U13 (${n})</button>` : '');
  }

  /* ── Modal ─────────────────────────────────────────────── */

  function open() {
    modal = { mode: 'list', filter: { cat: '', search: '' }, draft: null };
    render();
  }

  function close() {
    modal = null;
    render();
    // v8.53.0 : rafraîchit les compteurs de la page Pédagogie
    if (state().view === 'pedago') utils().renderMain?.();
  }

  function render() {
    let el = document.querySelector('#exercises-library-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'exercises-library-root';
      document.body.appendChild(el);
    }
    el.innerHTML = modal ? renderOverlay() : '';
  }

  function renderOverlay() {
    let body = '';
    if (modal.mode === 'list') body = renderList();
    else if (modal.mode === 'create' || modal.mode === 'edit') body = renderForm();
    else if (modal.mode === 'view') body = renderView();

    return `
      <div class="modal-overlay" data-ex-action="close-backdrop">
        <div class="modal-box ex-modal-box" style="max-width:900px;max-height:92vh;display:flex;flex-direction:column">
          <div class="modal-head">
            <div>
              <div class="card-kicker">Pédagogie</div>
              <h3>📚 Bibliothèque d'exercices</h3>
            </div>
            <button class="modal-close" type="button" data-ex-action="close">×</button>
          </div>
          ${body}
        </div>
      </div>`;
  }

  function renderList() {
    const cat = modal.filter.cat;
    const search = modal.filter.search;
    const all = getAll({ cat, search });
    const CATS = window.CATS || ['u13', 'u11'];
    const CAT_LABELS = window.CAT_LABELS || {};

    const catTabs = `
      <div class="ex-cat-filter">
        <button class="ex-cat-chip ${!cat ? 'on' : ''}" type="button"
                data-ex-action="set-cat-filter" data-cat="">Toutes</button>
        ${CATS.map(c => `
          <button class="ex-cat-chip ${cat === c ? 'on' : ''}" type="button"
                  data-ex-action="set-cat-filter" data-cat="${c}">
            ${h(CAT_LABELS[c] || c.toUpperCase())}
          </button>`).join('')}
      </div>`;

    const items = all.length === 0 ? `
      <div class="ex-empty">
        <p style="font-size:14px;color:#64748b">
          ${search || cat
            ? 'Aucun exo ne correspond à ce filtre.'
            : 'Aucun exercice enregistré. Clique <strong>+ Nouvel exercice</strong> pour démarrer ta bibliothèque.'}
        </p>
        ${!search && !cat ? `
          <p style="margin-top:12px">
            <button class="btn btn-ghost" type="button" data-ex-action="seed-samples">
              🌱 Ajouter 5 exemples de test
            </button>
          </p>` : ''}
      </div>
    ` : `
      <div class="ex-list">
        ${all.map(renderExerciseCard).join('')}
      </div>`;

    return `
      <div class="ex-body" style="padding:16px 20px;overflow-y:auto;flex:1">
        <div class="ex-toolbar">
          <input type="search" class="ex-search" placeholder="🔍 Rechercher un exercice…"
                 value="${h(search)}" data-ex-action="search" autocomplete="off">
          ${packButton()}
          <button class="btn btn-primary" type="button" data-ex-action="new">+ Nouvel exercice</button>
        </div>
        ${catTabs}
        ${items}
      </div>
      <div class="modal-footer">
        <span class="ps-info">${all.length} exercice${all.length > 1 ? 's' : ''}${cat ? ' · ' + h(CAT_LABELS[cat] || cat) : ''}</span>
        <button class="btn btn-ghost" type="button" data-ex-action="close">Fermer</button>
      </div>
    `;
  }

  function procedeBadge(ex) {
    const p = PROCEDES.find(x => x.key === procedeOf(ex));
    return p ? `<span class="ex-proc-badge ex-proc-${p.key}">${p.icon} ${h(p.label)}</span>` : '';
  }

  function renderExerciseCard(ex) {
    const catBadges = (ex.cat || []).map(c =>
      `<span class="ex-card-cat-badge">${h((window.CAT_LABELS?.[c] || c).toUpperCase())}</span>`
    ).join('');
    const principesStr = (ex.principes || []).length
      ? '· ' + ex.principes.map(p => '#' + p).join(' ')
      : '';
    const usedStr = ex.usedCount > 0
      ? `· Utilisé ${ex.usedCount}×`
      : '';
    return `
      <article class="ex-card ${ex.photo ? 'has-photo' : ''}" data-ex-action="view" data-id="${h(ex.id)}">
        ${ex.photo ? `<div class="ex-card-photo"><img src="${ex.photo}" alt="Schéma ${h(ex.title)}"></div>` : ''}
        <div class="ex-card-body">
          <div class="ex-card-head">
            <div class="ex-card-title">${h(ex.title)}</div>
            <div class="ex-card-duree">${ex.duree || '—'}'</div>
          </div>
          <div class="ex-card-meta">
            ${catBadges}
            ${procedeBadge(ex)}
            ${ex.theme ? `<span class="ex-card-theme">🎯 ${h(ex.theme)}</span>` : ''}
          </div>
          ${ex.consigne ? `<div class="ex-card-consigne">${h(ex.consigne.slice(0, 120))}${ex.consigne.length > 120 ? '…' : ''}</div>` : ''}
          <div class="ex-card-footer">
            <span class="ex-card-sub">${principesStr} ${usedStr}</span>
            <div class="ex-card-actions">
              <button class="ex-mini-btn" type="button" data-ex-action="edit" data-id="${h(ex.id)}">✏</button>
              <button class="ex-mini-btn danger" type="button" data-ex-action="delete" data-id="${h(ex.id)}">🗑</button>
            </div>
          </div>
        </div>
      </article>`;
  }

  function renderForm() {
    const isEdit = modal.mode === 'edit';
    const d = modal.draft || {};
    const CATS = window.CATS || ['u13', 'u11'];
    const CAT_LABELS = window.CAT_LABELS || {};

    return `
      <div class="ex-body" style="padding:20px;overflow-y:auto;flex:1">
        <h4 style="margin-bottom:14px">${isEdit ? '✏ Éditer l\'exercice' : '+ Nouvel exercice'}</h4>

        <div class="ex-form-grid">
          <div class="ex-form-row ex-form-row-full">
            <label>Titre *</label>
            <input type="text" class="ex-input" value="${h(d.title || '')}"
                   data-ex-action="set-draft" data-field="title" placeholder="Ex: Toro 5v2 en carré">
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Procédé</label>
            <div class="ex-cat-pickers">
              ${PROCEDES.map(p => {
                const on = (d.procede || procedeOf(d)) === p.key;
                return `<button class="ex-cat-picker ${on ? 'on' : ''}" type="button"
                                data-ex-action="set-procede" data-val="${p.key}">${p.icon} ${h(p.label)}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="ex-form-row">
            <label>Thème pédagogique</label>
            <input type="text" class="ex-input" value="${h(d.theme || '')}"
                   data-ex-action="set-draft" data-field="theme" placeholder="Ex: Conservation collective">
          </div>

          <div class="ex-form-row">
            <label>Durée (min)</label>
            <input type="number" class="ex-input" value="${d.duree || 20}" min="1" max="120"
                   data-ex-action="set-draft" data-field="duree">
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Catégories concernées</label>
            <div class="ex-cat-pickers">
              ${CATS.map(c => {
                const on = (d.cat || []).includes(c);
                return `<button class="ex-cat-picker ${on ? 'on' : ''}" type="button"
                                data-ex-action="toggle-cat" data-cat="${c}">
                          ${on ? '✓' : '☐'} ${h(CAT_LABELS[c] || c.toUpperCase())}
                        </button>`;
              }).join('')}
            </div>
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Consigne</label>
            <textarea class="ex-textarea" rows="4"
                      placeholder="Décris l'exo en 3-4 lignes : objectif, règles, scoring..."
                      data-ex-action="set-draft" data-field="consigne">${h(d.consigne || '')}</textarea>
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Variantes</label>
            <textarea class="ex-textarea" rows="3"
                      placeholder="Ex: Petit espace puis grand. Interdire 2 touches. Joker libre..."
                      data-ex-action="set-draft" data-field="variantes">${h(d.variantes || '')}</textarea>
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Matériel</label>
            <input type="text" class="ex-input" value="${h(d.materiel || '')}"
                   data-ex-action="set-draft" data-field="materiel" placeholder="Ex: 8 cônes, 2 ballons, 4 chasubles">
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>Principes FFF travaillés (${(d.principes || []).filter(n => n >= 1 && n <= 9).length})</label>
            ${renderPrincipesPicker(d.principes || [])}
          </div>

          <div class="ex-form-row ex-form-row-full">
            <label>📸 Visuel / schéma de l'exercice</label>
            ${d.photo
              ? `<div class="ex-photo-preview">
                   <img src="${d.photo}" alt="Schéma de l'exercice">
                   <div class="ex-photo-btns">
                     ${window.SchemaEditor ? `<button class="btn btn-ghost" type="button" data-ex-action="draw-schema">✏️ ${d.schema ? 'Modifier le schéma' : 'Dessiner un schéma à la place'}</button>` : ''}
                     <button class="btn btn-ghost" type="button" data-ex-action="remove-photo">🗑 Retirer l'image</button>
                   </div>
                 </div>`
              : `${window.SchemaEditor ? `<button class="ex-photo-upload-btn ex-draw-btn" type="button" data-ex-action="draw-schema">✏️ Dessiner le schéma</button>` : ''}
                 <label class="ex-photo-upload-btn">
                   📎 Choisir une image (depuis photos / tirée d'écran)
                   <input type="file" accept="image/*" data-ex-action="upload-photo" style="display:none">
                 </label>
                 <p style="font-size:11px;color:#94a3b8;margin-top:4px">
                   Photo du schéma au tableau, capture d'écran de ton PDF, croquis pris au stylo...
                 </p>`}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" data-ex-action="back-list">Annuler</button>
        <button class="btn btn-primary" type="button" data-ex-action="save">
          ${isEdit ? '💾 Enregistrer les modifs' : '+ Créer l\'exercice'}
        </button>
      </div>`;
  }

  // v8.51.0 : les 9 principes FFF en cases à cocher (remplace la saisie libre « 4, 7, 12 »)
  function renderPrincipesPicker(selected) {
    const sel = selected.map(Number);
    const list = window.FFF_PRINCIPLES || [];
    const horsRef = sel.filter(n => !list.some(p => p.num === n));
    return `
      <div class="sp-princ-pickers">
        ${list.map(p => {
          const on = sel.includes(p.num);
          return `<button class="sp-princ-picker ${on ? 'on' : ''}" type="button"
                          data-ex-action="toggle-principe" data-num="${p.num}">
                    ${on ? '✓' : '☐'} <strong>#${p.num}</strong> ${h(p.label)}
                  </button>`;
        }).join('')}
      </div>
      ${horsRef.length ? `
        <p style="font-size:11px;color:#b45309;margin-top:6px">
          ⚠ Numéros hors référentiel FFF (1-9) : ${horsRef.map(n => '#' + h(n)).join(' ')} — ignorés par le Plan de saison.
          <button class="ex-mini-btn" type="button" data-ex-action="clean-principes">Retirer</button>
        </p>` : ''}`;
  }

  function renderView() {
    const ex = getById(modal.currentId);
    if (!ex) return '<div class="ex-body"><p>Exercice introuvable.</p></div>';
    const catLabels = (ex.cat || []).map(c => (window.CAT_LABELS?.[c] || c).toUpperCase()).join(', ');
    return `
      <div class="ex-body" style="padding:20px;overflow-y:auto;flex:1">
        <div class="ex-view-head">
          <h2 style="margin-bottom:6px">${h(ex.title)}</h2>
          <div style="color:#64748b;font-size:13px">
            ${h(catLabels)} · ${ex.duree || '—'} min
            ${ex.theme ? ' · 🎯 ' + h(ex.theme) : ''}
          </div>
        </div>

        ${ex.photo ? `
          <section style="margin-top:16px">
            <div class="card-kicker">Visuel</div>
            <div class="ex-view-photo">
              <img src="${ex.photo}" alt="Schéma de ${h(ex.title)}">
            </div>
          </section>` : ''}

        ${ex.consigne ? `
          <section style="margin-top:16px">
            <div class="card-kicker">Consigne</div>
            <p style="white-space:pre-wrap;line-height:1.5">${h(ex.consigne)}</p>
          </section>` : ''}

        ${ex.variantes ? `
          <section style="margin-top:16px">
            <div class="card-kicker">Variantes</div>
            <p style="white-space:pre-wrap;line-height:1.5">${h(ex.variantes)}</p>
          </section>` : ''}

        ${ex.materiel ? `
          <section style="margin-top:16px">
            <div class="card-kicker">Matériel</div>
            <p>${h(ex.materiel)}</p>
          </section>` : ''}

        ${(ex.principes && ex.principes.length) ? `
          <section style="margin-top:16px">
            <div class="card-kicker">Principes FFF ciblés</div>
            <p>${ex.principes.map(p => {
              const lbl = (window.FFF_PRINCIPLES || []).find(x => x.num === Number(p))?.label || 'hors référentiel';
              return '<span style="display:inline-block;padding:3px 10px;background:#eff6ff;color:#185fa5;border-radius:12px;margin:2px;font-weight:600">#' + h(p) + ' · ' + h(lbl) + '</span>';
            }).join('')}</p>
          </section>` : ''}

        <section style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8">
          Créé le ${new Date(ex.createdAt).toLocaleDateString('fr-FR')}
          ${ex.usedCount ? ` · Utilisé ${ex.usedCount}×` : ' · Jamais utilisé'}
        </section>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" data-ex-action="back-list">← Retour</button>
        <button class="btn" type="button" data-ex-action="edit" data-id="${h(ex.id)}">✏ Éditer</button>
      </div>`;
  }

  /* ── Actions ─────────────────────────────────────────── */

  /* ── Seed exemples de test ──────────────────────────── */

  function seedSampleExercises() {
    const samples = [
      {
        title: 'Toro 5v2 en carré',
        cat: ['u11', 'u13'],
        theme: 'Conservation collective',
        principes: [4, 7],
        duree: 15,
        consigne: 'Carré de 10x10m. 5 joueurs à l\'extérieur conservent le ballon face à 2 défenseurs au centre. 2 touches max. Changement de défenseurs toutes les 2 min ou quand le ballon sort.',
        variantes: '1 touche seulement · Agrandir/réduire le carré · 6v2 pour faciliter · 4v2 pour densifier',
        materiel: '4 cônes, 1 ballon, chasubles',
        tags: ['conservation', 'echauffement'],
      },
      {
        title: 'Jonglerie progression',
        cat: ['u11', 'u13'],
        theme: 'Technique individuelle',
        principes: [1],
        duree: 10,
        consigne: 'Chaque joueur avec 1 ballon. Enchaîner : 10 jonglages pied droit, 10 pied gauche, 10 cuisse, 10 tête. Celui qui réussit tout gagne un défi bonus.',
        variantes: 'Alterner pied droit/gauche à chaque touche · En déplacement · En binôme face à face',
        materiel: '1 ballon par joueur',
        tags: ['technique', 'echauffement'],
      },
      {
        title: 'Jeu de passe en mouvement',
        cat: ['u13'],
        theme: 'Qualité de passe + appel',
        principes: [4, 5, 8],
        duree: 20,
        consigne: 'Zone 20x20m, 8 joueurs 1 ballon. Passer et bouger (donne et va). 2 touches max. Variantes d\'appel : croisé, dans le dos, en soutien.',
        variantes: '1 touche · Ajouter 1 défenseur neutre · Imposer un type d\'appel',
        materiel: '4 plots, 1 ballon',
        tags: ['passe', 'mouvement'],
      },
      {
        title: 'Conservation 4v4 + 2 jokers',
        cat: ['u13'],
        theme: 'Supériorité numérique',
        principes: [1, 4],
        duree: 20,
        consigne: 'Terrain 25x20m. 4v4 avec 2 jokers extérieurs qui jouent avec l\'équipe en possession. But : 10 passes consécutives = 1 point. Changer les jokers toutes les 3 min.',
        variantes: '1 seul joker · Jokers à l\'intérieur · Ajouter mini-buts pour transition',
        materiel: '8 plots, chasubles 2 couleurs, 1 ballon',
        tags: ['conservation', 'supériorité'],
      },
      {
        title: 'Match réduit à thème',
        cat: ['u11', 'u13'],
        theme: 'Jeu final',
        principes: [4, 5, 8],
        duree: 20,
        consigne: '4v4 ou 5v5 sur demi-terrain avec 2 petits buts. Consigne tournante toutes les 5 min : passe obligatoire avant tir, 3 passes avant de marquer, un joueur libre qui joue avec l\'équipe en possession.',
        variantes: 'Grand terrain · Avec gardiens · Imposer un pied faible',
        materiel: '4 mini-buts ou plots, chasubles, 1 ballon',
        tags: ['jeu', 'final'],
      },
    ];
    samples.forEach(s => createExercise(s));
  }

  function handleAction(el, event) {
    if (!el?.dataset) return false;
    const a = el.dataset.exAction;
    if (!a) return false;

    if (a === 'close') { close(); return true; }
    if (a === 'close-backdrop') {
      // v8.51.0 FIX : ne "consommer" le clic QUE si on ferme vraiment. Sinon un clic
      // sur un élément sans action (ex: <label> du bouton schéma) remontait jusqu'ici,
      // renvoyait true → preventDefault() → le sélecteur de fichier ne s'ouvrait jamais.
      if (event && event.target === el) { close(); return true; }
      return false;
    }
    if (a === 'search') {
      modal.filter.search = el.value || '';
      render();
      return true;
    }
    if (a === 'set-cat-filter') {
      modal.filter.cat = el.dataset.cat || '';
      render();
      return true;
    }
    if (a === 'new') {
      modal.mode = 'create';
      modal.draft = { cat: [state().cat] };
      render();
      return true;
    }
    if (a === 'edit') {
      const ex = getById(el.dataset.id);
      if (!ex) return true;
      modal.mode = 'edit';
      modal.currentId = ex.id;
      modal.draft = JSON.parse(JSON.stringify(ex));
      render();
      return true;
    }
    if (a === 'view') {
      modal.mode = 'view';
      modal.currentId = el.dataset.id;
      render();
      return true;
    }
    if (a === 'back-list') {
      modal.mode = 'list';
      modal.draft = null;
      render();
      return true;
    }
    if (a === 'set-draft') {
      const field = el.dataset.field;
      if (!modal.draft) modal.draft = {};
      modal.draft[field] = el.type === 'number' ? Number(el.value) : el.value;
      return true;
    }
    if (a === 'set-procede') {
      if (!modal.draft) modal.draft = {};
      modal.draft.procede = el.dataset.val;
      render();
      return true;
    }
    if (a === 'toggle-cat') {
      if (!modal.draft) modal.draft = {};
      if (!Array.isArray(modal.draft.cat)) modal.draft.cat = [];
      const c = el.dataset.cat;
      const idx = modal.draft.cat.indexOf(c);
      if (idx >= 0) modal.draft.cat.splice(idx, 1);
      else modal.draft.cat.push(c);
      render();
      return true;
    }
    if (a === 'upload-photo') {
      // v8.45.0 : upload image → resize max 1000px → base64 → stocké dans draft.photo
      const file = el.files?.[0];
      if (!file) return true;
      if (!/^image\//.test(file.type)) {
        toast('⚠ Format non supporté — utilise une image');
        return true;
      }
      const reader = new FileReader();
      reader.onload = function(ev) {
        const img = new Image();
        img.onload = function() {
          const MAX = 1000;
          let w = img.width, hH = img.height;
          if (w > MAX || hH > MAX) {
            const r = Math.min(MAX / w, MAX / hH);
            w = Math.round(w * r); hH = Math.round(hH * r);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = hH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, hH);
          const b64 = canvas.toDataURL('image/jpeg', 0.85);
          if (!modal.draft) modal.draft = {};
          modal.draft.photo = b64;
          modal.draft.schema = null; // une photo remplace le dessin
          render();
          toast('📸 Image ajoutée');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      return true;
    }
    if (a === 'draw-schema') {
      if (!window.SchemaEditor) return true;
      if (!modal.draft) modal.draft = {};
      window.SchemaEditor.open(modal.draft.schema || null, res => {
        if (!modal || !modal.draft) return;
        modal.draft.schema = res.schema;
        modal.draft.photo = res.photo;
        render();
        toast('✏️ Schéma ajouté');
      });
      return true;
    }
    if (a === 'remove-photo') {
      if (modal.draft) { modal.draft.photo = null; modal.draft.schema = null; }
      render();
      return true;
    }
    if (a === 'toggle-principe') {
      if (!modal.draft) modal.draft = {};
      const n = Number(el.dataset.num);
      const arr = (modal.draft.principes || []).map(Number);
      modal.draft.principes = arr.includes(n) ? arr.filter(x => x !== n) : arr.concat(n).sort((x, y) => x - y);
      render();
      return true;
    }
    if (a === 'clean-principes') {
      if (modal.draft) modal.draft.principes = (modal.draft.principes || []).map(Number).filter(n => n >= 1 && n <= 9);
      render();
      return true;
    }
    if (a === 'set-principes') {
      if (!modal.draft) modal.draft = {};
      modal.draft.principes = String(el.value || '')
        .split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n > 0);
      return true;
    }
    if (a === 'save') {
      if (!modal.draft?.title?.trim()) {
        toast('⚠ Titre obligatoire');
        return true;
      }
      if (modal.mode === 'create') {
        createExercise(modal.draft);
        toast('✅ Exercice créé');
      } else if (modal.mode === 'edit' && modal.currentId) {
        if (!modal.draft.procede) modal.draft.procede = procedeOf(modal.draft);
        updateExercise(modal.currentId, modal.draft);
        toast('✅ Exercice modifié');
      }
      modal.mode = 'list';
      modal.draft = null;
      render();
      return true;
    }
    if (a === 'import-pack' && el.dataset.pack === 'axel') {
      const pack = getPack('axel');
      const missing = packMissing(getStore(), pack);
      if (!missing.length) { toast('Tes fiches sont déjà dans ta bibliothèque'); return true; }
      const nS = Object.keys(pack.sessions || {}).length;
      if (!confirm(`Ajouter les ${missing.length} exercices tirés de tes fiches séance (avec leur schéma) ?

Ils seront aussi rattachés aux séances passées où tu les as faits (jusqu'à ${nS} séances) : leurs principes seront renseignés automatiquement.`)) return true;
      toast('📒 Import en cours…');
      fetchPackPhotos(pack, missing.map(e => e.id)).then(photos => {
        const added = importPack('axel', photos);
        utils().flushPersist?.();
        const linked = linkSessionsInStorage(pack);
        toast(`📒 ${added} exercice${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} · ${linked} séance${linked > 1 ? 's' : ''} rattachée${linked > 1 ? 's' : ''}`);
        render();
      });
      return true;
    }
    if (a === 'import-pack') {
      const n = packMissing(getStore(), getPack()).length;
      if (!n) { toast('Le pack est déjà dans ta bibliothèque'); return true; }
      if (!confirm(`Ajouter ${n} exercice${n > 1 ? 's' : ''} U11/U13 à ta bibliothèque ?

Ils sont reliés aux principes FFF et restent modifiables ou supprimables comme les tiens.`)) return true;
      const added = importPack();
      toast(`📦 ${added} exercice${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''}`);
      render();
      return true;
    }
    if (a === 'seed-samples') {
      seedSampleExercises();
      toast('🌱 5 exemples ajoutés');
      render();
      return true;
    }
    if (a === 'delete') {
      const id = el.dataset.id;
      const ex = getById(id);
      if (!ex) return true;
      if (!confirm(`Supprimer "${ex.title}" ? Cette action est irréversible.`)) return true;
      deleteExercise(id);
      toast('🗑 Exercice supprimé');
      render();
      return true;
    }
    return false;
  }

  /* ── Exports ─────────────────────────────────────────── */

  window.ExercisesLibrary = {
    open, close, handleAction,
    getAll, getById, createExercise, updateExercise, deleteExercise, markAsUsed,
    packMissing, importPack, linkPackSessions, packUsage,
    PROCEDES, procedeOf, themeOptions, filterExercises, procedeBadge,
  };

  // Hooks globaux
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-ex-action]');
    if (!t) return;
    // v8.51.0 FIX : les champs (input file, recherche, textarea…) sont gérés par les
    // listeners input/change. Sans ce return, le preventDefault() annulait l'ouverture
    // du sélecteur de fichier (bouton schéma) et la recherche re-render au clic.
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
    if (handleAction(t, e)) e.preventDefault();
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (t?.dataset?.exAction === 'search' || t?.dataset?.exAction === 'set-draft'
        || t?.dataset?.exAction === 'set-principes') {
      handleAction(t, e);
    }
  });

  // v8.45.0 : listener change pour l'input file upload-photo
  document.addEventListener('change', e => {
    const t = e.target;
    if (t?.dataset?.exAction === 'upload-photo') {
      handleAction(t, e);
    }
  });
})();
