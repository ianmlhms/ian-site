#!/usr/bin/env node
/* Runs every flow (scripts/flows/*.mjs) against a local server with Supabase mocked, in power mode (lib.mjs: no video, the
 * headless shell on Metal, 3D flows at half pixels and 30 fps). A flow that fails is run once more at full quality with a
 * video (see lib.mjs for where videos go); the summary shows both results.
 *
 *   node scripts/flows/run_all.mjs                 # all flows
 *   node scripts/flows/run_all.mjs friends slf     # only flows whose name contains one of the words
 *   FLOW_SHOTS_DIR=/tmp/shots node scripts/flows/run_all.mjs   # also save step screenshots (at real pixels)
 *   FLOW_POWER=0 node scripts/flows/run_all.mjs    # the setup from before: video of every flow, Chrome for Testing, full pixels
 *
 * Exit code 0 = every flow passed (a flow that failed only in power mode and passed at full quality counts as passed,
 * with a warning in the summary). */
import { launchBrowser, powerDefault, rerunFull, runFlow, startServer, summaryLines, videoDir } from "./lib.mjs";
import { flow as newGroup } from "./messenger_new_group.mjs";
import { flow as addMember } from "./messenger_add_member.mjs";
import { flow as mediaCache } from "./messenger_media_cache.mjs";
import { flow as friendsAdd } from "./friends_add.mjs";
import { flow as geldPage } from "./geld_page.mjs";
import { flow as vir } from "./vir.mjs";
import { flow as slfRound } from "./slf_round.mjs";
import { flow as onlineBEnglish } from "./online_b_english.mjs";
import { flow as arcadePad } from "./arcade_pad.mjs";
import { flow as countJs } from "./count_js.mjs";
import { flow as trailPages } from "./trail_pages.mjs";
import { flow as hotels } from "./hotels.mjs";
import { flow as leaderboardTags } from "./leaderboard_tags.mjs";
import { flow as adminOnlineNotice } from "./admin_online_notice.mjs";
import { flow as adminKartSaves } from "./admin_kart_saves.mjs";
import { flow as ccSigninHint } from "./cc_signin_hint.mjs";
import { flow as accountCheck } from "./account_check.mjs";
import { flow as quickLogin } from "./quick_login.mjs";
import { flow as profilePage } from "./profile_page.mjs";
import { flow as clientCommands } from "./client_commands.mjs";
import { flow as inboxCloud } from "./inbox_cloud.mjs";

import { flow as arcadeWeeklyStreak } from "./arcade_weekly_streak.mjs";
import { flow as idleRebirthHalloween } from "./idle_rebirth_halloween.mjs";
import { flow as idleMoreContent } from "./idle_more_content.mjs";
import { flow as idleSoftcap } from "./idle_softcap.mjs";
import { flow as idleLiveGift } from "./idle_live_gift.mjs";
import { flow as idleResetSafety } from "./idle_reset_safety.mjs";
import { flow as leaderboardBigScores } from "./leaderboard_big_scores.mjs";
import { flow as driveMadLevels } from "./drive_mad_levels.mjs";

import { flow as lang } from "./lang.mjs";
import { flow as busTycoon } from "./bus_tycoon.mjs";

import { flow as paketExpress } from "./paket_express.mjs";
import { flow as kartLetzebuerg } from "./kart_letzebuerg.mjs";
import { flow as kartLetzebuergMp } from "./kart_letzebuerg_mp.mjs";
import { flow as kartLetzebuergArcade } from "./kart_letzebuerg_arcade.mjs";
import { flow as kartIpadStart } from "./kart_ipad_start.mjs";
import { flow as englishKart, flowDuo as englishDuo } from "./english_kart_duo.mjs";   // 3 Dec 2026: English for Kart Lëtzebuerg + pong, tank-wars, fighters, air-hockey, duo-pad
import { flow as small3dIpadStart } from "./small3d_ipad_start.mjs";

import { flow as mpLobbyConnect4 } from "./mp_lobby_connect4.mjs";
import { flow as mpLobbySlf } from "./mp_lobby_slf.mjs";
import { flow as mpLobbyQuick } from "./mp_lobby_quick.mjs";
import { flow as mpLobbyGames } from "./mp_lobby_games.mjs";
import { flow as mpLobbyColor } from "./mp_lobby_color.mjs";
import { flow as montecarlo } from "./montecarlo.mjs";
import { flow as mpLobbyParty } from "./mp_lobby_party.mjs";
import { flow as mpLobbyArcade } from "./mp_lobby_arcade.mjs";
import { flow as mpLobbyRoulette } from "./mp_lobby_roulette.mjs";
import { flow as mpLobbyBlackjack } from "./mp_lobby_blackjack.mjs";
import { flow as onlineAEnglish } from "./online_a_english.mjs";
import { flow as onlineCEnglish } from "./online_c_english.mjs";
import { flow as onlineGames } from "./online_games.mjs";

import { flow as invitePop } from "./invite_pop.mjs";
import { flow as invitesLight } from "./invite_pop_light.mjs";
import { flow as testMode } from "./test_mode.mjs";
import { flow as cloudSaveMerge } from "./cloud_save_merge.mjs";
import { flow as idleClockEarnings } from "./idle_clock_earnings.mjs";
import { flow as mordsfall } from "./mordsfall.mjs";
import { flow as trainSim, tramFlow as trainSimTram, directionFlow as trainSimDirection, menusFlow as trainSimMenus } from "./train_sim.mjs";
import { flow as trainSimAudio } from "./train_sim_audio.mjs";
import { flow as trainSimTouch } from "./train_sim_touch.mjs";
import { flow as trainSimOverlap } from "./train_sim_overlap.mjs";
import { flow as trainSimCareerLock } from "./train_sim_career_lock.mjs";
import { flow as trainSimResumeCloud } from "./train_sim_resume_cloud.mjs";
import { flow as trainSimWorld } from "./train_sim_world.mjs";
import { flow as trainSimRoutes } from "./train_sim_routes.mjs";
import { flow as trainSimAbroad } from "./train_sim_abroad.mjs";
import { flow as trainSimTramHoles } from "./train_sim_tram_holes.mjs";
import { flow as trainSimTiming } from "./train_sim_timing.mjs";
import { flow as trainSimExpress } from "./train_sim_express.mjs";
import { flow as trainSimStock } from "./train_sim_stock.mjs";
import { flow as trainSimCab } from "./train_sim_cab.mjs";
import { flow as trainSimLesson } from "./train_sim_lesson.mjs";
import { flow as trainSimIncidents } from "./train_sim_incidents.mjs";
import { flow as trainSimOverbridges } from "./train_sim_overbridges.mjs";
import { flow as trainSimIpadStart } from "./train_sim_ipad_start.mjs";
import { flow as fouerWorld } from "./fouer_world.mjs";
import { flow as fouerModels } from "./fouer_models.mjs";
import { flow as fouerBigModels } from "./fouer_big_models.mjs";
import { flow as fouerGame } from "./fouer_game.mjs";
import { flow as fouerMigration } from "./fouer_migration.mjs";
import { flow as fouerWalk } from "./fouer_walk.mjs";
import { flow as fouerRides } from "./fouer_rides.mjs";
import { flow as fouerLaunch } from "./fouer_launch.mjs";
import { flow as fouerAccess } from "./fouer_access.mjs";
import { flow as fouerIpadStart } from "./fouer_ipad_start.mjs";
import { flow as mtbWorld } from "./mtb_world.mjs";
import { flow as mtbHoles } from "./mtb_holes.mjs";
import { flow as mtbRide } from "./mtb_ride.mjs";
import { flow as mtbTrails } from "./mtb_trails.mjs";
import { flow as mtbMenu } from "./mtb_menu.mjs";
import { flow as mtbTouch } from "./mtb_touch.mjs";
import { flow as mtbSmooth } from "./mtb_smooth.mjs";
import { flow as skiGame } from "./ski.mjs";
import { flow as skiIpadStart } from "./ski_ipad_start.mjs";
import { flow as skiResorts } from "./ski_resorts.mjs";
import { flow as skiCount } from "./ski_count.mjs";
import { flow as skiMp } from "./ski_mp.mjs";
import { flow as skiChallenges } from "./ski_challenges.mjs";
import { flow as skiPark } from "./ski_park.mjs";
import { flow as skiFreeride } from "./ski_freeride.mjs";
import { flow as skiLift } from "./ski_lift.mjs";
import { flow as skiRideDown } from "./ski_ride_down.mjs";          // ride down (Via Lattea Cesana)
import { flow as skiLiftMap } from "./ski_lift_map.mjs";          // the piste map on a lift ride (28 Nov)
import { flow as skiMidstation } from "./ski_midstation.mjs";      // mid stations: Hei erausgoen / Weiderfueren (28 Nov)
import { flow as skiBoarding } from "./ski_boarding.mjs";           // easier boarding (the catchment, walked in)
import { flow as skiStandingLift } from "./ski_standing_lift.mjs";  // 28 Nov 2026: drag lifts / carpets: skis on the snow, no teleport
import { flow as skiSkis } from "./ski_skis.mjs";
import { flow as skiRuins } from "./ski_ruins.mjs";            // lift ruins (closed lifts stand as ruins: Moncrons, Via Lattea)
import { flow as skiPaintedMap } from "./ski_painted_map.mjs";   // the painted piste map (Via Lattea test, 28 Nov 2026)
import { flow as skiQuality } from "./ski_quality.mjs";        // Grafik: a manual pick is final, Automatesch one level at a time (28 Nov 2026)
import { flow as skiMissingPistes } from "./ski_missing_pistes.mjs";  // 28 Nov: missing official pistes added without a re-bake
import { flow as skiOfficial } from "./ski_official.mjs";        // 28 Nov: lifts + pistes follow the official piste maps (Livigno, Davos, Laax, Sölden)
import { flow as skiSnowboard } from "./ski_snowboard.mjs";      // 28 Nov 2026: the snowboard
import { flow as skiTricks } from "./ski_tricks.mjs";            // 1 Dec 2026: trick keys, forgiving landings, switch / twin tips, the gear switch
import { flow as skiGoals } from "./ski_goals.mjs";            // goals + badges per ski area
import { flow as skiDaily } from "./ski_daily.mjs";            // the daily challenge
import { flow as skiLiftsAll } from "./ski_lifts_all.mjs";          // R7-B: every lift of every resort (long: ~15-25 min)
import { flow as skiWebkit } from "./ski_webkit.mjs";                // R7-A: WebKit / Safari picture + ground
import { flow as skiLook7d } from "./ski_look7d.mjs";            // R7-D: the look on all five resorts
import { flow as skiMpInvite } from "./ski_mp_invite.mjs";
import { flow as skiMpCode } from "./ski_mp_code.mjs";
import { flow as skiMpSpectate } from "./ski_mp_spectate.mjs";   // 28 Nov: a latecomer watches a running race
import { flow as skiMpFreeride } from "./ski_mp_freeride.mjs";   // R7-D: the online free ride
import { flow as skiTeleport } from "./ski_teleport.mjs";        // R7-C
import { flow as skiSpawn } from "./ski_spawn.mjs";
import { flow as skiFirstPerson } from "./ski_firstperson.mjs";
import { flow as skiReplay } from "./ski_replay.mjs";
import { flow as skiReplayOnline } from "./ski_replay_online.mjs";      // 28 Nov 2026: «Replay» on the online race results
import { flow as skiResume } from "./ski_resume.mjs";                        // 29 Nov 2026: «Weiderfueren» (a saved run per resort)
import { flow as skiPortrait } from "./ski_portrait.mjs";                   // 30 Nov 2026: iPad portrait, all resorts + the compact chip
import { flow as skiDailyGuide } from "./ski_daily_guide.mjs";             // 29 Nov 2026: the Dagesfuerderung guide
import { flow as skiBus } from "./ski_bus.mjs";                             // 29 Nov 2026: bus / train stops + the transfer step of the Navigatioun
import { flow as skiPhoneLayout } from "./ski_phone_layout.mjs";          // 1 Dec 2026: phone HUD: no overlapping controls, slim nav chip
import { flow as skiEnglish } from "./ski_english.mjs";   // 3 Dec 2026: Ski Alpen in English
import { flow as skiNav } from "./ski_nav.mjs";                             // 29 Nov 2026: Navigatioun (route engine + guidance + map UI)
import { flow as skiDailyBoard } from "./ski_daily_board.mjs";             // 28 Nov 2026: the Dagesfuerderung board
import { flow as skiDistanceBoard } from "./ski_distance_board.mjs";     // 28 Nov 2026: the Wäitste Skifuerer board (lifetime km)
import { flow as skiNpcCarpet } from "./ski_npc_carpet.mjs";               // 28 Nov 2026: beginners on the magic carpets
import { flow as skiPhoto } from "./ski_photo.mjs";
import { flow as skiSound } from "./ski_sound.mjs";
import { flow as skiAvalanche } from "./ski_avalanche.mjs";
import { flow as skiCourse } from "./ski_course.mjs";
import { flow as skiNpc } from "./ski_npc.mjs";              // the other skiers
import { flow as skiModules } from "./ski_modules.mjs";      // import map: module hashes, deploy with a full cache
import { flowMtb as mtbModules, flowFouer as fouerModules } from "./game_modules.mjs";   // import maps of MTB + Schueberfouer: module hashes, deploy with a full cache
import { flow as mtbIpadStart } from "./mtb_ipad_start.mjs";
import { flow as mtbQuality } from "./mtb_quality.mjs";           // Grafik: a manual pick is final, Automatesch one level at a time (28 Nov 2026)
import { flow as gameCache } from "./game_cache.mjs";
import { flow as halloween } from "./halloween.mjs";
import { flow as homePage } from "./home_page.mjs";
import { flow as arcadeFeature } from "./arcade_feature.mjs";
import { flow as advent } from "./advent.mjs";
import { flow as webcamArcade, flowCamera as webcamArcadeCamera, flowPortrait as webcamArcadePortrait } from "./webcam_arcade.mjs";
import { flow as burger } from "./burger.mjs";
import { flow as savesReload } from "./saves_reload.mjs";
import { flow as mpEndScreens } from "./mp_end_screens.mjs";
import { flow as leaveMessages } from "./leave_messages.mjs";
import { flow as cloudSaveLate } from "./cloud_save_late.mjs";
import { flow as smallEnglish } from "./small_english.mjs";
import { flow as surfTutorial } from "./surf_tutorial.mjs";                // 2 Dec 2026: Surf Spot first-time guide
import { flowSurf as surfEn, flowMtb as mtbEn, flowWebcam as webcamEn } from "./english_games_a.mjs";   // 3 Dec 2026: English in Surf Spot, MTB, Kamera-Arcade
import { flow as surfHuman } from "./surf_human.mjs";                     // 4 Dec 2026: Surf Spot played like a human (the bugs of the human bug hunt)
import { flow as surf } from "./surf.mjs";                              // 2 Dec 2026: Surf Spot (paddle, take-off, ride, air, wipeout, boards, touch layout, hub)
import { flow as wou, flowDesktop as wouDesktop } from "./wou.mjs";                // 5 Dec 2026: Wou ass dat? (rounds, walking, map sheet, daily board, anti-cheat, desktop, hub)

const ALL = [vir, lang, homePage, montecarlo, arcadeFeature, advent, webcamArcade, webcamArcadeCamera, webcamArcadePortrait, gameCache, halloween, mtbWorld, mtbHoles, mtbRide, mtbTrails, mtbMenu, mtbTouch, mtbSmooth, mtbIpadStart, mtbQuality, skiGame, skiIpadStart, skiResorts, skiCount, skiMp, skiChallenges, skiPark, skiFreeride, skiLift, skiRideDown, skiLiftMap, skiPaintedMap, skiMidstation, skiBoarding, skiStandingLift, skiSkis, skiRuins, skiOfficial, skiMissingPistes, skiQuality, skiSnowboard, skiTricks, skiGoals, skiDaily, skiDailyGuide, skiPortrait, skiPhoneLayout, skiEnglish, skiResume, skiNav, skiBus, skiLiftsAll, skiWebkit, skiLook7d, skiMpFreeride, skiMpInvite, skiMpCode, skiMpSpectate, skiTeleport, skiSpawn, skiFirstPerson, skiSound, skiReplay, skiReplayOnline, skiDailyBoard, skiDistanceBoard, skiNpcCarpet, skiPhoto, skiAvalanche, skiCourse, skiNpc, skiModules, mtbModules, fouerModules, fouerWorld, fouerModels, fouerBigModels, fouerGame, fouerMigration, fouerWalk, fouerRides, fouerAccess, fouerLaunch, fouerIpadStart, invitePop, invitesLight, mpLobbyConnect4, mpLobbySlf, mpLobbyQuick, mpLobbyGames, mpLobbyColor, mpLobbyParty, mpLobbyArcade, mpLobbyRoulette, mpLobbyBlackjack, mpEndScreens, leaveMessages, cloudSaveLate, onlineAEnglish, onlineCEnglish, onlineGames, onlineBEnglish, trainSim, trainSimTram, trainSimDirection, trainSimMenus, trainSimAudio, trainSimTouch, trainSimOverlap, trainSimCareerLock, trainSimResumeCloud, trainSimWorld, trainSimRoutes, trainSimAbroad, trainSimTramHoles, trainSimIncidents, trainSimLesson, trainSimCab, trainSimStock, trainSimTiming, trainSimExpress, trainSimOverbridges, trainSimIpadStart, paketExpress, kartLetzebuerg, kartLetzebuergMp, kartLetzebuergArcade, clientCommands, inboxCloud, busTycoon, newGroup, addMember, mediaCache, friendsAdd, geldPage, slfRound, arcadePad, countJs, trailPages, hotels, leaderboardTags, adminOnlineNotice, adminKartSaves, ccSigninHint, accountCheck, quickLogin, profilePage, arcadeWeeklyStreak, idleRebirthHalloween, idleMoreContent, idleSoftcap, idleLiveGift, idleResetSafety, leaderboardBigScores, driveMadLevels, testMode, cloudSaveMerge, idleClockEarnings, mordsfall, kartIpadStart, englishKart, englishDuo, small3dIpadStart, burger, savesReload, smallEnglish, surf, surfTutorial, surfHuman, surfEn, mtbEn, webcamEn, wou, wouDesktop];
const words = process.argv.slice(2);
const flows = words.length ? ALL.filter((f) => words.some((w) => (w.startsWith("=") ? f.name === w.slice(1) : f.name.includes(w)))) : ALL;      // "=name": exactly that flow
if (!flows.length) { console.error(`No flow matches: ${words.join(", ")}\nAvailable: ${ALL.map((f) => f.name).join(", ")}`); process.exit(2); }

const power = powerDefault();
const [browser, { server, origin }] = await Promise.all([launchBrowser({ fullChromium: flows.some(flow => flow.fullChromium), power }), startServer()]);
const results = [];
try {
  for (const flow of flows) results.push(await runFlow(flow, { browser, origin, power }));
} finally {
  await browser.close();
  server.close();
}
// after the shared browser is closed (memory): each power-mode failure once more at full quality, with video
for (const [i, r] of results.entries()) {
  if (!r.ok && r.power) results[i] = await rerunFull(flows[i], r);
}

console.log("\n──────── flows ────────");
for (const r of results) console.log(summaryLines(r).join("\n"));
const failed = results.filter((r) => !r.ok).length;
const powerOnly = results.filter((r) => r.rerun && r.ok).map((r) => r.name);
if (powerOnly.length) console.log(`WARN  failed only in power mode: ${powerOnly.join(", ")}`);
const videos = results.filter((r) => r.video).length;
const mode = power ? "power mode (FLOW_POWER=0 = video + full quality)" : "full quality";
console.log(`${results.length - failed}/${results.length} passed · ${mode} · ${videos ? `${videos} video(s) in ${videoDir()}` : "no videos"}`);
process.exit(failed ? 1 : 0);
