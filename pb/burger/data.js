/* Burger-Restaurant: every number and every text of the game. The simulation (sim.js) and the view (view.js) read only this. */
import {L} from "/pb/burger/lang.js?v=1";
export const VERSION = 1;   // save format version: unchanged since the game shipped (see save.js)

export const GAME_LIMITS = Object.freeze({
  maxDay: 20,
  maxCombo: 4,
  comboWindowMs: 3_000,
});

export const TIMING = Object.freeze({
  stepMs: 1000 / 60,          // one fixed simulation step
  maxFrameMs: 250,            // a longer frame (tab switch, slow device) is cut, the clock never jumps
  grillCookMs: 7_000,
  grillSpeedStepMs: 650,
  grillMinimumMs: 3_100,
  grillReadyMs: 10_000,       // time a cooked patty can wait before it burns
  grillGuardStepMs: 3_000,
  fryerCookMs: 8_000,
  fryerSpeedStepMs: 750,
  fryerMinimumMs: 3_500,
  fryerReadyMs: 12_000,
  drinkFillMs: 4_500,
  helperIntervalMs: 4_500,
  helperStepMs: 900,
  helperMinimumMs: 1_800,
  boostDurationMs: 6_000,
  boostLevelStepMs: 2_000,
  boostCooldownMs: 30_000,
  extraDayMs: 10_000,
  firstCustomerMs: 1_200,     // the first guest of a day is at the counter almost at once
  emptyCounterMs: 1_500,      // an empty counter never waits longer than this for the next guest
  freedSlotMs: 900,           // a guest who left is replaced after at least this
  discardWindowMs: 2_200,     // second tap on an unwanted tray item within this throws it away
});

/* label = the short word under the picture on an order card */
export const ITEMS = Object.freeze({
  burger:{id:"burger", get name() { return L("Burger", "Burger"); }, get label() { return L("Burger", "Burger"); }, value:18, kind:"burger"},
  cheeseburger:{id:"cheeseburger", get name() { return L("Cheeseburger", "Cheeseburger"); }, get label() { return L("Kéis", "Cheese"); }, value:24, kind:"burger"},
  greenBurger:{id:"greenBurger", get name() { return L("Zalot-Burger", "Lettuce burger"); }, get label() { return L("Zalot", "Lettuce"); }, value:25, kind:"burger"},
  tomatoBurger:{id:"tomatoBurger", get name() { return L("Tomate-Burger", "Tomato burger"); }, get label() { return L("Tomat", "Tomato"); }, value:25, kind:"burger"},
  deluxeBurger:{id:"deluxeBurger", get name() { return L("Burger mat allem", "Deluxe burger"); }, get label() { return L("Alles", "Deluxe"); }, value:34, kind:"burger"},
  doubleBurger:{id:"doubleBurger", get name() { return L("Duebel-Burger", "Double burger"); }, get label() { return L("Duebel", "Double"); }, value:38, kind:"burger"},
  fries:{id:"fries", get name() { return L("Fritten", "Fries"); }, get label() { return L("Fritten", "Fries"); }, value:14, kind:"side"},
  cola:{id:"cola", get name() { return L("Cola", "Cola"); }, get label() { return L("Cola", "Cola"); }, value:10, kind:"drink"},
  lemonade:{id:"lemonade", get name() { return L("Limonad", "Lemonade"); }, get label() { return L("Limonad", "Lemonade"); }, value:13, kind:"drink"},
  shake:{id:"shake", get name() { return L("Milkshake", "Milkshake"); }, get label() { return L("Shake", "Shake"); }, value:19, kind:"drink"},
});

export const RECIPES = Object.freeze([
  {id:"burger", day:1, patties:1, toppings:[]},
  {id:"cheeseburger", day:8, patties:1, toppings:["cheese"]},
  {id:"greenBurger", day:10, patties:1, toppings:["lettuce"]},
  {id:"tomatoBurger", day:12, patties:1, toppings:["tomato"]},
  {id:"deluxeBurger", day:14, patties:1, toppings:["cheese", "lettuce", "tomato"]},
  {id:"doubleBurger", day:16, patties:2, toppings:["cheese"]},
]);

export const TOPPINGS = Object.freeze([
  {id:"cheese", get name() { return L("Kéis", "Cheese"); }, key:"k"},
  {id:"lettuce", get name() { return L("Zalot", "Lettuce"); }, key:"z"},
  {id:"tomato", get name() { return L("Tomat", "Tomato"); }, key:"t"},
]);
export const DRINKS = Object.freeze(["cola", "lemonade", "shake"]);

export const UNLOCKS = Object.freeze({
  fries:3,
  cola:6,
  cheese:8,
  lettuce:10,
  tomato:12,
  lemonade:13,
  doubleBurger:16,
  shake:18,
});

/* One row per day: length, coin goal, mean gap between guests, patience, longest order.
 * Tuned (Nov 2026) with a simulated player that needs 0.6 / 0.9 / 1.2 s per tap and buys upgrades as it goes: guests come
 * often enough that the player's speed, not the door, limits the coins, and a goal is about 3/4 of what the 0.9 s player
 * earns that day (the old goals from day 6 on asked for more than a perfect player could earn). */
export const DAYS = Object.freeze([
  {day:1, durationSeconds:60, goal:70, arrivalMs:7000, patienceMs:32000, maxOrder:1},
  {day:2, durationSeconds:65, goal:105, arrivalMs:6850, patienceMs:31500, maxOrder:1},
  {day:3, durationSeconds:65, goal:145, arrivalMs:6650, patienceMs:31000, maxOrder:2},
  {day:4, durationSeconds:70, goal:190, arrivalMs:6500, patienceMs:30500, maxOrder:2},
  {day:5, durationSeconds:70, goal:235, arrivalMs:6350, patienceMs:30500, maxOrder:2},
  {day:6, durationSeconds:75, goal:270, arrivalMs:6150, patienceMs:30000, maxOrder:2},
  {day:7, durationSeconds:75, goal:295, arrivalMs:6000, patienceMs:29500, maxOrder:2},
  {day:8, durationSeconds:80, goal:330, arrivalMs:5800, patienceMs:29000, maxOrder:2},
  {day:9, durationSeconds:80, goal:355, arrivalMs:5650, patienceMs:28500, maxOrder:2},
  {day:10, durationSeconds:85, goal:400, arrivalMs:5500, patienceMs:28000, maxOrder:3},
  {day:11, durationSeconds:85, goal:440, arrivalMs:5300, patienceMs:28000, maxOrder:3},
  {day:12, durationSeconds:90, goal:475, arrivalMs:5150, patienceMs:27500, maxOrder:3},
  {day:13, durationSeconds:90, goal:500, arrivalMs:5000, patienceMs:27000, maxOrder:3},
  {day:14, durationSeconds:95, goal:530, arrivalMs:4800, patienceMs:26500, maxOrder:3},
  {day:15, durationSeconds:95, goal:560, arrivalMs:4650, patienceMs:26000, maxOrder:3},
  {day:16, durationSeconds:100, goal:585, arrivalMs:4450, patienceMs:25500, maxOrder:3},
  {day:17, durationSeconds:105, goal:610, arrivalMs:4300, patienceMs:25500, maxOrder:3},
  {day:18, durationSeconds:110, goal:650, arrivalMs:4150, patienceMs:25000, maxOrder:4},
  {day:19, durationSeconds:115, goal:675, arrivalMs:3950, patienceMs:24500, maxOrder:4},
  {day:20, durationSeconds:120, goal:700, arrivalMs:3800, patienceMs:24000, maxOrder:4},
]);

/* Upgrade ids and level counts are part of the save format (kit / int / prem): never rename or shorten them. */
export const KITCHEN_UPGRADES = Object.freeze([
  {id:"grillSlots", get name() { return L("Méi Plaz um Grill", "More space on the grill"); }, get description() { return L("Méi Fleesch gläichzäiteg broden.", "Cook more patties at once."); }, base:1, max:3, costs:[120, 380, 850]},
  {id:"grillSpeed", get name() { return L("Méi séier grillen", "Faster grilling"); }, get description() { return L("D'Fleesch gëtt méi séier fäerdeg.", "Patties are done faster."); }, base:0, max:4, costs:[90, 240, 520, 980]},
  {id:"burnGuard", get name() { return L("Schutz géint Verbrennen", "Burn guard"); }, get description() { return L("Fäerdegt Fleesch brauch méi laang, bis et verbrennt.", "Done patties take longer to burn."); }, base:0, max:3, costs:[100, 300, 700]},
  {id:"fryerBaskets", get name() { return L("Méi Kierf fir d'Fritten", "More fry baskets"); }, get description() { return L("Méi Fritte gläichzäiteg frittéieren.", "Fry more fries at once."); }, base:1, max:2, costs:[220, 620]},
  {id:"fryerSpeed", get name() { return L("Méi séier frittéieren", "Faster frying"); }, get description() { return L("D'Fritte gi méi séier fäerdeg.", "Fries are done faster."); }, base:0, max:4, costs:[130, 320, 650, 1_100]},
  {id:"drinkTaps", get name() { return L("Méi Krunnen", "More taps"); }, get description() { return L("Méi Gedrénks gläichzäiteg zappen.", "Pour more drinks at once."); }, base:1, max:2, costs:[300, 780]},
  {id:"traySlots", get name() { return L("Méi Plaz um Plateau", "More space on the tray"); }, get description() { return L("Méi fäerdeg Saache waarde loossen.", "Keep more finished food waiting."); }, base:2, max:4, costs:[100, 260, 560, 1_000]},
  {id:"counterPositions", get name() { return L("Méi Plaz um Comptoir", "More space at the counter"); }, get description() { return L("Méi Cliente gläichzäiteg bedéngen.", "Serve more customers at once."); }, base:3, max:2, costs:[420, 1_050]},
]);

export const INTERIOR_UPGRADES = Object.freeze([
  {id:"plants", get name() { return L("Planzen", "Plants"); }, get description() { return L("D'Cliente waarde méi roueg.", "Customers wait more calmly."); }, max:3, patience:0.025, tip:0.01, costs:[110, 310, 690]},
  {id:"chairs", get name() { return L("Still", "Chairs"); }, get description() { return L("D'Waarden ass manner laang.", "Waiting feels shorter."); }, max:3, patience:0.035, tip:0.005, costs:[160, 400, 820]},
  {id:"tv", get name() { return L("Fernseh", "TV"); }, get description() { return L("D'Clienten hunn eppes ze kucken.", "Customers have something to watch."); }, max:3, patience:0.04, tip:0.01, costs:[250, 590, 1_100]},
  {id:"neon", get name() { return L("Liichtreklamm", "Neon sign"); }, get description() { return L("Däi Restaurant fält op.", "Your restaurant stands out."); }, max:3, patience:0.015, tip:0.025, costs:[190, 470, 950]},
  {id:"floor", get name() { return L("Neie Buedem", "New floor"); }, get description() { return L("E schéinen éischten Androck.", "A nice first impression."); }, max:3, patience:0.02, tip:0.02, costs:[230, 550, 1_050]},
  {id:"music", get name() { return L("Musek", "Music"); }, get description() { return L("Besser Laun, méi Drénkgeld.", "Better mood, bigger tips."); }, max:3, patience:0.03, tip:0.02, costs:[280, 660, 1_250]},
]);

export const PREMIUM_UPGRADES = Object.freeze([
  {id:"helper", get name() { return L("Hëllef beim Zerwéieren", "Serving helper"); }, get description() { return L("Zerwéiert eleng eppes vum Plateau, wat e Client wëll.", "Serves something from the tray that a customer wants."); }, max:3, costs:[1, 2, 3]},
  {id:"instant", get name() { return L("Turbo", "Turbo"); }, get description() { return L("Grill, Friteuse a Gedrénks sinn op ee Coup fäerdeg.", "Grill, fryer and drinks are done at once."); }, max:2, costs:[1, 3]},
  {id:"extraTime", get name() { return L("Méi Zäit", "More time"); }, get description() { return L("All Dag dauert 10 Sekonne méi laang.", "Every day lasts 10 seconds longer."); }, max:3, costs:[1, 2, 3]},
]);

export const UPGRADE_TABLES = Object.freeze({kit:KITCHEN_UPGRADES, int:INTERIOR_UPGRADES, prem:PREMIUM_UPGRADES});
