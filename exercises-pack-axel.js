/**
 * exercises-pack-axel.js — « Mes fiches » (v8.64.0)
 *
 * 32 exercices extraits des fiches séance d'Axel (captures de la Fiche
 * pré-séance, saison 2026-2027, U11 + U13). Contenu repris de ses fiches
 * (objectif, but, consignes, variables, comportements attendus, critères).
 *
 * - photoUrl : schéma découpé dans la fiche (assets/exos/), converti en
 *   image intégrée au moment de l'import (pas chargé au démarrage de l'app).
 * - sessions : séances passées où l'exo a été fait → rattachées à l'import
 *   (preparation.exercises), ce qui renseigne leurs principes.
 *
 * Importé via la Bibliothèque (bouton « 📒 Mes fiches ») par
 * ExercisesLibrary.importPack('axel'). Identifiants stables axel_xx.
 *
 * Expose : window.EXERCISES_PACK_AXEL = { key, version, label, exercises, sessions }
 */
(function () {
  'use strict';

  const T = ['mes-fiches'];
  const img = n => 'assets/exos/axel_' + n + '.jpg';

  const exercises = [
    {
      id: 'axel_01', title: 'Carré de passes (passe et suit / appui-remise)', cat: ['u11', 'u13'],
      theme: 'Échauffement', principes: [4], duree: 10, photoUrl: img('01'),
      consigne: "4 plots en carré, un joueur par plot. Variante 1 : passe et suit autour du carré. Variante 2 : passe au joueur suivant qui remise en appui, puis passe en profondeur vers le plot suivant (appui-remise-joueur lancé).",
      variantes: "Changer de sens · 2 touches puis 1 touche · Imposer pied droit / pied gauche",
      materiel: '4 plots, 1 ballon par carré',
      tags: T.concat(['echauffement', 'passes']),
    },
    {
      id: 'axel_02', title: 'Circuit : trouver le 2ᵉ milieu une fois l\'espace libéré', cat: ['u11'],
      theme: 'Exercice · 1-2-4-1', principes: [2, 5], duree: 12, photoUrl: img('02'),
      consigne: "Demi-terrain, 3×4 min, 5 ballons par poste. Objectif : trouver le second milieu une fois l'espace libéré. Un but = 1 pt.\nJoueur 1 : contrôle d'un pied, passe de l'autre. Joueur 2 : prise de balle vers l'avant d'un pied, passe de l'autre. Joueur 3 : appel tranchant, joue en deux touches. Joueur 4 : remise en une épaule vers l'avant, le ballon ne doit pas se lever. Joueur 5 : déclenche son appel sur le temps de passe de la remise.\nCritère de réussite : le circuit est réalisé avec les comportements attendus.",
      variantes: "Adapter les exigences (nombre de touches, vitesse)",
      materiel: '2 mini-buts, plots, 5 ballons par poste',
      tags: T.concat(['circuit']),
    },
    {
      id: 'axel_03', title: 'Conservation : triangle avec appui haut', cat: ['u11'],
      theme: 'Jeu réduit', principes: [2, 4], duree: 12, photoUrl: img('03'),
      consigne: "Surface de réparation, 4×3 min. L'équipe en conservation doit réaliser un maximum de passes sans perdre le ballon ; l'équipe à la chasse doit le récupérer et marquer. 5 passes = 1 pt, récup et but = 1 pt. Rotation des opposants toutes les 3 minutes.\nComportements : le ballon circule de droite à gauche en minimisant le nombre de touches, trouver des relations en triangle avec un appui haut, utiliser tout l'espace.\nCritère : une séquence de 5 passes sur 3 minutes.",
      variantes: "Augmenter le nombre d'opposants · Ajouter des appuis",
      materiel: '1 but, chasubles, ballons',
      tags: T.concat(['conservation']),
    },
    {
      id: 'axel_04', title: 'Match surface à surface : trouver un joueur dos au jeu', cat: ['u11', 'u13'],
      theme: 'Jeu · 1-2-4-1', principes: [2, 5], duree: 12, photoUrl: img('04'),
      consigne: "Surface à surface, 3×4 min, affrontement de toutes les équipes sur des matchs de 4 minutes. Jeu classique : toutes les sorties repartent du gardien. Interdiction de se retourner avec le ballon quand on est dos au jeu. Un but = 1 pt.\nComportements : limiter le nombre de touches de balle, occuper l'espace (largeur et profondeur), ne pas se retourner avec le ballon.",
      variantes: "3 touches par joueur · Jeu libre (4×7 terrain entier) : +1 si le joueur trouvé dos au jeu ne perd pas le ballon",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['match']),
    },
    {
      id: 'axel_05', title: 'Jeu de zones : joueurs figés, trouver entre les lignes', cat: ['u11'],
      theme: 'Jeu réduit · 1-2-4-1', principes: [2], duree: 12, photoUrl: img('05'),
      consigne: "Surface, 4×3 min. Objectif : trouver un joueur entre les lignes. Stop-ball = 1 pt. Dans un premier temps les joueurs sont figés dans leurs zones ; on ne peut avancer que par la passe.\nComportements : les joueurs sans ballon sont en mouvement et se placent entre deux adversaires ; touché dos au jeu, on rejoue de face.\nCritère : le joueur touché dos au jeu rejoue de face.",
      variantes: "Autoriser le passage par la conduite / passage libre entre les zones",
      materiel: 'Plots pour les zones, chasubles, ballons',
      tags: T.concat(['zones']),
    },
    {
      id: 'axel_06', title: 'Circuit : faire circuler d\'un côté à l\'autre', cat: ['u11'],
      theme: 'Exercice', principes: [1, 3], duree: 12, photoUrl: img('06'),
      consigne: "Demi-terrain, 3×4 min, on suit son ballon. Objectif : faire circuler le ballon d'un côté à l'autre jusqu'au but. Jouer en 2-3 touches de balle maximum. Un but = 1 pt.\nComportements : prise de balle d'un pied, passe de l'autre ; masquer ses intentions ; remise dos au jeu en une touche ; prendre son temps sur la qualité de la touche.\nCritère : le circuit est réalisé sans aucune erreur.",
      variantes: "Second circuit en partant de l'autre côté",
      materiel: '2 mini-buts, plots, ballons',
      tags: T.concat(['circuit']),
    },
    {
      id: 'axel_07', title: 'Jeu à 4 carrés : sortir de la densité à la récupération', cat: ['u11'],
      theme: 'Jeu · 1-2-4-1', principes: [1], duree: 20, photoUrl: img('07'),
      consigne: "Terrain divisé en 4 carrés, 5×4 min. Objectif : sortir rapidement de la densité à la récupération du ballon. Un but = 1 pt ; récup puis passe dans un autre carré = 1 pt.\nComportements : sortir vite de la zone dense après la récup, bien occuper l'espace.",
      variantes: "Récup et jeu dans le carré inférieur = +1 pt · Version jeu réduit 3×4 avec mini-buts, même idée",
      materiel: 'Plots (4 carrés), 2 buts ou 4 mini-buts, chasubles',
      tags: T.concat(['transition']),
    },
    {
      id: 'axel_08', title: 'Situation : sortie de balle en supériorité (zone basse)', cat: ['u11', 'u13'],
      theme: 'Situation · 1-2-4-1', principes: [1, 5], duree: 18, photoUrl: img('08'),
      consigne: "Demi-terrain, 15-20 min. Objectif : sortir le ballon en supériorité en zone basse. Tous les ballons repartent du gardien vers le défenseur non attaqué. Un but = 1 pt ; récup et but = 1 pt pour les défenseurs.\nComportements : le joueur non attaqué fixe par la conduite ; les deux milieux s'étagent selon les demandes ; le milieu excentré est haut ou bas.\nCritère : réussir à trouver une planche puis jouer vers l'avant.",
      variantes: "Varier les départs · Excentré de côté",
      materiel: '1 but + 3 mini-buts, chasubles, ballons',
      tags: T.concat(['sortie-de-balle']),
    },
    {
      id: 'axel_09', title: 'Jeu : retrouver la planche (appui dos au jeu)', cat: ['u11'],
      theme: 'Jeu · 1-2-4-1', principes: [2, 4], duree: 20, photoUrl: img('09'),
      consigne: "5×4 min. Objectif : retrouver la planche au départ de l'action. Un but = 1 pt ; joueur touché dos au jeu + remise = +1 pt. Joueurs inattaquables sur les côtés, mais seulement deux touches de balle.\nComportements : chercher en priorité un joueur en appui dos au jeu pour trouver une remise puis un joueur lancé.\nCritère : réussir à trouver une planche puis jouer vers l'avant.",
      variantes: "Joueur attaquable au moment du contrôle",
      materiel: '2 buts, plots pour les couloirs, chasubles',
      tags: T.concat(['appui-remise']),
    },
    {
      id: 'axel_10', title: 'Prise de balle orientée (carré 12×12)', cat: ['u11', 'u13'],
      theme: 'Exercice', principes: [5], duree: 15, photoUrl: img('10'),
      consigne: "Carré de 12×12 m, plots au centre, 15 min. Passe et suit. 5 passes sans erreur = 1 pt.\nComportements : être écarté de son cône, sur le contrôle aller vers l'avant, contrôler d'un pied et passer de l'autre.\nCritère : réussir la prise de balle et la passe.",
      variantes: "Appui - remise - joueur lancé",
      materiel: '4 coupelles + 4 plots, 1-2 ballons par carré',
      tags: T.concat(['technique', 'echauffement']),
    },
    {
      id: 'axel_11', title: 'Jeu : carré central, joueurs en mouvement à l\'intérieur', cat: ['u11', 'u13'],
      theme: 'Jeu · 1-2-4-1', principes: [2], duree: 15, photoUrl: img('11'),
      consigne: "15 min. Objectif : trouver des joueurs en mouvement à l'intérieur. Obligation que le ballon passe à l'intérieur du carré pour faire une passe ; possible de faire appui. 5 passes = 1 pt, récup = 1 pt.\nComportements : joueurs à l'intérieur perpétuellement en mouvement, toujours entre deux adversaires ; s'orienter sur le contrôle, aller voir ailleurs ; 2-3 touches de balle.\nCritère : 5 passes de suite sans erreur.",
      variantes: "Interdiction de faire appui-appui",
      materiel: 'Plots pour le carré central, chasubles',
      tags: T.concat(['conservation']),
    },
    {
      id: 'axel_12', title: 'Motricité : conduite et semelle entre plots', cat: ['u11', 'u13'],
      theme: 'Exercice · technique', principes: [], duree: 16, photoUrl: img('12'),
      consigne: "Couloir de 10 m, 4×4 min. Les deux ballons partent en même temps. Plusieurs gestes sont demandés : conduite de balle jusqu'au second plot, recul à la semelle jusqu'au premier plot, puis avancée et passe au joueur suivant. Départ ballon à droite semelle pied droit, passe entre les 2 premiers cônes avec la semelle pied gauche, et ainsi de suite. Une fois le passage fait, le joueur se place derrière les autres.\nComportements : ne pas se précipiter, aller moins vite mais bien réaliser les gestes, utiliser les bonnes surfaces de contact.\nCritère : au bout du 3ᵉ passage, les enchaînements sont réussis.",
      variantes: "Utiliser toutes les surfaces (intérieur, extérieur, semelle) · Faire le circuit en marchant pour comprendre la démarche",
      materiel: 'Plots, 2 ballons par colonne',
      tags: T.concat(['technique', 'conduite', 'echauffement']),
    },
    {
      id: 'axel_13', title: 'Situation : dos au jeu puis joueur lancé', cat: ['u11'],
      theme: 'Situation · 1-2-4-1', principes: [2, 4], duree: 16, photoUrl: img('13'),
      consigne: "Demi-terrain, 4×4 min. Objectif : trouver un joueur dos au jeu puis un joueur lancé. Tous les ballons partent des gardiens ; interdiction de se retourner avec le ballon. Récup et but = 1 pt ; joueur lancé côté = 1 pt.\nComportements : jouer de face, ne pas se retourner. Le 9 bloque la passe sur l'un des deux centraux ; à la passe sur le central seul, un des deux milieux vient décrocher, le second prend sa place pour proposer une solution. Si impossible d'aller vers l'avant, on rejoue vers l'arrière.\nCritère : réussir à trouver un triangle au milieu.",
      variantes: "",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['appui-remise']),
    },
    {
      id: 'axel_14', title: 'Jeu 5c5 : dos au jeu, but après remise +3', cat: ['u11'],
      theme: 'Jeu · 1-1-2-1', principes: [2, 4], duree: 20, photoUrl: img('14'),
      consigne: "5 contre 5, 4×5 min, tous les ballons repartent des gardiens. Objectif : trouver un joueur dos au jeu. Un but = 1 pt ; but à la suite d'une remise = +3.\nComportements : un joueur vient décrocher pour être touchable dos au jeu, afin de remiser soit de face, soit en s'orientant, soit en trouvant un triangle.\nCritère : trouver un joueur dos au jeu puis une remise.",
      variantes: "2 ou 3 touches max",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['appui-remise']),
    },
    {
      id: 'axel_15', title: 'Circuit : joueur lancé vers le but', cat: ['u11'],
      theme: 'Exercice · 1-2-4-1', principes: [4, 5], duree: 16, photoUrl: img('15'),
      consigne: "Demi-terrain, 4×4 min, passe et suit. Objectif : trouver un joueur lancé vers le but. Un but = 1 pt.\nComportements : l'attaquant se démarque d'abord et passe devant son défenseur ; la remise se fait en une touche ; le milieu réduit la distance avec l'attaquant et joue en une touche entre les deux défenseurs ; l'attaquant arrondit son appel pour ne pas être hors-jeu.\nCritère : 4 bons passages sur 5 avec les critères respectés.",
      variantes: "Deux circuits (un par côté)",
      materiel: '1 but + gardien, plots, ballons',
      tags: T.concat(['circuit', 'finition']),
    },
    {
      id: 'axel_16', title: 'Jeu : joueur lancé au-delà de la ligne', cat: ['u11'],
      theme: 'Jeu · 1-2-4-1', principes: [5], duree: 16, photoUrl: img('16'),
      consigne: "Largeur de la surface, 4×4 min. Objectif : trouver un joueur lancé vers le but au-delà de la ligne de coupelles. Interdiction pour les défenseurs de venir défendre au-delà. Un but = 1 pt.\nComportements : se projeter rapidement après une remise pour offrir plusieurs solutions au porteur.\nCritère : après une remise, au moins un joueur se projette.",
      variantes: "Bonus si le but vient d'une remise puis d'un joueur lancé, ou d'une déviation en une touche",
      materiel: '2 buts, coupelles (lignes), chasubles',
      tags: T.concat(['profondeur']),
    },
    {
      id: 'axel_17', title: 'Jeu : couloirs inattaquables, remise puis lancé', cat: ['u11'],
      theme: 'Jeu · 1-2-4-1', principes: [4, 5], duree: 16, photoUrl: img('17'),
      consigne: "4×4 min, jeu libre avec couloirs inattaquables. On ne peut aller dans les couloirs qu'à la suite d'une remise puis d'un joueur lancé. Un but = 1 pt.\nComportements : se projeter rapidement après une remise pour offrir plusieurs solutions au porteur.\nCritère : après une remise, au moins un joueur se projette.",
      variantes: "",
      materiel: '2 buts, plots pour les couloirs, chasubles',
      tags: T.concat(['appui-remise', 'profondeur']),
    },
    {
      id: 'axel_18', title: 'Jonglerie : objectif 50', cat: ['u11', 'u13'],
      theme: 'Exercice · technique', principes: [], duree: 16,
      consigne: "Un ballon par joueur, 4×4 min. Réaliser le plus de jongles possible sans que le ballon tombe ; reprendre le comptage à zéro en cas de chute.\nComportements : s'aider des bras pour s'équilibrer, pied d'appui fléchi, frapper le ballon avec différentes parties du pied, reposer le pied entre chaque jongle.\nCritère : atteindre 50 jongles.",
      variantes: "Pied fort, pied faible, deux pieds en alternance",
      materiel: '1 ballon par joueur',
      tags: T.concat(['technique', 'jonglerie']),
    },
    {
      id: 'axel_19', title: 'Jeu 3 zones : trouver un joueur dans la zone supérieure', cat: ['u11'],
      theme: 'Jeu', principes: [2], duree: 16, photoUrl: img('19'),
      consigne: "Terrain 35×30 en 3 zones, 4×4 min. Obligation de trouver une passe pour avancer, pas possible d'avancer par la conduite. À la récupération, obligation de retourner vers les arrières. Un but = 1 pt.\nComportements : trouver un joueur dos au jeu ; 3 options : se retourner, jouer de face ou former un triangle. Se déplacer constamment dans un intervalle.\nCritère : le joueur trouvé dos au jeu garde la maîtrise du ballon.",
      variantes: "Maximum 3 joueurs par zone en possession du ballon",
      materiel: '2 buts, plots (3 zones), chasubles',
      tags: T.concat(['zones']),
    },
    {
      id: 'axel_20', title: 'Circuit : déformation côté (2 starters)', cat: ['u13'],
      theme: 'Exercice · 1-2-4-1', principes: [1, 3], duree: 16, photoUrl: img('20'),
      consigne: "¾ de terrain, 4×4 min, les joueurs restent à leur poste. Objectif : déformation côté pour trouver un joueur lancé. Un but = 1 pt. Jeu en deux touches max, contrôle d'un pied, passe de l'autre.\nStarter 1 : remise du central au gardien. Starter 2 (circuit 2) : remise au gardien et déplacement de l'excentré.\nCritère : les mouvements sont réalisés en accord avec le starter.",
      variantes: "Circuit 2 · Adapter les exigences",
      materiel: '1 but + gardien, mannequin/plots, ballons',
      tags: T.concat(['circuit', 'sortie-de-balle']),
    },
    {
      id: 'axel_21', title: 'Jeu de zones : déformation côté, joueur lancé', cat: ['u13'],
      theme: 'Situation / Jeu · 1-2-4-1', principes: [1, 3], duree: 16, photoUrl: img('21'),
      consigne: "¾ de terrain (ou surface à sortie), 4×4 min, 10 ballons par équipe. Objectif : déformation côté pour trouver un joueur lancé. L'équipe qui apprend doit trouver une passe dans chacune des zones avant de pouvoir marquer. Un but = 1 pt ; l'opposant qui récupère haut et marque = +3.\nComportements : ne pas se précipiter avec le ballon, prendre le temps, marquer le temps de possession, revoir les circuits vus au préalable avec les bons starters.\nCritère : revoir 4 fois les circuits sur 10 ballons.",
      variantes: "Obligation de réaliser 4 passes dans une zone côté avant de pouvoir en sortir · Opposants figés dans les zones",
      materiel: '1 but + 3 mini-buts, plots (zones), chasubles',
      tags: T.concat(['sortie-de-balle', 'zones']),
    },
    {
      id: 'axel_22', title: '3c3 aux angles : réaction à la perte', cat: ['u13'],
      theme: 'Jeu réduit', principes: [7, 9], duree: 9, photoUrl: img('22'),
      consigne: "3 contre 3, 3×3 min, carrés dans les angles. L'équipe en possession doit trouver un joueur dans chacun des carrés des angles pour marquer 1 pt. Pour marquer 1 pt, les opposants doivent récupérer et marquer dans le but en moins de 3 passes.\nComportements : à la perte, cadrer vite le porteur ; les autres resserrent pour protéger le but.\nCritère : récupération du ballon dans les 5 secondes après la perte.",
      variantes: "Inversion de l'équipe en possession",
      materiel: '1 but, plots (carrés), chasubles',
      tags: T.concat(['transition', 'reaction-perte']),
    },
    {
      id: 'axel_23', title: 'Béret « chasseurs » : garder le ballon sous pression', cat: ['u13'],
      theme: 'Échauffement', principes: [1], duree: 12, photoUrl: img('23'),
      consigne: "Demi-terrain, 3×4 min, 3 camps. Système du béret : on appelle un numéro qui doit aller chasser dans un autre camp. La dernière équipe avec le ballon marque 1 pt.\nComportements : être systématiquement en mouvement, jouer en une ou deux touches max, laisser le ballon au sol. L'opposant sort fort sans se jeter.\nCritère : réussir plus de 5 passes.",
      variantes: "Inverser les camps à chasser · Augmenter le nombre de chasseurs · Petit pont +1 pt · 5 passes = 1 pt",
      materiel: 'Plots (3 camps), chasubles, ballons',
      tags: T.concat(['echauffement', 'conservation']),
    },
    {
      id: 'axel_24', title: 'Jeu de zones : chercher le 3ᵉ homme', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [2, 4], duree: 20, photoUrl: img('24'),
      consigne: "5×4 min. Impossible de franchir les zones par la conduite ; obligation de trouver un joueur par la passe dans les deux premières zones. Un but = 1 pt ; une combinaison au 3ᵉ homme = 1 pt.\nComportements : les milieux sont étagés ; si le 9 décroche, un des milieux prend la profondeur ; permutation ailier-milieu, toucher l'ailier intérieur qui remise sur le milieu.\nCritère : trouver 4 fois un joueur lancé à la suite d'une remise par séquence.",
      variantes: "Appui haut et remise dans la même zone = +2 pts, puis joueur lancé = +3 pts dans la moitié adverse · Version jeu libre (3×4) : remise puis joueur lancé = 2 pts automatiques ; remise milieu centre pour le milieu centre ou l'attaquant + joueur lancé = 3 pts",
      materiel: '2 buts, plots (zones), chasubles',
      tags: T.concat(['zones', 'troisieme-homme']),
    },
    {
      id: 'axel_25', title: 'Jonglerie en mouvement jusqu\'à la surface + tir', cat: ['u13'],
      theme: 'Exercice · technique', principes: [], duree: 15,
      consigne: "Demi-terrain, 15 min. Jongler en mouvement jusqu'à la surface puis tirer sans que le ballon ne retouche le sol ; sinon, retour au départ. Jonglerie jusqu'à la surface = 1 pt, but derrière = 3 pts. Le suivant part quand le précédent est à la moitié du parcours.\nComportements : reposer son pied entre chaque jongle, s'aider de ses bras pour s'équilibrer.\nCritère : jongler jusqu'à la surface sans faire tomber le ballon.",
      variantes: "Compétition entre les équipes · Si le ballon touche le sol, reprendre au même endroit",
      materiel: '1 but + gardien, 1 ballon par joueur',
      tags: T.concat(['technique', 'jonglerie', 'finition']),
    },
    {
      id: 'axel_26', title: 'Jeu « Gèle / Rouge / Boum » : réaction à la perte', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [7], duree: 20,
      consigne: "5×4 min, jeu classique. L'éducateur peut annoncer 3 mots : « Gèle » (stop 5 secondes : les joueurs sans ballon doivent vite se replacer), « Rouge » (pressing immédiat sur une passe vers l'arrière), « Boum » (attaque rapide à la récupération). Un but = 1 pt ; récup dans les 5 secondes après la perte = 1 pt ; but derrière = 3 pts.\nComportements : le plus proche presse, les autres ferment les passes vers l'avant ; ne pas courir tous sur le ballon ; se replacer si la récupération immédiate n'est pas possible ; communiquer (« J'y vais ! », « Ferme ! », « Repli ! »).\nCritère : récupération 5 secondes après la perte.",
      variantes: "Jeu libre avec bonification de la récupération à la perte",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['transition', 'reaction-perte']),
    },
    {
      id: 'axel_27', title: '5c3 : trouver les intervalles', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [2], duree: 18, photoUrl: img('27'),
      consigne: "Rond central + carré au centre, 15-20 min. Les rouges doivent faire un maximum de passes sans que les bleus récupèrent ; à la récupération, les bleus passent en 5 contre 3. 5 passes = 1 pt.\nComportements : être mobile, toujours se placer entre deux joueurs, jouer le plus vite possible en une ou deux touches, réagir vite à la perte.\nCritère : faire cinq passes de suite.",
      variantes: "Inverser les joueurs bleus et rouges",
      materiel: 'Coupelles (rond + carré), chasubles, ballons',
      tags: T.concat(['conservation']),
    },
    {
      id: 'axel_28', title: 'Ligne de déséquilibre : remise puis joueur lancé', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [4, 5], duree: 20, photoUrl: img('28'),
      consigne: "5×4 min, deux lignes de déséquilibre matérialisées. Interdiction de défendre après la ligne de déséquilibre tant que le ballon n'est pas passé. Un but = 1 pt ; 5 passes = 1 pt ; but à la suite d'une remise et d'un joueur lancé = 3 pts.\nComportements : un des deux attaquants vient décrocher après un premier jeu en triangle ; l'autre attaquant fait un appel en profondeur dans le dos du défenseur qui suit l'attaquant.\nCritère : réussir à trouver la remise du 9 et l'autre attaquant dans la profondeur.",
      variantes: "",
      materiel: '2 buts, coupelles (lignes), chasubles',
      tags: T.concat(['appui-remise', 'profondeur']),
    },
    {
      id: 'axel_29', title: 'Match à thème : on mène de 2 buts, 5 min à jouer', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [], duree: 12,
      consigne: "Terrain entier, 3×4 min. Jeu libre à thème : une équipe mène de 2 buts et il ne reste que 5 minutes à jouer. L'une gère le score (conservation, temps de jeu), l'autre doit prendre des risques pour revenir.",
      variantes: "Inverser les rôles à chaque séquence · Mener d'1 but seulement",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['match', 'gestion-du-score']),
    },
    {
      id: 'axel_30', title: 'Portes à piquets : progresser par le joueur côté', cat: ['u13'],
      theme: 'Situation / Jeu · 1-2-4-1', principes: [1, 3], duree: 20, photoUrl: img('30'),
      consigne: "¾ de terrain, 4×4 min (20 min par équipe). Tous les ballons partent du gardien. Réversibilité maximale : l'équipe en possession doit trouver un joueur lancé dans l'une des trois portes matérialisées par des piquets. Un but = 1 pt ; passe dans une porte = 1 pt ; récup et but = 1 pt.\nComportements : si le défenseur ne rejoue pas avec le gardien, l'excentré côté ballon décroche à hauteur de la surface et l'attaquant occupe l'espace libéré côté. Si l'excentré côté ballon est touché, course de l'autre excentré dans l'espace laissé libre par l'attaquant. Si l'excentré rejoue vers l'arrière, un des milieux prend l'espace laissé vacant sur le côté.",
      variantes: "Récup avant les portes de coupelles et but = +3 · Version jeu libre terrain entier : +1 si une passe est faite dans les portes",
      materiel: '2 buts, piquets (portes), coupelles, chasubles',
      tags: T.concat(['progression', 'portes']),
    },
    {
      id: 'axel_31', title: '3 zones : orienter et récupérer côté', cat: ['u13'],
      theme: 'Jeu', principes: [6], duree: 30, photoUrl: img('31'),
      consigne: "Terrain 35×30 en 3 zones, 6×5 min, inversion des rôles. Zone de départ en 3c1 : un défenseur peut presser sur le temps de la première passe ; dans ce cas on passe en 3c2 en Z1, 4c3 en Z2 et 3c1. Jeu au sol obligatoire. Équipe à la chasse : récup et but = +1. Équipe en possession : Z1 → Z3 = +1 pt, passe dans la porte = +1 pt.\nComportements : l'attaquant bloque une ligne de passe pour orienter le pressing ; le joueur qui sort de la zone 2 oriente lui aussi côté et ne cherche pas à récupérer en priorité ; en zone 2, les joueurs à la chasse ferment la passe à l'intérieur ; laisser un joueur côté libre pour sortir sur le temps de passe et récupérer.\nCritère : ballon récupéré dans la zone cible côté.",
      variantes: "Un joueur de la zone 3 peut venir proposer en zone 2, uniquement pour l'équipe en possession",
      materiel: '2 buts, plots (zones), portes, chasubles',
      tags: T.concat(['pressing', 'zones']),
    },
    {
      id: 'axel_32', title: 'Portes et zone haute : orienter et récupérer côté', cat: ['u13'],
      theme: 'Jeu · 1-2-4-1', principes: [6], duree: 28, photoUrl: img('32'),
      consigne: "Terrain entier, 4×7 min. Un but = 1 pt ; ballon récupéré en zone haute puis but = +2 pts ; portes franchies par la conduite = +1 pt.\nComportements : idem jeu précédent. Si l'équipe adverse franchit la ligne de pression, le joueur le plus proche vient cadrer le porteur et permet aux autres de se replacer dans les 5 secondes.\nCritère : ballon récupéré dans les zones cibles, ou le bloc se replace en 5 secondes si la ligne de pression est passée.",
      variantes: "Si l'adversaire franchit la première zone de pression, les joueurs ont 5 secondes pour se replacer devant le ballon, sinon +1 pour les adversaires",
      materiel: '2 buts, coupelles (portes), chasubles',
      tags: T.concat(['pressing', 'replacement']),
    },
  ];

  // Séances passées où l'exo a été fait (d'après les fiches) → rattachées à l'import.
  const sessions = {
    'u11|2026-09-01': ['axel_01'],
    'u13|2026-09-01': ['axel_01'],
    'u11|2026-09-02': ['axel_02', 'axel_03', 'axel_04'],
    'u11|2026-09-08': ['axel_02', 'axel_05', 'axel_04'],
    'u11|2026-09-15': ['axel_06', 'axel_07'],
    'u11|2026-09-22': ['axel_08', 'axel_09'],
    'u11|2026-09-29': ['axel_10', 'axel_11', 'axel_08'],
    'u11|2026-10-06': ['axel_12', 'axel_13', 'axel_14'],
    'u11|2026-11-03': ['axel_15', 'axel_16', 'axel_17'],
    'u11|2026-11-10': ['axel_15', 'axel_16', 'axel_17'],
    'u11|2026-11-17': ['axel_18', 'axel_19', 'axel_04'],
    'u13|2026-08-26': ['axel_20', 'axel_21'],
    'u13|2026-09-02': ['axel_22', 'axel_04'],
    'u13|2026-09-11': ['axel_23', 'axel_24'],
    'u13|2026-09-18': ['axel_25', 'axel_26'],
    'u13|2026-09-25': ['axel_27', 'axel_28', 'axel_29'],
    'u13|2026-10-15': ['axel_12', 'axel_30'],
    'u13|2026-11-03': ['axel_18', 'axel_31', 'axel_32'],
    'u13|2026-11-06': ['axel_18', 'axel_31', 'axel_32'],
    'u13|2026-11-13': ['axel_10', 'axel_11', 'axel_08'],
    'u13|2026-11-17': ['axel_18'],
  };

  window.EXERCISES_PACK_AXEL = { key: 'axel', version: 1, label: 'Mes fiches', exercises, sessions };
})();
