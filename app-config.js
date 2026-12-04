/**
 * app-config.js — Constantes & config statique (v8.41.0)
 *
 * Extrait de app.js pour alléger. Chargé AVANT app.js dans index.html.
 * Expose les constantes sur window.* pour les modules externes (team-view, pre-seance, etc.)
 *
 * ⚠ IMPORTANT : ne contient QUE des déclarations const / window.X.
 * Pas de state muté, pas de helpers, pas de fonctions de rendu.
 * Si tu veux modifier une config équipe (ex: ajouter une URL FFF) → c'est ici.
 */

const APP_KEY = 'cfb6_state';
const SAVE_DELAY = 500;
const MANUAL_FEEDS_KEY = 'cfb6_feeds';

// URL brute vers data/feeds.json dans ton dépôt GitHub public.
// Format : 'https://raw.githubusercontent.com/TON_USERNAME/TON_REPO/main/data/feeds.json'
// Laisser vide tant que le repo n'est pas créé.
const GITHUB_DATA_URL = 'https://raw.githubusercontent.com/pouteauaxel9-sketch/carnet-lsca/main/data/feeds.json';
const CAT_LABELS = { seniors: 'Seniors', u18: 'U18', u17: 'U17', u15: 'U15', u13: 'U13', u11: 'U11', u9: 'U9', u7: 'U7' };
const CATS = ['seniors', 'u18', 'u17', 'u15', 'u13', 'u11', 'u9', 'u7'];  // ordre canonique des catégories (du plus âgé au plus jeune)
const SEASONS = ['2026-2027', '2025-2026', '2024-2025', '2023-2024'];
const AC = [
  ['#E6F1FB','#0C447C'],
  ['#EAF3DE','#27500A'],
  ['#FAEEDA','#633806'],
  ['#FBEAF0','#72243E'],
  ['#E1F5EE','#085041'],
  ['#EEEDFE','#3C3489'],
  ['#FAECE7','#712B13'],
  ['#F1EFE8','#444441']
];
const PCOLS = {
  technique:'#185FA5',
  tactique:'#0F6E56',
  physique:'#854F0B',
  mental:'#993556',
  perso:'#5F5E5A'
};
const DLABELS = ['', '1', '2', '3', '4', '5'];
const LBG = ['', '#FAECE7', '#FAEEDA', '#EAF3DE', '#E6F1FB'];
const LBD = ['', '#D85A30', '#BA7517', '#639922', '#185FA5'];
const LTX = ['', '#712B13', '#633806', '#27500A', '#0C447C'];
const POSTES = ['Gardien','Defenseur','Milieu central','Ailier gauche','Ailier droit','Attaquant'];

const CLUB_DATA = {
  name:'Louverne Sports - GJ LSCA',
  season:'2026-2027',
  femalePlayers:0,
  categories:{
    seniors:{ teams:['Seniors A','Seniors B','Seniors C','Seniors D'] },
    u18:{ teams:['U18 A','U18 B'] },
    u17:{ teams:['U17'] },
    u15:{ teams:['U15 A','U15 B','U15 C'] },
    u13:{ teams:['U13 A','U13 B','U13 C','U13 D','U12'] },
    u11:{ teams:['U11 A','U11 B','U10'] },
    u9:{ teams:['U9 A','U9 B','U9 C','U9 D'] },
    u7:{ teams:['U7 A','U7 B','U7 C','U6'] }
  },
  standings:[
    // Saison 2026-2027
    { team:'Seniors A', category:'seniors', rank:'-', points:'-', note:'District Mayenne' },
    { team:'Seniors B', category:'seniors', rank:'-', points:'-', note:'District Mayenne' },
    { team:'Seniors C', category:'seniors', rank:'-', points:'-', note:'District Mayenne' },
    { team:'Seniors D', category:'seniors', rank:'-', points:'-', note:'District Mayenne' },
    { team:'U18 A',   category:'u18',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U18 B',   category:'u18',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U17',     category:'u17',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U15 A',   category:'u15',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U15 B',   category:'u15',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U15 C',   category:'u15',     rank:'-', points:'-', note:'District Mayenne' },
    { team:'U13 A', category:'u13', rank:'-', points:'-', note:'District Mayenne D1 · poule C' },
    { team:'U13 B', category:'u13', rank:'-', points:'-', note:'District Mayenne D2 · poule E' },
    { team:'U13 C', category:'u13', rank:'-', points:'-', note:'District Mayenne D3 · poule F' },
    { team:'U13 D', category:'u13', rank:'-', points:'-', note:'District Mayenne D3 · poule E' },
    { team:'U12',   category:'u13', rank:'-', points:'-', note:'District Mayenne D1 · poule B' },
    { team:'U11 A', category:'u11', rank:'-', points:'-', note:'District Mayenne' },
    { team:'U11 B', category:'u11', rank:'-', points:'-', note:'District Mayenne' },
    { team:'U10',   category:'u11', rank:'-', points:'-', note:'District Mayenne' },
    { team:'U9 A',  category:'u9',  rank:'-', points:'-', note:'District Mayenne' },
    { team:'U9 B',  category:'u9',  rank:'-', points:'-', note:'District Mayenne' },
    { team:'U9 C',  category:'u9',  rank:'-', points:'-', note:'District Mayenne' },
    { team:'U9 D',  category:'u9',  rank:'-', points:'-', note:'District Mayenne' },
    { team:'U7 A',  category:'u7',  rank:'-', points:'-', note:'Plateaux District' },
    { team:'U7 B',  category:'u7',  rank:'-', points:'-', note:'Plateaux District' },
    { team:'U7 C',  category:'u7',  rank:'-', points:'-', note:'Plateaux District' },
    { team:'U6',    category:'u7',  rank:'-', points:'-', note:'Plateaux District' }
  ],
  matches:{
    past:[
      { date:'A synchroniser', team:'Club', opponent:'Resultats District / Ligue', score:'-', competition:'Resultats precedents' }
    ],
    upcoming:[
      { date:'A synchroniser', team:'Club', opponent:'Rencontres District / Ligue', score:'-', competition:'Matchs a venir' }
    ]
  },
  infos:[
    'Bloc infos diverses pret pour annonces du club, changements et rappels.',
    'Le planning des entrainements sera ajoute ici quand tu me le transmettras.',
    'La synchronisation automatique District Mayenne / Ligue Pays de la Loire sera la prochaine etape.'
  ]
};

// Saison 2026-2027 — toutes les équipes engagées du club
// Les URLs FFF seront ajoutées plus tard quand les championnats seront démarrés.
const TEAM_SOURCE_CONFIG = {
  seniorsa:{ key:'seniorsa', category:'seniors', teamLabel:'Seniors A', officialName:'LOUVERNE SP.',   identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  seniorsb:{ key:'seniorsb', category:'seniors', teamLabel:'Seniors B', officialName:'LOUVERNE SP. 2', identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  seniorsc:{ key:'seniorsc', category:'seniors', teamLabel:'Seniors C', officialName:'LOUVERNE SP. 3', identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  seniorsd:{ key:'seniorsd', category:'seniors', teamLabel:'Seniors D', officialName:'LOUVERNE SP. 4', identity:'Louverné Sports', pending:true, division:'District Mayenne' },

  u18a:{ key:'u18a', category:'u18', teamLabel:'U18 A', officialName:'LOUVERNE SP.',   identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  u18b:{ key:'u18b', category:'u18', teamLabel:'U18 B', officialName:'LOUVERNE SP. 2', identity:'Louverné Sports', pending:true, division:'District Mayenne' },

  u17: { key:'u17',  category:'u17', teamLabel:'U17',   officialName:'LOUVERNE SP.',   identity:'Louverné Sports', pending:true, division:'District Mayenne' },

  u15a:{ key:'u15a', category:'u15', teamLabel:'U15 A', officialName:'LOUVERNE SP.',   identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  u15b:{ key:'u15b', category:'u15', teamLabel:'U15 B', officialName:'LOUVERNE SP. 2', identity:'Louverné Sports', pending:true, division:'District Mayenne' },
  u15c:{ key:'u15c', category:'u15', teamLabel:'U15 C', officialName:'LOUVERNE SP. 3', identity:'Louverné Sports', pending:true, division:'District Mayenne' },

  u13a:{ key:'u13a', category:'u13', teamLabel:'U13 A', officialName:'GJ LSCA LOUVERNE',    identity:'GJ LSCA', division:'District Mayenne D1 · poule C',
         fffUrl:'https://mayenne.fff.fr/competitions?tab=ranking&id=450413&phase=1&poule=3&type=ch' },
  u13b:{ key:'u13b', category:'u13', teamLabel:'U13 B', officialName:'GJ LSCA LOUVERNE 2',  identity:'GJ LSCA', division:'District Mayenne D2 · poule E',
         fffUrl:'https://mayenne.fff.fr/competitions?tab=ranking&id=450427&phase=1&poule=5&type=ch' },
  u13c:{ key:'u13c', category:'u13', teamLabel:'U13 C', officialName:'GJ LSCA LOUVERNE 3',  identity:'GJ LSCA', division:'District Mayenne D3 · poule F',
         fffUrl:'https://mayenne.fff.fr/competitions?tab=ranking&id=450428&phase=1&poule=6&type=ch' },
  u13d:{ key:'u13d', category:'u13', teamLabel:'U13 D', officialName:'GJ LSCA LOUVERNE 4',  identity:'GJ LSCA', division:'District Mayenne D3 · poule E',
         fffUrl:'https://mayenne.fff.fr/competitions?tab=ranking&id=450428&phase=1&poule=5&type=ch' },
  u12: { key:'u12',  category:'u13', teamLabel:'U12',   officialName:'GJ LSCA LOUVERNE 21', identity:'GJ LSCA', division:'District Mayenne D1 · poule B',
         fffUrl:'https://mayenne.fff.fr/competitions?tab=ranking&id=450429&phase=1&poule=2&type=ch' },

  u11a:{ key:'u11a', category:'u11', teamLabel:'U11 A', officialName:'LOUVERNE SP.',        identity:'Louverné Sports',  pending:true, division:'District Mayenne' },
  u11b:{ key:'u11b', category:'u11', teamLabel:'U11 B', officialName:'LOUVERNE SP. 2',      identity:'Louverné Sports',  pending:true, division:'District Mayenne' },
  u10: { key:'u10',  category:'u11', teamLabel:'U10',   officialName:'LOUVERNE SP. 21',     identity:'Louverné Sports',  pending:true, division:'District Mayenne' },

  u9a: { key:'u9a',  category:'u9',  teamLabel:'U9 A',  officialName:'LOUVERNE SP.',        identity:'Louverné Sports',  pending:true, division:'District Mayenne' },
  u9b: { key:'u9b',  category:'u9',  teamLabel:'U9 B',  officialName:'LOUVERNE SP. 2',      identity:'Louverné Sports',  pending:true, division:'District Mayenne' },
  u9c: { key:'u9c',  category:'u9',  teamLabel:'U9 C',  officialName:'LOUVERNE SP. 3',      identity:'Louverné Sports',  pending:true, division:'District Mayenne' },
  u9d: { key:'u9d',  category:'u9',  teamLabel:'U9 D',  officialName:'LOUVERNE SP. 4',      identity:'Louverné Sports',  pending:true, division:'District Mayenne' },

  u7a: { key:'u7a',  category:'u7',  teamLabel:'U7 A',  officialName:'LOUVERNE SP.',        identity:'Louverné Sports',  pending:true, division:'Plateaux District' },
  u7b: { key:'u7b',  category:'u7',  teamLabel:'U7 B',  officialName:'LOUVERNE SP. 2',      identity:'Louverné Sports',  pending:true, division:'Plateaux District' },
  u7c: { key:'u7c',  category:'u7',  teamLabel:'U7 C',  officialName:'LOUVERNE SP. 3',      identity:'Louverné Sports',  pending:true, division:'Plateaux District' },
  u6:  { key:'u6',   category:'u7',  teamLabel:'U6',    officialName:'LOUVERNE SP. 4',      identity:'Louverné Sports',  pending:true, division:'Plateaux District' },
};

const IDEAL_PROFILE = {
  'Attaquant': { technique:4, tactique:3, physique:3, mental:3 },
  'Milieu central': { technique:3, tactique:4, physique:3, mental:3 },
  'Defenseur': { technique:3, tactique:4, physique:4, mental:3 },
  'Ailier gauche': { technique:4, tactique:3, physique:4, mental:3 },
  'Ailier droit': { technique:4, tactique:3, physique:4, mental:3 },
  'Gardien': { technique:3, tactique:4, physique:3, mental:4 }
};

// Grille d'évaluation commune aux grands (u15/u17/u18/seniors) — reprend
// la grille u13 complète. À affiner catégorie par catégorie si besoin.
const PILLARS_AINES = [
  { key:'technique', label:'Technique', criteria:['Jonglerie pied fort','Jonglerie pied faible','Controle / 1re touche','Conduite de balle','Frappe','Dribble 1v1','Passe courte','Passe longue','Centre','Tete'] },
  { key:'tactique', label:'Tactique', criteria:['Replacement defensif','Pressing','Choix sous pression','Demarquage','Jeu sans ballon','Lecture du jeu','Jeu en equipe','Transition','Animation collective'] },
  { key:'physique', label:'Physique', criteria:['Vitesse / sprint','Endurance','Coordination','Agilite','Puissance','Equilibre','Impact / duels'] },
  { key:'mental', label:'Mental', criteria:["Reaction a l'erreur",'Engagement','Communication','Confiance en soi','Respect des consignes','Leadership','Perseverance','Gestion du stress'] },
  { key:'perso', label:'Personnel', criteria:['Assiduite','Comportement','Investissement perso','Esprit d equipe','Hygiene de vie'] }
];

const PILLARS = {
  seniors: PILLARS_AINES,
  u18:     PILLARS_AINES,
  u17:     PILLARS_AINES,
  u15:     PILLARS_AINES,
  u13: [
    { key:'technique', label:'Technique', criteria:['Jonglerie pied fort','Jonglerie pied faible','Controle / 1re touche','Conduite de balle','Frappe','Dribble 1v1','Passe courte','Passe longue'] },
    { key:'tactique', label:'Tactique', criteria:['Replacement defensif','Pressing','Choix sous pression','Demarquage','Jeu sans ballon','Lecture du jeu','Jeu en equipe'] },
    { key:'physique', label:'Physique', criteria:['Vitesse / sprint','Endurance','Coordination','Agilite','Puissance','Equilibre'] },
    { key:'mental', label:'Mental', criteria:["Reaction a l'erreur",'Engagement','Communication','Confiance en soi','Respect des consignes','Leadership','Perseverance'] },
    { key:'perso', label:'Personnel', criteria:['Assiduite','Comportement','Investissement perso','Esprit d equipe'] }
  ],
  u11: [
    { key:'technique', label:'Technique', criteria:['Jonglerie pied fort','Jonglerie pied faible','Controle / 1re touche','Conduite de balle','Frappe','Dribble 1v1','Passe courte'] },
    { key:'tactique', label:'Tactique', criteria:['Replacement defensif','Pressing','Choix sous pression','Demarquage','Jeu sans ballon','Lecture du jeu','Jeu en equipe'] },
    { key:'physique', label:'Physique', criteria:['Vitesse / sprint','Coordination','Agilite','Puissance','Equilibre'] },
    { key:'mental', label:'Mental', criteria:["Reaction a l'erreur",'Engagement','Communication','Confiance en soi','Respect des consignes','Perseverance'] },
    { key:'perso', label:'Personnel', criteria:['Assiduite','Comportement','Investissement perso','Esprit d equipe'] }
  ],
  u9: [
    { key:'technique', label:'Technique', criteria:['Jonglerie pied fort','Jonglerie pied faible','Controle / 1re touche','Conduite de balle','Frappe','Dribble 1v1','Passe courte'] },
    { key:'tactique', label:'Tactique', criteria:['Replacement defensif','Choix sous pression','Demarquage','Jeu sans ballon','Jeu en equipe'] },
    { key:'physique', label:'Physique', criteria:['Vitesse / sprint','Coordination','Agilite','Equilibre'] },
    { key:'mental', label:'Mental', criteria:["Reaction a l'erreur",'Engagement','Communication','Confiance en soi','Perseverance'] },
    { key:'perso', label:'Personnel', criteria:['Assiduite','Comportement','Esprit d equipe'] }
  ],
  u7: [
    { key:'technique', label:'Technique', criteria:['Conduite de balle','Controle / 1re touche','Frappe','Jonglerie pied fort','Dribble 1v1'] },
    { key:'tactique', label:'Tactique', criteria:['Jeu en equipe','Jeu sans ballon','Demarquage'] },
    { key:'physique', label:'Physique', criteria:['Coordination','Agilite','Equilibre','Vitesse / sprint'] },
    { key:'mental', label:'Mental', criteria:['Engagement','Confiance en soi','Plaisir','Ecoute consignes'] },
    { key:'perso', label:'Personnel', criteria:['Assiduite','Comportement','Esprit d equipe'] }
  ]
};

const JDATA = {
  u13: { target:50, acq:30, players:[
    { name:'Baranger Sacha', seasons:{ '2025-2026':50 } },
    { name:'Baziller Paul', seasons:{} }, { name:'Bechu Perle', seasons:{} },
    { name:'Bodinier Noam', seasons:{ '2025-2026':50 } }, { name:'Boireau Mylan', seasons:{} },
    { name:'Borejko Antoni', seasons:{ '2025-2026':50 } }, { name:'Boulain Pierre', seasons:{} },
    { name:'Bouvet Lepecq Hugo', seasons:{ '2025-2026':12 } }, { name:'Brehin Florian', seasons:{ '2025-2026':28 } },
    { name:'Brevault Liam', seasons:{ '2025-2026':20 } }, { name:'Caruel Augustin', seasons:{} },
    { name:'Chemin Raphael', seasons:{ '2025-2026':50 } }, { name:'Chevalier Celian', seasons:{} },
    { name:'Chevalier Clement', seasons:{ '2025-2026':6 } }, { name:'Divay Timeo', seasons:{ '2025-2026':7 } },
    { name:'Durfort Faustin', seasons:{} }, { name:'Eldjouzi Mehdi', seasons:{ '2025-2026':50 } },
    { name:'Espanoche Gabin', seasons:{} }, { name:'Foucart Louis', seasons:{ '2025-2026':50 } },
    { name:'Foucher Soan', seasons:{} }, { name:'Fretas Novais Hugo', seasons:{} },
    { name:'Gelly Magri Leonie', seasons:{} }, { name:'Gendreau Dylan', seasons:{ '2025-2026':50 } },
    { name:'Gervais Matheo', seasons:{} }, { name:'Granja Tom', seasons:{} },
    { name:'Grude Evan', seasons:{ '2025-2026':5 } }, { name:'Guiard Edouard', seasons:{ '2025-2026':50 } },
    { name:'Hassani Jaden', seasons:{ '2025-2026':25 } }, { name:'Herve Gabin', seasons:{ '2025-2026':50 } },
    { name:'Latouche Matheo', seasons:{} }, { name:'Lavie Leo', seasons:{ '2025-2026':50 } },
    { name:'Le Bosquain Martin', seasons:{ '2025-2026':21 } }, { name:'Le Claire Junior', seasons:{} },
    { name:'Lecoq Tom', seasons:{ '2025-2026':50 } }, { name:'Leote Gehan Sacha', seasons:{} },
    { name:'Moussu Tom', seasons:{ '2025-2026':50 } }, { name:'Paumard Aydan', seasons:{} },
    { name:'Piloneta Courtois Dorian', seasons:{} }, { name:'Planchenault Antoine', seasons:{} },
    { name:'Reuze Gabin', seasons:{ '2025-2026':30 } }, { name:'Ribot Martin', seasons:{} },
    { name:'Rodrigues Novais Soan', seasons:{} }, { name:'Sevin Leon', seasons:{ '2025-2026':50 } },
    { name:'Trou Soulaim', seasons:{ '2025-2026':13 } }, { name:'Vallet Alois', seasons:{ '2025-2026':50 } },
    { name:'Vannier Julian', seasons:{ '2025-2026':50 } }, { name:'Verger Adam', seasons:{} }
  ] },
  u11:     { target:20, acq:15, players:[] },
  u9:      { target:15, acq:10, players:[] },
  u7:      { target:10, acq:6,  players:[] },
  u15:     { target:75, acq:50, players:[] },
  u17:     { target:100, acq:70, players:[] },
  u18:     { target:100, acq:70, players:[] },
  seniors: { target:100, acq:70, players:[] }
};

const WEIGHTS = { technique:0.35, tactique:0.25, physique:0.20, mental:0.15, perso:0.05 };

// v8.50.0 : les 9 principes de jeu FFF (repris de l'ancien weekly-focus.js) + priorité par catégorie.
// Utilisé par le Plan de saison (season-plan.js) et la Fiche pré-séance.
const FFF_PRINCIPLES = [
  { num:1, phase:'avec', subPhase:'construire',    label:"Créer et utiliser des espaces",
    priority:{ u7:'prioritaire', u9:'prioritaire', u11:'prioritaire', u13:'secondaire', u15:'secondaire', u17:'secondaire', u18:'secondaire', seniors:'secondaire' } },
  { num:2, phase:'avec', subPhase:'construire',    label:"Jouer dans les intervalles et entre les lignes",
    priority:{ u7:'non-prioritaire', u9:'non-prioritaire', u11:'secondaire', u13:'secondaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:3, phase:'avec', subPhase:'construire',    label:"Jouer à l'opposé après avoir fixé collectivement",
    priority:{ u7:'non-prioritaire', u9:'non-prioritaire', u11:'non-prioritaire', u13:'secondaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:4, phase:'avec', subPhase:'desequilibrer', label:"Jouer combiné pour créer un surnombre",
    priority:{ u7:'non-prioritaire', u9:'non-prioritaire', u11:'secondaire', u13:'secondaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:5, phase:'avec', subPhase:'desequilibrer', label:"Se démarquer pour fixer et éliminer, passer ou finir",
    priority:{ u7:'secondaire', u9:'secondaire', u11:'prioritaire', u13:'prioritaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:6, phase:'sans', subPhase:'opposer',       label:"Freiner la progression adverse, organiser et réorganiser les alignements",
    priority:{ u7:'prioritaire', u9:'prioritaire', u11:'secondaire', u13:'secondaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:7, phase:'sans', subPhase:'recuperer',     label:"S'organiser en déséquilibre",
    priority:{ u7:'secondaire', u9:'secondaire', u11:'secondaire', u13:'secondaire', u15:'prioritaire', u17:'prioritaire', u18:'prioritaire', seniors:'prioritaire' } },
  { num:8, phase:'sans', subPhase:'recuperer',     label:"Densifier et être actif dans le CJD (axe ballon-but)",
    priority:{ u7:'prioritaire', u9:'prioritaire', u11:'prioritaire', u13:'prioritaire', u15:'secondaire', u17:'secondaire', u18:'secondaire', seniors:'secondaire' } },
  { num:9, phase:'sans', subPhase:'recuperer',     label:"Défendre son but, récupérer ou dégager le ballon",
    priority:{ u7:'secondaire', u9:'secondaire', u11:'prioritaire', u13:'secondaire', u15:'secondaire', u17:'secondaire', u18:'prioritaire', seniors:'prioritaire' } },
];
window.FFF_PRINCIPLES = FFF_PRINCIPLES;

// Exposer les constantes pour les modules externes (chargés après app.js)
window.SEASONS    = SEASONS;
window.CAT_LABELS = CAT_LABELS;
window.CATS       = CATS;
window.PILLARS    = PILLARS;
window.JDATA      = JDATA;
window.CLUB_DATA  = CLUB_DATA;
window.TEAM_SOURCE_CONFIG = TEAM_SOURCE_CONFIG;

// Applique les overrides URLs FFF de l'utilisateur (depuis le modal Config FFF).
// Nouveau format : overrides[key] = [{ label, url }, ...] (array de phases)
// Legacy    : overrides[key] = "url" (string unique)
try {
  const overrides = JSON.parse(localStorage.getItem('cfb6_fff_urls_override') || '{}') || {};
  Object.keys(overrides).forEach(key => {
    if (!TEAM_SOURCE_CONFIG[key]) return;
    const v = overrides[key];
    if (Array.isArray(v) && v.length) {
      // La 1ère phase sert d'URL "défaut" pour l'app (le reste sera dans standings.json via scraper)
      TEAM_SOURCE_CONFIG[key].fffUrl    = v[0].url || '';
      TEAM_SOURCE_CONFIG[key].fffPhases = v;
    } else if (typeof v === 'string' && v.trim()) {
      TEAM_SOURCE_CONFIG[key].fffUrl = v.trim();
    }
  });
} catch (_) { /* ignore */ }
window.POSTES     = POSTES;
