/**
 * exercises-pack.js — Pack d'exercices U11/U13 (v8.59.0)
 *
 * 26 exercices rédigés pour l'app (formats classiques de formation : rondos,
 * duels, jeux réduits, jeux à thème), chacun relié aux principes FFF 1-9
 * (app-config.js → FFF_PRINCIPLES). Priorité aux principes prioritaires
 * U11 (#1, #5, #8, #9) et U13 (#5, #8).
 *
 * Importés via la Bibliothèque (bouton « 📦 Pack U11/U13 ») par
 * ExercisesLibrary.importPack() : identifiants stables (pack1_xx) → un
 * 2e import n'ajoute que les exos manquants. Une fois importés, ce sont des
 * exos normaux (modifiables, supprimables, synchronisés).
 *
 * Expose : window.EXERCISES_PACK = { version, label, exercises:[…] }
 */
(function () {
  'use strict';

  const T = ['pack'];

  const exercises = [
    /* ── Avec ballon : construire (#1 #2 #3) ─────────────── */
    {
      id: 'pack1_01', title: 'Rondo 4c1 — angles de soutien', cat: ['u11', 'u13'],
      theme: 'Échauffement · conservation', principes: [1], duree: 12,
      consigne: "Carré de 10x10 m. 4 joueurs sur les côtés, 1 défenseur au centre. Les joueurs se déplacent sur leur côté pour toujours offrir 2 solutions de passe au porteur (un à gauche, un à droite). Le défenseur qui touche le ballon prend la place du joueur fautif.",
      variantes: "2 touches puis 1 touche · 5c2 en 12x12 m · Compter les passes : 10 d'affilée = 1 point",
      materiel: '4 plots, 1 ballon par atelier, chasubles',
      tags: T.concat(['conservation', 'echauffement']),
    },
    {
      id: 'pack1_02', title: 'Conservation 4c4 + 2 jokers sur les côtés', cat: ['u11', 'u13'],
      theme: 'Situation · largeur', principes: [1, 4], duree: 15,
      consigne: "Zone 25x20 m. 4c4 au centre, 2 jokers placés chacun sur une ligne de côté jouent avec l'équipe en possession. Objectif : 6 passes = 1 point. Insister sur l'écartement : un joueur doit toujours être proche de chaque ligne de côté.",
      variantes: "Jokers en 1 touche · Point bonus si on utilise les 2 jokers dans la même séquence · 5c5 + 2",
      materiel: '4 plots, chasubles 3 couleurs, ballons',
      tags: T.concat(['conservation', 'largeur']),
    },
    {
      id: 'pack1_03', title: 'Jeu 5c5 à 4 portes latérales', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · écarter le jeu', principes: [1, 3], duree: 20,
      consigne: "Terrain 30x25 m. Chaque équipe attaque 2 portes de 2 m placées dans les coins adverses (une à gauche, une à droite). On marque en conduisant le ballon à travers une porte. Faire comprendre qu'occuper la largeur ouvre des espaces pour progresser.",
      variantes: "But valable seulement après au moins 1 changement de côté · Portes plus étroites · Ajouter des gardiens de porte",
      materiel: '8 plots (4 portes), chasubles, ballons',
      tags: T.concat(['jeu-reduit', 'largeur']),
    },
    {
      id: 'pack1_04', title: 'Trouver le relais entre les lignes (3 zones)', cat: ['u13'],
      theme: 'Exercice · jeu entre les lignes', principes: [2], duree: 20,
      consigne: "Rectangle 36x20 m découpé en 3 zones de 12 m. Zone 1 : 3 attaquants contre 1 ; zone 2 (milieu) : 1 relais contre 1 ; zone 3 : 3 attaquants contre 1. Le ballon doit passer de la zone 1 à la zone 3 en passant par le relais de la zone centrale, qui se démarque dans l'intervalle.",
      variantes: "Relais en 1 touche · Ajouter un 2e défenseur au milieu · Passe directe zone 1 → zone 3 autorisée mais vaut moins",
      materiel: '8 plots, chasubles, ballons',
      tags: T.concat(['passe', 'intervalles']),
    },
    {
      id: 'pack1_05', title: 'Rondo à 2 carrés — passer par le milieu', cat: ['u13'],
      theme: 'Situation · lignes de passe', principes: [2, 1], duree: 15,
      consigne: "Deux carrés de 10x10 m séparés de 8 m. Dans chaque carré : rondo 4c2. Un joueur neutre placé entre les 2 carrés. Après 5 passes, l'équipe doit envoyer le ballon dans l'autre carré en passant obligatoirement par le neutre. 2 défenseurs suivent le ballon.",
      variantes: "Neutre en 1 touche · Un défenseur peut sortir pour presser le neutre · 3 touches max dans les carrés",
      materiel: '8 plots, chasubles, ballons',
      tags: T.concat(['conservation', 'intervalles']),
    },
    {
      id: 'pack1_06', title: 'Renversement 6c4 : fixer un côté, finir à l\'opposé', cat: ['u13'],
      theme: 'Situation · jeu à l\'opposé', principes: [3], duree: 20,
      consigne: "Demi-terrain, 1 grand but avec gardien. 6 attaquants contre 4 défenseurs. Les attaquants attirent le bloc d'un côté (au moins 3 passes dans le couloir), puis renversent vers le côté opposé pour centrer ou frapper. But après renversement = 2 points, sans = 1 point.",
      variantes: "Ajouter un 5e défenseur · Limiter à 8 secondes après le renversement · Contre-attaque des défenseurs sur 2 mini-buts",
      materiel: '1 grand but, 2 mini-buts, plots, chasubles, ballons',
      tags: T.concat(['finition', 'renversement']),
    },
    {
      id: 'pack1_07', title: 'Jeu à 3 buts : fixer à gauche, marquer à droite', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · changer de côté', principes: [3, 1], duree: 20,
      consigne: "Terrain 30x30 m. Chaque équipe défend 1 but central et attaque 3 mini-buts (gauche, centre, droite). Les défenseurs se resserrent sur le ballon : chercher le mini-but le plus éloigné du ballon. Arrêter le jeu pour montrer le côté libre.",
      variantes: "Mini-but opposé au côté de départ = 2 points · 2 touches max · 6c6",
      materiel: '6 mini-buts, plots, chasubles, ballons',
      tags: T.concat(['jeu-reduit', 'renversement']),
    },

    /* ── Avec ballon : déséquilibrer (#4 #5) ─────────────── */
    {
      id: 'pack1_08', title: 'Une-deux et 3e homme vers le but', cat: ['u11', 'u13'],
      theme: 'Exercice · combinaisons', principes: [4, 5], duree: 15,
      consigne: "Circuit de 3 joueurs (A, B, C) face au but. A passe à B qui remet en une touche (une-deux), A joue vers C qui arrive lancé dans le dos d'un plot-défenseur et frappe. Rotation des postes à chaque passage. Exiger appel au bon moment et passe dans la course.",
      variantes: "Ajouter un défenseur passif puis actif · Pied faible imposé · Remise en une touche obligatoire",
      materiel: '1 grand but + gardien, plots, ballons',
      tags: T.concat(['combinaison', 'finition']),
    },
    {
      id: 'pack1_09', title: '2c1 puis 3c2 en vagues', cat: ['u11', 'u13'],
      theme: 'Situation · surnombre', principes: [4, 5, 9], duree: 20,
      consigne: "Couloir de 30x20 m avec un but et gardien. Vague 1 : 2 attaquants contre 1 défenseur. Dès que l'action est finie, 3c2 dans l'autre sens. Les attaquants doivent fixer le défenseur avant de donner. Les défenseurs travaillent le retard et la protection du but.",
      variantes: "Limite de 6 secondes · Défenseur supplémentaire qui revient de derrière · Plusieurs buts possibles",
      materiel: '2 buts (dont 1 avec gardien), plots, chasubles, ballons',
      tags: T.concat(['surnombre', 'transition']),
    },
    {
      id: 'pack1_10', title: '1c1 avec but : fixer et éliminer', cat: ['u11', 'u13'],
      theme: 'Duel · dribble', principes: [5, 9], duree: 15,
      consigne: "Zone 15x10 m, mini-but de chaque côté. L'éducateur sert l'attaquant ; l'attaquant fait face, provoque le défenseur (feinte, changement de rythme) et marque dans le mini-but. Le défenseur qui récupère marque à son tour. Duels de 10 secondes, on alterne les rôles.",
      variantes: "But seulement après avoir éliminé · Départ dos au but · Ajouter 1 soutien en appui = 2c1",
      materiel: '2 mini-buts, plots, ballons',
      tags: T.concat(['duel', 'dribble']),
    },
    {
      id: 'pack1_11', title: 'Appel et contre-appel pour recevoir', cat: ['u11', 'u13'],
      theme: 'Exercice · démarquage', principes: [5], duree: 15,
      consigne: "Zone 20x15 m. Un passeur, un receveur suivi par un défenseur. Le receveur fait un appel (vers le ballon) puis un contre-appel (dans le dos) ou l'inverse, pour recevoir seul et se retourner. Le passeur joue dans la course. Changer de rôle toutes les 3 réceptions.",
      variantes: "Réception orientée imposée · Défenseur actif · Enchaîner avec une frappe",
      materiel: 'Plots, chasubles, ballons',
      tags: T.concat(['demarquage', 'reception']),
    },
    {
      id: 'pack1_12', title: '2c1 « fixer-donner »', cat: ['u11', 'u13'],
      theme: 'Situation · fixer', principes: [5, 4], duree: 15,
      consigne: "Couloir de 25x15 m, un but avec gardien. Le porteur conduit vers le défenseur pour l'obliger à s'engager (le fixer), puis donne au partenaire au dernier moment. Si le défenseur ne vient pas, le porteur continue et frappe. Insister sur le bon timing de la passe.",
      variantes: "Départ des 2 attaquants en largeur ou en profondeur · Défenseur qui part en retard · 3c2",
      materiel: '1 but + gardien, plots, ballons',
      tags: T.concat(['surnombre', 'finition']),
    },
    {
      id: 'pack1_13', title: '4c4 avec zones de finition en dribble', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · éliminer', principes: [5], duree: 20,
      consigne: "Terrain 30x25 m avec une zone de 5 m derrière chaque ligne de fond. On marque en entrant en conduite dans la zone adverse (pas sur passe). Valoriser la prise de risque : provoquer, éliminer, accélérer après le dribble.",
      variantes: "Entrée en zone après un 1c1 gagné = 2 points · 5c5 · Zone plus étroite",
      materiel: 'Plots, chasubles, ballons',
      tags: T.concat(['jeu-reduit', 'dribble']),
    },
    {
      id: 'pack1_14', title: 'Duel orienté : conduite vers la porte', cat: ['u11'],
      theme: 'Duel · conduite', principes: [5, 6], duree: 12,
      consigne: "Zone 12x10 m. L'attaquant part avec le ballon et doit franchir une des 2 portes au fond (gauche ou droite). Le défenseur part en face et doit l'orienter vers l'extérieur et l'empêcher de passer. Duels courts de 8 secondes, rotation rapide.",
      variantes: "3 portes · Défenseur qui part de côté · Attaquant qui part dos au jeu",
      materiel: 'Plots (portes), ballons',
      tags: T.concat(['duel', 'conduite']),
    },

    /* ── Sans ballon : s'opposer (#6) ─────────────────────── */
    {
      id: 'pack1_15', title: '1c1 défensif : freiner et orienter', cat: ['u11', 'u13'],
      theme: 'Duel · défense', principes: [6, 9], duree: 15,
      consigne: "Couloir de 20x10 m, mini-but à défendre. L'attaquant part balle au pied. Le défenseur sort vite puis ralentit à 2 m, se place de profil, appuis fléchis, et pousse l'attaquant vers la ligne de côté. Il gagne s'il récupère ou si l'attaquant sort du couloir.",
      variantes: "Défendre 2 mini-buts · Attaquant avec un soutien · Couloir plus large",
      materiel: '2 mini-buts, plots, ballons',
      tags: T.concat(['duel', 'defense']),
    },
    {
      id: 'pack1_16', title: 'Bloc compact : coulisser à 6 contre 4', cat: ['u13'],
      theme: 'Situation · alignements', principes: [6, 8], duree: 20,
      consigne: "Demi-terrain. 4 défenseurs + 2 milieux défendent un grand but contre 6 attaquants qui font tourner. Le bloc coulisse côté ballon, garde 10-12 m entre les lignes et ferme l'axe. À la récupération, les défenseurs marquent sur 2 mini-buts. Arrêts sur image pour corriger les distances.",
      variantes: "Attaquants limités à 2 touches · Récupération = contre-attaque en 4c2 · Ajouter un attaquant",
      materiel: '1 grand but + gardien, 2 mini-buts, plots, chasubles, ballons',
      tags: T.concat(['bloc', 'defense']),
    },

    /* ── Sans ballon : récupérer (#7 #8 #9) ───────────────── */
    {
      id: 'pack1_17', title: 'À la perte : 5 secondes pour récupérer', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · transition', principes: [7, 8], duree: 15,
      consigne: "Terrain 25x20 m, 4c4, conservation. Quand une équipe perd le ballon, elle a 5 secondes pour le récupérer : réussite = 1 point. Les joueurs proches pressent tout de suite, les autres resserrent l'axe pour couper les passes.",
      variantes: "3 secondes · Point double si récupération dans la moitié adverse · 5c5 avec buts",
      materiel: 'Plots, chasubles, ballons',
      tags: T.concat(['transition', 'pressing']),
    },
    {
      id: 'pack1_18', title: 'Repli et frein après la perte (4c4 + 2)', cat: ['u13'],
      theme: 'Jeu · déséquilibre', principes: [7, 6], duree: 20,
      consigne: "Terrain 40x30 m, 2 buts avec gardiens. 4c4 + 2 jokers offensifs. À la perte, le joueur le plus proche freine le porteur pendant que les autres se replient entre le ballon et leur but. But encaissé en moins de 8 secondes après une perte = 2 points pour l'adversaire.",
      variantes: "Sans jokers · Repli obligatoire dans sa moitié · Ajouter un défenseur central fixe",
      materiel: '2 buts, plots, chasubles 3 couleurs, ballons',
      tags: T.concat(['transition', 'repli']),
    },
    {
      id: 'pack1_19', title: 'Défendre l\'axe : 3c3 sur mini-buts centraux', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · fermer l\'axe', principes: [8, 9], duree: 15,
      consigne: "Terrain 25x20 m, un seul mini-but au centre de chaque ligne de fond. 3c3. Les défenseurs restent groupés entre le ballon et leur but (axe ballon-but) et ne se laissent pas attirer sur les côtés. Rotation des équipes toutes les 3 min.",
      variantes: "4c4 · But seulement après une passe depuis le côté · Mini-but plus petit",
      materiel: '2 mini-buts, plots, chasubles, ballons',
      tags: T.concat(['jeu-reduit', 'defense']),
    },
    {
      id: 'pack1_20', title: 'Fermer l\'axe : 5c5, tir seulement depuis l\'axe', cat: ['u11', 'u13'],
      theme: 'Jeu réduit · densifier', principes: [8], duree: 20,
      consigne: "Terrain 40x30 m, 2 buts avec gardiens. Couloir central de 15 m tracé sur la longueur : on ne peut tirer que depuis ce couloir. Les défenseurs doivent densifier le couloir central et être actifs sur le porteur dans l'axe.",
      variantes: "Récupération dans le couloir central = 1 point · Touches limitées pour l'attaque · 6c6",
      materiel: '2 buts, plots, chasubles, ballons',
      tags: T.concat(['jeu-reduit', 'bloc']),
    },
    {
      id: 'pack1_21', title: 'Pressing collectif 4c4 + 2 relanceurs', cat: ['u13'],
      theme: 'Situation · pressing', principes: [8, 7], duree: 20,
      consigne: "Zone 30x25 m. Une équipe de 4 conserve avec 2 relanceurs sur la ligne de fond ; l'autre presse. Les presseurs ferment le jeu vers l'intérieur, le plus proche presse, les autres coupent les lignes de passe. Récupération = marquer dans 2 mini-buts en moins de 6 secondes.",
      variantes: "Relanceurs limités à 1 touche · Changer les rôles toutes les 2 min · 5c4",
      materiel: '2 mini-buts, plots, chasubles 3 couleurs, ballons',
      tags: T.concat(['pressing', 'transition']),
    },
    {
      id: 'pack1_22', title: 'Défendre la surface : 2 défenseurs + gardien contre 3', cat: ['u11', 'u13'],
      theme: 'Situation · défendre son but', principes: [9, 8], duree: 20,
      consigne: "Surface de réparation. 3 attaquants partent de 25 m contre 2 défenseurs et un gardien. Les défenseurs restent entre ballon et but, se couvrent, et dégagent loin et sur le côté quand ils récupèrent (2 mini-buts sur la ligne médiane pour valider le dégagement).",
      variantes: "Ajouter un milieu qui revient · Centres depuis le côté · 3c3 + gardien",
      materiel: '1 grand but, 2 mini-buts, plots, chasubles, ballons',
      tags: T.concat(['defense', 'gardien']),
    },
    {
      id: 'pack1_23', title: 'Défendre les centres et dégager', cat: ['u13'],
      theme: 'Exercice · jeu aérien', principes: [9], duree: 15,
      consigne: "Un passeur centre depuis le côté (à la main pour débuter, puis au pied). 2 défenseurs + gardien contre 2 attaquants dans la surface. Les défenseurs se placent entre l'attaquant et le but, attaquent le ballon et dégagent vers l'extérieur.",
      variantes: "Centres au sol · 3c2 · Gardien qui annonce « gardien » ou « dégage »",
      materiel: '1 grand but, ballons, chasubles',
      tags: T.concat(['defense', 'jeu-aerien']),
    },
    {
      id: 'pack1_24', title: 'Couverture défensive en 2c2', cat: ['u11', 'u13'],
      theme: 'Situation · couverture', principes: [9, 6], duree: 15,
      consigne: "Zone 20x15 m, but à défendre. 2c2 : le 1er défenseur presse le porteur, le 2e se place en couverture (en retrait, en diagonale) pour intervenir s'il est éliminé. Changer les rôles à chaque action. Corriger la distance de couverture (3-4 m).",
      variantes: "3c3 avec couverture et équilibre · Défenseurs qui partent en retard · Attaquants en 2 touches",
      materiel: '1 but ou 2 mini-buts, plots, ballons',
      tags: T.concat(['defense', 'couverture']),
    },

    /* ── Ludiques / jeux à thème ──────────────────────────── */
    {
      id: 'pack1_25', title: 'Le loup et les passeurs', cat: ['u11'],
      theme: 'Échauffement ludique', principes: [1, 8], duree: 10,
      consigne: "Zone 20x20 m. 8 passeurs avec 3 ballons se font des passes. 2 « loups » essaient de toucher un ballon. Un passeur dont le ballon est touché devient loup. Les passeurs s'éloignent des loups et cherchent l'espace libre ; les loups se coordonnent pour fermer.",
      variantes: "Passe à la main pour démarrer · 3 loups · Passes du pied faible",
      materiel: 'Plots, 3 ballons, chasubles',
      tags: T.concat(['echauffement', 'ludique']),
    },
    {
      id: 'pack1_26', title: 'Match à thème : récupération haute = but double', cat: ['u11', 'u13'],
      theme: 'Jeu · match à thème', principes: [8, 7, 5], duree: 25,
      consigne: "Match 7c7 ou 8c8 sur terrain à effectif. Un but marqué moins de 10 secondes après une récupération dans la moitié adverse compte double. Encourager le pressing à la perte et la prise de risque vers le but après la récupération.",
      variantes: "But après un dribble réussi = double · Touches limitées pour l'équipe qui mène · Temps de jeu court (3x6 min)",
      materiel: '2 buts, chasubles, ballons',
      tags: T.concat(['jeu', 'match']),
    },
  ];

  window.EXERCISES_PACK = { version: 1, label: 'Pack U11/U13', exercises };
})();
