/**
 * image-store.js — Images des fiches séance hors de localStorage (v8.71.0)
 *
 * Les captures importées dans la Fiche pré-séance (preparation.contenuHtml)
 * pesaient ~90 % de localStorage (limite ≈ 5 Mo sur Safari iOS). Elles sont
 * désormais rangées dans IndexedDB (base « cfb6_images ») ; contenuHtml ne
 * garde qu'une référence :
 *     <img src="data:image/gif;base64,…(1 px)" data-idb="img_xxxx" …>
 *
 * Compatibilité : le blob envoyé à Supabase et les sauvegardes téléchargées
 * restent au format « image dans le HTML » (inlineStore avant envoi / export),
 * et tout ce qui arrive (pull, restauration) est re-découpé (externalizeStore).
 * Un appareil pas encore à jour voit donc toujours les images.
 *
 * Identifiant = empreinte du contenu → le même image a le même id partout.
 * Affichage : un MutationObserver remplace la vignette 1 px par l'image dès
 * qu'un <img data-idb> apparaît dans la page.
 *
 * Expose : window.ImageStore
 */
(function () {
  'use strict';

  const DB_NAME = 'cfb6_images';
  const STORE = 'images';
  const LIVE_KEY = 'cfb6_live_sessions_v1';
  const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  const cache = new Map();

  /* ── Pur (testé) ─────────────────────────────────────── */

  function fnv(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function hashId(dataUrl) {
    const s = String(dataUrl || '');
    return 'img_' + fnv(s, 2166136261).toString(36) + fnv(s, 3141592653).toString(36) + s.length.toString(36);
  }

  const INLINE_RE = /<img\b([^>]*?)\ssrc="(data:image\/[^"]+)"([^>]*)>/g;
  const REF_RE = /<img\b([^>]*?)\ssrc="[^"]*"\sdata-idb="(img_[a-z0-9]+)"([^>]*)>/g;

  // Images en ligne → références. → { html, images:[{id, dataUrl}] }
  function toRefs(html) {
    const images = [];
    if (typeof html !== 'string' || html.indexOf('data:image/') < 0) return { html, images };
    const out = html.replace(INLINE_RE, (m, a, src, b) => {
      if (src === PLACEHOLDER) return m;
      const id = hashId(src);
      images.push({ id, dataUrl: src });
      return `<img${a} src="${PLACEHOLDER}" data-idb="${id}"${b}>`;
    });
    return { html: out, images };
  }

  // Références → images en ligne (lookup : id → dataUrl | undefined). → { html, missing:[id] }
  function fromRefs(html, lookup) {
    const missing = [];
    if (typeof html !== 'string' || html.indexOf('data-idb=') < 0) return { html, missing };
    const out = html.replace(REF_RE, (m, a, id, b) => {
      const d = lookup(id);
      if (!d) { missing.push(id); return m; }
      return `<img${a} src="${d}"${b}>`;
    });
    return { html: out, missing };
  }

  function refsIn(html) {
    const ids = [];
    if (typeof html !== 'string') return ids;
    html.replace(REF_RE, (m, a, id) => { ids.push(id); return m; });
    return ids;
  }

  function eachPrep(store, fn) {
    if (!store || typeof store !== 'object') return;
    Object.keys(store).forEach(cat => {
      const byDate = store[cat];
      if (!byDate || typeof byDate !== 'object') return;
      Object.keys(byDate).forEach(date => {
        const prep = byDate[date] && byDate[date].preparation;
        if (prep && typeof prep.contenuHtml === 'string') fn(prep);
      });
    });
  }

  // Store de séances : sortie des images. Ne modifie pas l'entrée.
  function externalizeStorePure(store) {
    const copy = store && typeof store === 'object' ? JSON.parse(JSON.stringify(store)) : store;
    const images = [];
    eachPrep(copy, prep => {
      const r = toRefs(prep.contenuHtml);
      if (r.images.length) { prep.contenuHtml = r.html; images.push(...r.images); }
    });
    return { store: copy, images };
  }

  // Store de séances : images remises en ligne. Ne modifie pas l'entrée.
  function inlineStorePure(store, lookup) {
    const copy = store && typeof store === 'object' ? JSON.parse(JSON.stringify(store)) : store;
    const missing = [];
    eachPrep(copy, prep => {
      const r = fromRefs(prep.contenuHtml, lookup);
      prep.contenuHtml = r.html;
      missing.push(...r.missing);
    });
    return { store: copy, missing };
  }

  // v8.74.0 : références trouvées dans n'importe quel texte (HTML brut ou JSON échappé).
  const LOOSE_REF_RE = /data-idb=\\?"(img_[a-z0-9]+)/g;
  function refsInText(text) {
    const ids = new Set();
    if (typeof text === 'string' && text.indexOf('data-idb') >= 0) {
      text.replace(LOOSE_REF_RE, (m, id) => { ids.add(id); return m; });
    }
    return ids;
  }

  // Pur (testé) : images à supprimer = ni référencées, ni récentes (marge de sécurité).
  function pickOrphans(records, used, now, graceMs) {
    return (records || []).filter(r => {
      if (!r || !r.id || used.has(r.id)) return false;
      const t = Date.parse(r.at || '');
      if (!Number.isFinite(t)) return false;           // date inconnue → on garde
      return now - t > graceMs;
    }).map(r => r.id);
  }

  function storeRefs(store) {
    const ids = new Set();
    eachPrep(store, prep => refsIn(prep.contenuHtml).forEach(id => ids.add(id)));
    return [...ids];
  }

  /* ── IndexedDB ─────────────────────────────────────── */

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

  const touched = new Set(); // images vues pendant cette session : jamais nettoyées
  async function putMany(images) {
    (images || []).forEach(im => im && im.id && touched.add(im.id));
    const todo = (images || []).filter(im => im && im.id && im.dataUrl && !cache.has(im.id));
    if (!todo.length) return 0;
    const d = await db();
    await new Promise((resolve, reject) => {
      const t = d.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      const at = new Date().toISOString();
      todo.forEach(im => s.put({ id: im.id, dataUrl: im.dataUrl, at }));
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('abort'));
    });
    todo.forEach(im => cache.set(im.id, im.dataUrl));
    return todo.length;
  }

  async function load(ids) {
    const todo = [...new Set(ids || [])].filter(id => !cache.has(id));
    if (!todo.length) return;
    const d = await db();
    await new Promise((resolve, reject) => {
      const t = d.transaction(STORE, 'readonly');
      const s = t.objectStore(STORE);
      todo.forEach(id => {
        const r = s.get(id);
        r.onsuccess = () => { if (r.result && r.result.dataUrl) cache.set(id, r.result.dataUrl); };
      });
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
  }

  async function count() {
    const d = await db();
    return new Promise((resolve, reject) => {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).count();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  /* ── API asynchrone ────────────────────────────────── */

  // Si IndexedDB échoue, on garde les images en ligne (rien n'est perdu).
  async function externalizeStore(store) {
    if (!store || typeof store !== 'object') return store;
    const r = externalizeStorePure(store);
    if (!r.images.length) return store;
    try { await putMany(r.images); return r.store; }
    catch (e) { console.warn('[images] IndexedDB indisponible, images gardées en ligne', e); return store; }
  }

  async function inlineStore(store) {
    if (!store || typeof store !== 'object') return store;
    const ids = storeRefs(store);
    if (!ids.length) return store;
    try { await load(ids); } catch (e) { console.warn('[images] lecture IndexedDB', e); }
    const r = inlineStorePure(store, id => cache.get(id));
    if (r.missing.length) console.warn('[images] introuvables sur cet appareil :', r.missing);
    return r.store;
  }

  async function externalizeHtml(html) {
    const r = toRefs(html);
    if (!r.images.length) return html;
    try { await putMany(r.images); return r.html; }
    catch (e) { console.warn('[images] IndexedDB indisponible', e); return html; }
  }

  async function inlineHtml(html) {
    const ids = refsIn(html);
    if (!ids.length) return html;
    try { await load(ids); } catch {}
    return fromRefs(html, id => cache.get(id)).html;
  }

  // Migration : sort les images déjà présentes dans localStorage. Compare-and-swap :
  // si les séances ont changé pendant l'écriture IndexedDB, on ne touche à rien.
  async function migrateLocal() {
    const raw = localStorage.getItem(LIVE_KEY);
    if (!raw || raw.indexOf('data:image/') < 0) return { moved: 0 };
    let store;
    try { store = JSON.parse(raw); } catch { return { moved: 0 }; }
    const r = externalizeStorePure(store);
    const real = r.images.filter(im => im.dataUrl !== PLACEHOLDER);
    if (!real.length) return { moved: 0 };
    await putMany(real);
    if (localStorage.getItem(LIVE_KEY) !== raw) return { moved: 0, retry: true };
    const next = JSON.stringify(r.store);
    localStorage.setItem(LIVE_KEY, next);
    return { moved: real.length, saved: raw.length - next.length };
  }

  // v8.74.0 : nettoyage des images orphelines (fiche supprimée, image remplacée…).
  // Prudent : on ne supprime que ce qui n'est référencé dans AUCUNE valeur de
  // localStorage, n'a pas servi pendant cette session et a plus de graceDays jours.
  // Les sauvegardes (copies auto + fichiers) contiennent leurs images en ligne :
  // elles ne dépendent pas d'IndexedDB.
  async function cleanupOrphans(opts) {
    const graceDays = (opts && opts.graceDays) || 7;
    const raw = localStorage.getItem(LIVE_KEY);
    if (!raw) return { deleted: 0, skipped: 'no-sessions' };   // stockage vide / en cours de restauration
    try { JSON.parse(raw); } catch { return { deleted: 0, skipped: 'bad-json' }; }
    const used = new Set(touched);
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      refsInText(localStorage.getItem(k)).forEach(id => used.add(id));
    }
    const d = await db();
    const records = await new Promise((resolve, reject) => {
      const out = [];
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve(out);
        out.push({ id: c.value.id, at: c.value.at, size: (c.value.dataUrl || '').length });
        c.continue();
      };
      req.onerror = () => reject(req.error);
    });
    const ids = pickOrphans(records, used, Date.now(), graceDays * 86400000);
    if (!ids.length) return { deleted: 0, total: records.length };
    // Re-vérifier juste avant d'effacer (une écriture a pu arriver entre-temps)
    for (let i = 0; i < localStorage.length; i++) refsInText(localStorage.getItem(localStorage.key(i))).forEach(id => used.add(id));
    const finalIds = ids.filter(id => !used.has(id) && !touched.has(id));
    await new Promise((resolve, reject) => {
      const t = d.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      finalIds.forEach(id => s.delete(id));
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
    finalIds.forEach(id => cache.delete(id));
    const freed = records.filter(r => finalIds.includes(r.id)).reduce((a, r) => a + r.size, 0);
    return { deleted: finalIds.length, total: records.length, freed };
  }

  // Au plus une fois par semaine (appelé après la migration au démarrage).
  const GC_KEY = 'cfb6_img_gc_at';
  async function maybeCleanup() {
    const last = Date.parse(localStorage.getItem(GC_KEY) || '');
    if (Number.isFinite(last) && Date.now() - last < 7 * 86400000) return { deleted: 0, skipped: 'recent' };
    const r = await cleanupOrphans();
    if (!r.skipped) { try { localStorage.setItem(GC_KEY, new Date().toISOString()); } catch {} }
    return r;
  }

  /* ── Affichage ─────────────────────────────────────── */

  function hydrate(root) {
    const imgs = [...(root || document).querySelectorAll('img[data-idb]')]
      .filter(img => img.getAttribute('src') === PLACEHOLDER || !img.getAttribute('src'));
    if (!imgs.length) return;
    const apply = () => imgs.forEach(img => {
      const d = cache.get(img.dataset.idb);
      if (d) img.src = d;
      else { img.alt = '🖼 Image non disponible sur cet appareil'; img.classList.add('img-missing'); }
    });
    const need = imgs.map(i => i.dataset.idb).filter(id => !cache.has(id));
    if (!need.length) return apply();
    load(need).then(apply, apply);
  }

  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    let pending = false;
    const mo = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      Promise.resolve().then(() => { pending = false; hydrate(document); });
    });
    const start = () => mo.observe(document.body, { childList: true, subtree: true });
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }

  window.ImageStore = {
    PLACEHOLDER, hashId, toRefs, fromRefs, refsIn, externalizeStorePure, inlineStorePure, storeRefs,
    externalizeStore, inlineStore, externalizeHtml, inlineHtml, migrateLocal, hydrate, count,
    refsInText, pickOrphans, cleanupOrphans, maybeCleanup,
  };
})();
