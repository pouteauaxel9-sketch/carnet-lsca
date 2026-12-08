/**
 * roster.js — Gestion d'effectif via UI.
 *
 * Stocke un overlay localStorage par-dessus la liste JDATA[cat].players.
 * Permet : ajouter, renommer, supprimer un joueur depuis l'interface.
 *
 * Expose : window.RosterModule.{ applyOverlayToJDATA, openCreate, openManage,
 *           closeModal, handleAction, addPlayer, renamePlayer, removePlayer,
 *           renamePidInSessions, relinkSessionsPid }
 */
(function () {
  'use strict';

  const ROSTER_KEY = 'cfb6_roster';

  /* ── helpers ───────────────────────────────────────────── */

  function h(t) {
    return String(t ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const utils = () => window.appUtils;
  const state = () => window.appState;
  function getJDATA() { return window.JDATA || {}; }

  /* ── overlay localStorage ──────────────────────────────── */

  function loadOverlay() {
    try { return JSON.parse(localStorage.getItem(ROSTER_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function saveOverlay(o) { localStorage.setItem(ROSTER_KEY, JSON.stringify(o)); }

  function applyOverlayToJDATA() {
    const overlay = loadOverlay();
    const jdata = getJDATA();
    Object.keys(jdata).forEach(cat => {
      if (overlay[cat] && Array.isArray(overlay[cat])) {
        jdata[cat].players = overlay[cat];
      }
    });
  }

  function persistCategoryList(cat) {
    const overlay = loadOverlay();
    overlay[cat] = getJDATA()[cat]?.players || [];
    saveOverlay(overlay);
  }

  /* ── Séances : suivre un joueur renommé (v8.57.0) ─────────
     Les séances (cfb6_live_sessions_v1) référencent les joueurs par leur nom
     (pid) : presentPids, groupes, pool, objectifs… Avant v8.57.0 le renommage
     ne migrait que state.data → les séances gardaient l'ancien nom (doublons
     dans l'Analyse des groupes, historique coupé). Remplacement générique et
     EXACT du pid partout dans les séances de la catégorie : valeurs de
     tableaux/champs et clés d'objets. Tableaux dédoublonnés ; en cas de clé
     existante sous le nouveau nom, la valeur du nouveau nom est gardée. */
  const SESSIONS_KEY = 'cfb6_live_sessions_v1';

  // Pure (testée) : modifie store en place, renvoie le nb de séances touchées.
  function renamePidInSessions(store, cat, oldPid, newPid) {
    if (!store || !store[cat] || !oldPid || !newPid || oldPid === newPid) return 0;
    let touched = 0;
    function walk(node) {
      let changed = false;
      if (Array.isArray(node)) {
        let hit = false;
        for (let i = 0; i < node.length; i++) {
          if (node[i] === oldPid) { node[i] = newPid; hit = true; }
          else if (node[i] && typeof node[i] === 'object') { if (walk(node[i])) changed = true; }
        }
        if (hit) {
          // Dédoublonnage des chaînes (1re occurrence gardée, ordre conservé)
          const seen = new Set();
          const kept = node.filter(x => typeof x !== 'string' || (!seen.has(x) && seen.add(x)));
          node.length = 0;
          kept.forEach(x => node.push(x));
          changed = true;
        }
        return changed;
      }
      if (node && typeof node === 'object') {
        Object.keys(node).forEach(k => {
          if (k === oldPid) {
            if (!(newPid in node)) node[newPid] = node[k];
            delete node[k];
            changed = true;
            return;
          }
          const v = node[k];
          if (v === oldPid) { node[k] = newPid; changed = true; }
          else if (v && typeof v === 'object') { if (walk(v)) changed = true; }
        });
      }
      return changed;
    }
    Object.keys(store[cat]).forEach(date => { if (walk(store[cat][date])) touched++; });
    return touched;
  }

  function loadSessionsStore() {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {}; }
    catch { return null; }
  }
  // Applique le renommage aux séances stockées. Renvoie le nb de séances modifiées.
  function relinkSessionsPid(cat, oldPid, newPid) {
    const store = loadSessionsStore();
    if (!store) return 0;
    const n = renamePidInSessions(store, cat, oldPid, newPid);
    if (n) localStorage.setItem(SESSIONS_KEY, JSON.stringify(store));
    return n;
  }

  /* ── CRUD ──────────────────────────────────────────────── */

  function _list(cat) { return getJDATA()[cat]?.players || []; }

  function addPlayer(cat, name) {
    const trimmed = (name || '').trim();
    if (!trimmed) return { ok: false, msg: 'Nom requis' };
    const list = _list(cat);
    if (list.some(p => p.name.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: false, msg: 'Joueur déjà présent' };
    }
    list.push({ name: trimmed, seasons: {} });
    list.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    persistCategoryList(cat);
    return { ok: true, name: trimmed };
  }

  function renamePlayer(cat, oldName, newName) {
    const trimmed = (newName || '').trim();
    if (!trimmed) return { ok: false, msg: 'Nom requis' };
    if (trimmed === oldName) return { ok: true, name: oldName };
    const list = _list(cat);
    const idx = list.findIndex(p => p.name === oldName);
    if (idx < 0) return { ok: false, msg: 'Joueur introuvable' };
    if (list.some((p, i) => i !== idx && p.name.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: false, msg: 'Nom déjà utilisé' };
    }
    list[idx] = { ...list[idx], name: trimmed };
    list.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    persistCategoryList(cat);

    const s = state();
    if (s?.data?.[cat]?.[oldName]) {
      s.data[cat][trimmed] = s.data[cat][oldName];
      delete s.data[cat][oldName];
      utils()?.saveAppState();
    }
    if (s?.selPlayer === oldName) s.selPlayer = trimmed;
    // v8.57.0 : les séances suivent le joueur
    const sessions = relinkSessionsPid(cat, oldName, trimmed);
    return { ok: true, name: trimmed, sessions };
  }

  function removePlayer(cat, name) {
    const list = _list(cat);
    const idx = list.findIndex(p => p.name === name);
    if (idx < 0) return { ok: false };
    list.splice(idx, 1);
    persistCategoryList(cat);

    const s = state();
    if (s?.data?.[cat]?.[name]) {
      delete s.data[cat][name];
      utils()?.saveAppState();
    }
    if (s?.selPlayer === name) {
      s.selPlayer = null;
      if (s.view === 'player') s.view = 'categories';
    }
    return { ok: true };
  }

  /* ── modal état ─────────────────────────────────────────── */

  let modal = null;
  // modal = { kind: 'create'|'manage', cat, editing?: string }

  function renderModal() {
    let el = document.querySelector('#roster-modal-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'roster-modal-root';
      document.body.appendChild(el);
    }
    el.innerHTML = modal ? renderOverlay() : '';
    // autofocus
    setTimeout(() => {
      const input = el.querySelector('#roster-input');
      if (input) input.focus();
    }, 30);
  }

  function renderOverlay() {
    if (!modal) return '';
    const { kind, cat } = modal;
    const CAT_LABELS = window.CAT_LABELS || {};
    const catLabel = CAT_LABELS[cat] || cat?.toUpperCase() || '';
    if (kind === 'create') return renderCreate(cat, catLabel);
    if (kind === 'manage') return renderManage(cat, catLabel);
    return '';
  }

  function renderCreate(cat, catLabel) {
    return `
      <div class="modal-overlay" data-roster-overlay>
        <div class="modal-box" style="max-width:440px">
          <div class="modal-head">
            <div>
              <div class="card-kicker">${h(catLabel)}</div>
              <h3>Ajouter un joueur</h3>
            </div>
            <button class="modal-close" type="button" data-roster-action="close">×</button>
          </div>
          <p class="modal-hint" style="margin-bottom:10px">
            Saisis le nom et le prénom du joueur. Format conseillé : « Nom Prénom ».
          </p>
          <div class="field-group">
            <label class="field-label" for="roster-input">Nom complet</label>
            <input class="field-input" id="roster-input" type="text"
              placeholder="Ex. Durand Lucas"
              data-roster-action="submit-on-enter">
          </div>
          <div class="modal-footer">
            <span style="flex:1"></span>
            <button class="btn-ghost" type="button" data-roster-action="close">Annuler</button>
            <button class="btn-primary" type="button" data-roster-action="create-confirm">Ajouter</button>
          </div>
        </div>
      </div>`;
  }

  function renderManage(cat, catLabel) {
    const list = _list(cat);
    const editing = modal.editing;
    const rows = list.length
      ? list.map(p => editing === p.name
          ? `<div class="roster-row roster-row--edit">
              <input class="field-input" type="text" id="roster-input"
                value="${h(p.name)}" data-roster-action="submit-on-enter"
                data-roster-old="${h(p.name)}">
              <button class="btn btn-primary" type="button"
                data-roster-action="rename-confirm" data-old="${h(p.name)}">Valider</button>
              <button class="btn-ghost" type="button"
                data-roster-action="cancel-edit">Annuler</button>
            </div>`
          : `<div class="roster-row">
              <span class="roster-name">${h(p.name)}</span>
              <button class="btn-ghost" type="button"
                data-roster-action="edit" data-name="${h(p.name)}">Renommer</button>
              <button class="btn-ghost btn-danger" type="button"
                data-roster-action="remove" data-name="${h(p.name)}">Supprimer</button>
            </div>`
        ).join('')
      : `<div class="dash-empty"><div class="dash-empty-msg">Aucun joueur</div>
          <div class="dash-empty-hint">Utilise « + Ajouter un joueur » pour démarrer.</div></div>`;

    return `
      <div class="modal-overlay" data-roster-overlay>
        <div class="modal-box" style="max-width:560px;max-height:80vh;display:flex;flex-direction:column">
          <div class="modal-head">
            <div>
              <div class="card-kicker">${h(catLabel)}</div>
              <h3>Gérer l'effectif (${list.length})</h3>
            </div>
            <button class="modal-close" type="button" data-roster-action="close">×</button>
          </div>
          <div class="roster-list">${rows}</div>
          <div class="modal-footer">
            <button class="btn-ghost" type="button" data-roster-action="open-create">+ Ajouter un joueur</button>
            <button class="btn-ghost" type="button" data-roster-action="import-licences" title="Importer un PDF de licences FFF (FootClubs) — toutes catégories">📁 Importer PDF licences</button>
            <span style="flex:1"></span>
            <button class="btn-primary" type="button" data-roster-action="close">Fermer</button>
          </div>
        </div>
      </div>`;
  }

  /* ── actions ────────────────────────────────────────────── */

  function openCreate(cat) {
    modal = { kind: 'create', cat: cat || state()?.cat };
    renderModal();
  }
  function openManage(cat) {
    modal = { kind: 'manage', cat: cat || state()?.cat, editing: null };
    renderModal();
  }
  function closeModal() {
    modal = null;
    renderModal();
  }

  function handleAction(target) {
    const ra = target.dataset.rosterAction;
    if (!ra) return false;
    if (ra === 'close') { closeModal(); return true; }
    if (ra === 'open-create') {
      const cat = modal?.cat || state()?.cat;
      modal = { kind: 'create', cat };
      renderModal();
      return true;
    }
    if (ra === 'create-confirm') {
      const input = document.querySelector('#roster-input');
      const cat = modal?.cat || state()?.cat;
      const r = addPlayer(cat, input?.value);
      if (!r.ok) { utils()?.showToast(r.msg || 'Échec'); return true; }
      utils()?.showToast('Joueur ajouté : ' + r.name);
      modal = { kind: 'manage', cat, editing: null };
      renderModal();
      utils()?.renderAll();
      return true;
    }
    if (ra === 'edit') {
      modal.editing = target.dataset.name;
      renderModal();
      return true;
    }
    if (ra === 'cancel-edit') {
      modal.editing = null;
      renderModal();
      return true;
    }
    if (ra === 'rename-confirm') {
      const oldName = target.dataset.old;
      const input = document.querySelector('#roster-input');
      const r = renamePlayer(modal.cat, oldName, input?.value);
      if (!r.ok) { utils()?.showToast(r.msg || 'Échec'); return true; }
      utils()?.showToast('Joueur renommé' + (r.sessions ? ` · ${r.sessions} séance${r.sessions > 1 ? 's' : ''} mise${r.sessions > 1 ? 's' : ''} à jour` : ''));
      modal.editing = null;
      renderModal();
      utils()?.renderAll();
      return true;
    }
    if (ra === 'remove') {
      const name = target.dataset.name;
      if (!confirm('Supprimer définitivement « ' + name + ' » et ses données ?')) return true;
      const r = removePlayer(modal.cat, name);
      if (!r.ok) { utils()?.showToast('Échec'); return true; }
      utils()?.showToast('Joueur supprimé');
      renderModal();
      utils()?.renderAll();
      return true;
    }
    if (ra === 'import-licences') {
      // Ouvre le module d'import PDF licences FFF
      closeModal();
      if (window.ImportLicencesModule?.openModal) {
        window.ImportLicencesModule.openModal();
      } else {
        utils()?.showToast('Module d\'import indisponible');
      }
      return true;
    }
    if (ra === 'submit-on-enter') return true; // handled via keydown
    return false;
  }

  /* ── événements globaux ─────────────────────────────────── */

  // Enter validation
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t?.id !== 'roster-input') return;
    e.preventDefault();
    if (modal?.editing) {
      const fake = { dataset: { rosterAction: 'rename-confirm', old: modal.editing } };
      handleAction(fake);
    } else if (modal?.kind === 'create') {
      handleAction({ dataset: { rosterAction: 'create-confirm' } });
    }
  });

  // Clic en dehors → ferme
  document.addEventListener('click', e => {
    if (e.target?.matches?.('[data-roster-overlay]')) closeModal();
  });

  // Escape ferme
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal) closeModal();
  });

  /* ── exports ────────────────────────────────────────────── */

  window.RosterModule = {
    applyOverlayToJDATA,
    openCreate,
    openManage,
    closeModal,
    handleAction,
    addPlayer,
    renamePlayer,
    removePlayer,
    renamePidInSessions,
    relinkSessionsPid,
  };

  // Applique l'overlay dès le chargement et déclenche un re-render
  applyOverlayToJDATA();
  if (utils()?.renderAll) setTimeout(() => utils().renderAll(), 0);
})();
