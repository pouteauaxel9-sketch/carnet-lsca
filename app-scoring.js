// app-scoring.js — Profils joueurs, notes, scores par pilier, niveaux, progression, résumés catégorie/club.
// v8.73.0 : morceau de l'ancien app.js (scripts classiques chargés dans l'ordre :
// app-core → app-scoring → app-feeds → app-render-dashboard → app-render-player → app-actions → app-boot).
// Les déclarations de haut niveau restent globales et partagées entre ces fichiers.

function defaultProfile() {
  return {
    nom:'',
    prenom:'',
    licence:'',
    naissance:'',
    annees_club:'',
    poste1:'',
    poste2:'',
    pied:'',
    taille:'',
    poids:'',
    team:'',                  // équipe principale (ex. U13 A)
    contact_parent:'',
    objectifs:['','',''],
    history:[],               // mesures taille/poids datées : [{ date, taille, poids }]
    photo:null
  };
}

function ensureData(cat, pid, season) {
  if (!state.data[cat][pid]) state.data[cat][pid] = {};
  if (!state.data[cat][pid][season]) {
    state.data[cat][pid][season] = { ratings:{}, critComments:{}, comments:{ main:'', self:'' } };
  }
  if (!state.data[cat][pid].profil) state.data[cat][pid].profil = defaultProfile();
}

function getProf(pid) {
  ensureData(state.cat, pid, state.season);
  return state.data[state.cat][pid].profil;
}

function pAvg(cat, pid, pillarKey, season = state.season) {
  const playerData = state.data[cat]?.[pid];
  if (!playerData) return 0;
  const seasonData = playerData[season];
  if (!seasonData) return 0;
  const pillar = PILLARS[cat].find(item => item.key === pillarKey);
  if (!pillar) return 0;

  let total = 0;
  let count = 0;
  pillar.criteria.forEach((_, index) => {
    const value = seasonData.ratings?.[pillarKey]?.[index] || 0;
    if (value > 0) {
      total += value;
      count += 1;
    }
  });
  return count ? total / count : 0;
}

function getPillarPercent(cat, pid, pillarKey, season = state.season) {
  const avg = pAvg(cat, pid, pillarKey, season);
  return avg ? Math.round((avg / 5) * 100) : 0;
}

function pScore(cat, pid, season = state.season) {
  const playerData = state.data[cat]?.[pid];
  if (!playerData || !playerData[season]) return 0;

  let total = 0;
  let weightSum = 0;
  PILLARS[cat].forEach(pillar => {
    const avg = pAvg(cat, pid, pillar.key, season);
    if (avg > 0) {
      total += (avg / 5) * 100 * WEIGHTS[pillar.key];
      weightSum += WEIGHTS[pillar.key];
    }
  });
  return weightSum ? Math.round(total / weightSum) : 0;
}

function getLevel(score) {
  if (score >= 80) return 'Tres avance';
  if (score >= 60) return 'Bon niveau';
  if (score >= 40) return 'En progression';
  if (score > 0) return 'En difficulte';
  return 'Non evalue';
}

function getProfile(pid, season = state.season) {
  const values = {
    technique: pAvg(state.cat, pid, 'technique', season),
    tactique: pAvg(state.cat, pid, 'tactique', season),
    physique: pAvg(state.cat, pid, 'physique', season),
    mental: pAvg(state.cat, pid, 'mental', season)
  };
  const entries = Object.entries(values).filter(([, value]) => value > 0);
  if (!entries.length) return 'Profil en construction';

  entries.sort((a, b) => b[1] - a[1]);
  const [topKey, topValue] = entries[0];
  const secondValue = entries[1]?.[1] || 0;
  if (topValue - secondValue < 0.2) return 'Profil equilibre';

  const labels = {
    technique: 'Profil technique',
    tactique: 'Profil tactique',
    physique: 'Profil physique',
    mental: 'Profil mental'
  };
  return labels[topKey];
}

function getGapToIdeal(pid, season = state.season) {
  const prof = getProf(pid);
  const ideal = IDEAL_PROFILE[prof.poste1];
  if (!ideal) return null;

  const gaps = {};
  Object.keys(ideal).forEach(key => {
    const val = pAvg(state.cat, pid, key, season);
    gaps[key] = Math.max(0, +(ideal[key] - val).toFixed(1));
  });
  return gaps;
}

function getProgress(pid) {
  const playerData = state.data[state.cat]?.[pid];
  if (!playerData) return null;

  const withScore = SEASONS
    .map(season => ({ season, score:pScore(state.cat, pid, season) }))
    .filter(item => item.score > 0);

  if (withScore.length < 2) return null;

  const last = withScore[0];
  const prev = withScore[1];
  const diff = last.score - prev.score;

  return {
    diff,
    text: diff > 0 ? '+' + diff + '%' : diff < 0 ? diff + '%' : '0%',
    label: diff > 0 ? 'Progression positive' : diff < 0 ? 'Leger recul' : 'Stable'
  };
}

function getCompletion(pid, season = state.season) {
  const playerData = state.data[state.cat]?.[pid]?.[season];
  if (!playerData) return { rated:0, total:0, percent:0 };
  let rated = 0;
  let total = 0;
  PILLARS[state.cat].forEach(pillar => {
    total += pillar.criteria.length;
    pillar.criteria.forEach((_, index) => {
      if ((playerData.ratings?.[pillar.key]?.[index] || 0) > 0) rated += 1;
    });
  });
  return { rated, total, percent: total ? Math.round((rated / total) * 100) : 0 };
}

function strongestPillar(pid, season = state.season) {
  const scores = pillars()
    .map(pillar => ({
      key:pillar.key,
      label:pillar.label,
      score:getPillarPercent(state.cat, pid, pillar.key, season)
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
  return scores[0] || null;
}

function weakestPillar(pid, season = state.season) {
  const scores = pillars()
    .map(pillar => ({
      key:pillar.key,
      label:pillar.label,
      score:getPillarPercent(state.cat, pid, pillar.key, season)
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => a.score - b.score);
  return scores[0] || null;
}

function getMainWeakness(pid, season = state.season) {
  return weakestPillar(pid, season);
}

function getInsights(pid, season = state.season) {
  const technique = pAvg(state.cat, pid, 'technique', season);
  const tactique = pAvg(state.cat, pid, 'tactique', season);
  const physique = pAvg(state.cat, pid, 'physique', season);
  const mental = pAvg(state.cat, pid, 'mental', season);
  const perso = pAvg(state.cat, pid, 'perso', season);
  const completion = getCompletion(pid, season);
  const insights = [];

  if (technique > 0 && technique < 2) insights.push({ tone:'alert', text:'Base technique fragile a consolider.' });
  if (tactique > 0 && tactique < 2) insights.push({ tone:'alert', text:'Compréhension du jeu a travailler.' });
  if (physique > 0 && physique < 2) insights.push({ tone:'warn', text:'Volume physique en retrait par rapport au reste du profil.' });
  if (mental >= 3.5) insights.push({ tone:'good', text:'Mental fort et reponse interessante a l effort.' });
  if (perso >= 3.5) insights.push({ tone:'good', text:'Comportement et implication tres positifs.' });
  if (technique >= 3 && tactique >= 3) insights.push({ tone:'good', text:'Joueur intelligent balle au pied.' });
  if (completion.percent > 0 && completion.percent < 35) insights.push({ tone:'neutral', text:'Dossier encore partiel, a confirmer sur d autres observations.' });

  if (!insights.length) insights.push({ tone:'neutral', text:'Pas d alerte forte pour le moment, continuer a observer sur la duree.' });
  return insights.slice(0, 4);
}

function getSeasonSeries(pid) {
  const playerData = state.data[state.cat]?.[pid];
  if (!playerData) return [];
  return SEASONS
    .map(season => ({ season, score:pScore(state.cat, pid, season) }))
    .filter(item => item.score > 0)
    .reverse();
}

function getPlayerTone(pid) {
  const strongest = strongestPillar(pid);
  return strongest ? PCOLS[strongest.key] : PCOLS.technique;
}

function getCategorySummary(cat) {
  const count = JDATA[cat].players.length;
  const teams = CLUB_DATA.categories[cat]?.teams || [];
  const evaluated = JDATA[cat].players.filter(player => pScore(cat, player.name) > 0).length;
  // Score moyen de la catégorie (sur les évalués)
  const scores = JDATA[cat].players.map(p => pScore(cat, p.name)).filter(s => s > 0);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  // Complétion (% de joueurs évalués)
  const completion = count ? Math.round((evaluated / count) * 100) : 0;
  return { count, teamsCount:teams.length, evaluated, avgScore, completion };
}
