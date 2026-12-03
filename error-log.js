/**
 * error-log.js — Remontée automatique des erreurs JavaScript vers Supabase
 *
 * Objectif : savoir qu'un bug a crashé l'app chez toi AVANT que tu t'en rendes
 * compte toi-même. Utile en particulier pour les erreurs mobile que tu ne vois
 * pas puisque la console n'est pas ouverte.
 *
 * Mécanisme :
 *  - window.addEventListener('error') → erreurs JS synchrones
 *  - window.addEventListener('unhandledrejection') → promise rejetées sans .catch
 *  - POST vers Supabase table `error_log` (voir supabase/error_log_table.sql)
 *
 * Protection contre le spam :
 *  - Déduplication par hash(message + 1ère ligne stack) → 1 erreur identique
 *    max toutes les 10 min
 *  - Fetch keepalive + silencieux → une erreur qui ne peut pas s'envoyer ne
 *    crée pas d'autre erreur
 *  - Sortie immédiate si Supabase n'est pas configuré ou si offline
 *
 * Confidentialité : URL, user agent et stack sont envoyés. Pas de données
 * joueur ni d'infos personnelles.
 */
(function () {
  'use strict';

  const TABLE = 'error_log';
  const DEDUP_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
  const MAX_MSG = 500;
  const MAX_STACK = 1500;
  const MAX_URL = 300;
  const MAX_UA = 200;

  // Mémoire locale des erreurs déjà envoyées : hash → timestamp
  const sentErrors = new Map();

  function hash(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) - h) + s.charCodeAt(i);
      h |= 0;
    }
    return h.toString(36);
  }

  function getSupabaseConfig() {
    try {
      return JSON.parse(localStorage.getItem('cfb6_sync_config') || 'null');
    } catch {
      return null;
    }
  }

  function detectDevice() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
    if (/Android/.test(ua)) return 'Android';
    if (/Mac/.test(ua)) return 'Mac';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Linux/.test(ua)) return 'Linux';
    return 'other';
  }

  function getAppVersion() {
    try {
      // Tente d'extraire le CACHE_VERSION depuis le scriptURL du SW actif
      const scriptUrl = navigator.serviceWorker?.controller?.scriptURL || '';
      return scriptUrl || 'no-sw';
    } catch {
      return 'unknown';
    }
  }

  function send(payload) {
    const cfg = getSupabaseConfig();
    if (!cfg?.url || !cfg?.key) return;        // pas configuré, on abandonne
    if (!navigator.onLine) return;             // offline, on abandonne (pas de buffer)

    try {
      fetch(cfg.url + '/rest/v1/' + TABLE, {
        method: 'POST',
        headers: {
          'apikey': cfg.key,
          'Authorization': 'Bearer ' + cfg.key,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify(payload),
        keepalive: true, // permet au POST de continuer même si la page se ferme
      }).catch(() => {}); // silencieux : l'erreur du fetch ne doit pas créer d'autre erreur
    } catch {
      // Silencieux
    }
  }

  function reportError(msg, stack, url, source) {
    const safeMsg = String(msg || '').slice(0, MAX_MSG);
    const safeStack = String(stack || '').slice(0, MAX_STACK);

    // Dédoublonnage : hash(message + 1ère ligne stack)
    const stackFirstLine = safeStack.split('\n')[0] || '';
    const key = hash(safeMsg + '|' + stackFirstLine);
    const now = Date.now();
    const last = sentErrors.get(key);
    if (last && (now - last) < DEDUP_WINDOW_MS) return;
    sentErrors.set(key, now);

    const payload = {
      msg: safeMsg,
      stack: safeStack,
      url: String(url || location.href).slice(0, MAX_URL),
      user_agent: (navigator.userAgent || '').slice(0, MAX_UA),
      device_hint: detectDevice(),
      app_version: getAppVersion(),
      source: source || 'error', // 'error' | 'unhandledrejection' | 'manual'
    };
    send(payload);
  }

  // Listener 1 : erreurs JS synchrones (ex : TypeError dans un render)
  window.addEventListener('error', function (e) {
    const stack = (e.error && e.error.stack)
      ? e.error.stack
      : (e.filename || '?') + ':' + (e.lineno || '?') + ':' + (e.colno || '?');
    reportError(e.message, stack, e.filename, 'error');
  });

  // Listener 2 : promise rejetées sans .catch
  window.addEventListener('unhandledrejection', function (e) {
    const reason = e.reason;
    const msg = (reason && reason.message) ? reason.message : String(reason);
    const stack = (reason && reason.stack) || '';
    reportError('Unhandled Promise: ' + msg, stack, location.href, 'unhandledrejection');
  });

  // Exposé pour tests manuels : window.ErrorLog.report('test', 'fake-stack')
  window.ErrorLog = {
    report: function (msg, stack) { reportError(msg, stack, location.href, 'manual'); },
    // Debug : reset le dédoublonnage (pour tests)
    _clearDedup: function () { sentErrors.clear(); },
  };
})();
