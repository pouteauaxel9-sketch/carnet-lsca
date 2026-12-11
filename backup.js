/* ═══════════════════════════════════════════════════════════
   backup.js — v8.63.0
   Sauvegarde COMPLÈTE (joueurs + séances + bilans + roster + plan)
   - Export / import d'un fichier JSON complet (avant : joueurs seulement)
   - Copies automatiques locales (IndexedDB) : 1 par jour max, 10 gardées
   - Restauration depuis une copie ou un fichier (copie de sécurité avant)
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // Mêmes clés que la sync Supabase : tout ce qui compte pour l'éducateur.
  const KEYS = [
    'cfb6_state',
    'cfb6_live_sessions_v1',
    'cfb6_weekly_focus_v1',
    'cfb6_roster',
    'cfb6_fff_urls_override',
  ];
  const DB_NAME = 'cfb6_backups';
  const STORE = 'snapshots';
  const MAX_AUTO = 10;       // copies auto gardées
  const MAX_MANUAL = 3;      // copies « avant restauration » gardées
  const MIN_GAP_MS = 20 * 3600 * 1000; // ~1 copie auto par jour
  const LAST_EXPORT_KEY = 'cfb6_last_export_at';

  function utils() { return window.appUtils || {}; }
  function h(s) { return utils().h ? utils().h(s) : String(s == null ? '' : s); }
  function toast(m) { utils().showToast ? utils().showToast(m) : console.log(m); }

  /* ── Fonctions pures (testées) ─────────────────────────── */

  function parseMaybe(v) {
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch { return v; }
  }

  // Reconnaît les 3 formats : complet v3, ligne Supabase ([{data}] ou {data:{cfb6_…}}),
  // ancien export v2 ({data: state.data} = joueurs seulement).
  function detectFormat(obj) {
    if (!obj || typeof obj !== 'object') return { kind: null, keys: null };
    if (obj.app === 'carnet-formation-football' && obj.version >= 3 && obj.keys && typeof obj.keys === 'object') {
      return { kind: 'full', keys: pickKeys(obj.keys) };
    }
    const row = Array.isArray(obj) ? obj[0] : obj;
    if (row && row.data && typeof row.data === 'object' && KEYS.some(k => k in row.data)) {
      return { kind: 'supabase', keys: pickKeys(row.data) };
    }
    const legacy = obj.data && typeof obj.data === 'object' ? obj.data : obj;
    if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)
        && Object.keys(legacy).some(k => /^(u\d+|seniors)$/.test(k))) {
      return { kind: 'legacy', keys: null, legacyData: legacy };
    }
    return { kind: null, keys: null };
  }

  function pickKeys(src) {
    const out = {};
    KEYS.forEach(k => { if (src[k] !== undefined && src[k] !== null) out[k] = parseMaybe(src[k]); });
    return out;
  }

  // Résumé lisible d'un jeu de clés : joueurs (roster), séances, exos.
  function summarize(keys) {
    keys = keys || {};
    let players = 0, sessions = 0, exercises = 0;
    const roster = parseMaybe(keys.cfb6_roster);
    if (roster && typeof roster === 'object') {
      Object.values(roster).forEach(a => { if (Array.isArray(a)) players += a.length; });
    }
    const live = parseMaybe(keys.cfb6_live_sessions_v1);
    if (live && typeof live === 'object') {
      Object.values(live).forEach(c => { if (c && typeof c === 'object') sessions += Object.keys(c).length; });
    }
    const st = parseMaybe(keys.cfb6_state);
    if (st && Array.isArray(st._exercises)) exercises = st._exercises.length;
    return { players, sessions, exercises };
  }

  // Liste de copies [{id, at, kind:'auto'|'manual'}] → ids à supprimer.
  function toPrune(list, maxAuto = MAX_AUTO, maxManual = MAX_MANUAL) {
    const sorted = (list || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const autos = sorted.filter(s => s.kind !== 'manual');
    const manuals = sorted.filter(s => s.kind === 'manual');
    return autos.slice(maxAuto).concat(manuals.slice(maxManual)).map(s => s.id);
  }

  // Faut-il une nouvelle copie auto ? (dernière copie auto trop vieille ET contenu différent)
  function needsSnapshot(lastAuto, sig, now) {
    if (!lastAuto) return true;
    if (lastAuto.sig === sig) return false;
    return (now - new Date(lastAuto.at).getTime()) >= MIN_GAP_MS;
  }

  // Empreinte rapide (FNV-1a 32 bits + longueur) pour éviter les copies identiques.
  function signature(str) {
    let x = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193); }
    return str.length + ':' + (x >>> 0).toString(16);
  }

  /* ── Lecture / écriture localStorage ───────────────────── */

  function collectRaw() {
    const raw = {};
    KEYS.forEach(k => { const v = localStorage.getItem(k); if (v != null) raw[k] = v; });
    return raw;
  }
  function collectKeys() {
    const raw = collectRaw();
    const out = {};
    Object.keys(raw).forEach(k => { out[k] = parseMaybe(raw[k]); });
    return out;
  }
  function buildPayload(keys) {
    return { app: 'carnet-formation-football', version: 3, exportedAt: new Date().toISOString(), keys: keys || collectKeys() };
  }

  /* ── IndexedDB ─────────────────────────────────────────── */

  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB indisponible'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }
  function tx(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(s, r => { result = r; })).catch(reject);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  // Métadonnées seulement (sans le gros contenu) — triées récent → ancien.
  function listSnapshots() {
    return tx('readonly', (s, set) => reqP(s.getAll()).then(all => set(all
      .map(x => ({ id: x.id, at: x.at, kind: x.kind, sig: x.sig, size: x.size, summary: x.summary, label: x.label }))
      .sort((a, b) => String(b.at).localeCompare(String(a.at))))));
  }
  function getSnapshot(id) { return tx('readonly', (s, set) => reqP(s.get(id)).then(set)); }
  function deleteSnapshots(ids) { return tx('readwrite', s => { ids.forEach(id => s.delete(id)); }); }

  // v8.71.0 : remet les images des fiches (IndexedDB) dans les séances → copie autonome
  async function withImages(keys) {
    const L = 'cfb6_live_sessions_v1';
    if (!window.ImageStore || keys[L] == null) return keys;
    const asStr = typeof keys[L] === 'string';
    const obj = asStr ? parseMaybe(keys[L]) : keys[L];
    if (!obj || typeof obj !== 'object') return keys;
    const full = await window.ImageStore.inlineStore(obj);
    return Object.assign({}, keys, { [L]: asStr ? JSON.stringify(full) : full });
  }
  async function withoutImages(keys) {
    const L = 'cfb6_live_sessions_v1';
    if (!window.ImageStore || keys[L] == null) return keys;
    const asStr = typeof keys[L] === 'string';
    const obj = asStr ? parseMaybe(keys[L]) : keys[L];
    if (!obj || typeof obj !== 'object') return keys;
    const light = await window.ImageStore.externalizeStore(obj);
    return Object.assign({}, keys, { [L]: asStr ? JSON.stringify(light) : light });
  }

  async function saveSnapshot(kind, label) {
    const plain = collectRaw();
    const raw = await withImages(plain);
    const str = JSON.stringify(raw);
    const now = new Date().toISOString();
    const snap = {
      id: kind + '_' + now,
      at: now, kind, label: label || '',
      // signature sur les données locales (sans images) : comparée à maybeAutoSnapshot
      sig: signature(JSON.stringify(plain)), size: str.length,
      summary: summarize(raw),
      raw,
    };
    await tx('readwrite', s => { s.put(snap); });
    const list = await listSnapshots();
    const prune = toPrune(list);
    if (prune.length) await deleteSnapshots(prune);
    return snap;
  }

  let autoBusy = false;
  async function maybeAutoSnapshot() {
    if (autoBusy || window.__BACKUP_NO_AUTO) return null;
    autoBusy = true;
    try {
      const raw = collectRaw();
      if (!raw.cfb6_state && !raw.cfb6_live_sessions_v1) return null;
      const sig = signature(JSON.stringify(raw));
      const list = await listSnapshots();
      const lastAuto = list.find(s => s.kind !== 'manual');
      if (!needsSnapshot(lastAuto, sig, Date.now())) return null;
      return await saveSnapshot('auto');
    } catch (e) {
      console.warn('[backup] copie auto impossible', e);
      return null;
    } finally { autoBusy = false; }
  }

  /* ── Export / import fichier ───────────────────────────── */

  function download(payload, name) {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function fileName(at) { return 'carnet-foot-complet-' + String(at || new Date().toISOString()).slice(0, 10) + '.json'; }

  async function exportFull() {
    const payload = buildPayload(await withImages(collectKeys()));
    download(payload, fileName(payload.exportedAt));
    try { localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString()); } catch {}
    window.updateBackupBanner?.();
    const sm = summarize(payload.keys);
    toast(`💾 Sauvegarde complète : ${sm.players} joueurs · ${sm.sessions} séances`);
  }

  // Écrit les clés puis recharge. Copie de sécurité de l'état actuel d'abord.
  async function restoreKeys(keys, origin) {
    const sm = summarize(keys);
    const ok = confirm(`Restaurer ${origin} ?\n\n${sm.players} joueurs · ${sm.sessions} séances · ${sm.exercises} exos.\n\nLes données actuelles de cet appareil seront remplacées (une copie de sécurité est faite avant).`);
    if (!ok) return false;
    try { utils().flushPersist?.(); } catch {}
    try { await saveSnapshot('manual', 'Avant restauration'); }
    catch (e) {
      if (!confirm('Impossible de faire la copie de sécurité. Restaurer quand même ?')) return false;
    }
    window.__BACKUP_NO_AUTO = true;
    try { keys = await withoutImages(keys); } catch (e) { console.warn('[backup] images', e); }
    KEYS.forEach(k => {
      if (keys[k] === undefined) return;
      localStorage.setItem(k, typeof keys[k] === 'string' ? keys[k] : JSON.stringify(keys[k]));
    });
    toast('✅ Restauration faite — rechargement…');
    // Laisse la sync (si active) envoyer la version restaurée avant de recharger.
    try { await Promise.race([window.SyncModule?.pushNow?.(), new Promise(r => setTimeout(r, 4000))]); } catch {}
    location.reload();
    return true;
  }

  // Appelé par app.js pour le fichier choisi dans « Restaurer une sauvegarde ».
  // Retourne false si le format n'est pas complet (app.js garde l'ancien import joueurs).
  function importObject(obj) {
    const f = detectFormat(obj);
    if (f.kind === 'full' || f.kind === 'supabase') {
      restoreKeys(f.keys, 'cette sauvegarde complète');
      return true;
    }
    return false;
  }

  /* ── Modal « Copies automatiques » ─────────────────────── */

  function fmtAt(iso) {
    try { return new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
    catch { return iso; }
  }
  function fmtSize(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + ' Mo' : Math.round(n / 1e3) + ' ko'; }

  function rootEl() {
    let r = document.getElementById('backup-modal-root');
    if (!r) { r = document.createElement('div'); r.id = 'backup-modal-root'; document.body.appendChild(r); }
    return r;
  }
  function close() { const r = document.getElementById('backup-modal-root'); if (r) r.innerHTML = ''; }

  async function open() {
    const root = rootEl();
    root.innerHTML = shell('<p class="modal-hint">Chargement…</p>');
    let list = [];
    let err = null;
    try { list = await listSnapshots(); } catch (e) { err = e; }
    const cur = summarize(collectKeys());
    const lastExport = localStorage.getItem(LAST_EXPORT_KEY);
    root.innerHTML = shell(`
      <p class="modal-hint">
        Une copie de tes données est faite <strong>automatiquement chaque jour</strong> sur cet appareil
        (${MAX_AUTO} dernières gardées). Elle protège contre une fausse manip ou une synchro ratée,
        <strong>pas contre la perte du téléphone</strong> : pour ça, télécharge un fichier de temps en temps.
      </p>
      <div class="bk-now">
        <div><strong>Aujourd'hui</strong> : ${cur.players} joueurs · ${cur.sessions} séances · ${cur.exercises} exos</div>
        <div class="bk-muted">Dernier fichier téléchargé : ${lastExport ? h(fmtAt(lastExport)) : 'jamais'}</div>
        ${(() => {
          const u = currentUsage();
          const pct = Math.min(100, Math.round(u.ratio * 100));
          return `<div class="bk-usage bk-usage-${u.level}" title="Safari (iPhone) limite ce stockage à environ 5 Mo">
            <div class="bk-usage-bar"><span style="width:${pct}%"></span></div>
            <div class="bk-muted">Espace utilisé : ${(u.chars / 1e6).toFixed(1)} Mo sur ~5 Mo (${pct} %)${u.level !== 'ok' ? ' — pense à alléger les fiches importées (images)' : ''}</div>
          </div>`;
        })()}
        <div class="bk-actions">
          <button class="btn btn-primary" type="button" data-backup-action="export">💾 Télécharger maintenant</button>
          <button class="btn btn-ghost" type="button" data-backup-action="snapshot-now">📸 Faire une copie</button>
        </div>
      </div>
      ${err ? `<p class="bk-err">Copies automatiques indisponibles sur ce navigateur (${h(err.message || err)}).</p>` : ''}
      <div class="bk-list">
        ${list.length ? list.map(s => `
          <div class="bk-row">
            <div class="bk-row-main">
              <strong>${h(fmtAt(s.at))}</strong>
              ${s.kind === 'manual' ? `<span class="bk-tag">${h(s.label || 'manuelle')}</span>` : ''}
              <div class="bk-muted">${s.summary ? `${s.summary.players} joueurs · ${s.summary.sessions} séances · ` : ''}${fmtSize(s.size || 0)}</div>
            </div>
            <div class="bk-row-actions">
              <button class="btn btn-ghost" type="button" data-backup-action="download" data-id="${h(s.id)}" title="Télécharger cette copie">⬇</button>
              <button class="btn btn-ghost" type="button" data-backup-action="restore" data-id="${h(s.id)}">Restaurer</button>
            </div>
          </div>`).join('') : (err ? '' : '<p class="bk-muted">Aucune copie pour l\'instant — la première est faite quelques secondes après l\'ouverture de l\'app.</p>')}
      </div>`);
  }
  function shell(body) {
    return `
      <div class="modal-overlay" data-backup-action="overlay">
        <div class="modal-box bk-box" style="max-width:560px">
          <div class="modal-head">
            <div><div class="card-kicker">Sauvegarde</div><h3>🕓 Copies de sécurité</h3></div>
            <button class="modal-close" type="button" data-backup-action="close">×</button>
          </div>
          ${body}
        </div>
      </div>`;
  }

  async function handleAction(el, ev) {
    const a = el.dataset.backupAction;
    if (a === 'overlay') { if (ev && ev.target === el) close(); return; }
    if (a === 'close') return close();
    if (a === 'open') { storageBanner('none'); return open(); }
    if (a === 'export') { exportFull(); return open(); }
    if (a === 'snapshot-now') {
      try { await saveSnapshot('manual', 'Copie manuelle'); toast('📸 Copie faite'); }
      catch (e) { toast('Copie impossible'); }
      return open();
    }
    const id = el.dataset.id;
    if (!id) return;
    const snap = await getSnapshot(id).catch(() => null);
    if (!snap) { toast('Copie introuvable'); return open(); }
    const keys = {};
    Object.keys(snap.raw || {}).forEach(k => { keys[k] = parseMaybe(snap.raw[k]); });
    if (a === 'download') download(buildPayload(keys), fileName(snap.at));
    if (a === 'restore') restoreKeys(keys, 'la copie du ' + fmtAt(snap.at));
  }

  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-backup-action]');
    if (!t) return;
    handleAction(t, ev);
  });

  /* ── v8.70.0 : espace de stockage (Safari iOS ≈ 5 Mo pour localStorage) ── */

  const STORAGE_LIMIT_CHARS = 5e6; // estimation prudente (Safari) — sert à l'indicateur
  // Pure (testée) : caractères utilisés + part de la limite estimée.
  function storageUsage(entries, limit) {
    let chars = 0;
    (entries || []).forEach(([k, v]) => { chars += String(k || '').length + String(v || '').length; });
    const lim = limit || STORAGE_LIMIT_CHARS;
    return { chars, ratio: chars / lim, level: chars / lim >= 0.9 ? 'full' : chars / lim >= 0.7 ? 'warn' : 'ok' };
  }
  function currentUsage() {
    const entries = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); entries.push([k, localStorage.getItem(k)]); } } catch {}
    return storageUsage(entries);
  }
  function isQuotaError(e) {
    return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
  }
  function storageBanner(kind) {
    let el = document.getElementById('storage-banner');
    if (kind === 'none') { if (el) el.remove(); return; }
    if (sessionStorage.getItem('storageBannerClosed') === kind) return;
    if (!el) { el = document.createElement('div'); el.id = 'storage-banner'; document.body.appendChild(el); }
    const u = currentUsage();
    el.className = 'storage-banner storage-banner-' + kind;
    el.setAttribute('role', 'alert');
    el.innerHTML = kind === 'full'
      ? `<strong>⚠ Stockage plein sur cet appareil</strong> : la dernière modification <u>n'a pas été enregistrée</u>.
         Télécharge une sauvegarde maintenant, puis supprime des fiches importées lourdes (images).
         <span class="storage-banner-btns"><button type="button" data-backup-action="open">💾 Sauvegarder</button>
         <button type="button" data-storage-close="full">×</button></span>`
      : `<strong>Stockage presque plein</strong> (${Math.round(u.ratio * 100)} % de l'espace estimé sur iPhone).
         Pense à télécharger une sauvegarde.
         <span class="storage-banner-btns"><button type="button" data-backup-action="open">💾 Sauvegarder</button>
         <button type="button" data-storage-close="warn">×</button></span>`;
  }
  // v8.74.0 : réévalue un bandeau « presque plein » (ex. après la sortie des images
  // vers IndexedDB) : masqué si l'espace est revenu à la normale, sinon % mis à jour.
  // Le bandeau rouge « plein » reste : il signale une écriture réellement perdue.
  function refreshStorageBanner() {
    const el = document.getElementById('storage-banner');
    if (!el || !el.classList.contains('storage-banner-warn')) return;
    if (currentUsage().level === 'ok') storageBanner('none');
    else storageBanner('warn');
  }
  document.addEventListener('click', ev => {
    const c = ev.target.closest('[data-storage-close]');
    if (!c) return;
    sessionStorage.setItem('storageBannerClosed', c.dataset.storageClose);
    storageBanner('none');
  });

  // Toute écriture refusée pour quota → bandeau rouge (au lieu d'une perte silencieuse).
  // L'erreur est relancée : les appelants gardent leur comportement.
  if (typeof Storage !== 'undefined' && !Storage.prototype.__quotaGuard) {
    const prevSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      try { return prevSet.call(this, key, value); }
      catch (e) {
        if (isQuotaError(e)) {
          console.error('[storage] quota dépassé pour', key, e);
          try { setTimeout(() => storageBanner('full'), 0); } catch {}
        }
        throw e;
      }
    };
    Storage.prototype.__quotaGuard = true;
  }

  // Au démarrage : demander un stockage persistant (évite l'effacement par le navigateur)
  // et prévenir si on approche de la limite.
  if (!window.__BACKUP_NO_AUTO) {
    setTimeout(() => {
      try { navigator.storage?.persist?.().catch(() => {}); } catch {}
      if (currentUsage().level !== 'ok') storageBanner('warn');
    }, 3000);
  }

  // Copie auto : 15 s après l'ouverture, puis à chaque passage en arrière-plan.
  if (!window.__BACKUP_NO_AUTO) {
    setTimeout(maybeAutoSnapshot, 15000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) maybeAutoSnapshot(); });
  }

  window.BackupModule = {
    KEYS, open, close, exportFull, importObject, maybeAutoSnapshot, saveSnapshot, listSnapshots,
    detectFormat, summarize, toPrune, needsSnapshot, signature, storageUsage, currentUsage, isQuotaError,
    refreshStorageBanner,
  };
})();
