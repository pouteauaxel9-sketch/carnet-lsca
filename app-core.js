// app-core.js — État global (state), raccourcis q/qq/h, toasts, sauvegarde locale (persist).
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

// v8.41.0 : constantes & config déplacées dans app-config.js (chargé avant app.js).
// app-config.js expose : APP_KEY, SAVE_DELAY, MANUAL_FEEDS_KEY, GITHUB_DATA_URL,
// CAT_LABELS, CATS, SEASONS, AC, PCOLS, DLABELS, LBG, LBD, LTX, POSTES, CLUB_DATA,
// TEAM_SOURCE_CONFIG, IDEAL_PROFILE, PILLARS, PILLARS_AINES, JDATA, WEIGHTS.

let state = {
  view:'dashboard',  // 'dashboard' | 'player' | 'team' | 'weekly' | 'bilans'
  cat:'u13',
  season:'2026-2027',
  selPlayer:null,
  selTeam:null,      // team courante (ex 'U13 A') quand view === 'team'
  selPillar:0,
  selSection:'profil',
  filt:'tous',
  filtPoste:'',
  filtPied:'',
  sortBy:'name',     // 'name' | 'score' | 'completion' | 'lastObs' | 'progression'
  sortDir:'asc',     // 'asc' | 'desc'
  search:'',
  comparePlayer:'',
  lastRefreshAt:null,
  feedsScrapedAt:null,
  remoteStatus:'idle',
  remoteSources:{},
  remoteClubData:null,
  data:{ u13:{}, u11:{}, u9:{} }
};

// Exposer state pour les modules externes (objet muté en place, référence stable)
window.appState = state;

let rchart = null;
let historyChart = null;
let autosaveTimer = null;
let toastTimer = null;

const q = (selector, root = document) => root.querySelector(selector);
const qq = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const pillars = () => PILLARS[state.cat];
const jdata = () => JDATA[state.cat];
const players = () => jdata().players;
const supabaseApi = window.supabaseService || null;

function createInitialRemoteSources() {
  const sources = {};
  Object.values(TEAM_SOURCE_CONFIG).forEach(team => {
    sources[team.key] = {
      status: team.pending ? 'pending' : 'configured',
      lastSync:null,
      error:null,
      ranking:null,
      agenda:[],
      results:[]
    };
  });
  return sources;
}

function getSupabaseConfig() {
  return supabaseApi ? supabaseApi.getConfig() : { configured:false, clubCode:'', season:'', hasSyncFunction:false };
}

function getClubIdentity(cat = state.cat) {
  if (state.remoteClubData?.identities?.length) {
    const identity = state.remoteClubData.identities.find(item => Array.isArray(item.category_codes) && item.category_codes.includes(cat));
    if (identity?.label) return identity.label;
  }
  return ['u13'].includes(cat) ? 'GJ LSCA' : 'Louverne Sports';
}

function getClubDisplayName(cat = state.cat) {
  if (state.remoteClubData?.club?.display_name) {
    return getClubIdentity(cat) === 'GJ LSCA' ? state.remoteClubData.club.display_name : 'Louverne Sports';
  }
  return getClubIdentity(cat) === 'GJ LSCA' ? 'Louverne Sports - GJ LSCA' : 'Louverne Sports';
}

function getConfiguredTeamsForCategory(cat = state.cat) {
  if (state.remoteClubData?.teams?.length && state.remoteClubData?.categories?.length) {
    const category = state.remoteClubData.categories.find(item => item.code === cat);
    if (category) {
      return state.remoteClubData.teams
        .filter(team => team.category_id === category.id)
        .map(team => {
          const source = state.remoteClubData.teamSources?.find(item => item.team_id === team.id);
          return {
            key:team.code,
            category:cat,
            teamLabel:team.label,
            officialName:team.official_name,
            identity:getClubIdentity(cat),
            pending:!source || source.status === 'pending',
            sourceStatus:source?.status || 'pending'
          };
        });
    }
  }
  return Object.values(TEAM_SOURCE_CONFIG).filter(team => team.category === cat);
}

function h(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function avCol(name) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % AC.length;
  return AC[Math.abs(hash) % AC.length];
}

function ini(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name).slice(0, 2).toUpperCase();
}

function showToast(message) {
  const el = q('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

function saveAppState() {
  localStorage.setItem(APP_KEY, JSON.stringify(state.data));
  // Push cloud si sync activée (throttlé dans le module)
  window.SyncModule?.schedulePush?.();
}

function schedulePersist(message = 'Modifications enregistrees') {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    saveAppState();
    updateSaveHints(message, true);
  }, SAVE_DELAY);
}

// flushPersist : force le save immédiat en annulant le debounce.
// Utilisé par Mode Terrain au close() pour garantir qu'aucune saisie n'est perdue.
function flushPersist(message = 'Modifications enregistrees') {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  saveAppState();
  updateSaveHints(message, true);
}

// v8.77.0 : écrit tout de suite une sauvegarde en attente (debounce de SAVE_DELAY).
// Appelé avant une fusion cloud (sinon le rechargement des données depuis le stockage
// effacerait la saisie en cours) et quand l'app passe en arrière-plan / se ferme.
function flushPendingPersist() {
  if (autosaveTimer) flushPersist();
}

function updateSaveHints(text, saved = false) {
  qq('.save-hint').forEach(el => {
    el.textContent = text;
    el.classList.toggle('saved', saved);
  });
}
