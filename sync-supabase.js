/**
 * sync-supabase.js — Synchronisation P'tits Verts ↔ Supabase
 *
 * Auto-sync bidirectionnelle du state.data entre plusieurs devices.
 * Table : public.ptits_verts (1 seule ligne id='main' avec le state complet en JSON)
 *
 * Comportement :
 *   - Au chargement : pull depuis Supabase, si updated_at distant > local → remplace le state
 *   - Sur chaque modif : push throttlé (5s) vers Supabase
 *   - Offline : queue les writes, push quand réseau revient
 *   - Config : URL + publishable key stockées dans localStorage
 *
 * v8.61.0 — Fusion par séance (fin du « dernier qui écrit gagne » sur les séances) :
 *   - Chaque séance modifiée/supprimée est horodatée dans cfb6_sync_meta_v1
 *     (hook setItem) ; les séances elles-mêmes ne sont pas modifiées.
 *   - Au pull ET juste avant chaque push (si le distant a bougé), les séances
 *     sont fusionnées date par date : la plus récente gagne, une séance présente
 *     d'un seul côté est gardée, une suppression horodatée l'emporte si plus récente.
 *   - Autres clés (joueurs, effectif…) : si modifiées localement et pas encore
 *     envoyées (« dirty »), le pull ne les écrase plus.
 *   - Pull et push sérialisés (jamais en même temps).
 *
 * v8.69.0 — Même principe pour les autres clés (joueurs, exos, plan de saison,
 *   effectif, semaine, URLs FFF) : chaque clé est découpée en « unités »
 *   (un joueur, un exo, une saison du plan…), horodatées à l'écriture
 *   (meta.units[clé][unité]) et fusionnées une par une. Deux appareils qui
 *   modifient des joueurs différents ne s'écrasent plus.
 *
 * Expose : window.SyncModule.{ configure, isConfigured, getConfig, testConnection,
 *          pullNow, pushNow, getStatus, forgetConfig, mergeSessionStores }
 */
(function () {
  'use strict';

  const CFG_KEY   = 'cfb6_sync_config';         // { url, key, deviceId }
  const LAST_KEY  = 'cfb6_sync_last';           // { pushedAt, pulledAt, remoteUpdatedAt, error }
  const TABLE     = 'ptits_verts';
  const ROW_ID    = 'main';
  const PUSH_DEBOUNCE_MS = 5000;
  const LIVE_KEY  = 'cfb6_live_sessions_v1';
  const META_KEY  = 'cfb6_sync_meta_v1';        // { sessions:{ 'cat|date':{mt,del?} }, dirty:{ key: ts } }
  const BLOB_META = '_sessionsMeta';            // champ du blob distant portant meta.sessions
  const BLOB_UNITS = '_unitsMeta';              // v8.69.0 : champ du blob portant meta.units

  // Clés localStorage à synchroniser (données app, pas les préférences per-device)
  // 'cfb6_feeds' retiré en v7.7.2 : la carte Classements lit maintenant
  // TEAM_SOURCE_CONFIG (code), donc plus besoin de synchroniser ces feeds.
  const SYNC_KEYS = [
    'cfb6_state',              // joueurs / évaluations / observations
    'cfb6_live_sessions_v1',   // Mode Terrain : séances + bilans
    'cfb6_weekly_focus_v1',    // Semaine + Plan saison
    'cfb6_roster',             // Roster additions
    'cfb6_fff_urls_override',  // URLs FFF saisies via le modal Config championnats
  ];

  let pushTimer = null;
  let pushInFlight = false;
  let lastPushPayload = null;

  /* ── Config ─────────────────────────────────────────── */

  function loadConfig() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); }
    catch { return null; }
  }
  function saveConfig(cfg) {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  }
  function forgetConfig() {
    localStorage.removeItem(CFG_KEY);
    localStorage.removeItem(LAST_KEY);
    updateStatusUI();
  }
  function getConfig() { return loadConfig(); }
  function isConfigured() {
    const c = loadConfig();
    return !!(c && c.url && c.key);
  }
  function deviceId() {
    let c = loadConfig();
    if (c?.deviceId) return c.deviceId;
    const id = 'd_' + Math.random().toString(36).slice(2, 8);
    if (c) { c.deviceId = id; saveConfig(c); }
    return id;
  }
  function deviceHint() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
    if (/Android/.test(ua))          return 'Android';
    if (/Mac/.test(ua))              return 'Mac';
    if (/Windows/.test(ua))          return 'Windows';
    return 'Web';
  }

  function configure(url, key) {
    url = (url || '').trim().replace(/\/+$/, '');
    key = (key || '').trim();
    if (!url || !key) throw new Error('URL et clé requis');
    if (!/^https:\/\/.+\.supabase\.co$/i.test(url)) {
      throw new Error('URL invalide (attendu : https://xxxx.supabase.co)');
    }
    const existing = loadConfig() || {};
    saveConfig({ url, key, deviceId: existing.deviceId || null });
    deviceId(); // génère si absent
  }

  /* ── Status ─────────────────────────────────────────── */

  function loadLast() {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function saveLast(patch) {
    const last = loadLast();
    Object.assign(last, patch);
    localStorage.setItem(LAST_KEY, JSON.stringify(last));
  }
  function getStatus() {
    return { config: loadConfig(), last: loadLast(), online: navigator.onLine };
  }

  /* ── HTTP helpers ───────────────────────────────────── */

  function headers() {
    const cfg = loadConfig();
    return {
      'apikey':        cfg.key,
      'Authorization': 'Bearer ' + cfg.key,
      'Content-Type':  'application/json',
      'Prefer':        'return=representation',
    };
  }

  async function apiGet(path) {
    const cfg = loadConfig();
    const r = await fetch(cfg.url + '/rest/v1/' + path, { headers: headers() });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' — ' + (await r.text()).slice(0, 200));
    return r.json();
  }
  async function apiPatch(path, body) {
    const cfg = loadConfig();
    const r = await fetch(cfg.url + '/rest/v1/' + path, {
      method: 'PATCH', headers: headers(), body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' — ' + (await r.text()).slice(0, 200));
    return r.json();
  }
  async function apiPost(path, body) {
    const cfg = loadConfig();
    const r = await fetch(cfg.url + '/rest/v1/' + path, {
      method: 'POST', headers: headers(), body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' — ' + (await r.text()).slice(0, 200));
    return r.json();
  }

  /* ── Test connexion ─────────────────────────────────── */

  async function testConnection() {
    if (!isConfigured()) return { ok: false, error: 'Non configuré' };
    try {
      await apiGet(`${TABLE}?id=eq.${ROW_ID}&select=id,updated_at`);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  /* ── Pull ───────────────────────────────────────────── */

  async function pullNow() {
    if (!isConfigured()) return { ok: false, reason: 'not-configured' };
    if (!navigator.onLine) return { ok: false, reason: 'offline' };
    try {
      const rows = await apiGet(`${TABLE}?id=eq.${ROW_ID}&select=data,updated_at,device_hint`);
      saveLast({ pulledAt: new Date().toISOString(), error: null });
      if (!rows.length) return { ok: true, empty: true }; // pas encore de data distante
      const remote = rows[0];
      saveLast({ remoteUpdatedAt: remote.updated_at });
      return { ok: true, remote };
    } catch (e) {
      saveLast({ error: e.message });
      return { ok: false, error: e.message };
    }
  }

  /* ── Méta de sync (v8.61.0) ─────────────────────────── */

  let applyingRemote = false;   // écriture issue d'une fusion → ni horodatage, ni dirty, ni push
  let liveCache = null;         // { raw, strs: Map('cat|date' → JSON) } de la dernière valeur connue

  function loadMeta() {
    try {
      const m = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {};
      if (!m.sessions || typeof m.sessions !== 'object') m.sessions = {};
      if (!m.dirty || typeof m.dirty !== 'object') m.dirty = {};
      if (!m.units || typeof m.units !== 'object') m.units = {};
      return m;
    } catch { return { sessions: {}, dirty: {}, units: {} }; }
  }
  function saveMeta(m) {
    try { nativeSet(META_KEY, JSON.stringify(m)); } catch (e) { console.warn('[sync] meta :', e); }
  }

  function sessionStrings(raw) {
    const strs = new Map();
    let o;
    try { o = JSON.parse(raw || '{}') || {}; } catch { return null; }
    Object.keys(o).forEach(cat => {
      const byDate = o[cat];
      if (!byDate || typeof byDate !== 'object') return;
      Object.keys(byDate).forEach(date => strs.set(cat + '|' + date, JSON.stringify(byDate[date])));
    });
    return strs;
  }

  // Appelé par le hook setItem AVANT l'écriture native : horodate ce qui change.
  function stampLiveWrite(oldRaw, newRaw) {
    const oldStrs = liveCache && liveCache.raw === oldRaw ? liveCache.strs : sessionStrings(oldRaw);
    const newStrs = sessionStrings(newRaw);
    if (!newStrs) return;
    liveCache = { raw: newRaw, strs: newStrs };
    if (!oldStrs) return;
    const meta = loadMeta();
    const now = Date.now();
    let changed = false;
    newStrs.forEach((str, k) => {
      if (oldStrs.get(k) !== str) { meta.sessions[k] = { mt: now }; changed = true; }
    });
    oldStrs.forEach((_, k) => {
      if (!newStrs.has(k)) { meta.sessions[k] = { mt: now, del: true }; changed = true; }
    });
    if (changed) saveMeta(meta);
  }

  function markDirty(key) {
    const meta = loadMeta();
    meta.dirty[key] = Date.now();
    saveMeta(meta);
  }

  /* ── v8.69.0 : fusion par unité (joueur, exo, saison du plan…) ── */

  const SEP = '|';
  const isPlainObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  // Identifiant d'un élément de tableau : id, sinon name ; null si absent.
  function itemId(it) {
    if (!isPlainObj(it)) return null;
    if (it.id != null && it.id !== '') return 'id:' + it.id;
    if (typeof it.name === 'string' && it.name) return 'name:' + it.name;
    return null;
  }

  // Pure (testée). Découpe un objet de clé (ex. state.data) en unités ordonnées :
  //   'k|sub'  → valeur obj[k][sub] (k objet)
  //   'k|#id'  → élément de tableau identifié (k tableau dont tous les éléments ont un id/name unique)
  //   'k'      → valeur entière (scalaire, objet vide, tableau sans identifiants)
  function splitUnits(obj) {
    const units = new Map();
    if (!isPlainObj(obj)) return units;
    Object.keys(obj).forEach(k => {
      const v = obj[k];
      if (isPlainObj(v) && Object.keys(v).length) {
        Object.keys(v).forEach(sub => units.set(k + SEP + sub, v[sub]));
      } else if (Array.isArray(v) && v.length) {
        const ids = v.map(itemId);
        if (ids.every(Boolean) && new Set(ids).size === ids.length) {
          v.forEach((it, i) => units.set(k + SEP + '#' + ids[i], it));
        } else units.set(k, v);
      } else units.set(k, v);
    });
    return units;
  }

  // Inverse de splitUnits (ordre des unités conservé).
  function joinUnits(entries) {
    const out = {};
    entries.forEach(([u, val]) => {
      const i = u.indexOf(SEP);
      if (i < 0) {
        if (out[u] === undefined) out[u] = val;
        else if (Array.isArray(out[u]) && Array.isArray(val)) out[u] = val.concat(out[u]);
        return;
      }
      const k = u.slice(0, i), sub = u.slice(i + 1);
      if (sub.startsWith('#')) {
        if (!Array.isArray(out[k])) out[k] = Array.isArray(out[k]) ? out[k] : [];
        out[k].push(val);
      } else {
        if (!isPlainObj(out[k])) out[k] = {};
        out[k][sub] = val;
      }
    });
    return out;
  }

  // Pure (testée). Même règle que mergeSessionStores, unité par unité.
  function mergeKeyed(local, remote, lMeta, rMeta) {
    lMeta = lMeta || {}; rMeta = rMeta || {};
    const L = splitUnits(local), R = splitUnits(remote);
    const seen = new Set(L.keys());
    const order = [...L.keys()];
    const add = u => { if (!seen.has(u)) { seen.add(u); order.push(u); } };
    R.forEach((_, u) => add(u));
    Object.keys(lMeta).forEach(add);
    Object.keys(rMeta).forEach(add);
    const entries = [], meta = {};
    let localChanged = false, remoteChanged = false;
    const same = (a, b) => a === b || (a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b));
    order.forEach(u => {
      const l = L.get(u), r = R.get(u);
      const lm = lMeta[u] || null, rm = rMeta[u] || null;
      const lt = (lm && lm.mt) || 0, rt = (rm && rm.mt) || 0;
      let pick;
      if (lt > rt) pick = 'l';
      else if (rt > lt) pick = 'r';
      else if (l !== undefined && r === undefined) pick = (rm && rm.del) ? 'r' : 'l';
      else if (r !== undefined && l === undefined) pick = (lm && lm.del) ? 'l' : 'r';
      else pick = 'r';
      const m = pick === 'l' ? lm : rm;
      const val = (m && m.del) ? undefined : (pick === 'l' ? l : r);
      if (m) meta[u] = m;
      if (val !== undefined) entries.push([u, val]);
      if (!same(val, l)) localChanged = true;
      if (!same(val, r)) remoteChanged = true;
    });
    return { value: joinUnits(entries), meta, localChanged, remoteChanged };
  }

  function unitStrings(raw) {
    let o;
    try { o = JSON.parse(raw || '{}'); } catch { return null; }
    if (!isPlainObj(o)) return null;
    const strs = new Map();
    splitUnits(o).forEach((v, u) => strs.set(u, JSON.stringify(v)));
    return strs;
  }

  // Appelé par le hook setItem AVANT l'écriture : horodate les unités qui changent.
  const unitCache = {};
  function stampUnitsWrite(key, oldRaw, newRaw) {
    const c = unitCache[key];
    const oldStrs = c && c.raw === oldRaw ? c.strs : unitStrings(oldRaw);
    const newStrs = unitStrings(newRaw);
    if (!newStrs) return;
    unitCache[key] = { raw: newRaw, strs: newStrs };
    if (!oldStrs) return;
    const meta = loadMeta();
    const km = meta.units[key] || (meta.units[key] = {});
    const now = Date.now();
    let changed = false;
    newStrs.forEach((s, u) => { if (oldStrs.get(u) !== s) { km[u] = { mt: now }; changed = true; } });
    oldStrs.forEach((_, u) => { if (!newStrs.has(u)) { km[u] = { mt: now, del: true }; changed = true; } });
    if (changed) saveMeta(meta);
  }

  // Pure (testée) : fusionne deux stores de séances { cat: { date: séance } }.
  // lMeta / rMeta : { 'cat|date': { mt, del? } }. La plus récente (mt) gagne ;
  // à égalité (typiquement 0 = données d'avant v8.61) : séance d'un seul côté
  // gardée, sinon le distant l'emporte (comportement historique).
  function mergeSessionStores(local, remote, lMeta, rMeta) {
    local = local || {}; remote = remote || {}; lMeta = lMeta || {}; rMeta = rMeta || {};
    const out = {};
    const meta = {};
    let localChanged = false, remoteChanged = false;
    const cats = new Set([...Object.keys(local), ...Object.keys(remote)]);
    cats.forEach(c => { out[c] = {}; });
    const keys = new Set();
    cats.forEach(c => {
      Object.keys(local[c] || {}).forEach(d => keys.add(c + '|' + d));
      Object.keys(remote[c] || {}).forEach(d => keys.add(c + '|' + d));
    });
    Object.keys(lMeta).forEach(k => keys.add(k));
    Object.keys(rMeta).forEach(k => keys.add(k));

    keys.forEach(k => {
      const i = k.indexOf('|');
      if (i < 0) return;
      const cat = k.slice(0, i), date = k.slice(i + 1);
      const l = local[cat] ? local[cat][date] : undefined;
      const r = remote[cat] ? remote[cat][date] : undefined;
      const lm = lMeta[k] || null, rm = rMeta[k] || null;
      const lt = (lm && lm.mt) || 0, rt = (rm && rm.mt) || 0;
      let pick;
      if (lt > rt) pick = 'l';
      else if (rt > lt) pick = 'r';
      else if (l !== undefined && r === undefined) pick = (rm && rm.del) ? 'r' : 'l';
      else if (r !== undefined && l === undefined) pick = (lm && lm.del) ? 'l' : 'r';
      else pick = 'r';
      const m = pick === 'l' ? lm : rm;
      const val = (m && m.del) ? undefined : (pick === 'l' ? l : r);
      if (m) meta[k] = m;
      if (val !== undefined) {
        if (!out[cat]) out[cat] = {};
        out[cat][date] = val;
      }
      const same = (a, b) => a === b || (a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b));
      if (!same(val, l)) localChanged = true;
      if (!same(val, r)) remoteChanged = true;
    });
    return { store: out, meta, localChanged, remoteChanged };
  }

  // v8.71.0 : les images des fiches vivent dans IndexedDB (image-store.js).
  // Le blob distant garde les images en ligne (compatibilité) : on les sort
  // avant fusion, on les remet avant envoi.
  async function externalizeRemote(blob) {
    if (blob && window.ImageStore && blob[LIVE_KEY] && typeof blob[LIVE_KEY] === 'object') {
      blob[LIVE_KEY] = await window.ImageStore.externalizeStore(blob[LIVE_KEY]);
    }
    return blob;
  }

  // Intègre un blob distant dans le local. Renvoie { changed, needPush }.
  function mergeRemoteIntoLocal(remoteBlob) {
    // v8.77.0 : la saisie en attente (debounce 500 ms) doit être dans le stockage AVANT
    // la fusion, sinon refreshAppAfterMerge() la remplace par la version stockée.
    try { window.appUtils?.flushPendingPersist?.(); } catch {}
    const meta = loadMeta();
    let changed = false, needPush = false;
    const write = (k, v) => {
      applyingRemote = true;
      try { localStorage.setItem(k, v); } finally { applyingRemote = false; }
      if (k === LIVE_KEY) liveCache = { raw: v, strs: sessionStrings(v) };
      else unitCache[k] = { raw: v, strs: unitStrings(v) };
      changed = true;
    };
    const isNewFormat = SYNC_KEYS.some(k => k in remoteBlob);

    if (!isNewFormat) {
      // Ancien format (juste state.data) : fusion par catégorie dans cfb6_state
      if (meta.dirty['cfb6_state']) return { changed, needPush: true };
      const merged = mergeStatePreserveExercises(remoteBlob);
      const remoteStr = JSON.stringify(merged);
      if (remoteStr !== (localStorage.getItem('cfb6_state') || '')) write('cfb6_state', remoteStr);
      return { changed, needPush };
    }

    SYNC_KEYS.forEach(k => {
      if (remoteBlob[k] === undefined) return;
      if (k === LIVE_KEY) {
        let localStore = {};
        try { localStore = JSON.parse(localStorage.getItem(LIVE_KEY) || '{}') || {}; } catch {}
        const r = mergeSessionStores(localStore, remoteBlob[k], meta.sessions, remoteBlob[BLOB_META] || {});
        meta.sessions = Object.assign({}, meta.sessions, r.meta);
        if (r.localChanged) write(LIVE_KEY, JSON.stringify(r.store));
        if (r.remoteChanged) needPush = true;
        return;
      }
      // v8.69.0 : fusion unité par unité quand les deux côtés sont des objets
      let remoteObj = remoteBlob[k];
      if (typeof remoteObj === 'string') { try { remoteObj = JSON.parse(remoteObj); } catch {} }
      let localObj = null;
      try { localObj = JSON.parse(localStorage.getItem(k) || 'null'); } catch {}
      // Modifs locales d'avant v8.69 (non horodatées) pas encore envoyées : on garde le local
      const hasStamps = Object.keys(meta.units[k] || {}).length > 0;
      if (meta.dirty[k] && !hasStamps) { needPush = true; return; }
      if (isPlainObj(remoteObj) && (isPlainObj(localObj) || localObj == null)) {
        const r = mergeKeyed(localObj || {}, remoteObj, meta.units[k], (remoteBlob[BLOB_UNITS] || {})[k]);
        meta.units[k] = Object.assign({}, meta.units[k], r.meta);
        if (r.localChanged || localObj == null) {
          const str = JSON.stringify(r.value);
          if (str !== (localStorage.getItem(k) || '')) write(k, str);
        }
        if (r.remoteChanged) needPush = true;
        return;
      }
      // Clé modifiée localement et pas encore envoyée → on garde le local, on poussera
      if (meta.dirty[k]) { needPush = true; return; }
      let remoteVal = remoteBlob[k];
      // v8.48.0 : préserver _exercises / _seasonPlan local si absent/vide côté remote
      if (k === 'cfb6_state') remoteVal = mergeStatePreserveExercises(remoteVal);
      const remoteStr = typeof remoteVal === 'string' ? remoteVal : JSON.stringify(remoteVal);
      if (remoteStr !== (localStorage.getItem(k) || '')) write(k, remoteStr);
    });
    saveMeta(meta);
    return { changed, needPush };
  }

  // Sérialise pull et push (jamais en parallèle)
  let syncChain = Promise.resolve();
  function exclusive(fn) {
    const p = syncChain.then(fn, fn);
    syncChain = p.catch(() => {});
    return p;
  }

  function refreshAppAfterMerge() {
    if (typeof window.reloadAppFromStorage === 'function') {
      window.reloadAppFromStorage();
      window.appUtils?.showToast?.('☁ Données synchronisées depuis le cloud');
      return true;
    }
    window.appUtils?.showToast?.('☁ Données synchronisées — rechargement...');
    setTimeout(() => location.reload(), 800);
    return false;
  }

  /* ── Push ───────────────────────────────────────────── */

  // Rassemble toutes les clés localStorage à synchroniser en un blob JSON
  function collectAllData() {
    const blob = {};
    SYNC_KEYS.forEach(key => {
      const raw = localStorage.getItem(key);
      if (raw != null) {
        try { blob[key] = JSON.parse(raw); }
        catch { blob[key] = raw; }
      }
    });
    return blob;
  }

  // Restaure les clés localStorage depuis un blob distant
  function applyRemoteData(blob) {
    if (!blob || typeof blob !== 'object') return false;
    let changed = 0;
    SYNC_KEYS.forEach(key => {
      if (blob[key] === undefined) return;
      const serialized = typeof blob[key] === 'string' ? blob[key] : JSON.stringify(blob[key]);
      localStorage.setItem(key, serialized);
      changed++;
    });
    return changed > 0;
  }

  function pushNow() {
    if (!isConfigured()) return Promise.resolve({ ok: false, reason: 'not-configured' });
    if (!navigator.onLine) return Promise.resolve({ ok: false, reason: 'offline' });
    if (pushInFlight) return Promise.resolve({ ok: false, reason: 'in-flight' });
    return exclusive(pushNowInner);
  }

  async function pushNowInner() {
    if (pushInFlight) return { ok: false, reason: 'in-flight' };
    pushInFlight = true;
    let data = null;
    try {
      // v8.61.0 : si un autre appareil a poussé depuis notre dernière synchro,
      // on fusionne d'abord (sinon on écraserait ses séances).
      const last = loadLast();
      const head = await apiGet(`${TABLE}?id=eq.${ROW_ID}&select=updated_at`);
      const remoteAt = head[0]?.updated_at || null;
      if (remoteAt && remoteAt !== last.remoteUpdatedAt) {
        const rows = await apiGet(`${TABLE}?id=eq.${ROW_ID}&select=data,updated_at`);
        if (rows[0]?.data) {
          const res = mergeRemoteIntoLocal(await externalizeRemote(rows[0].data));
          if (res.changed) refreshAppAfterMerge();
        }
        saveLast({ remoteUpdatedAt: remoteAt });
      }

      try { window.appUtils?.flushPendingPersist?.(); } catch {} // v8.77.0 : envoyer aussi la saisie en cours
      data = collectAllData();
      if (!Object.keys(data).length) return { ok: false, reason: 'no-data' };
      if (window.ImageStore && data[LIVE_KEY]) data[LIVE_KEY] = await window.ImageStore.inlineStore(data[LIVE_KEY]);
      const startedAt = Date.now();
      const pm = loadMeta();
      data[BLOB_META] = pm.sessions;
      data[BLOB_UNITS] = pm.units;

      // Upsert : PATCH d'abord, si aucune ligne modifiée → POST
      const body = { id: ROW_ID, data, device_hint: deviceHint(), updated_at: new Date().toISOString() };
      const patched = await apiPatch(`${TABLE}?id=eq.${ROW_ID}`, body);
      if (!patched.length) {
        // Ligne inexistante : on crée
        await apiPost(TABLE, body);
      }
      saveLast({ pushedAt: new Date().toISOString(), error: null, remoteUpdatedAt: body.updated_at });
      // Clés envoyées : plus « dirty » (sauf si re-modifiées pendant l'envoi)
      const meta = loadMeta();
      Object.keys(meta.dirty).forEach(k => { if (meta.dirty[k] <= startedAt) delete meta.dirty[k]; });
      saveMeta(meta);
      lastPushPayload = data;
      updateStatusUI();
      return { ok: true };
    } catch (e) {
      // v8.55.0 : taille du payload dans l'erreur (diagnostic des 500 « trop gros »)
      let sizeInfo = '';
      try { if (data) sizeInfo = ' (envoi de ' + (JSON.stringify(data).length / 1e6).toFixed(1) + ' Mo)'; } catch {}
      const msg = e.message + sizeInfo;
      saveLast({ error: msg });
      updateStatusUI();
      return { ok: false, error: msg };
    } finally {
      pushInFlight = false;
    }
  }

  function schedulePush() {
    if (!isConfigured() || !navigator.onLine) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { pushTimer = null; pushNow(); }, PUSH_DEBOUNCE_MS);
  }

  /* ── Merge helpers ───────────────────────────────────── */

  // v8.48.0 : quand on pull un cfb6_state distant, préserve les clés top-level
  // non-catégorielles locales (ex: _exercises de la bibliothèque) si le remote
  // ne les contient pas ou les a vides. Empêche la bibliothèque d'être écrasée
  // tant que le push n'a pas réussi à les propager au cloud.
  function mergeStatePreserveExercises(remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return remoteState;
    let localState = null;
    try { localState = JSON.parse(localStorage.getItem('cfb6_state') || 'null'); }
    catch { localState = null; }
    if (!localState || typeof localState !== 'object') return remoteState;
    // v8.50.0 : + _seasonPlan (objet, pas tableau)
    const PRESERVE_KEYS = ['_exercises', '_seasonPlan'];
    const nonEmpty = v => Array.isArray(v) ? v.length > 0
      : (v && typeof v === 'object' ? Object.keys(v).length > 0 : false);
    const merged = { ...remoteState };
    PRESERVE_KEYS.forEach(k => {
      const localVal = localState[k];
      const remoteVal = remoteState[k];
      const localHas = nonEmpty(localVal);
      const remoteHas = nonEmpty(remoteVal);
      if (localHas && !remoteHas) merged[k] = localVal;
    });
    return merged;
  }

  /* ── Bootstrap au chargement de l'app ───────────────── */

  function bootstrap() {
    if (!isConfigured()) return Promise.resolve();
    return exclusive(bootstrapInner);
  }

  async function bootstrapInner() {
    updateStatusUI();
    const pull = await pullNow();
    if (pull.ok && pull.remote?.data) {
      // v8.61.0 : fusion (séances date par date, clés « dirty » protégées)
      const res = mergeRemoteIntoLocal(await externalizeRemote(pull.remote.data));
      if (res.changed) refreshAppAfterMerge();
      if (res.needPush) schedulePush();
    }
    updateStatusUI();
  }

  /* ── UI (indicateur dans le menu ⋯) ─────────────────── */

  function updateStatusUI() {
    const el = document.querySelector('#sync-status-line');
    if (!el) return;
    const cfg = loadConfig();
    const last = loadLast();
    if (!cfg) {
      el.innerHTML = '<span class="sync-dot sync-dot-off"></span> Sync désactivée';
      return;
    }
    if (last.error) {
      el.innerHTML = `<span class="sync-dot sync-dot-err"></span> Erreur — ${escapeHtml(last.error.slice(0, 40))}`;
      return;
    }
    const pushedAgo = last.pushedAt ? relTime(last.pushedAt) : '—';
    el.innerHTML = `<span class="sync-dot sync-dot-ok"></span> Sync active · dernier envoi ${pushedAgo}`;
  }

  function relTime(iso) {
    const t = new Date(iso).getTime();
    if (isNaN(t)) return '—';
    const s = Math.floor((Date.now() - t) / 1000);
    if (s < 60) return 'il y a ' + s + ' s';
    if (s < 3600) return 'il y a ' + Math.floor(s / 60) + ' min';
    return 'il y a ' + Math.floor(s / 3600) + ' h';
  }

  function escapeHtml(t) {
    return String(t ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ── Reconnect handlers ─────────────────────────────── */

  window.addEventListener('online', () => {
    updateStatusUI();
    if (isConfigured()) {
      pushNow();       // rattraper les writes en attente
      bootstrap();     // et récupérer les modifs distantes
    }
  });
  window.addEventListener('offline', updateStatusUI);

  // Retour au premier-plan → pull immédiat pour récupérer d'éventuelles modifs distantes
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isConfigured()) {
      bootstrap().catch(() => {});
    }
  });

  // Pull auto toutes les 60s quand la page est visible (sync live entre devices)
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (!isConfigured()) return;
    bootstrap().catch(() => {});
  }, 60000);

  // Refresh de l'indicateur toutes les 30 s (pour "il y a X min" qui bouge)
  setInterval(updateStatusUI, 30000);

  /* ── Exports ────────────────────────────────────────── */

  window.SyncModule = {
    configure, forgetConfig, isConfigured, getConfig,
    testConnection, pullNow, pushNow, schedulePush,
    bootstrap, getStatus, updateStatusUI,
    SYNC_KEYS, collectAllData, applyRemoteData,
    mergeSessionStores, mergeKeyed, splitUnits, joinUnits,
  };

  /* ── Auto-hook sur localStorage.setItem ─────────────────
     Les modules live-training / sessions-history / weekly-focus / roster
     écrivent directement dans localStorage sans passer par saveAppState.
     On intercepte donc setItem pour détecter toute écriture sur une clé
     surveillée et déclencher un push automatique. */
  const nativeSetItem = Storage.prototype.setItem;
  function nativeSet(key, value) { nativeSetItem.call(window.localStorage, key, value); }
  Storage.prototype.setItem = function (key, value) {
    const watched = this === window.localStorage && SYNC_KEYS.includes(key);
    // v8.61.0 : horodatage des séances + marque « dirty » (sauf écriture issue d'une fusion)
    if (watched && !applyingRemote) {
      try {
        if (key === LIVE_KEY) stampLiveWrite(window.localStorage.getItem(LIVE_KEY), value);
        else stampUnitsWrite(key, window.localStorage.getItem(key), value);
        markDirty(key);
      } catch (e) { console.warn('[sync] horodatage :', e); }
    }
    nativeSetItem.call(this, key, value);
    if (watched && !applyingRemote) {
      schedulePush();
    }
  };

  /* ── Push forcé avant fermeture / passage en arrière-plan ─────
     Le push est débouncé à 5s : si l'utilisateur ferme l'app avant,
     la dernière modif est perdue. On force un push immédiat sur
     visibilitychange et beforeunload. */
  function flushPush() {
    if (!isConfigured() || !navigator.onLine) return;
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    // fire-and-forget (le browser peut couper l'onglet à tout moment)
    pushNow();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPush();
  });
  window.addEventListener('pagehide', flushPush);
  window.addEventListener('beforeunload', flushPush);

  /* ── Auto-bootstrap au chargement du script ─────────────
     Fix du bug où app.js appelait SyncModule.bootstrap() avant que ce
     script soit exécuté (undefined → silencieusement ignoré). */
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoBoot);
    } else {
      // Laisser un tick pour que app.js finisse son init
      setTimeout(autoBoot, 50);
    }
  }
  function autoBoot() {
    updateStatusUI();
    if (isConfigured()) {
      bootstrap().catch(err => console.warn('[sync] bootstrap error:', err));
    }
  }
})();
