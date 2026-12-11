// app-actions.js — Actions d'édition (profil, objectifs, notes, commentaires, photo), rapport, config sync, sauvegardes, export/import.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

function updateProfileField(field, value) {
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer].profil[field] = value;
  schedulePersist();
}

function setFoot(value) {
  updateProfileField('pied', value);
  // Ne PAS renderAll — ça effacerait les inputs en cours de frappe.
  // On met à jour uniquement l'état visuel des boutons pied.
  document.querySelectorAll('.foot-btn').forEach(btn => {
    btn.classList.toggle('on', btn.dataset.value === value);
  });
}

function updateObj(index, value) {
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer].profil.objectifs[index] = value;
  schedulePersist();
}

function addObj() {
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer].profil.objectifs.push('');
  schedulePersist();
  renderMain();
}

function deleteObj(index) {
  ensureData(state.cat, state.selPlayer, state.season);
  const objectifs = state.data[state.cat][state.selPlayer].profil.objectifs;
  objectifs.splice(index, 1);
  if (!objectifs.length) objectifs.push('');
  schedulePersist();
  renderMain();
}

function setRating(pillarKey, index, value) {
  ensureData(state.cat, state.selPlayer, state.season);
  const seasonData = state.data[state.cat][state.selPlayer][state.season];
  if (!seasonData.ratings[pillarKey]) seasonData.ratings[pillarKey] = [];
  const newVal = seasonData.ratings[pillarKey][index] === value ? 0 : value;
  seasonData.ratings[pillarKey][index] = newVal;
  schedulePersist('Note mise a jour');
  // Update visuel local sans renderAll (préserve les autres champs en cours de frappe)
  document.querySelectorAll(`.dot[data-pillar="${pillarKey}"][data-index="${index}"]`).forEach(dot => {
    const dotVal = Number(dot.dataset.value);
    dot.className = 'dot' + (dotVal === newVal ? ' on-' + newVal : '');
  });
  // Mise à jour des scores/radar
  if (state.selSection === 'evaluation') {
    // Redraw le radar seulement (moins destructif que renderAll)
    if (typeof drawRadar === 'function') {
      const values = pillars().map(p => getPillarPercent(state.cat, state.selPlayer, p.key));
      drawRadar(state.selPlayer, values, []);
    }
  }
}

function setCritComment(pillarKey, index, value) {
  ensureData(state.cat, state.selPlayer, state.season);
  const seasonData = state.data[state.cat][state.selPlayer][state.season];
  if (!seasonData.critComments[pillarKey]) seasonData.critComments[pillarKey] = [];
  seasonData.critComments[pillarKey][index] = value;
  schedulePersist();
}

function setMainComment(value) {
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer][state.season].comments.main = value;
  schedulePersist();
}

function setSelfComment(value) {
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer][state.season].comments.self = value;
  schedulePersist();
}

function savePlayerNow() {
  saveAppState();
  updateSaveHints('Sauvegarde effectuee', true);
  showToast('Sauvegarde effectuee');
}

function clearPlayerPhoto() {
  if (!state.selPlayer) return;
  ensureData(state.cat, state.selPlayer, state.season);
  state.data[state.cat][state.selPlayer].profil.photo = null;
  schedulePersist();
  renderAll();
}

function uploadPhoto(file) {
  if (!file || !state.selPlayer) return;
  const reader = new FileReader();
  reader.onload = event => {
    ensureData(state.cat, state.selPlayer, state.season);
    state.data[state.cat][state.selPlayer].profil.photo = event.target?.result || null;
    schedulePersist('Photo mise a jour');
    renderAll();
    showToast('Photo mise a jour');
  };
  reader.readAsDataURL(file);
}

function generateReport() {
  if (!state.selPlayer) return;
  const pid = state.selPlayer;
  const prof = getProf(pid);
  const score = pScore(state.cat, pid);
  const profile = getProfile(pid);
  const level = getLevel(score);
  const progress = getProgress(pid);
  const strongest = strongestPillar(pid);
  const weakest = getMainWeakness(pid);
  const gap = getGapToIdeal(pid);
  const seasonData = state.data[state.cat][pid][state.season];
  const objectiveList = (prof.objectifs || []).filter(Boolean);
  const insights = getInsights(pid);

  const content = `
    <!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Bilan ${h(pid)}</title>
    <style>body{font-family:Arial,sans-serif;padding:30px;color:#222;line-height:1.5}h1{margin:0 0 4px}h2{margin:24px 0 8px;border-bottom:1px solid #ccc;padding-bottom:5px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.box{margin:8px 0;padding:10px 12px;background:#f7f7f7;border-radius:8px}ul{margin-left:18px}</style>
    </head><body>
      <h1>${h((prof.prenom && prof.nom) ? prof.prenom + ' ' + prof.nom : pid)}</h1>
      <div>${h(CAT_LABELS[state.cat])} - Saison ${h(state.season)}</div>
      <h2>Vue d ensemble</h2>
      <div class="grid">
        <div class="box"><strong>Score global:</strong> ${score}%</div>
        <div class="box"><strong>Niveau:</strong> ${h(level)}</div>
        <div class="box"><strong>Profil:</strong> ${h(profile)}</div>
        <div class="box"><strong>Progression:</strong> ${progress ? h(progress.text) : '-'}</div>
        <div class="box"><strong>Point fort:</strong> ${strongest ? h(strongest.label + ' (' + strongest.score + '%)') : '-'}</div>
        <div class="box"><strong>Priorite:</strong> ${weakest ? h(weakest.label + ' (' + weakest.score + '%)') : '-'}</div>
      </div>
      <h2>Insights automatiques</h2>
      ${insights.length ? `<ul>${insights.map(item => `<li>${h(item.text)}</li>`).join('')}</ul>` : '<div class="box">Aucun insight disponible.</div>'}
      <h2>Informations joueur</h2>
      <div class="grid">
        <div class="box"><strong>Poste principal:</strong> ${h(prof.poste1 || '-')}</div>
        <div class="box"><strong>Poste secondaire:</strong> ${h(prof.poste2 || '-')}</div>
        <div class="box"><strong>Pied fort:</strong> ${h(prof.pied || '-')}</div>
        <div class="box"><strong>Taille / Poids:</strong> ${h(prof.taille || '-')} cm / ${h(prof.poids || '-')} kg</div>
      </div>
      <h2>Axes de lecture</h2>
      <div class="box"><strong>Commentaires entraineur:</strong><br>${h(seasonData.comments?.main || '-')}</div>
      <div class="box"><strong>Auto-evaluation joueur:</strong><br>${h(seasonData.comments?.self || '-')}</div>
      <h2>Objectifs</h2>
      ${objectiveList.length ? `<ul>${objectiveList.map(item => `<li>${h(item)}</li>`).join('')}</ul>` : '<div class="box">Aucun objectif renseigne.</div>'}
      <h2>Ecart au poste</h2>
      <div class="box">${gap ? Object.entries(gap).map(([key, value]) => `${h(key)} : ${value.toFixed(1)}`).join('<br>') : 'Poste principal non defini'}</div>
    </body></html>`;

  const reportWindow = window.open('', '_blank');
  if (!reportWindow) { showToast('Le navigateur a bloque l ouverture du bilan'); return; }
  reportWindow.document.open();
  reportWindow.document.write(content);
  reportWindow.document.close();
  setTimeout(() => reportWindow.print(), 300);
}

const BACKUP_KEY  = 'cfb6_last_export_at';
const BACKUP_DAYS = 15; // seuil d'avertissement

/* ── Modal config sync Supabase ── */
function openSyncConfigModal() {
  const cfg = window.SyncModule?.getConfig?.() || {};
  const st  = window.SyncModule?.getStatus?.() || {};
  const last = st.last || {};
  let root = q('#sync-modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'sync-modal-root';
    document.body.appendChild(root);
  }
  root.innerHTML = `
    <div class="modal-overlay" id="sync-modal-overlay">
      <div class="modal-box" style="max-width:520px">
        <div class="modal-head">
          <div><div class="card-kicker">Cloud</div><h3>☁ Sync P'tits Verts</h3></div>
          <button class="modal-close" type="button" data-action="sync-close-config">×</button>
        </div>
        <p class="modal-hint" style="margin-bottom:12px">
          Synchronise tes données entre téléphone et PC via Supabase.
          Colle l'URL de ton projet + la clé <strong>publishable</strong> (sb_publishable_...).
        </p>
        <div class="field-group" style="margin-bottom:10px">
          <label class="field-label">URL Supabase</label>
          <input class="field-input" id="sync-url-input" type="text"
            placeholder="https://xxxxxxxxxx.supabase.co"
            value="${h(cfg.url || '')}">
        </div>
        <div class="field-group" style="margin-bottom:14px">
          <label class="field-label">Clé publishable (sb_publishable_...)</label>
          <input class="field-input" id="sync-key-input" type="text"
            placeholder="sb_publishable_..."
            value="${h(cfg.key || '')}">
        </div>
        ${cfg.url ? `
          <div class="sync-info-box">
            <div>📡 Dernier envoi : <strong>${h(relTimeShort(last.pushedAt))}</strong></div>
            <div>📥 Dernière récup : <strong>${h(relTimeShort(last.pulledAt))}</strong></div>
            ${last.error ? `<div style="color:#dc2626">⚠ ${h(last.error.slice(0, 80))}</div>` : ''}
          </div>` : ''}
        <div class="modal-footer" style="margin-top:14px;justify-content:space-between">
          ${cfg.url ? `
            <button class="btn btn-ghost btn-danger" type="button" data-action="sync-forget">Désactiver</button>
            <div style="display:flex;gap:8px">
              <button class="btn btn-ghost" type="button" data-action="sync-pull-now">↓ Récupérer</button>
              <button class="btn btn-ghost" type="button" data-action="sync-push-now">↑ Envoyer</button>
              <button class="btn btn-primary" type="button" data-action="sync-save-config">Enregistrer</button>
            </div>` : `
            <span></span>
            <button class="btn btn-primary" type="button" data-action="sync-save-config">Activer la sync</button>
          `}
        </div>
      </div>
    </div>`;
}
function closeSyncConfigModal() {
  const root = q('#sync-modal-root');
  if (root) root.innerHTML = '';
}
function relTimeShort(iso) {
  if (!iso) return 'jamais';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (isNaN(s)) return '—';
  if (s < 60) return 'il y a ' + s + ' s';
  if (s < 3600) return 'il y a ' + Math.floor(s / 60) + ' min';
  if (s < 86400) return 'il y a ' + Math.floor(s / 3600) + ' h';
  return 'il y a ' + Math.floor(s / 86400) + ' j';
}

function markBackupDone() {
  try { localStorage.setItem(BACKUP_KEY, new Date().toISOString()); } catch {}
  updateBackupBanner();
}
function daysSinceLastBackup() {
  const iso = localStorage.getItem(BACKUP_KEY);
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}
function updateBackupBanner() {
  const el = q('#backup-banner');
  if (!el) return;
  const days = daysSinceLastBackup();
  const overdue = days === null || days >= BACKUP_DAYS;
  el.hidden = !overdue;
  if (overdue) {
    const label = days === null
      ? 'Aucune sauvegarde JSON enregistrée.'
      : `Dernière sauvegarde il y a ${days} jour${days > 1 ? 's' : ''}.`;
    const msgEl = q('#backup-banner-msg');
    if (msgEl) msgEl.textContent = label;
  }
}

function exportData() {
  // v8.63.0 : sauvegarde COMPLÈTE (joueurs + séances + bilans + roster + plan) via backup.js
  if (window.BackupModule?.exportFull) { window.BackupModule.exportFull(); updateBackupBanner(); return; }
  const payload = { exportedAt: new Date().toISOString(), app: 'carnet-formation-football', version: 2, data: state.data };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'carnet-foot-' + state.season + '.json';
  a.click();
  URL.revokeObjectURL(url);
  markBackupDone();
  showToast('Export JSON terminé');
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = event => {
    try {
      const parsed = JSON.parse(event.target?.result || '{}');
      // v8.63.0 : fichier complet (ou ligne Supabase) → restauration complète par backup.js
      if (window.BackupModule?.importObject?.(parsed)) return;
      const nextData = parsed.data || parsed;
      CATS.forEach(cat => {
        if (!state.data[cat]) state.data[cat] = {};
        if (nextData[cat] && typeof nextData[cat] === 'object') Object.assign(state.data[cat], nextData[cat]);
      });
      saveAppState();
      renderAll();
      showToast('Import JSON reussi');
    } catch (error) {
      console.error(error);
      showToast('Import impossible');
    }
  };
  reader.readAsText(file);
}

// Migration v7.7.2 : nettoie les anciens feeds de classements de la saison précédente
// (la carte Classements lit maintenant TEAM_SOURCE_CONFIG dans le code).
(function cleanupStaleClassements() {
  const DONE_KEY = 'cfb6_cleanup_classements_v7_7_2';
  if (localStorage.getItem(DONE_KEY) === 'done') return;
  try {
    localStorage.removeItem('cfb6_feeds');
    // On n'écrit PAS dans state.remoteClubData — il sera repeuplé si pertinent par Supabase.
  } catch (_) { /* ignore */ }
  try { localStorage.setItem(DONE_KEY, 'done'); } catch (_) {}
})();
