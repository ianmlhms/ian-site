/* Kart Lëtzebuerg — texts (lb default, en; de table is unused). KL.t(key, {vars}) */
(function () {
  'use strict';
  const KL = window.KL;
  const TXT = {
    lb: {
      title: 'Kart Lëtzebuerg', tagline: "Drift duerch d'Stad, schnapp d'Boxen a gewënn d'Rennen.",
      play: 'Rennen', playDesc: 'Solo géint 7 Bots', gp: 'Grand Prix', gpDesc: '4 Rennen, Punkten', tt: 'Zäitfueren', ttDesc: 'Géint däin Geescht', online: 'Online', onlineDesc: 'Mat Frënn',
      track: 'Streck', weather: 'Wieder', difficulty: 'Schwieregkeet', driver: 'Fuerer', laps: 'Ronnen', start: 'Lass!', back: 'Zréck', soon: 'Kënnt geschwënn',
      w_random: 'Zoufall', w_day: 'Dag', w_sunset: 'Sonnenënnergang', w_night: 'Nuecht', w_rain: 'Reen', w_fog: 'Niwwel', w_snow: 'Schnéi',
      d_easy: 'Einfach', d_normal: 'Mëttel', d_hard: 'Schwéier',
      t_villehaute: 'Uewerstad', t_geeschterschlass: 'Geeschterschlass',
      t_villehaute_d: 'Gëlle Fra, Kathedral an Place Guillaume II duerch d\'Alstad', t_geeschterschlass_d: 'En ale Schlass am Niwwel: Kierfecht, Käerbessen a Fliedermais',
      t_kirchberg: 'Kierchbierg', t_grund: 'Gronn & Corniche', t_belval: 'Esch-Belval',
      t_kirchberg_d: 'Avenue Kennedy, Philharmonie a rout Bréck iwwer d\'Pfaffendall', t_grund_d: 'Vun der Corniche erof an de Gronn, laanscht d\'Alzette an de Bock', t_belval_d: 'Héichiewen, Rockhal an d\'Uni op der alter Schmelz',
      t_zockerland: 'Zockerland', t_aisbierg: 'Äisbierg', t_vulkan: 'Feierbierg',
      t_zockerland_d: 'Schockelasfloss, Bretzelsbou a Kuchebierg: eng séiss Streck', t_aisbierg_d: 'Vum Wanterduerf mat Gromperekichelcher duerch d\'Äisgrott an iwwer d\'Schanz', t_vulkan_d: 'Glënneg Lava, Feierfontainen a Sprénk iwwer d\'Lavaflëss',
      cup_letzebuerg: 'Lëtzebuerg Cup', cup_fantasy: 'Fantasy Cup',
      lap: 'Ronn', place: 'Plaz', time: 'Zäit', best: 'Beschte', speed: 'km/h', go: 'LASS!', wrong: 'Falsch Richtung!', lastlap: 'Lescht Ronn!', newbest: 'Nei Bestzäit!',
      item_oil: 'Uelleg', item_orb: 'Kugel', item_rocket: 'Rakéit', item_shield: 'Schëld', item_boost: 'Turbo', item_boost3: '3× Turbo', item_comet: 'Komet',
      cometWarn: 'Komet kënnt!', rocketStart: 'Rakéitestart!',
      pause: 'Paus', resume: 'Weiderfueren', restart: 'Nei starten', quit: 'Zréck an de Menü', quality: 'Grafik', q_auto: 'Automatesch', q_low: 'Niddreg', q_medium: 'Mëttel', q_high: 'Héich',
      sound: 'Toun', sound_on: 'Toun un', sound_off: 'Toun aus', language: 'Sprooch', reset: 'Zréck op d\'Strooss',
      results: 'Resultat', raceTime: 'Rennzäit', bestLap: 'Beschte Ronn', again: 'Nach eng Kéier', menu: 'Menü', calc: 'Resultater gi berechent…',
      you: 'Du', dnf: 'net fäerdeg', cut: 'Ofkierzung',
      controls: 'Pfeiltasten / WASD fueren · Leertaste Drift · E Objet · R Reset · P Paus · C Wieder',
      touchHint: 'Lénks wëschen = steieren',
      btn_drift: 'Drift', btn_item: 'Objet', btn_brake: 'Brems', btn_gas: 'Gas',
      loading: 'Lueden…', engineError: "Den 3D-Motor konnt net starten. Probéier d'Säit nei ze lueden.",
      place1: '1.', fin: 'Am Zil!', hintDrift: 'Halt Drift an dréi: laang drifte gëtt e Turbo.', changeWeather: 'Wieder änneren',
    },
    de: {
      title: 'Kart Lëtzebuerg', tagline: 'Driftе durch die Stadt, schnapp dir die Boxen und gewinne das Rennen.',
      play: 'Rennen', playDesc: 'Solo gegen 7 Bots', gp: 'Grand Prix', gpDesc: '4 Rennen, Punkte', tt: 'Zeitfahren', ttDesc: 'Gegen deinen Geist', online: 'Online', onlineDesc: 'Mit Freunden',
      track: 'Strecke', weather: 'Wetter', difficulty: 'Schwierigkeit', driver: 'Fahrer', laps: 'Runden', start: 'Los!', back: 'Zurück', soon: 'Kommt bald',
      w_random: 'Zufall', w_day: 'Tag', w_sunset: 'Sonnenuntergang', w_night: 'Nacht', w_rain: 'Regen', w_fog: 'Nebel', w_snow: 'Schnee',
      d_easy: 'Leicht', d_normal: 'Mittel', d_hard: 'Schwer',
      t_villehaute: 'Oberstadt', t_geeschterschlass: 'Geisterschloss',
      t_villehaute_d: 'Gëlle Fra, Kathedrale und Place Guillaume II durch die Altstadt', t_geeschterschlass_d: 'Ein altes Schloss im Nebel: Friedhof, Kürbisse und Fledermäuse',
      t_kirchberg: 'Kirchberg', t_grund: 'Grund & Corniche', t_belval: 'Esch-Belval',
      t_kirchberg_d: 'Avenue Kennedy, Philharmonie und die rote Brücke über das Pfaffenthal', t_grund_d: 'Von der Corniche hinab in den Grund, an der Alzette und dem Bock entlang', t_belval_d: 'Hochöfen, Rockhal und Uni auf dem alten Stahlwerk-Gelände',
      t_zockerland: 'Zuckerland', t_aisbierg: 'Eisberg', t_vulkan: 'Feuerberg',
      t_zockerland_d: 'Schokoladenfluss, Brezelbogen und ein Tortenberg: eine süsse Strecke', t_aisbierg_d: 'Vom Winterdorf mit Gromperekichelcher durch die Eishöhle und über die Schanze', t_vulkan_d: 'Glühende Lava, Feuerfontänen und Sprünge über Lavaströme',
      cup_letzebuerg: 'Luxemburg-Cup', cup_fantasy: 'Fantasy-Cup',
      lap: 'Runde', place: 'Platz', time: 'Zeit', best: 'Beste', speed: 'km/h', go: 'LOS!', wrong: 'Falsche Richtung!', lastlap: 'Letzte Runde!', newbest: 'Neue Bestzeit!',
      item_oil: 'Öl', item_orb: 'Kugel', item_rocket: 'Rakete', item_shield: 'Schild', item_boost: 'Turbo', item_boost3: '3× Turbo', item_comet: 'Komet',
      cometWarn: 'Komet im Anflug!', rocketStart: 'Raketenstart!',
      pause: 'Pause', resume: 'Weiterfahren', restart: 'Neu starten', quit: 'Zurück zum Menü', quality: 'Qualität', q_auto: 'Auto', q_low: 'Niedrig', q_medium: 'Mittel', q_high: 'Hoch',
      sound: 'Ton', sound_on: 'Ton an', sound_off: 'Ton aus', language: 'Sprache', reset: 'Zurück auf die Straße',
      results: 'Ergebnis', raceTime: 'Rennzeit', bestLap: 'Beste Runde', again: 'Noch einmal', menu: 'Menü', calc: 'Ergebnisse werden berechnet…',
      you: 'Du', dnf: 'nicht im Ziel', cut: 'Abkürzung',
      controls: 'Pfeiltasten / WASD fahren · Leertaste Drift · E Item · R Reset · P Pause · C Wetter',
      touchHint: 'Links wischen = lenken',
      btn_drift: 'Drift', btn_item: 'Item', btn_brake: 'Bremse', btn_gas: 'Gas',
      loading: 'Die Stadt wird aufgebaut…', engineError: 'Die 3D-Engine konnte nicht starten. Lade die Seite neu.',
      place1: '1.', fin: 'Im Ziel!', hintDrift: 'Halte Drift und lenke: langes Driften gibt einen Turbo.', changeWeather: 'Wetter ändern',
    },
    en: {
      title: 'Kart Lëtzebuerg', tagline: 'Drift through the city, grab the boxes and win the race.',
      play: 'Race', playDesc: 'Solo against 7 bots', gp: 'Grand Prix', gpDesc: '4 races, points', tt: 'Time trial', ttDesc: 'Against your ghost', online: 'Online', onlineDesc: 'With friends',
      track: 'Track', weather: 'Weather', difficulty: 'Difficulty', driver: 'Driver', laps: 'Laps', start: 'Go!', back: 'Back', soon: 'Coming soon',
      w_random: 'Random', w_day: 'Day', w_sunset: 'Sunset', w_night: 'Night', w_rain: 'Rain', w_fog: 'Fog', w_snow: 'Snow',
      d_easy: 'Easy', d_normal: 'Normal', d_hard: 'Hard',
      t_villehaute: 'Uewerstad', t_geeschterschlass: 'Ghost Castle',
      t_villehaute_d: 'Gëlle Fra, the cathedral and Place Guillaume II through the old town', t_geeschterschlass_d: 'An old castle in the fog: graveyard, pumpkins and bats',
      t_kirchberg: 'Kierchbierg', t_grund: 'Gronn & Corniche', t_belval: 'Esch-Belval',
      t_kirchberg_d: 'Avenue Kennedy, the Philharmonie and the red bridge over the Pfaffenthal valley', t_grund_d: 'From the Corniche down into the Grund, along the Alzette and the Bock', t_belval_d: 'Blast furnaces, the Rockhal and the university on the old steelworks site',
      t_zockerland: 'Candy Land', t_aisbierg: 'Ice Mountain', t_vulkan: 'Fire Mountain',
      t_zockerland_d: 'A chocolate river, a pretzel arch and a layer-cake mountain: the sweet circuit', t_aisbierg_d: 'From the winter village with Gromperekichelcher through the ice cave and over the ski jump', t_vulkan_d: 'Glowing lava, fire geysers and jumps over lava rivers',
      cup_letzebuerg: 'Luxembourg Cup', cup_fantasy: 'Fantasy Cup',
      lap: 'Lap', place: 'Place', time: 'Time', best: 'Best', speed: 'km/h', go: 'GO!', wrong: 'Wrong way!', lastlap: 'Final lap!', newbest: 'New best!',
      item_oil: 'Oil', item_orb: 'Orb', item_rocket: 'Rocket', item_shield: 'Shield', item_boost: 'Boost', item_boost3: '3× Boost', item_comet: 'Comet',
      cometWarn: 'Comet incoming!', rocketStart: 'Rocket start!',
      pause: 'Pause', resume: 'Resume', restart: 'Restart', quit: 'Back to menu', quality: 'Quality', q_auto: 'Auto', q_low: 'Low', q_medium: 'Medium', q_high: 'High',
      sound: 'Sound', sound_on: 'Sound on', sound_off: 'Sound off', language: 'Language', reset: 'Back on the road',
      results: 'Results', raceTime: 'Race time', bestLap: 'Best lap', again: 'Race again', menu: 'Menu', calc: 'Calculating results…',
      you: 'You', dnf: 'did not finish', cut: 'Shortcut',
      controls: 'Arrow keys / WASD drive · Space drift · E item · R reset · P pause · C weather',
      touchHint: 'Swipe on the left to steer',
      btn_drift: 'Drift', btn_item: 'Item', btn_brake: 'Brake', btn_gas: 'Gas',
      loading: 'Building the city…', engineError: 'The 3D engine could not start. Reload the page.',
      place1: '1st', fin: 'Finished!', hintDrift: 'Hold drift and steer: long drifts give a boost.', changeWeather: 'Change weather',
    },
  };
  const ON = {
    lb: {
      onlineDesc: 'Bis zu 8 Kärelen', olTitle: 'Online', olName: 'Däin Numm', olCreate: 'Lobby opmaachen', olCreateD: 'Du bass Host a wiels d\'Streck', olJoin: 'Matmaachen', olCode: 'Code vun de Frënn', olQuick: 'Schnellspill', olQuickD: 'Direkt an eng oppen Lobby',
      olHint: 'Bots fëllen déi fräi Plazen. Zum Matspillen brauchs de keen Account.', olBack: 'Zréck',
      lobby: 'Lobby', lbCode: 'Code', lbCopy: 'Link kopéieren', lbCopied: 'Link kopéiert!', lbInvite: '＋ Leit derbäisetzen', lbPlayers: 'Spiller', lbPublic: 'Oppe fir Schnellspill',
      lbReady: 'Prett!', lbNotReady: 'Net méi prett', lbStart: 'Rennen starten', lbLeave: 'Verloossen', lbWaitHost: 'Waart bis den Host d\'Rennen start…', lbWaitReady: 'Waart op déi aner Spiller…',
      lbPrivacy: 'Online-Rennen ginn mat de Spillernimm gespäichert.', lbHost: 'Host', lbBots: 'Bots fëllen op bis 8', lbSolo: 'Nach keen do — d\'Bots fueren mat.',
      pReady: 'prett', pWait: 'net prett', pConn: 'verbënnt…', pSlow: 'Lues Verbindung', pAway: 'ewech',
      nvConnecting: 'Verbindung mam Server…', nvFindLobby: 'Sich eng Lobby…', nvCreating: 'Lobby gëtt opgemaach…', nvJoining: 'Trëtt der Lobby bäi…', nvLinking: 'Verbënnt d\'Spiller…', nvLoading: 'Streck lued… ({n}/{m})', nvStarting: 'Rennen fänkt un…',
      eNoServer: 'Online-Modus ass grad net erreechbar.', eNoRtc: 'Dësen Browser ënnerstëtzt kee Live-Spill (WebRTC).', eNotFound: 'Dës Lobby gëtt et net (méi). Kuck de Code nach eng Kéier no oder frot den Host.', eFull: 'D\'Lobby ass voll (8 Spiller). Frot den Host, ob een Plaz mécht, oder probéier et no dem Rennen.', eLocked: 'Dat Rennen start grad. Waart een Ament a probéier et nach eng Kéier.',
      eConn: 'Keng Verbindung méiglech (Firewall oder Schoul-WLAN?). Probéier et nach eng Kéier oder wiesselt op en anert Netz / Hotspot.', eHostGone: 'Den Host huet d\'Lobby zougemaach.', eKicked: 'Du goufs aus der Lobby geholl.', eRelayOff: 'Keng direkt Verbindung — Relay ass ausgeschalt.',
      rHostLeft: 'Den Host ass fort. {n} hëlt iwwer.', specWatching: 'Zoukucken', specLeader: 'Féierenden', specNext: 'Du kucks zou. An der nächster Ronn fuers du mat.', lbYouHost: 'De Host ass fort. Du bass elo den Host.', rEnded: 'De Host ass fort — d\'Rennen ass eriwwer.', rYouNewHost: 'Den Host ass fort. Du féiers d\'Rennen weider.', rLeft: '{n} huet d\'Rennen verlooss.', rLost: 'D\'Verbindung ass ofgebrach.', lbLate: 'Dat leschte Rennen ass nach um Enn. Du bass an der nächster Ronn mat dobäi.', eRelayCap: 'Däin Relay-Kontingent fir dëst Rennen ass opgebraucht — kuck, ob du an e besseren WLAN/Hotspot kënns, a probéier et nach eng Kéier.', rReplaced: 'Däi Spill huet gehaangen — en anere Spiller ass Host ginn. D\'Rennen leeft ouni dech weider.', rLag: 'Host luckelt…', rAway: 'Du warst ewech — d\'Rennen ass weidergaangen.', rSlow: 'Lues Verbindung',
      waitOthers: 'Waart op déi aner… ({n}/{m} am Zil)', backLobby: 'Zréck an d\'Lobby', pickTitle: 'Leit derbäisetzen', signInInvite: 'Mell dech un, fir Leit anzelueden.', signInBtn: 'Umellen', pickOk: 'Invitéieren', pickN: '{n} invitéieren', pickWho: 'Wien soll derbäi sinn?', pickPh: 'Numm sichen', pickNone: 'Nach keen ausgewielt.', pickNoMatch: 'Keen fonnt.', pickRemove: 'Ewechhuelen', pickFriends: 'Frënn', pickRecent: 'Rezent Spiller', invSent: '{n} invitéiert.', invAlready: '{name} ass scho invitéiert.', invNotAllowed: '{name} ass net verfügbar.', invUnknown: '{name} gouf net fonnt.', invRate: 'Zevill Invitatiounen — probéier et gläich nach eng Kéier.', invUnavailable: 'Invitéieren ass nach net verfügbar. Deel de Link.', inviteFail: 'Invitatioun ass net ukomm. Deel de Link.', signInFrame: 'Mell dech op ian.lu un, fir Leit anzelueden — oder deel de Link.', invTag: 'invitéiert', close: 'Zoumaachen',
      resultsOnline: 'Resultat', rank: 'Plaz',
    },
    de: {
      onlineDesc: 'Bis zu 8 Fahrer', olTitle: 'Online', olName: 'Dein Name', olCreate: 'Lobby erstellen', olCreateD: 'Du bist Host und wählst die Strecke', olJoin: 'Beitreten', olCode: 'Code von Freunden', olQuick: 'Schnellspiel', olQuickD: 'Direkt in eine offene Lobby',
      olHint: 'Bots füllen freie Plätze auf. Zum Mitspielen brauchst du keinen Account.', olBack: 'Zurück',
      lobby: 'Lobby', lbCode: 'Code', lbCopy: 'Link kopieren', lbCopied: 'Link kopiert!', lbInvite: '＋ Leute hinzufügen', lbPlayers: 'Spieler', lbPublic: 'Offen für Schnellspiel',
      lbReady: 'Bereit!', lbNotReady: 'Doch nicht bereit', lbStart: 'Rennen starten', lbLeave: 'Verlassen', lbWaitHost: 'Warte, bis der Host das Rennen startet…', lbWaitReady: 'Warte auf die anderen Spieler…',
      lbPrivacy: 'Online-Rennen werden mit den Spielernamen gespeichert.', lbHost: 'Host', lbBots: 'Bots füllen bis 8 auf', lbSolo: 'Noch niemand da — die Bots fahren mit.',
      pReady: 'bereit', pWait: 'nicht bereit', pConn: 'verbindet…', pSlow: 'Langsame Verbindung', pAway: 'weg',
      nvConnecting: 'Verbinde mit dem Server…', nvFindLobby: 'Suche eine Lobby…', nvCreating: 'Lobby wird erstellt…', nvJoining: 'Trete der Lobby bei…', nvLinking: 'Verbinde die Spieler…', nvLoading: 'Strecke lädt… ({n}/{m})', nvStarting: 'Rennen beginnt…',
      eNoServer: 'Der Online-Modus ist gerade nicht erreichbar.', eNoRtc: 'Dieser Browser unterstützt kein Live-Spiel (WebRTC).', eNotFound: 'Diese Lobby gibt es nicht (mehr). Prüf den Code oder frag den Host.', eFull: 'Die Lobby ist voll (8 Spieler). Frag den Host, ob jemand Platz macht, oder versuch es nach dem Rennen.', eLocked: 'Das Rennen startet gerade. Warte einen Moment und versuch es nochmal.',
      eConn: 'Keine Verbindung möglich (Firewall oder Schul-WLAN?). Versuch es nochmal oder wechsle auf ein anderes Netz / einen Hotspot.', eHostGone: 'Der Host hat die Lobby geschlossen.', eKicked: 'Du wurdest aus der Lobby entfernt.', eRelayOff: 'Keine direkte Verbindung — der Relay ist ausgeschaltet.',
      rHostLeft: 'Der Host ist weg. {n} übernimmt.', specWatching: 'Zuschauen', specLeader: 'Führender', specNext: 'Du schaust zu. Im nächsten Rennen fährst du mit.', lbYouHost: 'Der Host ist weg. Du bist jetzt der Host.', rEnded: 'Der Host ist weg — das Rennen ist vorbei.', rYouNewHost: 'Der Host ist weg. Du führst das Rennen weiter.', rLeft: '{n} hat das Rennen verlassen.', rLost: 'Die Verbindung ist abgebrochen.', lbLate: 'Das letzte Rennen läuft noch aus. Du bist im nächsten Rennen dabei.', eRelayCap: 'Dein Relay-Kontingent für dieses Rennen ist aufgebraucht — versuch ein besseres WLAN oder einen Hotspot und starte neu.', rReplaced: 'Dein Spiel hat gehangen — ein anderer Spieler ist Host geworden. Das Rennen läuft ohne dich weiter.', rLag: 'Host ruckelt…', rAway: 'Du warst weg — das Rennen ging weiter.', rSlow: 'Langsame Verbindung',
      waitOthers: 'Warte auf die anderen… ({n}/{m} im Ziel)', backLobby: 'Zurück zur Lobby', pickTitle: 'Leute hinzufügen', signInInvite: 'Melde dich an, um Leute einzuladen.', signInBtn: 'Anmelden', pickOk: 'Einladen', pickN: '{n} einladen', pickWho: 'Wer soll dabei sein?', pickPh: 'Namen suchen', pickNone: 'Noch niemand ausgewählt.', pickNoMatch: 'Niemand gefunden.', pickRemove: 'Entfernen', pickFriends: 'Freunde', pickRecent: 'Zuletzt gespielt mit', invSent: '{n} eingeladen.', invAlready: '{name} ist schon eingeladen.', invNotAllowed: '{name} ist nicht verfügbar.', invUnknown: '{name} wurde nicht gefunden.', invRate: 'Zu viele Einladungen — versuch es gleich nochmal.', invUnavailable: 'Einladen ist noch nicht verfügbar. Teile den Link.', inviteFail: 'Die Einladung ist nicht angekommen. Teile den Link.', signInFrame: 'Melde dich auf ian.lu an, um Leute einzuladen — oder teile den Link.', invTag: 'eingeladen', close: 'Schließen',
      resultsOnline: 'Ergebnis', rank: 'Platz',
    },
    en: {
      onlineDesc: 'Up to 8 racers', olTitle: 'Online', olName: 'Your name', olCreate: 'Create lobby', olCreateD: 'You host and pick the track', olJoin: 'Join', olCode: 'Code from a friend', olQuick: 'Quick match', olQuickD: 'Straight into an open lobby',
      olHint: 'Bots fill the empty slots. No account needed to play.', olBack: 'Back',
      lobby: 'Lobby', lbCode: 'Code', lbCopy: 'Copy link', lbCopied: 'Link copied!', lbInvite: '＋ Add people', lbPlayers: 'Players', lbPublic: 'Open for quick match',
      lbReady: 'Ready!', lbNotReady: 'Not ready', lbStart: 'Start race', lbLeave: 'Leave', lbWaitHost: 'Waiting for the host to start the race…', lbWaitReady: 'Waiting for the other players…',
      lbPrivacy: 'Online races are saved with the player names.', lbHost: 'Host', lbBots: 'Bots fill up to 8', lbSolo: 'Nobody here yet — the bots race along.',
      pReady: 'ready', pWait: 'not ready', pConn: 'connecting…', pSlow: 'Slow connection', pAway: 'away',
      nvConnecting: 'Connecting to the server…', nvFindLobby: 'Looking for a lobby…', nvCreating: 'Creating the lobby…', nvJoining: 'Joining the lobby…', nvLinking: 'Linking the players…', nvLoading: 'Loading the track… ({n}/{m})', nvStarting: 'Race is starting…',
      eNoServer: 'Online mode is not reachable right now.', eNoRtc: 'This browser does not support live play (WebRTC).', eNotFound: 'That lobby does not exist (any more). Check the code or ask the host.', eFull: 'The lobby is full (8 players). Ask the host to make room, or try again after the race.', eLocked: 'The race is just starting. Wait a moment and try again.',
      eConn: 'No connection possible (firewall or school Wi-Fi?). Try again, or switch to another network / a hotspot.', eHostGone: 'The host closed the lobby.', eKicked: 'You were removed from the lobby.', eRelayOff: 'No direct connection, and the relay is switched off.',
      rHostLeft: 'The host left. {n} takes over.', specWatching: 'Watching', specLeader: 'Leader', specNext: 'You are watching. You race in the next round.', lbYouHost: 'The host left. You are the host now.', rEnded: 'The host left, so the race is over.', rYouNewHost: 'The host left. You are running the race now.', rLeft: '{n} left the race.', rLost: 'The connection dropped.', lbLate: 'The last race is still finishing. You are in the next one.', eRelayCap: 'Your relay allowance for this race is used up. Try a better Wi-Fi or a hotspot and join again.', rReplaced: 'Your game froze and another player became the host. The race goes on without you.', rLag: 'Host lagging…', rAway: 'You were away, the race went on without you.', rSlow: 'Slow connection',
      waitOthers: 'Waiting for the others… ({n}/{m} finished)', backLobby: 'Back to lobby', pickTitle: 'Add people', signInInvite: 'Sign in to invite people.', signInBtn: 'Sign in', pickOk: 'Invite', pickN: 'Invite {n}', pickWho: 'Who should join?', pickPh: 'Search a name', pickNone: 'Nobody picked yet.', pickNoMatch: 'Nobody found.', pickRemove: 'Remove', pickFriends: 'Friends', pickRecent: 'Played with recently', invSent: '{n} invited.', invAlready: '{name} is already invited.', invNotAllowed: '{name} is not available.', invUnknown: '{name} was not found.', invRate: 'Too many invitations — try again in a moment.', invUnavailable: 'Inviting is not available yet. Share the link instead.', inviteFail: 'The invitation did not go through. Share the link instead.', signInFrame: 'Sign in on ian.lu to invite people, or share the link.', invTag: 'invited', close: 'Close',
      resultsOnline: 'Results', rank: 'Place',
    },
  };
  /* Grand Prix, time trial, records and leaderboards (phase 3) */
  const GP = {
    lb: {
      cup: 'Cup', cupDesc: '{n} Rennen', gpRace: 'Rennen {n}/{m}', gpTable: 'Grand Prix Stand', gpFinal: 'Grand Prix Resultat', gpNext: 'Nächst Rennen', gpWon: 'Grand Prix gewonnen! 🏆', gpRank: 'Du bass {n}. am Grand Prix', gpPts: 'Pkt', gpTotal: 'Total',
      gpPlace: '{n}. Plaz: +{p} Punkten', gpLeave: 'Grand Prix verloossen', gpWins: '{n} GP-Siger',
      ttGhost: 'Däi Geescht', ttNoGhost: 'Nach kee Geescht: fuer eng séier Ronn!', ttAhead: 'virun dem Geescht', ttBehind: 'hannert dem Geescht', ttLaps: 'Rondenzäiten', ttBest: 'Bestzäit',
      newBestLap: 'Nei perséinlech Bestzäit (Ronn)!', newBestRace: 'Nei perséinlech Bestzäit (Rennen)!', yourBest: 'Däi Rekord', bestLapShort: 'Ronn', bestRaceShort: 'Rennen',
      boards: 'Ranglëschten', bdOpen: 'Ranglëscht weisen', bd_lap: 'Beschte Ronn', bd_race: 'Beschte Rennzäit', bd_gp: 'GP-Siger', bdClose: 'Zoumaachen',
      lbMode: 'Modus', lbModeRace: 'Rennen', lbModeGp: 'Grand Prix', lbCup: 'Cup',
    },
    de: {
      cup: 'Cup', cupDesc: '{n} Rennen', gpRace: 'Rennen {n}/{m}', gpTable: 'Grand-Prix-Stand', gpFinal: 'Grand-Prix-Ergebnis', gpNext: 'Nächstes Rennen', gpWon: 'Grand Prix gewonnen! 🏆', gpRank: 'Du bist {n}. im Grand Prix', gpPts: 'Pkt', gpTotal: 'Gesamt',
      gpPlace: '{n}. Platz: +{p} Punkte', gpLeave: 'Grand Prix verlassen', gpWins: '{n} GP-Siege',
      ttGhost: 'Dein Geist', ttNoGhost: 'Noch kein Geist: fahr eine schnelle Runde!', ttAhead: 'vor dem Geist', ttBehind: 'hinter dem Geist', ttLaps: 'Rundenzeiten', ttBest: 'Bestzeit',
      newBestLap: 'Neue persönliche Bestzeit (Runde)!', newBestRace: 'Neue persönliche Bestzeit (Rennen)!', yourBest: 'Däi Rekord', bestLapShort: 'Runde', bestRaceShort: 'Rennen',
      boards: 'Bestenlisten', bdOpen: 'Bestenliste zeigen', bd_lap: 'Beste Runde', bd_race: 'Beste Rennzeit', bd_gp: 'GP-Siege', bdClose: 'Schließen',
      lbMode: 'Modus', lbModeRace: 'Rennen', lbModeGp: 'Grand Prix', lbCup: 'Cup',
    },
    en: {
      cup: 'Cup', cupDesc: '{n} races', gpRace: 'Race {n}/{m}', gpTable: 'Grand Prix standings', gpFinal: 'Grand Prix result', gpNext: 'Next race', gpWon: 'Grand Prix won! 🏆', gpRank: 'You finished the Grand Prix in place {n}', gpPts: 'pts', gpTotal: 'Total',
      gpPlace: 'Place {n}: +{p} points', gpLeave: 'Leave Grand Prix', gpWins: '{n} GP wins',
      ttGhost: 'Your ghost', ttNoGhost: 'No ghost yet: drive a fast lap!', ttAhead: 'ahead of the ghost', ttBehind: 'behind the ghost', ttLaps: 'Lap times', ttBest: 'Best',
      newBestLap: 'New personal best (lap)!', newBestRace: 'New personal best (race)!', yourBest: 'Your record', bestLapShort: 'Lap', bestRaceShort: 'Race',
      boards: 'Leaderboards', bdOpen: 'Show leaderboard', bd_lap: 'Best lap', bd_race: 'Best race time', bd_gp: 'GP wins', bdClose: 'Close',
      lbMode: 'Mode', lbModeRace: 'Race', lbModeGp: 'Grand Prix', lbCup: 'Cup',
    },
  };
  for (const l in GP) Object.assign(TXT[l], GP[l]);
  for (const l in ON) Object.assign(TXT[l], ON[l]);
  TXT.de.tagline = 'Drifte durch die Stadt, schnapp dir die Boxen und gewinne das Rennen.';
  const clamp = (l) => (l === 'en' ? 'en' : 'lb');
  const siteLang = () => clamp(window.SiteLang ? window.SiteLang.get() : window.__pbLang);
  let lang = siteLang();
  const listeners = [];
  KL.lang = () => lang;
  KL.onLang = (fn) => { listeners.push(fn); };
  KL.setLang = (l) => {
    const next = clamp(l || siteLang());
    const changed = next !== lang;
    lang = next;
    document.documentElement.lang = lang;
    if (changed) listeners.forEach((fn) => { try { fn(lang); } catch (e) { console.warn('lang listener failed', e); } });
  };
  if (window.SiteLang) window.SiteLang.onChange((l) => KL.setLang(l));
  window.addEventListener('message', (e) => { if (e.data && e.data.__pbLang) KL.setLang(e.data.__pbLang); });
  KL.t = (key, vars) => {
    let s = (TXT[lang] && TXT[lang][key]) || TXT.en[key] || key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  };
  KL.copy = TXT;
  document.documentElement.lang = lang;
})();
