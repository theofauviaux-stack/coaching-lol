// Généré par tools/vendor-draftlab.js depuis Draft Lab 2.50.0 : ne pas modifier à la main.
// Profils de composition (pentagone), synergies entre champions et données du coach, pour la Sélection.
(function () {
'use strict';
const M = {};
M["coach_fr"] = (function () {
// Traduction française des fiches support du guide Coach K (faiblesses / comment jouer contre).
const SUPPORT_FR = {
  Alistar: {
    w: 'Très faible niveau 1 • Aucune menace en early contre les lanes agressives • Menacé par un pick Sylas',
    h: 'Suis ses roams et sois présent avec ton équipe, ou dive en 2v1 • Coupe son engage avec tes sorts (Q de Janna, W de Poppy, E de Morgana) • Force-le à rester en lane : mets la pression avec du poke ou un freeze (ne dive pas)'
  },
  Bard: {
    w: 'Exposé en trade, mauvais contre le CC et les hooks • Faible portée en early, peut souffrir contre le poke',
    h: 'Punis-le en lane quand il vient te poke (hook / CC) • Force-le à rester en lane si possible, sinon suis ses roams ou roam avant lui • Avec un champion à distance, prends la prio sur la vague et poke grâce à ta portée'
  },
  Blitzcrank: {
    w: 'Mauvais contre les compos tanky • Mauvais contre les champions mêlée solides • Mauvais contre les champions à dash',
    h: 'Son Q a un très long CD : force-le, puis punis quand il est en recharge • Avec de la vision sur lui, il devient facile à jouer (mid/late game) • Support fragile (sans Aftershock), joue autour de ça'
  },
  Braum: {
    w: 'Mauvais roams • Mauvais contre la portée / le poke • Pas un champion d’engage',
    h: 'Ne te fais pas toucher par son Q en lane, punis quand il est en recharge • Roam et mets la pression sur la map (ton ADC doit avoir du waveclear) • Poke en lane et profite de ta portée : il ne peut pas engager'
  },
  Janna: {
    w: 'Pas de sustain • Très mauvaise pour dive • Faible en lane • DOIT jouer avec un coéquipier fort',
    h: 'Nami et Sona ont plus de sustain et gagnent facilement les trades • Les champions à hook sont très forts : ils gagnent la lane et mettent la pression en roam • Tu peux suivre ses roams (sa force) • Un mage DOIT gagner la lane, ce qui est simple avec un ADC fort'
  },
  Karma: {
    w: 'Mauvaise pour dive • Roams faibles • Croc de serpent (anti-bouclier) = adapte ton build',
    h: 'Contre Zyra (ou un mage), c’est un matchup de skill : touche ton Q sur la vague pour prendre la prio niveau 2 • Roam et mets la pression sur la map si ton ADC tient en 1v2 • Le Q de Rell et l’ulti de Blitzcrank cassent ses boucliers'
  },
  Leona: {
    w: 'A besoin de CC et de dégâts derrière (!) • Pas de sustain, peut souffrir avant le premier retour • Très engagée une fois qu’elle lance son engage • L’équipe adverse peut acheter des Mercure (ténacité)',
    h: 'Suis ses roams et sois présent avec ton équipe, ou dive en 2v1 • Force-la à rester en lane • Coupe son engage avec tes sorts (Q de Janna, W de Poppy, Q d’Alistar) • Protège la cible qu’elle contrôle (Taric, Tahm Kench, Milio, R de Janna…)'
  },
  Lulu: {
    w: 'Poke à courte portée, ne peut pas dive avant le niveau 6 • Pas de sustain, elle ne fait qu’empêcher les dégâts (E) • Roams faibles (si tu joues engage, roam)',
    h: 'Prends l’avantage de portée sur ses sorts, ou de meilleurs trades + sustain • Contre Nami, c’est un matchup de skill (son W sert à trader à courte portée) • Un mage DOIT la punir pour gagner, entre enchanteurs c’est une lane passive (dépend des ADC)'
  },
  Lux: {
    w: 'Roams corrects mais déconseillés • Champion très centré sur la lane • Mauvaise pour dive mais bonne pour prendre les tours',
    h: 'Contre Zyra/Karma, c’est un matchup de skill : touche ton Q sur la vague pour prendre la prio niveau 2 • Roam si ta lane est plus faible • Cherche l’all-in / le trade quand elle rate ses sorts (mauvais placement)'
  },
  Maokai: {
    w: 'Très engagé une fois son W lancé • Fragile pour son style de jeu (patient) • Long CD après W + Q',
    h: 'Boucliers ou sustain contre son E (même si tu ne joues pas AP) • Un outil pour encaisser ou désengager son ulti (W de Neeko, R de Milio…) • Construis Mikael contre son CC : utilise-le tout de suite quand il W quelqu’un'
  },
  Milio: {
    w: 'Mauvais pour dive • Early et roams faibles • DOIT jouer avec un coéquipier fort',
    h: 'Roam si ta lane est plus faible • Si ta lane est plus forte : prends la prio, freeze, puis roam quand ton ADC tient en 1v2 • Mets la pression sur la map plutôt qu’en lane pour gagner la game'
  },
  Morgana: {
    w: 'Mauvaise contre la portée / le poke • Ne peut pas dive si son Q rate (opportunité de roam) • Mauvaise contre les champions à dash et les assassins',
    h: 'Fais-lui rater son Q, puis punis quand il est en recharge • Avec de la vision sur elle, elle devient facile à jouer (mid/late game) • Suis ses roams ou obtiens quelque chose en 2v1'
  },
  Nami: {
    w: 'Mauvaise pour dive • Roams faibles • Problèmes de mana si elle spamme dans les premières minutes',
    h: 'Roam si ta lane est plus faible • Si ta lane est plus forte : prends la prio, freeze, puis roam quand ton ADC tient en 1v2 • Mets la pression sur la map plutôt qu’en lane pour gagner la game'
  },
  Nautilus: {
    w: 'A besoin de CC et de dégâts derrière (!) • Pas de sustain, peut souffrir avant le premier retour • Fragile sans Aftershock (!)',
    h: 'Suis ses roams et sois présent avec ton équipe, ou dive en 2v1 • Force-le à rester en lane • Laisse-le engager dans le vide, puis désengage proprement'
  },
  Poppy: {
    w: 'Mauvaise quand l’adversaire n’a pas de dash • Mauvaise contre les mages / enchanteurs • Pas un champion d’engage',
    h: 'Ne joue pas près des murs • Suis ses roams ou obtiens quelque chose en 2v1 • Joue à distance, poke et joue pour la tour'
  },
  Pyke: {
    w: 'Mauvais en late game / fragile • Mauvais quand son équipe manque de CC • Mauvais contre beaucoup de mobilité',
    h: 'Suis ses roams (et ping-les) et mets de la vision autour • Vision défensive en rivière pour voir où il va • Joue l’early pour le priver de plays plutôt que de chercher les tiennes'
  },
  Rakan: {
    w: 'Lane faible • Pas si fort en engage seul • Manque de dégâts early pour les escarmouches',
    h: 'Bully-le en lane : il se contrôle et se tue plus facilement que les autres engages • Suis ses roams, roam avant lui ou obtiens quelque chose en 2v1 • Coupe son engage ulti si possible (R de Lissandra, Q+R de Leona, Q de Milio) • Ne le laisse pas toucher son Q en lane, sinon ton poke ne sert à rien'
  },
  Rell: {
    w: 'Dépend de son Flash • A besoin de dégâts derrière • Se fait outscale par les enchanteurs',
    h: 'Coupe son engage avec tes sorts (Q de Janna, W de Poppy, Q d’Alistar) • Suis ses roams et sois présent avec ton équipe, ou dive en 2v1 • Force-la à rester en lane pour qu’elle n’impacte pas la map'
  },
  Renata: {
    w: 'Mauvais roams / difficile de dive (?) • Mauvaise contre la portée / le poke • A besoin de jouer contre de l’engage',
    h: 'Avec un mage / enchanteur : joue à distance et poke • Avec un engage : roam, ton ADC tient en 1v2'
  },
  Senna: {
    w: 'Ne peut pas dive • Mauvais roams • Pas forte en early • Souffre contre le poke • Souffre contre l’engage • Elle t’outscale en late game',
    h: 'Freeze la lane après le crash de la vague, et c’est gagné • Roam : elle ne peut ni dive ni vraiment blesser ton ADC • Mets la pression sur la map plutôt qu’en lane • Force les objectifs early et envahis leur jungle'
  },
  Seraphine: {
    w: 'Mauvaise pour dive • Roams faibles • DOIT jouer avec un coéquipier fort • Se déplace mal en side lane',
    h: 'Roam si ta lane est plus faible • Si ta lane est plus forte : prends la prio, freeze, puis roam quand ton ADC tient en 1v2 • Mets la pression sur la map plutôt qu’en lane • Force-la à face-check la vision : pièges faciles'
  },
  Sona: {
    w: 'Mauvaise pour dive • Early et roams faibles • DOIT jouer avec un coéquipier fort',
    h: 'Roam le plus tôt possible et mets la pression sur la map • Freeze les vagues : NE push PAS en permanence, ou dive si possible • Joue les objectifs early (force l’âme du dragon tôt)'
  },
  Soraka: {
    w: 'Mauvaise pour dive • Roams faibles • Doit toucher son Q pour exister (esquive vers l’avant)',
    h: 'Roam si ta lane est plus faible • Si ta lane est plus forte : prends la prio, freeze, puis roam quand ton ADC tient en 1v2 • Mets la pression sur la map plutôt qu’en lane pour gagner la game'
  },
  TahmKench: {
    w: 'Mauvais contre les champions à dash • Mauvais contre les champions / compos à distance • Manque d’identité s’il utilise mal son ulti',
    h: 'Esquive son Q : long CD, puis punis • Ne te fais pas toucher par son W, garde ton dash si tu en as un • Poke et punis dès que tu as une fenêtre, ou joue avec la prio'
  },
  Taric: {
    w: 'Mauvais roams • Mauvais contre le poke • Faible contre les dashes / a du mal à placer ses auto-attaques',
    h: 'Roam et impacte la map • Joue à distance et poke, ne cherche pas l’all-in contre lui • Focus-le en premier dans les fights (important en early) • Suis le CD de son ulti : il ne peut pas enchaîner deux fights (inutile sans R)'
  },
  Thresh: {
    w: 'Mauvais contre la portée / le poke • Pas de sustain • Pas de vrai engage plus tard dans la game',
    h: 'Fais-lui rater son hook, puis punis pendant la recharge • Avec de la vision sur lui, il devient facile à jouer (mid/late game) • Support fragile (sans Aftershock), joue autour de ça'
  },
  Yuumi: {
    w: 'Ne peut pas dive • Ne peut pas roam • Ne peut pas escarmoucher en early (crabe, déplacements)',
    h: 'ROAM ou FREEZE la lane si tu es plus fort • JOUE LES DRAGONS EARLY • ENVAHIS LEUR JUNGLE'
  },
  Zilean: {
    w: 'Un sbire canon fait mieux que ses trades • Lane faible • Faible dans les premières minutes et du niveau 1 à 6 • Pas de prio • Ne peut pas dive avant le niveau 6',
    h: 'Freeze la lane après le crash de la vague • Roam : il ne peut ni dive ni vraiment blesser ton ADC • Mets la pression sur la map plutôt qu’en lane • On ne perd contre Zilean que si on a peur de trader : il fait peu de dégâts, ne prend pas la prio et ne peut pas se battre en early • Force les objectifs early'
  },
  Zyra: {
    w: 'Roams corrects mais déconseillés • Champion très centré sur la lane • « Mauvaise » pour dive mais bonne pour prendre les tours',
    h: 'Contre Lux/Karma, c’est un matchup de skill : touche E/Q sur la vague pour prendre la prio niveau 2 • Roam si ta lane est plus faible • Cherche l’all-in / le trade quand elle rate ses sorts (mauvais placement)'
  },
  Amumu: {
    w: 'Dépend de son Q (inutile s’il le rate) • Très fragile sans Aftershock • Aucun outil pour survivre après son engage',
    h: 'Focus-le quand il engage et empêche le suivi de son équipe • Avec la portée et un champion plus fort : bully-le et joue dans la vague pour éviter son Q • Suis ses roams si tu ne peux pas dive / punir en bot • Respecte son niveau 6 et punis le long CD de son ulti (150 s au rang 1)'
  },
  Anivia: {
    w: 'Peu de PV, très fragile (doit construire des PV) • Mauvais roams / dives • Champion exigeant à bien jouer • Mauvaise contre le CC qui coupe son ulti',
    h: 'Roam et mets la pression sur la map • Prends l’avantage de portée et poke, trade quand ses sorts sont en recharge (son Q surtout) • Punis-la quand elle n’a pas Flash : très facile à tuer • Ne te fais pas piéger en 2v2 quand son œuf est dispo, punis quand elle s’avance trop'
  },
  Annie: {
    w: 'Très faible contre l’engage • Pas terrible pour dive • A besoin de son Flash (Perspicacité cosmique + bottes) • Plus tard dans la game, joue surtout pour le CC',
    h: 'Évite les trades courts si son E est dispo (enchanteur / mage) • Cherche l’all-in (avec un engage) • Repère sa position avant les fights (combo R + Flash depuis le brouillard) • Suis ses roams si tu ne peux pas dive en bot'
  },
  Ashe: {
    w: 'Ne peut ni roam ni dive • Plus faible plus tard dans la game • Doit prendre de l’avance',
    h: 'Roam et mets la pression sur la map • Ne perds pas de PV en début de lane : warde le premier buisson • Attends les ganks et prépare la vision pour ton jungler'
  },
  Brand: {
    w: 'Faible avant le niveau 3 • Mauvais roams / dives, peu d’impact sur la map • Immobile et fragile • Champion exigeant à bien jouer',
    h: 'Punis-le quand il vient poke • Joue l’all-in quand ses sorts sont en recharge • Roam et mets la pression sur la map'
  },
  Camille: {
    w: 'Fragile si elle s’engage trop • Doit prendre de l’avance • Très dure à jouer en retard',
    h: 'Ne reste pas près des murs en lane (évite son E) • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Focus-la quand elle engage : elle est fragile'
  },
  Elise: {
    w: 'Doit prendre de l’avance • Dure à jouer en retard • Peut souffrir avec une équipe faible en early',
    h: 'Suis ses roams / invades avec de la vision défensive • Survis à l’early et scale jusqu’à un mid game équilibré • Garde de la vision sur elle plus tard dans la game (elle pose des pièges)'
  },
  Fiddlesticks: {
    w: 'Mauvais pour dive • Peu présent en phase de lane • Très fragile sans build Aftershock',
    h: 'Focus-le quand il engage et empêche le suivi de son équipe • Punis sa phase de lane faible si tu as un champion fort • Suis ses roams ou roam avant lui • Mets de la vision pour éviter son ulti depuis le brouillard (le suivre, c’est le plus important)'
  },
  Galio: {
    w: 'Long CD sur son ulti • Pas si tanky plus tard • A besoin d’un carry fort pour fonctionner • Peu de dégâts en mid / late game • Pas un bon champion d’engage',
    h: 'Respecte son all-in early, bons dégâts (niveau 3), punis le long CD de son W • Si son Aftershock est tombé, c’est le moment de trader (il devient fragile) • Évite d’engager si ton équipe est loin : il désengage et zone bien • Sois patient : poke et prends le contrôle en avançant, garde tes sorts • Garde le CD de son ulti en tête pour les plays en side lane / teamfights'
  },
  Gragas: {
    w: 'Très mauvais contre la portée / le poke • Largement outscale par les enchanteurs • Champion exigeant à bien jouer',
    h: 'Avec un enchanteur, tu l’outscale • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Avec un engage, attention aux 2v2 en lane : utilise la prio pour roam en premier'
  },
  Heimerdinger: {
    w: 'Mauvais contre la portée / le poke • Ne peut ni roam ni dive • Difficile à jouer en mid / late game • Se fait outscale par les enchanteurs',
    h: 'Roam et mets la pression sur la map si ton ADC tient seul sous tour • Ne perds pas de PV en début de lane : warde le premier buisson • Attention à le gank à pleine vie si ton jungler est mêlée • Garde de la vision sur le Baron : il peut le rush dès 20 min • Avec un engage, tu peux sacrifier la première tour bot pour impacter la map'
  },
  Hwei: {
    w: 'Mauvais roams / dives, peu d’impact sur la map • Champion exigeant, peu mobile • Mauvais contre les hooks et le sustain',
    h: 'Punis-le quand il vient poke • Joue l’all-in quand ses sorts sont en recharge • Roam et mets la pression sur la map'
  },
  JarvanIV: {
    w: 'Fragile, doit réussir son engage sinon c’est perdu • Très mauvais contre les champions à dash',
    h: 'Focus-le quand il engage et empêche le suivi de son équipe • Suis ses roams si tu ne peux pas dive / punir en bot • Punis-le quand il n’a pas son combo ou son E (drapeau)'
  },
  Lissandra: {
    w: 'Pas une bully en lane • Pas tanky, a besoin de son E ou de son ulti pour survivre • Mauvaise contre les enchanteurs / mages • Mauvaise contre les champions à dash',
    h: 'Outscale-la avec un enchanteur, ou bully-la avec un mage (poke) • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Focus Lissandra et burst-la avant qu’elle utilise son ulti • Punis-la quand elle n’a pas son E (long CD)'
  },
  Mel: {
    w: 'Mauvais roams / dives, peu d’impact • Aucune mobilité • Mauvaise contre l’all-in • Mauvaise contre le poke • Outscale par l’engage',
    h: 'Punis-la quand elle vient poke • Joue l’all-in quand ses sorts sont en recharge • Roam et mets la pression sur la map • Si tu tombes bas en PV en early, rentre et profite des bottes de retour'
  },
  Neeko: {
    w: 'Plus de dégâts plus tard, seulement du CC • Mauvaise contre le sustain • Mauvaise contre le disengage',
    h: 'Mets de la vision pour éviter son engage depuis le brouillard (la suivre, c’est le plus important) • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • En teamfight, désengage son ulti ou réduis-le avec boucliers / soins'
  },
  Nidalee: {
    w: 'Difficile à jouer en mid / late game • En build enchanteur, peu de dégâts • Doit prendre de l’avance en prenant des tours • Champion très exigeant (APM)',
    h: 'Outscale-la avec un enchanteur • Avec un engage, enlève la vision bot et gank s’ils s’avancent • Tu gagneras les teamfights 5v5 plus tard dans la game'
  },
  Pantheon: {
    w: 'Doit prendre de l’avance tôt • Dur à jouer en retard • Mauvais contre le disengage mêlée • Difficile en teamfight en late game',
    h: 'Suis ses roams (et ping-les) et mets de la vision autour • Vision défensive en rivière pour voir où il va • Joue l’early pour le priver de plays plutôt que de chercher les tiennes'
  },
  Rammus: {
    w: 'Faible contre mages / enchanteurs • Très faible contre les compos AP • Mauvais contre les compos à distance',
    h: 'Utilise ta portée pour prendre la prio et le bully • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Ne trade pas quand son W est actif, sois agressif quand il est en recharge • En mid game, repère-le avant les fights pour éviter l’engage de flanc'
  },
  Sett: {
    w: 'Doit prendre de l’avance tôt • Pas d’engage, très prévisible en mid game • Faible contre la portée / le disengage',
    h: 'Respecte son E en lane, garde tes distances et respecte son Flash • Poke, punis, et kite quand il court vers toi • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Avec Rell / Blitzcrank, garde Q et R pour casser le bouclier de son W'
  },
  Shen: {
    w: 'Très exposé s’il rate son E • Pas de vrai outil d’engage (a besoin de Flash) • Mauvais contre les compos à distance • Outscale par les enchanteurs',
    h: 'Respecte son E en lane, punis quand il est en recharge • Suis ses roams si tu ne peux rien obtenir en 2v1 en bot • Suis son ulti et ping-le, aie un plan quand il l’utilise sur une autre lane • Outscale-le avec un enchanteur'
  },
  Swain: {
    w: 'Très mauvais contre les compos à distance • Faible contre le disengage : il ne peut pas maintenir son ulti • Roams / dives médiocres',
    h: 'Respecte son E en lane, punis quand il est en recharge, esquive vers l’avant (!) • Roam et mets la pression sur la map si ton 2v2 est faible • Quand il lance son ulti : désengage, ou burst-le très vite'
  }
};

const LABEL_FR = {
  Strong: 'fort', Weak: 'faible', Depends: 'variable', Average: 'moyen',
  Both: 'polyvalent', Engage: 'engage', Enchanter: 'enchanteur', 'Range CC': 'portée + contrôle',
  Ganking: 'ganks', 'Full Clear': 'full clear', Hybrid: 'hybride'
};
const fr = (v) => LABEL_FR[v] ?? v;
// « préfère un support … »
const supPref = (v) => ({ engage: 'd’engage', enchanteur: 'enchanteur', polyvalent: 'de n’importe quel type', 'portée + contrôle': 'à portée avec du contrôle' }[fr(v)] ?? fr(v));

return { SUPPORT_FR, LABEL_FR, fr, supPref };
})();

M["coachdata"] = (function () {
// Données extraites du "Support full Season 16 Guide" (Coach K) fourni par l'utilisateur.
// adc     : force en lane + meilleurs supports pour chaque ADC
// jungle  : force early, pathing + meilleurs supports pour chaque jungler
// support : forces / faiblesses / comment jouer contre + supports qui le contrent
const COACH = {
"adc": {
"Aphelios": {
"strength": "Weak",
"type": "Both",
"sup": [
"Lulu",
"Milio",
"Nautilus",
"Thresh",
"Braum",
"TahmKench",
"Alistar",
"Renata",
"Blitzcrank"
]
},
"Ashe": {
"strength": "Strong",
"type": "Both",
"sup": [
"Milio",
"Karma",
"Seraphine",
"Soraka",
"Thresh",
"Braum",
"TahmKench",
"Nami",
"Neeko",
"Zyra",
"Pyke",
"Rumble",
"Janna",
"Leona",
"Lux"
]
},
"Caitlyn": {
"strength": "Strong",
"type": "Range CC",
"sup": [
"Lux",
"Neeko",
"Karma",
"Morgana",
"Thresh",
"Braum",
"Milio",
"Zyra",
"Nami"
]
},
"Cassiopeia": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Rell",
"Nautilus",
"Pyke",
"Leona",
"Maokai",
"Alistar",
"Thresh",
"Pantheon",
"Nami",
"Amumu"
]
},
"Corki": {
"strength": "Strong",
"type": "Engage",
"sup": [
"Nami",
"Nautilus",
"Rell",
"Leona",
"Alistar",
"Pyke",
"Blitzcrank",
"Pantheon",
"Elise",
"Rakan"
]
},
"Draven": {
"strength": "Strong",
"type": "Engage",
"sup": [
"Pyke",
"Nautilus",
"Rell",
"Thresh",
"Pantheon",
"Blitzcrank",
"Renata",
"Neeko",
"Taric",
"Leona"
]
},
"Ezreal": {
"strength": "Strong",
"type": "Both",
"sup": [
"Karma",
"Braum",
"Pyke",
"Rakan",
"Nami",
"Bard",
"Leona",
"Elise",
"Pantheon",
"Neeko"
]
},
"Hwei": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Maokai",
"Thresh",
"Nami",
"Pantheon",
"Amumu"
]
},
"Jhin": {
"strength": "Strong",
"type": "Both",
"sup": [
"Karma",
"Soraka",
"Nautilus",
"Rell",
"Pantheon",
"Thresh",
"Morgana",
"Leona",
"Blitzcrank",
"Neeko",
"Pyke",
"Rumble",
"Janna",
"Bard",
"Lux",
"Zyra",
"Trundle",
"Velkoz",
"Elise",
"Mel"
]
},
"Jinx": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Lulu",
"Milio",
"Thresh",
"Karma",
"TahmKench",
"Braum",
"Alistar",
"Nautilus",
"Rakan",
"Janna"
]
},
"Kaisa": {
"strength": "Depends",
"type": "Engage",
"sup": [
"Rell",
"Leona",
"Nautilus",
"Alistar",
"Maokai",
"Pantheon",
"Rakan",
"Pyke",
"Shen",
"Camille"
]
},
"Kalista": {
"strength": "Strong",
"type": "Engage",
"sup": [
"Taric",
"Nautilus",
"Thresh",
"Blitzcrank",
"Renata",
"Neeko",
"Leona",
"Rell",
"Pantheon",
"Braum"
]
},
"Karthus": {
"strength": "Depends",
"type": "Engage",
"sup": [
"Pyke",
"Nautilus",
"Leona",
"Pantheon",
"Rell",
"Janna",
"Thresh"
]
},
"KogMaw": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Lulu",
"Milio",
"Thresh",
"Alistar",
"Taric",
"Braum",
"Zilean",
"Nami",
"Soraka",
"Janna"
]
},
"Lucian": {
"strength": "Depends",
"type": "Both",
"sup": [
"Milio",
"Nami",
"Braum",
"Nautilus",
"Taric",
"Yuumi",
"Sona",
"Rakan",
"Leona"
]
},
"Lux": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Pantheon",
"Amumu",
"Zoe"
]
},
"Mel": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Pantheon",
"Amumu"
]
},
"MissFortune": {
"strength": "Strong",
"type": "Engage",
"sup": [
"Rell",
"Leona",
"Alistar",
"Nautilus",
"Maokai",
"Bard",
"Amumu",
"Seraphine",
"Neeko",
"Skarner"
]
},
"Nilah": {
"strength": "Depends",
"type": "Enchanter",
"sup": [
"Taric",
"Lulu",
"Senna",
"Soraka",
"Zilean",
"Yuumi",
"Rakan",
"Sona"
]
},
"Samira": {
"strength": "Depends",
"type": "Engage",
"sup": [
"Rell",
"Alistar",
"Nautilus",
"Maokai",
"Rakan",
"Pantheon",
"Leona",
"Pyke",
"Gragas",
"Sett"
]
},
"Senna": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"TahmKench",
"Leona",
"Alistar",
"Braum",
"Maokai",
"Shen",
"Trundle"
]
},
"Seraphine": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Sona",
"Nami",
"Pantheon",
"Amumu",
"Senna"
]
},
"Sivir": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Janna",
"Karma",
"Lulu",
"Yuumi",
"Braum",
"Sona",
"Soraka",
"Nautilus",
"Alistar",
"Rakan",
"Pyke",
"Thresh",
"Poppy",
"Zilean",
"Milio"
]
},
"Smolder": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Alistar",
"Braum",
"Rakan",
"Rell",
"Nautilus",
"Leona",
"Maokai",
"Nami",
"Milio",
"Thresh"
]
},
"Swain": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Taric",
"Nautilus",
"Pyke",
"Leona",
"Rell",
"Senna",
"Pantheon",
"Alistar"
]
},
"Syndra": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Pantheon",
"Amumu"
]
},
"Tristana": {
"strength": "Depends",
"type": "Both",
"sup": [
"Taric",
"Leona",
"Rell",
"Pantheon",
"Alistar",
"Rakan",
"Lulu",
"Braum",
"Poppy",
"Sylas"
]
},
"Twitch": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Lulu",
"Yuumi",
"Nami",
"Taric",
"Braum",
"Alistar",
"Janna",
"Zilean",
"Shen",
"Annie"
]
},
"Varus": {
"strength": "Strong",
"type": "Both",
"sup": [
"Karma",
"Nami",
"Milio",
"Lulu",
"Janna",
"Braum",
"Nautilus",
"Leona",
"Zyra",
"Thresh",
"Pyke",
"Rumble",
"Rell",
"Bard",
"Lux",
"TahmKench",
"Renata",
"Morgana",
"Zoe",
"Ashe"
]
},
"Vayne": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Lulu",
"Yuumi",
"Nami",
"Taric",
"Braum",
"Alistar",
"Janna",
"Zilean",
"Shen",
"Annie"
]
},
"Veigar": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Poppy",
"Amumu",
"Gragas"
]
},
"Velkoz": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Amumu",
"Pyke",
"Thresh",
"Maokai",
"Nami",
"Karma",
"Lux"
]
},
"Viktor": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Poppy",
"Amumu"
]
},
"Xayah": {
"strength": "Depends",
"type": "Engage",
"sup": [
"Rakan",
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Thresh",
"Blitzcrank",
"Maokai",
"Poppy",
"Pantheon"
]
},
"Yasuo": {
"strength": "Depends",
"type": "Engage",
"sup": [
"Rell",
"Nautilus",
"Alistar",
"Maokai",
"Gragas",
"Thresh",
"Janna",
"Senna",
"Sett",
"Rakan"
]
},
"Yunara": {
"strength": "Depends",
"type": "Enchanter",
"sup": [
"Lulu",
"Braum",
"Yuumi",
"Milio",
"Rakan",
"Janna",
"Nami",
"Zilean",
"Karma",
"Thresh"
]
},
"Zeri": {
"strength": "Weak",
"type": "Enchanter",
"sup": [
"Lulu",
"Yuumi",
"Alistar",
"Taric",
"Nautilus",
"Karma",
"Janna",
"Rell",
"Rakan",
"Annie"
]
},
"Ziggs": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Pantheon",
"Amumu",
"Blitzcrank"
]
},
"Zyra": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Pyke",
"Thresh",
"Nami",
"Pantheon",
"Amumu",
"Morgana"
]
},
"Brand": {
"strength": "Weak",
"type": "Engage",
"sup": [
"Nautilus",
"Leona",
"Rell",
"Alistar",
"Maokai",
"Thresh",
"Nami",
"Pantheon",
"Amumu"
]
},
"Vladimir": {
"strength": "",
"type": "",
"sup": []
},
"AurelionSol": {
"strength": "",
"type": "",
"sup": []
},
"Katarina": {
"strength": "",
"type": "",
"sup": []
},
"Heimerdinger": {
"strength": "",
"type": "",
"sup": []
},
"Fiora": {
"strength": "",
"type": "",
"sup": []
},
"Xerath": {
"strength": "",
"type": "",
"sup": []
},
"Taliyah": {
"strength": "",
"type": "",
"sup": []
},
"Olaf": {
"strength": "",
"type": "",
"sup": []
},
"TahmKench": {
"strength": "",
"type": "",
"sup": []
},
"Locke": {
"strength": "",
"type": "",
"sup": []
},
"Akshan": {
"strength": "",
"type": "",
"sup": []
}
},
"jungle": {
"Ambessa": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Rakan",
"Rell",
"Leona",
"Nautilus",
"Alistar",
"Pantheon",
"Elise",
"Lulu",
"Milio",
"Nami"
]
},
"Amumu": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Zyra",
"Nami",
"Lulu",
"Milio",
"Nautilus",
"Pyke",
"Soraka",
"Seraphine",
"Alistar",
"Bard"
]
},
"Belveth": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Soraka",
"Janna",
"Nautilus",
"Leona",
"Bard",
"Rell",
"Rakan",
"Elise",
"Pantheon",
"Poppy",
"Lulu",
"Milio",
"Thresh",
"Karma",
"Annie"
]
},
"Brand": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Rell",
"Nautilus",
"Alistar",
"Maokai",
"Bard",
"Pantheon",
"Thresh",
"Poppy",
"Blitzcrank",
"Rakan"
]
},
"Briar": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Soraka",
"Janna",
"Nautilus",
"Leona",
"Bard",
"Rell",
"Rakan",
"Elise",
"Pantheon",
"Poppy",
"Lulu",
"Milio",
"Thresh",
"Karma",
"Zilean"
]
},
"Chogath": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Rell",
"Nami",
"Lulu",
"Milio",
"Nautilus",
"Pyke",
"Soraka",
"Pantheon",
"Alistar",
"Bard"
]
},
"Darius": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rakan",
"Rell",
"Leona",
"Nautilus",
"Alistar",
"Pantheon",
"Elise",
"Lulu",
"Milio",
"Nami"
]
},
"Diana": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Annie",
"Braum"
]
},
"DrMundo": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Soraka",
"Seraphine",
"Sona",
"Zilean",
"Senna",
"Lux",
"Zyra"
]
},
"Ekko": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Elise": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Evelynn": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Fiddlesticks": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Gragas": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Rell",
"Nami",
"Lulu",
"Milio",
"Nautilus",
"Pyke",
"Soraka",
"Pantheon",
"Alistar",
"Bard"
]
},
"Graves": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Gwen": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Leona",
"Pantheon",
"Nautilus",
"Lulu",
"Milio",
"Yuumi",
"Karma",
"Rakan",
"Bard"
]
},
"Hecarim": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Yuumi",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"Ivern": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Braum",
"Alistar",
"Rell",
"Leona",
"Pantheon",
"Nautilus",
"Shen",
"Poppy",
"Skarner",
"Maokai"
]
},
"JarvanIV": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"Jax": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Taric",
"Leona",
"Pantheon",
"Nautilus",
"Lulu",
"Milio",
"Yuumi",
"Karma",
"Rakan",
"Bard"
]
},
"Karthus": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Kayn": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Nautilus",
"Rell",
"Leona",
"Pantheon",
"Elise",
"Lulu",
"Nami",
"Milio",
"Janna",
"Soraka"
]
},
"Khazix": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Leona",
"Galio",
"Thresh",
"Nautilus",
"Pyke",
"Shen",
"Pantheon",
"Alistar",
"Bard"
]
},
"Kindred": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Nautilus",
"Rell",
"Leona",
"Pantheon",
"Braum",
"Lulu",
"Neeko",
"Zilean",
"Milio",
"Janna"
]
},
"LeeSin": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Neeko"
]
},
"Lillia": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Maokai": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Leona",
"Sona",
"Rakan",
"Bard"
]
},
"MasterYi": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Soraka",
"Taric",
"Sona",
"Nami",
"Karma",
"Zilean",
"Rakan",
"Yuumi"
]
},
"Mordekaiser": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Soraka",
"Bard",
"Sona",
"Rell",
"Leona",
"Alistar",
"Pantheon"
]
},
"Morgana": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Pantheon",
"Rell",
"Lulu",
"Blitzcrank",
"Nautilus",
"Pyke",
"Soraka",
"Thresh",
"Alistar",
"Bard"
]
},
"Naafiri": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Karma",
"Leona",
"Lulu",
"Pantheon",
"Nautilus",
"Thresh",
"Janna"
]
},
"Nasus": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Soraka",
"Seraphine",
"Sona",
"Zilean",
"Senna",
"Lux",
"Morgana"
]
},
"Nautilus": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Bard",
"Sona",
"Rakan",
"Taric"
]
},
"Neeko": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Nidalee": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Nocturne": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Taric",
"Seraphine",
"Pantheon",
"Leona",
"Rell",
"Shen",
"Janna",
"Karma",
"Rakan",
"Bard"
]
},
"Nunu": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"Olaf": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"Pantheon": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Elise",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Poppy": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Lulu",
"Rell",
"Thresh",
"Milio",
"Neeko",
"Rakan",
"Alistar",
"Nautilus",
"Taric",
"Bard"
]
},
"Qiyana": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Rammus": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"RekSai": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Elise",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Rengar": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Lulu",
"Rell",
"Thresh",
"Milio",
"Neeko",
"Rakan",
"Yuumi",
"Nautilus",
"Taric",
"Bard"
]
},
"Rumble": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Sejuani": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Alistar",
"Braum",
"Senna",
"Leona",
"Pantheon",
"Rakan",
"Rell"
]
},
"Sett": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Taric",
"Leona",
"Pantheon",
"Nautilus",
"Lulu",
"Neeko",
"Rell",
"Karma",
"Rakan",
"Bard"
]
},
"Shaco": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Elise",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Shyvana": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Taric",
"Nami",
"Pantheon",
"Leona",
"Rell",
"Shen",
"Janna",
"Karma",
"Rakan",
"Bard"
]
},
"Skarner": {
"early": "Average",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Seraphine",
"Soraka",
"Senna",
"Leona",
"Sona",
"Rakan",
"Bard"
]
},
"Sylas": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Elise",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Taliyah": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Elise",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Talon": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Teemo": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Bard"
]
},
"Trundle": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Taric"
]
},
"Udyr": {
"early": "Strong",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"Vi": {
"early": "Weak",
"pathing": "Hybrid",
"sup": [
"Alistar",
"Leona",
"Pantheon",
"Nautilus",
"Lulu",
"Neeko",
"Rell",
"Karma",
"Rakan",
"Bard"
]
},
"Viego": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Elise",
"Leona",
"Maokai",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Volibear": {
"early": "Strong",
"pathing": "Ganking",
"sup": [
"Rell",
"Nautilus",
"Leona",
"Alistar",
"Neeko",
"Lulu",
"Janna",
"Nami",
"Seraphine",
"Karma"
]
},
"Warwick": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"MonkeyKing": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"XinZhao": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"Zac": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Milio",
"Nami",
"Karma",
"Soraka",
"Senna",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"Zed": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Alistar",
"Leona",
"Pantheon",
"Nautilus",
"Elise",
"Neeko",
"Rell",
"Karma",
"Rakan",
"Bard"
]
},
"Zyra": {
"early": "Average",
"pathing": "Full Clear",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Bard",
"Leona",
"Pyke",
"Pantheon",
"Nautilus",
"Thresh",
"Blitzcrank"
]
},
"Fizz": {
"early": "Strong",
"pathing": "Hybrid",
"sup": [
"Rell",
"Alistar",
"Rakan",
"Maokai",
"Leona",
"Camille",
"Pantheon",
"Nautilus",
"Thresh",
"Neeko"
]
},
"Zaahen": {
"early": "Weak",
"pathing": "Full Clear",
"sup": [
"Lulu",
"Taric",
"Senna",
"Karma",
"Renata",
"Swain",
"Zilean",
"Sona",
"Rakan",
"Seraphine"
]
},
"Camille": {
"early": "Average",
"pathing": "Hybrid",
"sup": [
"Taric",
"Rakan",
"Rell",
"Alistar",
"Leona",
"Seraphine",
"Lulu",
"Braum",
"Janna",
"Nautilus"
]
},
"Aatrox": {
"early": "Weak",
"pathing": "Full Clear",
"sup": []
},
"Jayce": {
"early": "Average",
"pathing": "Full Clear",
"sup": []
},
"Malphite": {
"early": "Weak",
"pathing": "Full Clear",
"sup": []
},
"Riven": {
"early": "Strong",
"pathing": "Hybrid",
"sup": []
},
"Shen": {
"early": "Average",
"pathing": "Hybrid",
"sup": []
},
"Yorick": {
"early": "Weak",
"pathing": "Full Clear",
"sup": []
},
"Tryndamere": {
"early": "Weak",
"pathing": "Full Clear",
"sup": []
},
"Taric": {
"early": "Average",
"pathing": "Full Clear",
"sup": []
},
"Quinn": {
"early": "Strong",
"pathing": "Ganking",
"sup": []
},
"Sion": {
"early": "Weak",
"pathing": "Full Clear",
"sup": []
},
"Locke": {
"early": "Average",
"pathing": "Ganking",
"sup": []
}
},
"support": {
"Alistar": {
"early": "Weak",
"strengths": "Makes the lane \"even\" • Strong engage / disengage • OP Dives with R",
"weaknesses": "Level 1 very weak • No threat early vs bully lanes • Sylas pick threat",
"howto": "Match roams and be present with your team or dive 2v1 • Stop his engage with abilities (Janna Q, Poppy W, Morgana E) • Force him to stay in lane, pressure with poke or freeze (don't dive)",
"counters": [
"Janna",
"Rakan",
"Morgana",
"Poppy",
"Thresh",
"Karma"
]
},
"Bard": {
"early": "Depends",
"strengths": "OP roams • Catch with R (not recommend long range R) • Strong carry build (damage/tank) soloq",
"weaknesses": "Exposed on trades bad vs CC / Hook • Low range early game can suffer vs • poke",
"howto": "Punish in lane phase when trying to poke you (hook / cc) • Force him to stay in lane (if possible) or match roams or be first • For range champions play prio with wave and poke with range adv.",
"counters": [
"Blitzcrank",
"Leona",
"Elise",
"Nautilus",
"Pyke",
"Lux"
]
},
"Blitzcrank": {
"early": "Depends",
"strengths": "Hook into kill • Strong roams • Very good into Squishy teams",
"weaknesses": "Bad vs Tanky teams • Bad vs Melee champs (tanky) • Bad vs dash champions",
"howto": "Q had very long CD, force it and punish after • Vision on him makes it easy to play against (mid/lategame) • Squishy support in general (without Aftershock) play around that",
"counters": [
"Alistar",
"Braum",
"Amumu",
"Leona",
"Rakan",
"Ornn"
]
},
"Braum": {
"early": "Depends",
"strengths": "Passive OP with ADC that can proc fast • Strong vs Melee comps (more passives) • Strong when E matter a lot (MF R, Ornn R...)",
"weaknesses": "Bad roams • Bad vs range / poke • No engage champion",
"howto": "Don't get hit by Q in lane => punish when on CD • Roam and put pressure in map, care ADC must have waveclear • Poke in lane and get advantage with range (he can't engage)",
"counters": [
"Rakan",
"Janna",
"Milio",
"Zilean",
"Karma",
"Senna"
]
},
"Janna": {
"early": "Weak",
"strengths": "Enchanter that can roam • Strong scaling • Very good disengage and teamfight • VERY FAST (can abuse S16 homeguards)",
"weaknesses": "No sustain • Really bad dives • Weak in lane • HAS to play with a strong teammate",
"howto": "Nami & Sona outsustain and win trades easy in lane • Hook champs OP because win lane and also pressure with roams and • can match roams (Janna strength) • Mages HAVE to win lane, but it should be simple if paired with strong ADC",
"counters": [
"Nami",
"Sona",
"Bard",
"Nautilus",
"Blitzcrank",
"Pyke",
"Thresh",
"Zyra",
"Velkoz"
]
},
"Karma": {
"early": "Strong",
"strengths": "Strong early trades • Good poke, good lane prio • Strong scaling (shield build)",
"weaknesses": "Bad dives • Weak roams • Serpents Fang => different build",
"howto": "Zyra is skill matchup (or mages) hit Q on wave for prio level 2 to win • Roam and put pressure around the map if ADC can 1v2 • Q of Rell and R of Blitzcrank break shields",
"counters": [
"Blitzcrank",
"Sona",
"Nami",
"Nautilus",
"Rell",
"Soraka"
]
},
"Leona": {
"early": "Strong",
"strengths": "Strong skirmishes • Good roams / dives • Strong R against no mobility champions • Insanly tank with W + Protoplasm",
"weaknesses": "Needs follow up CC + DMG (!) • No sustain can suffer before 1st reset • Hard commited to her engage • Enemy team getting MERCS (tenacity)",
"howto": "Match roams and be present with your team or dive 2v1 • Force her to stay in lane • Stop her engage with abilities (Janna Q, Poppy W, Alistar Q) • Peel the target she CC's (Taric, TK, Milio, Janna R...)",
"counters": [
"Janna",
"Alistar",
"Morgana",
"Poppy",
"Braum",
"Taric",
"TahmKench",
"Milio",
"Renata"
]
},
"Lulu": {
"early": "Strong",
"strengths": "Good damage with Q+E early and AAs • W big CC in skirmishes • Strong powerspike lvl6 care paired HyperCarry",
"weaknesses": "Low range poke, can't dive enemy pre 6 • No sustain only prevent damage (E) • Weak roams (if you pick Engage, roam)",
"howto": "You outrange with abilities or you have better trade + sustain • Nami is skill matchup because Nami W is for trade and close range • Mages HAVE to punish to win & enchanters is AFK lane (depends ADC)",
"counters": [
"Lux",
"Seraphine",
"Soraka",
"Velkoz",
"Karma",
"Sona"
]
},
"Lux": {
"early": "Strong",
"strengths": "Poke, long range • Burst support • Carry build (support build also good)",
"weaknesses": "Decent roams but no recommended • Very lane focused champion • Bad at dives but good at taking tower",
"howto": "Zyra/Karma is skill matchup hit Q on wave for prio level 2 to win • Roam if lane is weaker • Look to all-in / trade when she wastes spells (missposition)",
"counters": [
"Pyke",
"Nautilus",
"Rell",
"Blitzcrank",
"Leona",
"Shaco"
]
},
"Maokai": {
"early": "Strong",
"strengths": "Single target CC (W) • OP Ult team CC (R) • E vision / objective control",
"weaknesses": "Hard commited to the engage (W) • Squishy for the playstyle (patient) • Long CD after W+Q",
"howto": "Shields or sustain vs E (even if you don't go AP) • Something to tank or disengage your R (Neeko W, Milio R...) • Build Mikael vs CC OP => do it instant when he W someone",
"counters": [
"Milio",
"Karma",
"Morgana",
"Lulu",
"Neeko",
"Renata"
]
},
"Milio": {
"early": "Depends",
"strengths": "Strong with Lucian/Ashe/Aphe/Jinx/Cait .. • High range hypercarry or Lucian combo • Good scaling & OP R vs CC (Lillia, Leona...)",
"weaknesses": "Bad dives • Weak early / roams • HAS to play with a strong teammate",
"howto": "Roam if lane is weaker • Prio into freeze if lane is stronger and then roam when ADC can 1v2 • Pressure the map not the lane to win the game",
"counters": [
"Blitzcrank",
"Sona",
"Bard",
"Pyke",
"Nautilus"
]
},
"Morgana": {
"early": "Depends",
"strengths": "Hit Q or FF • Good roams • First target threat (Q)",
"weaknesses": "Bad vs range / poke • Can't dive if Q miss (roaming opp) • Bad vs dash champions / assasins",
"howto": "Force her to miss Q => punish when on CD • Vision on her makes it easy to play against (mid/lategame) • Match roams or get something 2v1",
"counters": [
"Karma",
"Soraka",
"Lulu",
"Lux",
"Milio",
"Velkoz"
]
},
"Nami": {
"early": "Strong",
"strengths": "Strong early trades • Sustain • Very Strong 1st item Spike (mandate)",
"weaknesses": "Bad dives • Weak roams • Mana problems if spam early minutes",
"howto": "Roam if lane is weaker • Prio into freeze if lane is stronger and then roam when ADC can 1v2 • Pressure the map not the lane to win the game",
"counters": [
"Nautilus",
"Leona",
"Pyke",
"Pantheon",
"Elise"
]
},
"Nautilus": {
"early": "Strong",
"strengths": "Strong skirmishes • Good roams / dives • Hook, point and click CC (R), first target",
"weaknesses": "Needs follow up CC + DMG (!) • No sustain can suffer before 1st reset • Squishy without Aftershock (!)",
"howto": "Match roams and be present with your team or dive 2v1 • Force him to stay in lane • Let him int with engage, disengage properly",
"counters": [
"Leona",
"Braum",
"Morgana",
"Ornn",
"Neeko",
"Zyra"
]
},
"Poppy": {
"early": "Strong",
"strengths": "OP vs dashes (W) • R very strong for fights/objectives • Verstile with HoB/Afershock",
"weaknesses": "Bad when enemy no dashes • Bad vs Mages/Enchanters • Not an engage champion",
"howto": "Don't play near walls • Match roams or get something 2v1 • Play with range and poke/play for tower",
"counters": [
"Karma",
"Nami",
"Janna",
"Thresh",
"Braum",
"TahmKench"
]
},
"Pyke": {
"early": "Strong",
"strengths": "Very strong laning phase • Very strong early roams • First target threat (hook)",
"weaknesses": "Bad in lategame / squishy • Bad when his team lacks CC • Bad vs a lot of mobility",
"howto": "Match roams (ping as well) and give vision around that • Defensive vision in river to see where he moves • Play earlygame to deny him instead of looking to do your plays",
"counters": [
"Rakan",
"Nautilus",
"Thresh",
"Leona",
"Poppy",
"Elise"
]
},
"Rakan": {
"early": "Weak",
"strengths": "Neutral lane, sustain with Q • Strong followup engage (dive comps) • Good scaling, strong fights",
"weaknesses": "Weak lane • Not that strong as solo engage • Lacks early damage for skirmishes",
"howto": "Bully him in lane / you can CC and kill him easier than other engage • Match roams or roam first or get something 2v1 • Stop his R engage if possible (Lissandra R, Leona Q+R, Milio Q) • Don't let him hit Q in lane or your poke is useless",
"counters": [
"Poppy",
"Nautilus",
"Morgana",
"Lulu",
"Lux",
"Zyra",
"Leona",
"Lissandra",
"Milio"
]
},
"Rell": {
"early": "Strong",
"strengths": "Strong skirmishes • Good roams / dives • A lot of CC / break shields",
"weaknesses": "Flash reliant • Needs follow up damage • Outscaled by enchanters",
"howto": "Stop her engage with abilities (Janna Q, Poppy W, Alistar Q) • Match her roams and be present with your team or dive 2v1 • Force her to stay in lane and not impact the map",
"counters": [
"Janna",
"Thresh",
"Braum",
"Poppy",
"Alistar",
"Renata"
]
},
"Renata": {
"early": "Depends",
"strengths": "W very strong paired with bully ADC • R strong in teamfights vs ALL-IN",
"weaknesses": "Bad roams / hard to dive (?) • Bad vs range / poke • Needs to play vs engage",
"howto": "Play with range and poke if Mage / Enchanter • Roam if playing Engage, ADC can 1v2",
"counters": [
"Lux",
"Seraphine",
"Nami",
"Karma",
"Zyra",
"Soraka"
]
},
"Senna": {
"early": "Weak",
"strengths": "Global R • Good scaling with enchanter build • and souls • \"Versatile build\" AD or Enchanter",
"weaknesses": "Can't dive • Bad roam • Not strong early game • Struggles vs Poke • Struggles vs Engage • You get OS lategame",
"howto": "Freeze the lane after wave crashes and ggwp • Roam, she can't dive your ADC or hurt him • Pressure the map not the lane to win the game • Force early objectives, invade enemy jungle",
"counters": [
"Karma",
"Lux",
"Neeko",
"Blitzcrank",
"Pyke",
"Thresh",
"Pantheon",
"Elise",
"Leona",
"Rell",
"Seraphine",
"Soraka",
"Nautilus",
"Sona",
"Bard"
]
},
"Seraphine": {
"early": "Strong",
"strengths": "OP with Ashe combo • Strong poke and long range • Strong 5v5 with R and W • Forces your ADC to play with Cleanse",
"weaknesses": "Bad dives • Weak roams • HAS to play with a strong teammate • Can't move well around sidelanes",
"howto": "Roam if lane is weaker • Prio into freeze if lane is stronger and then roam when ADC can 1v2 • Pressure the map not the lane to win the game • Force her to facecheck vision, easy traps",
"counters": [
"Nautilus",
"Rell",
"Leona",
"Pyke",
"Blitzcrank",
"Pantheon",
"Elise",
"Bard",
"Maokai"
]
},
"Sona": {
"early": "Depends",
"strengths": "Sustain in lane • Best scaling enchanter in the game • Fast on map with E / OP teamfights",
"weaknesses": "Bad dives • Weak early / roams • HAS to play with a strong teammate",
"howto": "Roam ASAP put pressure on the map • Freeze the waves DON'T perma push OR Dive if possible • Do early objectives (force early soul)",
"counters": [
"Leona",
"Nautilus",
"Elise",
"Pyke",
"Thresh",
"Blitzcrank"
]
},
"Soraka": {
"early": "Strong",
"strengths": "Huge sustain vs no burst • Bullies weak lanes pretty easy • Strong scaling",
"weaknesses": "Bad dives • Weak roams • Has to hit Q to play (dodge forward)",
"howto": "Roam if lane is weaker • Prio into freeze if lane is stronger and then roam when ADC can 1v2 • Pressure the map not the lane to win the game",
"counters": [
"Bard",
"Sona",
"Maokai",
"Blitzcrank",
"Pyke",
"Elise"
]
},
"TahmKench": {
"early": "Depends",
"strengths": "R against Vi, Malza, Noct, Liss R... • Strong vs melee champions • Decent early skirmishes",
"weaknesses": "Bad vs dash champions • Bad vs range champs / comp • Lack of identity if no good use of R",
"howto": "Dodge Q => long cd => punish • Don't get hit by W, if you have dash hold it • Poke & punish when you have windows to do so or play with prio",
"counters": [
"Blitzcrank",
"Rell",
"Rakan",
"Soraka",
"Thresh",
"Pyke"
]
},
"Taric": {
"early": "Strong",
"strengths": "Strong R for teamfights • Sustain with objectives • One of the strongest lvl3-4 in the game",
"weaknesses": "Bad roams • Bad vs poke • Weak vs dashes/can't hit AAs",
"howto": "Roam and impact the map • Play with range and poke, don't play all in vs him • Focus him first in fights (earlygame important) • Track R CD, he can't fight back to back plays (useless)",
"counters": [
"Soraka",
"Janna",
"Bard",
"Lulu",
"Seraphine",
"Zyra",
"Karma",
"Milio",
"Morgana"
]
},
"Thresh": {
"early": "Strong",
"strengths": "Strong laning phase / Good roams • W OP to move in midgame (rotations) • First target threat / Good peel",
"weaknesses": "Bad vs range / poke • No sustain • No real engage later in the game",
"howto": "Force him to miss hook => punish when on CD • Vision on him makes it easy to play against (mid/lategame) • Squishy support in general (without Aftershock) play around that",
"counters": [
"Lulu",
"Mel",
"Morgana",
"Lux",
"Zyra",
"Blitzcrank"
]
},
"Yuumi": {
"early": "Depends",
"strengths": "Has 2 fighting summoner spells (!) • Very good scaling • Can be strong early depends on ADC",
"weaknesses": "Can't dive • Can't roam • Can't skirmish early (crab move)",
"howto": "ROAM / FREEZE THE LANE IF STRONGER • DO EARLY DRAGONS • INVADE ENEMY JUNGLE",
"counters": [
"Pantheon",
"Elise",
"Bard",
"Nautilus",
"Pyke",
"Leona"
]
},
"Zilean": {
"early": "Weak",
"strengths": "PRAY FOR LATEGAME PLS DON'T FF • Really good scaling • Strong paired with fed jungle/top bruiser • Counters comps that burst 1 target • Decent roams for an enchanter",
"weaknesses": "Cannon minion >>> Zilean trades • Weak lane • Weak early minutes • Weak level 1-6 • No prio • Can't Dive pre lvl 6",
"howto": "Freeze the lane after wave crashes and ggwp • Roam, grandpa can't dive your ADC or hurt him • Pressure the map not the lane to win the game • The only players that lose against Zilean it's because they are scared • to trade in lane vs him, he does no damage, he can't get prio, he can't • fight early • Force early objec…",
"counters": [
"Lulu",
"Nami",
"Soraka",
"Karma",
"Sona",
"Bard",
"Blitzcrank",
"Pyke",
"Thresh",
"Pantheon",
"Leona",
"Rell",
"Nautilus",
"Lux",
"Zyra"
]
},
"Zyra": {
"early": "Strong",
"strengths": "Poke, long range • Burst support • Carry build",
"weaknesses": "Decent roams but no recommended • Very lane focused champion • \"Bad\" at dives but good at taking tower",
"howto": "Lux/Karma is skill matchup hit E/Q on wave for prio level 2 to win • Roam if lane is weaker • Look to all-in / trade when she wastes spells (missposition)",
"counters": [
"Leona",
"Neeko",
"Rell",
"Seraphine",
"Pantheon",
"Elise"
]
},
"Amumu": {
"early": "Depends",
"strengths": "Strong neutral objective control with R engage • Strong roam/dives (good damage early) • Makes AP teammates stronger",
"weaknesses": "Q dependant (need to hit or useless) • Very squishy without Aftershock proc • No tools to survive after engage",
"howto": "Focus him down when he engages, stop the follow up from team • Range & stronger => bully and play in the wave to avoid Q • Match roams if you can't dive/punish bot • Respect when level 6 and punish long CD on R (150s R1)",
"counters": [
"Milio",
"Poppy",
"Janna",
"Thresh",
"Renata",
"Alistar",
"Sylas",
"TahmKench",
"Swain"
]
},
"Anivia": {
"early": "Depends",
"strengths": "Good area control with Wall and R • Strong early 2v2 with Egg • Good CC and long AA range • Perfect vs melee teams/low range",
"weaknesses": "Low HP, very squishy (need build HP) • Bad roams/dives • Skilled champion to execute perfect • Bad vs CC that can stop her R",
"howto": "Roam and pressure the map • Outrange/Poke her & trade when her spells on CD => Q important • Punish when no flash => very easy to kill • Don't get baited in 2v2 when egg up => punish when she overextends",
"counters": [
"Blitzcrank",
"Pyke",
"Leona",
"Rell",
"Bard",
"Seraphine",
"Velkoz",
"Xerath"
]
},
"Annie": {
"early": "Depends",
"strengths": "Strong CC, combo R+F very OP • Good roams, fast on map, long AA range • Very versatile (enchanter/mage build) • Counters enchanters in lane (E)",
"weaknesses": "Very weak vs engage • Not great dives • Needs Flash to play (cosmic + boots) • CC bot later on in the game",
"howto": "Avoid short trades if she has E up (enchanter/mage) • Look for all in (with engage) • Track where she is before teamfights (R+F combo from FOG) • Match roams if you can't dive bot",
"counters": [
"Alistar",
"Rell",
"Nautilus",
"Pyke",
"Blitzcrank",
"Maokai",
"Thresh",
"Pantheon",
"Amumu"
]
},
"Ashe": {
"early": "Strong",
"strengths": "ADC => strong early + range, can bully • Good utility E => vision, R => engage • Playing for plates / tower",
"weaknesses": "Can't roam/dive • Weak later in the game • Needs to snowball",
"howto": "Roam and pressure the map • Don't lose HP early laning phase => ward first bush in lane • Wait for ganks and prepare vision for your jungler",
"counters": [
"Pyke",
"Blitzcrank",
"Nautilus",
"Rell",
"Leona",
"JarvanIV"
]
},
"Brand": {
"early": "Strong",
"strengths": "Strong with level 3 • Good range/poke • Strong teamfight 5v5 vs tanks/melee (R) • Good neutral objective control",
"weaknesses": "Weak pre lvl 3 • Bad roams/dive, low map agency • Immobile/squishy • Skilled champion to execute perfect",
"howto": "Punish when he tries to go for poke • Play for all-in control when he has abilities on CD • Roam and pressure the map",
"counters": [
"Leona",
"Pyke",
"Pantheon",
"Seraphine",
"Blitzcrank",
"Maokai",
"Nautilus",
"Rell",
"Alistar"
]
},
"Camille": {
"early": "Strong",
"strengths": "Strong all in with E + HoB • Strong roams/catch with R (Zeri, LB...) • Good with all-in ADC (Kai'Sa, Draven...)",
"weaknesses": "Squishy if overcommit • Needs to snowball • If behind very hard to execute",
"howto": "Don't stay close to the walls in lane (avoid E) • Match roams if you can't get anything 2v1 in botlane • Focus her down when she engages, squishy",
"counters": [
"Poppy",
"Alistar",
"Heimerdinger",
"Braum",
"Thresh",
"TahmKench"
]
},
"Elise": {
"early": "Strong",
"strengths": "Very strong roams, 1v1, skirmishes • Insanly good at diving with E • Very early powerspike (1st item OP)",
"weaknesses": "Needs to snowball • Hard to execute when behind • Can struggle with weak early team",
"howto": "Match roams/invades with defensive vision • Survive early game and scale into even midgame • Have vision on her during later stages of the game (she traps)",
"counters": [
"Leona",
"Thresh",
"Pantheon",
"Nautilus",
"Alistar"
]
},
"Fiddlesticks": {
"early": "Weak",
"strengths": "Good CC (Q, Silence, R from FOG) • Strong R => AoE CC • Decent roams • Strong neutral objective control with R engage",
"weaknesses": "Bad dives • Low presence in laning phase • Very squishy without Afershock build",
"howto": "Focus him down when he engages, stop the follow up from team • Punish his weak laning phase if you have strong champ • Match roams or be first • Put vision to avoid R from FOG (track him, most important)",
"counters": [
"Janna",
"Alistar",
"Leona",
"Karma",
"Nami",
"Bard",
"Milio",
"Nautilus",
"Pyke"
]
},
"Galio": {
"early": "Depends",
"strengths": "Semi-global R • A lot of CC (W, E) • Good roams, map presence • Strong as follow up (with Camille, J4...)",
"weaknesses": "Long R CD • Not that tanky later on • Needs a strong carry to make him work • Low damage midgame/late • Not good engage champion",
"howto": "Respect early all in, good damage (lvl3), punish long W CD • If Aftershock is down its good to trade vs him (squishy) • Avoid engage if your team is kinda far, he can disengage/zone well • Be patient and poke/gain control just walking up, hold abilities • Keep R CD in mind for sidelane/teamfights plays",
"counters": [
"Poppy",
"Alistar",
"Leona",
"Renata",
"Janna",
"Heimerdinger",
"Braum",
"Swain",
"Thresh",
"Taric",
"Milio",
"Morgana"
]
},
"Gragas": {
"early": "Depends",
"strengths": "Disengage with E and R • Big Alistar/Rell/Leona counter • Decent roams/can dive",
"weaknesses": "Very bad vs range/poke • Hard outscaled vs enchanters • Skilled champ to play well",
"howto": "Outscale if enchanter • Match roams if you can't get anything 2v1 in botlane • As engage be careful with 2v2 in lane, use prio to roam first",
"counters": [
"Janna",
"Lulu",
"Milio",
"Karma",
"Nami",
"Soraka"
]
},
"Heimerdinger": {
"early": "Strong",
"strengths": "OP vs melee teams/botlanes • Very good to play for early tower • Good AP damage source • OP doing neutral objectives (Nashor rush) • Strong objective control/choke points",
"weaknesses": "Bad vs range/poke • Can't roam/dive • Hard to execute mid/lategame • Gets outscaled by enchanters",
"howto": "Roam and pressure the map if ADC can play alone under tower • Don't lose HP early laning phase => ward first bush in lane • Careful ganking him if they are full HP and your jungler is melee • Keep vision on Nashor, he can rush it min 20 • As engage you can sacrifice 1st bot tower to impact map",
"counters": [
"Seraphine",
"Karma",
"Milio",
"Zyra",
"Lux",
"Velkoz",
"Soraka",
"Janna",
"Sona",
"Xerath",
"Hwei",
"Nami"
]
},
"Hwei": {
"early": "Strong",
"strengths": "Bully mage, strong poke • Good vs tanky comps • Very strong choke point control",
"weaknesses": "Bad roams/dive, low map agency • Skilled champ, low mobility • Bad vs hook & sustain champs",
"howto": "Punish when he tries to go for poke • Play for all-in control when he has abilities on CD • Roam and pressure the map",
"counters": [
"Pyke",
"Blitzcrank",
"Leona",
"Soraka",
"Nami",
"Sona"
]
},
"JarvanIV": {
"early": "Depends",
"strengths": "OP vs immobile carrys (R) • Good roam/dives • Strong if paired with all-in ADC",
"weaknesses": "Squishy, needs to hit engage or ff • Very bad vs dash champions",
"howto": "Focus him down when he engages, stop the follow up from team • Match roams if you can't dive/punish bot • Punish when he doesn't have combo or E (flag)",
"counters": [
"Thresh",
"Poppy",
"Taric",
"Leona",
"Braum",
"Alistar"
]
},
"Lissandra": {
"early": "Depends",
"strengths": "Point and click CC with R • Hard counter of Rakan • Good roam, skirmish champ",
"weaknesses": "Not a bully in lane • Not tanky, needs E to survive or R • Bad vs enchanter/mages • Bad vs dash champions",
"howto": "Outscale if enchanter / bully with mage => poke • Match roams if you can't get anything 2v1 in botlane • Focus Lissandra and burst before her using R • Punish if she doesn't have E (long CD)",
"counters": [
"Seraphine",
"Milio",
"Karma",
"Soraka",
"Nami",
"Lux",
"Zyra",
"Velkoz",
"Zilean"
]
},
"Mel": {
"early": "Weak",
"strengths": "Poke, AP damage • W strong vs important skillshots (Seraphine R)",
"weaknesses": "Bad roams/dive, low agency • No mobility • Bad vs all-in • Bad vs poke • Outscaled vs engage",
"howto": "Punish when he tries to go for poke • Play for all-in control when he has abilities on CD • Roam and pressure the map • If you get low HP in early => base and use homeguards",
"counters": [
"Leona",
"Velkoz",
"Karma",
"Soraka",
"Annie",
"Janna",
"Anivia",
"Milio",
"Bard",
"Zyra",
"Sona",
"Nami"
]
},
"Neeko": {
"early": "Strong",
"strengths": "Lane dominant with strong ADC • Strong roams • Very strong engage in fights",
"weaknesses": "No damage only CC later • Bad vs sustain • Bad vs disengage",
"howto": "Put vision to avoid engage from FOG (track her, most important) • Match roams if you can't get anything 2v1 in botlane • Disengage her R in teamfights or mitigate it with shield/heals",
"counters": [
"Milio",
"Janna",
"Soraka",
"Nami",
"Karma",
"Seraphine"
]
},
"Nidalee": {
"early": "Strong",
"strengths": "Very lane dominant • High sustain with E • Very good to play for early tower • Good mobility to skirmish early in jungle",
"weaknesses": "Hard to execute mid/lategame • Enchanter build is low damage • Needs to snowball around taking towers • Very APM/Skilled heavy champ",
"howto": "Outscale her with enchanter • Take vision away from bot with engage and gank if they overextend • 5v5 teamfights you will win later into the game",
"counters": [
"Nami",
"Sona",
"Karma",
"Nautilus",
"Thresh",
"Blitzcrank",
"Soraka",
"Annie",
"Leona"
]
},
"Pantheon": {
"early": "Strong",
"strengths": "Very strong laning phase, 1v1 • Very good roams/dives/skirmishes early • Semi-global R, high agency • High carry potential",
"weaknesses": "Needs to snowball early • Hard to execute when behind • Bad vs melee disengage • Difficult to play teamfights lategame",
"howto": "Match roams (ping as well) and give vision around that • Defensive vision in river to see where he moves • Play earlygame to deny him instead of looking to do your plays",
"counters": [
"Thresh",
"TahmKench",
"Braum",
"Rell",
"Poppy",
"Gragas",
"Alistar",
"Heimerdinger",
"Shen"
]
},
"Rammus": {
"early": "Depends",
"strengths": "Strong roam/dive • OP vs full AD/AutoAttack teamcomps • Good engage",
"weaknesses": "Weak vs mage/enchanter • Very weak vs AP teamcomps • Bad into range teamcomps",
"howto": "Use range advantage to get prio and bully him • Match roams if you can't get anything 2v1 in botlane • Don't trade when W up, when on CD play aggro • Midgame track him before fights to avoid flank engage",
"counters": [
"Thresh",
"Janna",
"Karma",
"Brand",
"Anivia",
"Morgana",
"Soraka",
"Heimerdinger",
"Milio"
]
},
"Sett": {
"early": "Strong",
"strengths": "Strong lvl 1 with flash + E into enemy ADC • Good vs melee teamcomps with Tank (R) • Decent roams, lacks engage to make it strong • Good in early skirmishes",
"weaknesses": "Needs to snowball early • No engage, very predictable midgame • Weak vs range/disengage",
"howto": "Respect his E in laning phase, keep your distance and respect Flash • Poke/punish and kite away when he runs towards you • Match roams if you can't get anything 2v1 in botlane • With Rell/Blitz, safe Q & R to break his W shield",
"counters": [
"Janna",
"Milio",
"Thresh",
"Rell",
"Anivia",
"Braum",
"Lulu",
"Heimerdinger",
"Renata"
]
},
"Shen": {
"early": "Strong",
"strengths": "Global R • Strong level 1-3, with HoB stronger (!) • Good roams • Strong vs AutoAttack teams (W)",
"weaknesses": "Very exposed if E missed • No clear engage tool (needs flash) • Bad into range teamcomps • Outscaled vs enchanter",
"howto": "Respect his E in laning phase, punish if on CD • Match roams if you can't get anything 2v1 in botlane • Track his R and ping it, have a plan when he uses R in another lane • Outscale him with enchanter",
"counters": [
"Milio",
"Janna",
"Renata",
"Thresh",
"Alistar",
"Braum",
"Gragas",
"Heimerdinger",
"Swain"
]
},
"Swain": {
"early": "Depends",
"strengths": "Very strong vs melee teamcomps • OP R if he can stick to enemy champs • Good carry damage for support (AP)",
"weaknesses": "Very bad vs range teamcomps • Weak vs disengage => can't keep R up • Can't roam good/dive",
"howto": "Respect his E in laning phase, punish if on CD, dodge forward (!) • Roam and put pressure on the map if you have weak 2v2 • When he R disengage or burst him down fast",
"counters": [
"Milio",
"Nami",
"Janna",
"Velkoz",
"Lux",
"Bard"
]
},
"Sylas": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Trundle": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"TwistedFate": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Veigar": {
"early": "Weak",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Velkoz": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Xerath": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Zac": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Zoe": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Ivern": {
"early": "Weak",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Ornn": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Rumble": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Leblanc": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Naafiri": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Sejuani": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Vi": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Skarner": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Taliyah": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Shaco": {
"early": "Depends",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Teemo": {
"early": "Strong",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Twitch": {
"early": "Strong",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Jax": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Kennen": {
"early": "Strong",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"RekSai": {
"early": "",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"KSante": {
"early": "Depends",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Malphite": {
"early": "Weak",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Singed": {
"early": "",
"strengths": "",
"weaknesses": "",
"howto": "",
"counters": []
},
"Chogath": {
"early": "Depends",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Sion": {
"early": "Depends",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Evelynn": {
"early": "Weak",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Rengar": {
"early": "Strong",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Ekko": {
"early": "Strong",
"strengths": "website complete info",
"weaknesses": "",
"howto": "",
"counters": []
},
"Qiyana": {
"early": "Depends",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
},
"Quinn": {
"early": "Strong",
"strengths": "webpage",
"weaknesses": "",
"howto": "",
"counters": []
}
}
};

// Portée d'attaque des ADC (feuille "Range champion adc" de l'utilisateur)
const ADC_RANGE = {
  Aphelios: '550 (Q 650)', Ashe: '600', Caitlyn: '650', Draven: '550', Ezreal: '550', Jhin: '550 (4e tir 575)',
  Jinx: '525 (roquettes 600-700)', Kaisa: '525', Kalista: '525', KogMaw: '500 (630-710 avec W)', Lucian: '500',
  MissFortune: '550', Samira: '500', Senna: '600', Sivir: '500', Smolder: '550', Tristana: '525 → 661',
  Twitch: '550 (850 avec R)', Varus: '575', Vayne: '550', Xayah: '525', Zeri: '500 (Q ~750)', Nilah: '225'
};
const rangeValue = (id) => parseInt(ADC_RANGE[id] ?? '0', 10) || null;

return { COACH, ADC_RANGE, rangeValue };
})();

M["champdb"] = (function () {
// Profils de composition par champion (pentagone des compos).
// Format : IdDataDragon Rôles Engage Split Catch Poke Protect Frontline Dégâts Scaling
//   Rôles : T=Top J=Jungle M=Mid A=ADC S=Support (le premier est le principal)
//   Engage / Split / Catch / Poke / Protect / Frontline : 0 à 3
//   Dégâts : P=physique, M=magique, X=mixte
//   Scaling : 1 = fort en early, 2 = pic en mid game, 3 = scaling late game
// Les champions absents (nouveaux champions) sont estimés via leurs tags Riot.
const RAW = `
Aatrox T 2 1 0 1 0 2 P 2
Ahri M 1 0 3 1 1 0 M 2
Akali MT 1 1 2 0 0 0 M 2
Akshan MA 0 2 2 1 0 0 P 2
Alistar SJ 3 0 1 0 2 3 M 1
Ambessa TJ 2 2 1 0 0 2 P 2
Amumu JS 3 0 1 0 0 3 M 2
Anivia M 0 0 1 2 3 0 M 3
Annie MS 2 0 2 0 0 0 M 2
Aphelios A 1 0 0 1 1 0 P 3
Ashe AS 2 0 2 2 1 0 P 2
AurelionSol M 0 0 0 2 1 0 M 3
Aurora MT 1 1 1 1 2 0 M 2
Azir M 1 0 0 2 3 0 M 3
Bard S 1 0 3 1 2 0 M 2
Belveth J 1 2 0 0 0 1 P 3
Blitzcrank S 1 0 3 0 0 1 M 1
Brand SM 1 0 0 2 0 0 M 2
Braum S 0 0 0 0 3 2 M 2
Briar J 2 0 1 0 0 1 P 1
Caitlyn A 0 0 1 3 1 0 P 2
Camille T 2 3 2 0 0 1 P 2
Cassiopeia MT 1 0 0 1 1 0 M 3
Chogath TM 1 0 1 1 1 3 M 3
Corki MA 0 0 0 3 0 0 X 2
Darius T 1 2 0 0 0 2 P 1
Diana JM 3 0 1 0 0 1 M 2
DrMundo TJ 0 1 0 0 1 3 M 3
Draven A 1 0 0 0 0 0 P 1
Ekko JM 2 1 2 0 1 0 M 2
Elise J 1 0 3 0 0 0 M 1
Evelynn J 0 0 3 0 0 0 M 2
Ezreal A 0 0 0 3 1 0 X 2
Fiddlesticks J 3 0 1 0 0 0 M 2
Fiora T 1 3 0 0 0 1 P 3
Fizz M 1 0 2 0 1 0 M 2
Galio MS 3 0 1 0 2 2 M 2
Gangplank T 0 2 0 2 0 1 P 3
Garen T 1 2 1 0 0 2 P 2
Gnar T 2 1 0 1 1 2 P 2
Gragas JTS 2 0 1 1 2 2 M 2
Graves J 1 1 0 0 0 1 P 2
Gwen TJ 1 2 0 0 0 1 M 3
Hecarim J 3 0 1 0 0 2 P 2
Heimerdinger MST 0 1 0 2 2 0 M 1
Hwei MS 1 0 1 3 2 0 M 2
Illaoi T 0 2 0 0 1 2 P 2
Irelia TM 2 2 0 0 0 1 P 2
Ivern J 0 0 0 0 2 0 M 2
Janna S 0 0 0 0 3 0 M 2
JarvanIV J 3 0 1 0 0 2 P 1
Jax TJ 2 3 0 0 0 1 X 3
Jayce TM 0 1 0 3 0 0 P 1
Jhin A 0 0 2 2 1 0 P 2
Jinx A 0 0 0 1 2 0 P 3
Kaisa A 2 0 1 0 0 0 X 3
Kalista A 2 0 0 0 1 0 P 1
Karma SM 0 0 0 2 2 0 M 2
Karthus JM 0 0 0 1 1 0 M 3
Kassadin M 1 1 1 0 0 0 M 3
Katarina M 1 0 1 0 0 0 M 2
Kayle TM 0 1 0 0 1 0 M 3
Kayn J 2 0 1 0 0 1 P 2
Kennen T 3 1 0 0 0 1 M 2
Khazix J 0 0 3 0 0 0 P 2
Kindred J 0 0 1 1 1 0 P 3
Kled T 3 1 0 0 0 2 P 1
KogMaw A 0 0 0 1 2 0 X 3
KSante T 2 1 1 0 2 3 P 2
Leblanc M 0 0 3 1 0 0 M 1
LeeSin J 2 0 2 0 1 1 P 1
Leona S 3 0 1 0 0 3 M 1
Lillia J 2 0 0 0 1 1 M 2
Lissandra M 3 0 1 0 2 1 M 2
Lucian AM 1 0 0 0 0 0 P 1
Lulu S 0 0 0 1 3 0 M 2
Lux SM 0 0 2 3 1 0 M 2
Malphite TS 3 0 0 0 0 3 M 2
Malzahar M 0 0 2 1 1 0 M 2
Maokai SJT 2 0 1 0 2 3 M 2
MasterYi J 0 2 0 0 0 0 P 3
Mel M 0 0 1 3 2 0 M 2
Milio S 0 0 0 0 3 0 M 2
MissFortune A 1 0 0 2 0 0 P 2
MonkeyKing TJ 3 1 0 0 0 2 P 2
Mordekaiser T 1 1 1 0 0 2 M 2
Morgana S 0 0 2 1 3 0 M 2
Naafiri M 0 1 3 0 0 0 P 1
Nami S 1 0 1 1 2 0 M 2
Nasus T 0 3 0 0 0 2 P 3
Nautilus S 3 0 2 0 1 3 M 1
Neeko MS 3 0 1 1 0 0 M 2
Nidalee J 0 0 1 3 0 0 M 1
Nilah A 2 0 0 0 0 0 P 3
Nocturne J 3 0 2 0 0 1 P 2
Nunu J 2 0 1 0 1 2 M 2
Olaf TJ 1 1 0 0 0 2 P 1
Orianna M 2 0 0 1 2 0 M 3
Ornn T 3 0 0 0 1 3 M 3
Pantheon TJSM 2 0 2 1 0 1 P 1
Poppy TJS 2 0 0 0 3 3 P 2
Pyke S 1 0 3 0 0 0 P 1
Qiyana MJ 2 0 2 0 0 0 P 1
Quinn T 0 3 1 1 0 0 P 2
Rakan S 3 0 1 0 1 1 M 2
Rammus J 3 0 1 0 0 3 M 2
RekSai J 2 0 2 0 0 1 P 1
Rell S 3 0 1 0 0 3 M 1
Renata S 0 0 0 1 3 0 M 2
Renekton T 2 1 0 0 0 2 P 1
Rengar JT 0 0 3 0 0 0 P 2
Riven T 2 2 0 0 0 1 P 2
Rumble TM 1 0 0 0 2 1 M 2
Ryze MT 0 2 0 1 0 0 M 3
Samira A 2 0 0 0 0 0 P 2
Sejuani J 3 0 0 0 1 3 M 2
Senna SA 0 0 1 2 1 0 P 3
Seraphine SM 1 0 0 2 2 0 M 2
Sett TS 2 1 0 0 1 2 P 2
Shaco JS 0 1 3 0 0 0 P 1
Shen T 2 2 0 0 2 2 M 2
Shyvana J 1 1 0 0 0 2 M 3
Singed T 1 2 0 0 1 2 M 3
Sion T 3 2 0 0 0 3 P 3
Sivir A 1 0 0 1 1 0 P 2
Skarner JT 3 0 2 0 0 3 P 2
Smolder A 0 0 0 2 0 0 X 3
Sona S 1 0 0 1 2 0 M 3
Soraka S 0 0 0 0 3 0 M 2
Swain SM 1 0 1 0 2 2 M 3
Sylas MJ 1 0 1 0 0 1 M 2
Syndra M 0 0 2 2 1 0 M 2
TahmKench ST 0 1 0 0 3 3 M 2
Taliyah JM 1 0 2 1 2 0 M 2
Talon MJ 0 1 3 0 0 0 P 1
Taric S 1 0 0 0 3 2 M 2
Teemo T 0 2 0 1 0 0 M 2
Thresh S 1 0 3 0 2 1 M 2
Tristana AM 1 1 0 0 0 0 P 3
Trundle JT 1 3 0 0 0 2 P 2
Tryndamere T 1 3 0 0 0 1 P 3
TwistedFate M 0 2 3 0 0 0 M 2
Twitch A 1 0 1 0 0 0 P 3
Udyr J 1 1 0 0 0 2 X 2
Urgot T 1 1 0 0 1 2 P 2
Varus A 1 0 1 3 0 0 X 2
Vayne AT 0 1 0 0 1 0 P 3
Veigar M 0 0 1 1 2 0 M 3
Velkoz SM 0 0 1 3 0 0 M 2
Vex M 2 0 1 0 2 0 M 2
Vi J 3 0 2 0 0 1 P 2
Viego J 1 0 1 0 0 1 P 2
Viktor M 0 0 0 2 2 0 M 3
Vladimir MT 1 1 0 0 0 0 M 3
Volibear TJ 2 1 1 0 0 2 X 1
Warwick JT 2 0 2 0 0 2 X 1
Xayah A 0 0 0 0 2 0 P 2
Xerath MS 0 0 1 3 1 0 M 2
XinZhao J 2 0 1 0 0 1 P 1
Yasuo MT 2 1 0 0 1 0 P 2
Yone MT 2 1 0 0 0 0 X 3
Yorick T 0 3 0 0 0 1 P 2
Yunara A 0 0 0 1 1 0 P 3
Yuumi S 0 0 0 0 2 0 M 3
Zaahen T 2 2 0 0 0 2 P 2
Zac J 3 0 1 0 1 3 M 2
Zed M 0 1 3 0 0 0 P 2
Zeri A 1 0 0 1 0 0 P 3
Ziggs MA 0 1 0 3 2 0 M 2
Zilean SM 0 0 0 1 3 0 M 3
Zoe M 0 0 3 3 0 0 M 2
Zyra S 0 0 1 2 2 0 M 2
`;

const DB = {};
for (const line of RAW.trim().split('\n')) {
  const [id, roles, e, s, c, p, d, f, dmg, scale] = line.trim().split(/\s+/);
  DB[id] = { roles: roles.split(''), e: +e, s: +s, c: +c, p: +p, d: +d, f: +f, dmg, scale: +scale };
}

const clamp = (v) => Math.max(0, Math.min(3, v));

// Estimation pour un champion inconnu de la base (ex. sortie récente).
function guess(ch) {
  let e = 0, s = 0, c = 0, p = 0, d = 0, f = 0, scale = 2;
  const roles = [];
  for (const t of ch.tags ?? []) {
    if (t === 'Tank') { e += 2; f += 3; roles.push('T'); }
    if (t === 'Fighter') { e += 1; s += 1; f += 1; roles.push('T'); }
    if (t === 'Mage') { p += 2; d += 1; roles.push('M'); }
    if (t === 'Marksman') { p += 1; d += 1; scale = 3; roles.push('A'); }
    if (t === 'Support') { d += 2; roles.push('S'); }
    if (t === 'Assassin') { c += 2; roles.push('M'); }
  }
  const dmg = (ch.info?.magic ?? 0) > (ch.info?.attack ?? 0) ? 'M' : 'P';
  return {
    roles: [...new Set(roles.length ? roles : ['M'])],
    e: clamp(e), s: clamp(s), c: clamp(c), p: clamp(p), d: clamp(d), f: clamp(f), dmg, scale, guessed: true
  };
}

function profileFor(champ) {
  return { ...(DB[champ.id] ?? guess(champ)) };
}

return { DB, profileFor };
})();

M["synergy"] = (function () {
// Synergies entre champions d'une même équipe, avec le MÉCANISME de chaque combo.
// Sources : feuille "Composition" de l'utilisateur, duos bot / jungle-support conseillés,
// combos connus, et règles générales (balle d'Orianna, atterrissage de Galio, projections + Yasuo/Yone…).
// Chaque synergie : { v (force), kind (type), title (titre court), why (explication), src }
const { COACH } = M["coachdata"];
const { fr, supPref } = M["coach_fr"];
const KINDS = {
  ulti: { label: 'Synergie d’ultime', color: '#c8aa6e' },
  cc: { label: 'Contrôles en chaîne', color: '#5b8cff' },
  dive: { label: 'Plongée / first target', color: '#ff6b4a' },
  peel: { label: 'Protection du carry', color: '#5fe39a' },
  lane: { label: 'Duo de lane', color: '#46c8ff' },
  jgl: { label: 'Jungle + support', color: '#b65cff' },
  macro: { label: 'Macro', color: '#8a93a8' }
};

// ---- Combos détaillés (ta feuille + combos connus) ----
// [a, b, kind, force, titre, explication, source]
const COMBOS = [
  // Feuille "Composition"
  ['MonkeyKing', 'Orianna', 'ulti', 1.7, 'Cyclone + Onde de choc', 'Orianna pose la balle sur Wukong ; il plonge avec Cyclone (ultime) et projette tout le monde en l’air, Orianna enchaîne Onde de choc au même endroit : double contrôle de zone sur toute leur équipe.', 'ta feuille'],
  ['JarvanIV', 'Orianna', 'ulti', 1.7, 'Cataclysme + Onde de choc', 'Balle sur Jarvan, il entre avec Drapeau + Lance (E+Q), enferme leur équipe dans Cataclysme ; Onde de choc tombe au centre de l’arène : personne ne peut sortir.', 'ta feuille'],
  ['Nocturne', 'Orianna', 'ulti', 1.7, 'Paranoïa + balle', 'Paranoïa coupe leur vision, Nocturne fonce sur le carry avec la balle d’Orianna : Onde de choc arrive depuis l’obscurité, impossible à anticiper. First target garanti.', 'ta feuille'],
  ['XinZhao', 'Orianna', 'ulti', 1.6, 'Charge + Onde de choc', 'Balle sur Xin Zhao qui charge (E) la backline ; son ultime repousse les autres et isole le carry. En défense, Xin peel aussi avec son ultime : compo dive ou peel selon le fight.', 'ta feuille'],
  ['Ambessa', 'Orianna', 'ulti', 1.6, 'Dashes d’Ambessa + balle', 'Balle sur Ambessa (top ou jungle) : ses dashes et son ultime (attrape et supprime la cible) amènent la balle au cœur du fight, Onde de choc pour tout ceux autour.', 'ta feuille'],
  ['Camille', 'Galio', 'ulti', 1.7, 'Ultimatum + Héros en approche', 'Camille isole sa cible avec Ultimatum Hextech ; Galio atterrit dessus avec Héros en approche puis provoque (W) : la cible est enfermée, provoquée, et ne peut ni fuir ni être aidée. Sécurise un kill.', 'ta feuille'],
  ['JarvanIV', 'Galio', 'ulti', 1.6, 'Cataclysme + atterrissage', 'Jarvan enferme la cible dans Cataclysme, Galio atterrit dans l’arène et provoque tout le monde à l’intérieur : contrôle très long pour tuer en early-mid game.', 'ta feuille'],
  ['Ambessa', 'Galio', 'ulti', 1.6, 'Attrape + atterrissage', 'Ambessa attrape la cible avec son ultime, Galio suit avec Héros en approche et provoque : la cible attrapée ne peut plus s’échapper.', 'ta feuille'],
  ['Diana', 'Yasuo', 'cc', 1.5, 'Lune décroissante + Tornade', 'Diana regroupe leur équipe avec son ultime ; la Tornade (Q3) de Yasuo touche tout le monde d’un coup et ouvre Dernier souffle sur plusieurs cibles.', 'ta feuille'],
  ['Malphite', 'Yasuo', 'ulti', 1.8, 'Force imparable + Dernier souffle', 'Force imparable projette toute leur équipe en l’air : Yasuo déclenche Dernier souffle immédiatement sur tous ceux touchés. Le combo de teamfight le plus fort pour Yasuo.', 'ta feuille'],
  ['Ambessa', 'Vi', 'dive', 1.5, 'Double plongée', 'Vi verrouille la cible avec son ultime (imparable), Ambessa suit avec ses dashes et son ultime : first target garanti sur le carry adverse.', 'ta feuille'],
  ['Viego', 'Syndra', 'cc', 1.4, 'Étourdissement + resets', 'Syndra étourdit (E) et burst la première cible, Viego reset sur chaque kill et vole le corps : chaîne de picks dans le fight.', 'ta feuille'],
  ['KSante', 'Vi', 'dive', 1.5, 'Éjection + verrou', 'L’ultime de K’Santé éjecte la cible derrière sa propre équipe, Vi la verrouille avec son ultime : le carry est isolé de ses alliés.', 'ta feuille'],
  ['Ambessa', 'Akali', 'dive', 1.3, 'Isoler puis finir', 'Ambessa sort la cible de son équipe, Akali la finit dans son linceul (W) où personne ne la voit.', 'ta feuille'],
  ['KSante', 'Akali', 'dive', 1.3, 'Éjection + linceul', 'K’Santé éjecte la cible hors de son équipe, Akali la tue dans son linceul : pick sûr.', 'ta feuille'],
  ['Jinx', 'Lulu', 'peel', 1.6, 'Hyper-carry protégée', 'Lulu rend Jinx intouchable : bouclier (E), Vitesse d’attaque (W) et ultime contre les plongeurs. Jinx enchaîne ses resets (Excitation) sans mourir.', 'ta feuille'],
  ['Yunara', 'Lulu', 'peel', 1.6, 'Hyper-carry protégée', 'Lulu boost Yunara (W) et la sauve des plongeurs avec son ultime : l’ADC tape librement en fond de fight.', 'ta feuille'],
  ['Poppy', 'JarvanIV', 'cc', 1.4, 'Mur garanti', 'Jarvan crée un mur (Cataclysme ou Drapeau), Poppy y plaque la cible (E) : étourdissement garanti, engage early très fort.', 'ta feuille'],
  ['Kaisa', 'Neeko', 'dive', 1.4, 'Explosion + plongée', 'L’ultime de Neeko immobilise un groupe, Kai’Sa plonge avec son ultime sur la cible marquée : engage bot très létal.', 'ta feuille'],
  ['Kindred', 'Galio', 'macro', 1.2, 'Pick + suivi global', 'Kindred marque et chasse une cible, Galio arrive de n’importe où avec son ultime pour la sécuriser, et Kindred protège le fight avec son ultime.', 'ta feuille'],
  ['Yone', 'Sejuani', 'cc', 1.5, 'Glacier + Destin scellé', 'L’ultime de Sejuani étourdit la zone, Yone dash avec son ultime et projette tout le monde : engage en chaîne, first target.', 'ta feuille'],
  ['Rumble', 'Sejuani', 'cc', 1.4, 'Zone bloquée', 'Sejuani bloque leur équipe avec son ultime, Rumble pose Égaliseur dessus : énormes dégâts de zone sur des cibles immobiles.', 'ta feuille'],
  ['Rumble', 'Yone', 'cc', 1.3, 'Zone bloquée', 'Yone projette le groupe avec son ultime, Égaliseur de Rumble les brûle pendant qu’ils ne peuvent pas bouger.', 'ta feuille'],
  ['Sejuani', 'Leona', 'cc', 1.4, 'Engage en chaîne', 'Leona engage avec Éruption solaire, Sejuani enchaîne Glacier : leur équipe reste contrôlée plusieurs secondes.', 'ta feuille'],
  ['Yone', 'Leona', 'cc', 1.3, 'Engage en chaîne', 'Leona étourdit la zone avec son ultime, Yone entre derrière avec Destin scellé : chaîne de contrôles.', 'ta feuille'],
  // Combos connus
  ['Xayah', 'Rakan', 'lane', 1.6, 'Duo des amants', 'Rakan et Xayah se donnent des bonus mutuels : Rakan engage, Xayah suit avec ses plumes, et Rakan peut revenir vers elle de plus loin (W/E).', 'combo connu'],
  ['Kalista', 'Rell', 'ulti', 1.6, 'Pacte + Rell', 'Kalista lance Rell dans leur équipe avec Pacte (son ultime) : Rell atterrit et déclenche son engage (ultime/W) au milieu de la backline.', 'combo connu'],
  ['Kalista', 'Alistar', 'ulti', 1.5, 'Pacte + Concassage', 'Alistar est lancé par Pacte et atterrit avec Concassage (Q) : projection de toute la zone.', 'combo connu'],
  ['Kalista', 'Taric', 'ulti', 1.4, 'Pacte + invulnérabilité', 'Kalista lance Taric, son ultime rend les alliés invulnérables pendant l’engage.', 'combo connu'],
  ['Orianna', 'Malphite', 'ulti', 1.6, 'Force imparable + balle', 'Balle sur Malphite : Force imparable et Onde de choc tombent au même endroit, toute leur équipe est contrôlée.', 'combo connu'],
  ['Orianna', 'Hecarim', 'ulti', 1.5, 'Charge + balle', 'Hecarim charge dans la backline avec la balle d’Orianna : son ultime fait fuir, Onde de choc les ramène.', 'combo connu'],
  ['Orianna', 'Vi', 'ulti', 1.5, 'Verrou + balle', 'Vi verrouille le carry avec la balle sur elle : Onde de choc frappe le carry et ses protecteurs.', 'combo connu'],
  ['Orianna', 'Rakan', 'ulti', 1.5, 'Grande entrée + balle', 'Rakan plonge (W) avec la balle : projection et charme suivis de l’Onde de choc.', 'combo connu'],
  ['MasterYi', 'Taric', 'peel', 1.4, 'Yi invulnérable', 'Taric relie Yi (E) et le rend invulnérable avec son ultime pendant qu’il reset sur les kills.', 'combo connu'],
  ['Zeri', 'Lulu', 'peel', 1.4, 'Hyper-carry protégée', 'Lulu donne vitesse et bouclier à Zeri qui court autour du fight.', 'combo connu'],
  ['Zeri', 'Yuumi', 'peel', 1.3, 'Hyper-carry protégée', 'Yuumi rend Zeri très dure à tuer en late.', 'combo connu'],
  ['Twitch', 'Lulu', 'peel', 1.4, 'Embuscade boostée', 'Lulu boost Twitch (W) à la sortie de son invisibilité : il fond l’équipe adverse avec son ultime.', 'combo connu'],
  ['KogMaw', 'Lulu', 'peel', 1.5, 'Hyper-carry protégée', 'Lulu rend Kog’Maw intouchable : il tape de très loin avec Bio-arcane en sécurité.', 'combo connu'],
  ['Jhin', 'Zyra', 'cc', 1.2, 'Contrôles à distance', 'Les racines de Zyra préparent le W de Jhin (immobilisation) et son ultime.', 'combo connu'],
  ['Lucian', 'Nami', 'lane', 1.4, 'Trades explosifs', 'Le E de Nami sur Lucian ajoute des dégâts et ralentissements à chaque tir : trades très forts niveau 2-3.', 'combo connu'],
  ['Lucian', 'Braum', 'lane', 1.3, 'Passif de Braum', 'Les doubles tirs de Lucian appliquent vite le passif de Braum : étourdissement presque à chaque trade.', 'combo connu'],
  ['Ashe', 'Sejuani', 'cc', 1.2, 'Ralentissements = étourdissements', 'Les ralentissements d’Ashe déclenchent le passif de Sejuani (Permafrost) : étourdissements en chaîne.', 'combo connu'],
  ['Kennen', 'Sejuani', 'cc', 1.3, 'Engage de zone', 'Sejuani bloque le groupe, Kennen entre avec Maelström : toute leur équipe est étourdie.', 'combo connu'],
  ['Amumu', 'MissFortune', 'ulti', 1.5, 'Malédiction + Barrage', 'Amumu immobilise leur équipe avec son ultime, Miss Fortune canalise Barrage sans être interrompue.', 'combo connu'],
  ['Leona', 'MissFortune', 'ulti', 1.4, 'Éruption + Barrage', 'Leona étourdit la zone, Miss Fortune canalise Barrage sur des cibles immobiles.', 'combo connu']
];

// Champions qui portent bien la balle d'Orianna / qu'on suit avec Galio (plongeurs)
const BALL_CARRIERS = new Set(['MonkeyKing', 'JarvanIV', 'Nocturne', 'XinZhao', 'Ambessa', 'Vi', 'Malphite', 'Hecarim', 'Rakan', 'Diana',
  'Camille', 'Sejuani', 'Zac', 'Rell', 'Alistar', 'Nautilus', 'Leona', 'Skarner', 'Kennen', 'Irelia', 'LeeSin', 'Volibear', 'Warwick', 'Briar']);
const GALIO_TARGET = new Set(['Camille', 'Vi', 'Nocturne', 'JarvanIV', 'Ambessa', 'XinZhao', 'Hecarim', 'LeeSin', 'Diana', 'Irelia',
  'Rakan', 'Leona', 'Nautilus', 'Rell', 'Warwick', 'Briar', 'Skarner', 'Volibear', 'MonkeyKing', 'Kindred', 'Pantheon', 'TwistedFate']);
// Projections en l'air utilisables par Yasuo / Yone, avec le sort
const KNOCKUP = {
  Malphite: 'Force imparable (R)', Alistar: 'Concassage (Q)', Rakan: 'Grande entrée (W)', Rell: 'son W', MonkeyKing: 'Cyclone (R)',
  JarvanIV: 'Drapeau + Lance (E+Q)', Gragas: 'Coup de bide (E)', Nautilus: 'Charge des profondeurs (R)', Ornn: 'Appel du Dieu forgeron (R)',
  Zac: 'Bond élastique (E)', Vi: 'Assaut et batterie (R)', Janna: 'Tourbillon (Q)', LeeSin: 'Rage du dragon (R)', Kalista: 'Pacte (R)',
  Sejuani: 'Assaut arctique (Q)', Skarner: 'son ultime', Poppy: 'Garde-fou (R)', Yone: 'Destin scellé (R)', Yasuo: 'Tornade (Q3)',
  KSante: 'ses sorts', Ambessa: 'ses dashes', Aurora: 'son Q', Gnar: 'GNAR ! (R)', Tristana: 'Tir explosif (R) qui repousse', Thresh: 'Flagellation (E)'
};
const GLOBAL = { Shen: 'Rempart éternel', TwistedFate: 'Destinée', Galio: 'Héros en approche', Pantheon: 'Assaut céleste', Ryze: 'Distorsion', Nocturne: 'Paranoïa', Karthus: 'Requiem', Soraka: 'Souhait', Taliyah: 'Remparts tissés' };
const AOE = new Set(['Orianna', 'MissFortune', 'Kennen', 'Seraphine', 'Rumble', 'Neeko', 'Amumu', 'Galio', 'Sett', 'Hwei', 'Yasuo',
  'Yone', 'Annie', 'Brand', 'Fiddlesticks', 'Diana', 'Lillia', 'Sona', 'Azir', 'AurelionSol', 'Mel', 'Ziggs', 'Karthus']);
const KALISTA_SUPS = new Set(['Rell', 'Alistar', 'Taric', 'Nautilus', 'Leona', 'Thresh', 'Braum', 'Poppy', 'Rakan']);

const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
// ---- Interactions mécaniques (kits qui se déclenchent l'un l'autre) ----
// Champions qui enchaînent beaucoup d'attaques / d'effets à l'impact en peu de temps
const MULTI_HIT = { Belveth: 'ses attaques en rafale (E « Tourbillon »)', MasterYi: 'Frappe Alpha et ses attaques rapides', KogMaw: 'ses attaques bio-arcaniques', Kaisa: 'ses attaques rapides', Zeri: 'ses tirs rapides', Jinx: 'sa minigun', Twitch: 'ses attaques empoisonnées', Vayne: 'ses attaques rapides', Kalista: 'ses lances rapides', Kindred: 'ses attaques rapides', Xayah: 'ses plumes', Yunara: 'ses attaques rapides', Nilah: 'ses attaques et son Q', Jax: 'ses attaques (Riposte)', Fiora: 'ses attaques rapides', Katarina: 'son ultime Lotus mortel (applique les effets à l’impact)', Varus: 'ses attaques chargées', Sivir: 'son W qui rebondit', Aphelios: 'ses attaques', Gwen: 'ses coups de ciseaux', Viego: 'ses attaques', Briar: 'sa frénésie', Udyr: 'ses attaques', Warwick: 'ses attaques', Yasuo: 'ses Q et attaques', Yone: 'ses attaques', Tristana: 'ses attaques rapides' };
// Champions qui ralentissent de façon fiable (pour les combos « ralenti → immobilisé »)
const SLOWERS = { Ashe: 'chaque auto-attaque (Tir de givre)', Nasus: 'Dépérissement (W)', Lulu: 'Lance-étincelles (Q)', Zilean: 'Distorsion temporelle (E)', Sejuani: 'Courroux hivernal', Trundle: 'Pilier de glace', Nunu: 'boule de neige (W)', Varus: 'Corruption (E)', Ryze: 'Flux runique', Rumble: 'Électro-harpon (E)', Swain: 'Nevermove', Taliyah: 'Remparts tissés', Lissandra: 'Éclat de glace (Q)', Anivia: 'Gelure', Singed: 'Colle (W)', Cassiopeia: 'Miasme (W)', Karma: 'Flamme intérieure (Q)', Malphite: 'Fracas sismique', Zyra: 'Racines épineuses' };
function mechanics(x, y) {
  const out = [];
  if ((y.id === 'Braum') && MULTI_HIT[x.id]) out.push({ v: 1.4, kind: 'cc', title: 'Coups commotionnants', why: `Le passif de Braum se charge avec les attaques de ses alliés : ${x.name} pose les 4 marques très vite avec ${MULTI_HIT[x.id]}, la cible est étourdie presque à chaque engage.`, src: 'interaction de kits' });
  if ((y.id === 'Sejuani') && MULTI_HIT[x.id]) out.push({ v: 1.4, kind: 'cc', title: 'Gel permanent', why: `Le passif de Sejuani fait geler la cible avec les attaques des alliés proches : ${x.name} applique le Givre en un instant avec ${MULTI_HIT[x.id]}, et Sejuani déclenche l’étourdissement (E) en boucle.`, src: 'interaction de kits' });
  if (y.id === 'Seraphine' && SLOWERS[x.id] && x.id !== 'Seraphine') out.push({ v: 1.35, kind: 'cc', title: 'Ralenti → immobilisé', why: `${x.name} ralentit avec ${SLOWERS[x.id]} : le E de Séraphine (Coup de basse) enracine une cible déjà ralentie au lieu de la ralentir, et l’étourdit si elle est déjà immobilisée. Un seul E suffit à verrouiller la cible.`, src: 'interaction de kits' });
  if (y.id === 'Yuumi' && MULTI_HIT[x.id]) out.push({ v: 1.1, kind: 'peel', title: 'Yuumi sur un hyper-attaquant', why: `Yuumi s’attache à ${x.name} : soins et vitesse d’attaque pendant que ${MULTI_HIT[x.id]} déchire la cible, très difficile à tuer.`, src: 'interaction de kits' });
  if (y.id === 'Taric' && ['MasterYi', 'Ekko', 'Belveth', 'Kayn', 'Hecarim', 'JarvanIV', 'Vi', 'Nocturne'].includes(x.id)) out.push({ v: 1.2, kind: 'dive', title: 'Lien de Taric', why: `Taric se lie à ${x.name} (W) : son étourdissement part aussi de ${x.name}, et l’invulnérabilité (R) protège la plongée.`, src: 'interaction de kits' });
  return out;
}

const TABLE = new Map();
for (const [a, b, kind, v, title, why, src] of COMBOS) TABLE.set(key(a, b), { v, kind, title, why, src });

// Duo bot du guide (ADC + support)
const BOT = new Map();
for (const [adc, d] of Object.entries(COACH.adc)) {
  d.sup.forEach((s, i) => BOT.set(`${adc}|${s}`, { v: 1.4 - Math.min(i, 8) * 0.08, type: supPref(d.type), rank: i + 1 }));
}
// Duo jungle-support du guide : ne compte que si le champion est vraiment joué jungle
const JUNGLE = new Map();
for (const [jg, d] of Object.entries(COACH.jungle)) {
  d.sup.forEach((s, i) => JUNGLE.set(`${jg}|${s}`, { v: 0.9 - Math.min(i, 8) * 0.05, early: d.early, rank: i + 1 }));
}

// Rôle réel dans la draft (c.lane) quand on le connaît, sinon rôle principal du champion
const is = (c, r) => (c.lane ? c.lane === r : c.roles?.[0] === r);
// Synergie d'une paire (a, b = profils de champions) : la plus forte trouvée, avec son mécanisme.
// Les duos de lane (bot) et jungle-support ne comptent que si les champions jouent vraiment ces lanes.
function pair(a, b) {
  if (a.id === b.id) return null;
  const hits = [];
  let t = TABLE.get(key(a.id, b.id));
  if (t && t.kind === 'lane' && !((is(a, 'A') && is(b, 'S')) || (is(a, 'S') && is(b, 'A')))) t = null;
  if (t && t.kind === 'jgl' && !((is(a, 'J') && is(b, 'S')) || (is(a, 'S') && is(b, 'J')))) t = null;
  if (t) hits.push(t);
  for (const [x, y] of [[a, b], [b, a]]) {
    hits.push(...mechanics(x, y));
    const bt = is(x, 'A') && is(y, 'S') ? BOT.get(`${x.id}|${y.id}`) : null;
    if (bt) hits.push({ v: bt.v, kind: 'lane', title: 'Duo bot conseillé', why: `${y.name} fait partie des ${bt.rank <= 5 ? 'meilleurs supports' : 'supports conseillés'} de ${x.name} (n°${bt.rank} de sa liste ; ${x.name} préfère en général un support ${bt.type}) : la lane gagne ses trades et contrôle la vague pour le drake.`, src: 'duo conseillé' });
    const jg = JUNGLE.get(`${x.id}|${y.id}`);
    if (jg && is(x, 'J') && is(y, 'S')) hits.push({ v: jg.v, kind: 'jgl', title: 'Duo jungle-support', why: `${y.name} est un des meilleurs supports pour ${x.name} (n°${jg.rank}) : roams, vision et ganks synchronisés autour des objectifs.`, src: 'duo conseillé' });
    if (x.id === 'Orianna' && BALL_CARRIERS.has(y.id) && !t) hits.push({ v: 1.2, kind: 'ulti', title: 'Balle d’Orianna', why: `Orianna pose sa balle sur ${y.name} qui plonge : Onde de choc part du milieu de leur équipe.`, src: 'règle' });
    if (x.id === 'Galio' && GALIO_TARGET.has(y.id) && !t) hits.push({ v: 1.1, kind: 'ulti', title: 'Atterrissage de Galio', why: `Galio atterrit sur ${y.name} quand il engage (Héros en approche) puis provoque : la cible ne peut plus s’échapper.`, src: 'règle' });
    if ((x.id === 'Yasuo' || x.id === 'Yone') && KNOCKUP[y.id] && !t) hits.push({ v: 1.3, kind: 'ulti', title: 'Projection + ultime', why: `${y.name} projette en l’air avec ${KNOCKUP[y.id]} : ${x.name} déclenche son ultime sur tous les ennemis touchés.`, src: 'règle' });
    if (x.id === 'Kalista' && KALISTA_SUPS.has(y.id) && is(x, 'A') && is(y, 'S') && !t) hits.push({ v: 1.2, kind: 'ulti', title: 'Pacte de Kalista', why: `Kalista lance ${y.name} dans leur équipe avec son ultime : engage depuis une distance imprévisible.`, src: 'règle' });
    if (GLOBAL[x.id] && y.s >= 3) hits.push({ v: 0.8, kind: 'macro', title: 'Ulti global + split', why: `${y.name} split en side lane, ${x.name} le rejoint avec ${GLOBAL[x.id]} : 2v1 ou 4v4 ailleurs. Moins rentable dans la méta actuelle où le split paie moins.`, src: 'règle' });
    if (is(y, 'A') && y.scale === 3 && is(x, 'S') && x.d >= 3 && x.f < 2 && !t) hits.push({ v: 0.9, kind: 'peel', title: 'Hyper-carry protégé', why: `${x.name} protège ${y.name} (boucliers, soins, désengage) jusqu’à son pic de puissance en late.`, src: 'règle' });
    if (x.e >= 3 && x.f >= 2 && AOE.has(y.id) && !t) hits.push({ v: 0.7, kind: 'cc', title: 'Engage + zone', why: `${x.name} engage et regroupe, ${y.name} enchaîne ses dégâts de zone sur des cibles contrôlées.`, src: 'règle' });
  }
  if (!hits.length) return null;
  hits.sort((x, y) => y.v - x.v);
  const best = hits[0];
  const others = hits.slice(1).filter((h) => h.title !== best.title).map((h) => h.title);
  return { ...best, extra: [...new Set(others)] };
}

// Toutes les paires synergiques d'une équipe
function teamSynergy(team) {
  const pairs = [];
  for (let i = 0; i < team.length; i++)
    for (let j = i + 1; j < team.length; j++) {
      const p = pair(team[i], team[j]);
      if (p) pairs.push({ a: team[i], b: team[j], ...p });
    }
  pairs.sort((x, y) => y.v - x.v);
  // rendements décroissants : la 3e, 4e paire comptent moins
  const total = pairs.reduce((s, p, i) => s + p.v * (i < 2 ? 1 : 0.5), 0);
  return { total, pairs };
}

// Bonus de synergie qu'apporte un candidat à une équipe
function synergyWith(cand, team) {
  let v = 0;
  const why = [], list = [];
  for (const m of team) {
    const p = pair(cand, m);
    if (p) { v += p.v; why.push(`${m.name} : ${p.title}`); list.push({ with: m, ...p }); }
  }
  list.sort((a, b) => b.v - a.v);
  return { v, why, list };
}

return { KINDS, pair, teamSynergy, synergyWith };
})();

window.DraftLabData = {
  version: "2.50.0",
  profileFor: M.champdb.profileFor, DB: M.champdb.DB,
  pair: M.synergy.pair, teamSynergy: M.synergy.teamSynergy, synergyWith: M.synergy.synergyWith, KINDS: M.synergy.KINDS,
  COACH: M.coachdata.COACH, fr: M.coach_fr.fr
};
})();
