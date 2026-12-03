/* Burger-Restaurant: every sentence of the game, in Luxembourgish (checked with spellchecker.lu / lod.lu, Nov 2026) and English.
 * L(lb, en) answers in the active language (SiteLang), so a switch shows up on the next screen update. */
import {ITEMS, RECIPES, TOPPINGS, UNLOCKS} from "/pb/burger/data.js?v=3";
import {levelFor, recipeOnBoard} from "/pb/burger/sim.js?v=3";
import {L, isEn} from "/pb/burger/lang.js?v=1";

const NEW_ITEM_HINT_MS = 10_000;
const TUTORIAL_LAST_DAY = 2;
const FRIES_TUTORIAL_DAY = 3;

export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
export const coinsText = (count) => (isEn() ? plural(count, "coin", "coins") : plural(count, "Mënz", "Mënzen"));

const unlockName = (id) => ITEMS[id]?.name || TOPPINGS.find((topping) => topping.id === id)?.name || id;
const newToday = (day) => [
  ...RECIPES.filter((recipe) => recipe.day === day && day > 1).map((recipe) => recipe.id),
  ...Object.entries(UNLOCKS).filter(([id, unlockDay]) => unlockDay === day && !RECIPES.some((recipe) => recipe.id === id)).map(([id]) => id),
].map(unlockName);
const newTodayText = (names) => `${L("Nei haut", "New today")}: ${names.join(", ")}`;

function tutorialHint(session) {
  const wanted = session.customers.flatMap((customer) => customer.left);
  if (session.tray.some((item) => wanted.includes(item.id))) return L("Tipp op de Plateau oder op de Client, fir ze zerwéieren.", "Tap the tray or the customer to serve.");
  if (recipeOnBoard(session)) return L("De Burger ass prett: tipp op „Zerwéieren“.", "The burger is ready: tap \"Serve\".");
  if (session.grill.some((slot) => slot.state === "burnt")) return L("Verbrannt! Tipp drop, fir et ewechzegeheien.", "Burnt! Tap it to throw it away.");
  if (session.grill.some((slot) => slot.state === "ready")) return L("D'Fleesch ass fäerdeg: tipp drop!", "The patty is done: tap it!");
  if (session.grill.some((slot) => slot.state === "cooking")) return L("D'Fleesch brutzelt ...", "The patty is sizzling ...");
  if (wanted.length) return L("Tipp op de Grill, fir Fleesch ze broden.", "Tap the grill to cook a patty.");
  return L("Gläich kënnt deen éischte Client.", "The first customer is coming soon.");
}

function friesHint(session) {
  const wanted = session.customers.flatMap((customer) => customer.left);
  if (session.fryer.some((slot) => slot.state === "ready")) return L("D'Fritte si fäerdeg: tipp drop!", "The fries are done: tap them!");
  if (wanted.includes("fries") && session.fryer.every((slot) => slot.state === "empty") && !session.tray.some((item) => item.id === "fries")) {
    return L("Fritten: tipp op d'Friteuse.", "Fries: tap the fryer.");
  }
  return "";
}

const REFUSED = Object.freeze({
  "board-full":["De Burger huet scho genuch Fleesch.", "The burger already has enough meat."],
  cooking:["", ""],
  locked:["Dat ass nach net fräigeschalt.", "That is not unlocked yet."],
  "tray-full":["De Plateau ass voll: zerwéier fir d'éischt eppes.", "The tray is full: serve something first."],
  "taps-busy":["All Krunne lafen: huel fir d'éischt e fäerdegt Gedrénks.", "All taps are running: take a finished drink first."],
  "no-patty":["Fir d'éischt fäerdegt Fleesch vum Grill drop.", "Put a finished patty from the grill on first."],
  "no-recipe":["Esou e Burger steet net op der Kaart. Kuck d'Bestellung oder gehei en ewech.", "That burger is not on the menu. Check the order or throw it away."],
  unwanted:["Kee Client wëll dat. Nach eng Kéier tippen: ewechgeheien.", "Nobody wants that. Tap again to throw it away."],
  "nothing-ready":["Fir dëse Client ass nach näischt um Plateau.", "There is nothing on the tray for this customer yet."],
  "boost-cooldown":["Den Turbo ass nach net prett.", "The turbo is not ready yet."],
  busy:["", ""],
  max:["Méi geet net.", "That is the maximum."],
  "no-coins":["Net genuch Mënzen.", "Not enough coins."],
  "no-stars":["Net genuch Stären.", "Not enough stars."],
});

/* one entry per static word: read at use time, so the language can change at any moment */
const WORDS = {
  trayEmpty:["Eidel Plaz um Plateau", "Empty spot on the tray"],
  tapToCook:["+ tippen", "+ tap"],
  cooking:["brutzelt", "sizzling"],
  readyPatty:["fäerdeg!", "done!"],
  readyFries:["fäerdeg!", "done!"],
  burnt:["verbrannt", "burnt"],
  readyDrink:["fäerdeg!", "done!"],
  filling:["leeft", "filling"],
  pickDrink:["eidel", "empty"],
  tap:["Krunn", "Tap"],
  plate:["Op de Plateau", "Put on tray"],
  noRecipe:["Kee Rezept", "No recipe"],
  boost:["Turbo", "Turbo"],
  boostOn:["Turbo!", "Turbo!"],
  walkedOut:["fortgaang", "left"],
};

export const MESSAGES = Object.freeze({
  get trayEmpty() { return L(...WORDS.trayEmpty); },
  get tapToCook() { return L(...WORDS.tapToCook); },
  get cooking() { return L(...WORDS.cooking); },
  get readyPatty() { return L(...WORDS.readyPatty); },
  get readyFries() { return L(...WORDS.readyFries); },
  get burnt() { return L(...WORDS.burnt); },
  get readyDrink() { return L(...WORDS.readyDrink); },
  get filling() { return L(...WORDS.filling); },
  get pickDrink() { return L(...WORDS.pickDrink); },
  get tap() { return L(...WORDS.tap); },
  get plate() { return L(...WORDS.plate); },
  get noRecipe() { return L(...WORDS.noRecipe); },
  get boost() { return L(...WORDS.boost); },
  get boostOn() { return L(...WORDS.boostOn); },
  get walkedOut() { return L(...WORDS.walkedOut); },
  serve:(name) => L(`${name} zerwéieren`, `Serve ${name}`),
  guestWants:(names) => L(`Client wëll: ${names.join(", ")}`, `Customer wants: ${names.join(", ")}`),
  fromDay:(day) => L(`Vun Dag ${day} un`, `From day ${day}`),
  dayShort:(day) => L(`Dag ${day}`, `Day ${day}`),
  plateRecipe:(name) => L(`${name}: op de Plateau`, `${name}: put on tray`),
  serveRecipe:(name) => L(`${name} zerwéieren`, `Serve ${name}`),
  get refused() { return Object.fromEntries(Object.entries(REFUSED).map(([key, pair]) => [key, L(...pair)])); },

  hintFor(state) {
    const session = state.session;
    if (!session) return "";
    if (session.day <= TUTORIAL_LAST_DAY) return tutorialHint(session);
    if (session.day === FRIES_TUTORIAL_DAY) {
      const hint = friesHint(session);
      if (hint) return hint;
    }
    const fresh = newToday(session.day);
    return fresh.length && session.t < NEW_ITEM_HINT_MS ? newTodayText(fresh) : "";
  },

  panel(state) {
    const {progress, session, screen} = state;
    if (screen === "paused") {
      return {title:L("Paus", "Paused"), message:L("D'Zäit steet, bis du weiderspills.", "The clock stops until you play on."), detail:"", howto:false, start:L("Weider", "Resume"), stars:null};
    }
    const result = screen === "summary" ? session?.result : null;
    if (result) {
      const lastDay = result.hasPassed && progress.day === result.day;
      const detail = [
        L(`${plural(result.served, "Client", "Clienten")} zefridden`, `${plural(result.served, "customer", "customers")} happy`),
        L(`${result.walkouts} fortgaang`, `${result.walkouts} left`),
        result.rating === 3 ? L("+1 Stär", "+1 star") : result.hasPassed ? L("3 Stären: 150 % vum Zil a keen, deen fortgeet", "3 stars: 150% of the goal and nobody leaves") : "",
      ].filter(Boolean).join(" · ");
      return {
        title:result.hasPassed ? (lastDay ? L(`All ${result.day} Deeg gepackt!`, `All ${result.day} days done!`) : L("Dag gepackt!", "Day complete!")) : L("Zil verpasst", "Goal missed"),
        message:result.hasPassed
          ? L(`Verdéngt: ${coinsText(result.earned)} (Zil ${result.goal}).`, `Earned: ${coinsText(result.earned)} (goal ${result.goal}).`)
          : L(`${result.earned} vun ${result.goal} Mënzen. Du behäls se: probéier den Dag nach eng Kéier.`, `${result.earned} of ${result.goal} coins. You keep them: try the day again.`),
        detail,
        howto:false,
        start:result.hasPassed && !lastDay ? L(`Dag ${progress.day} ufänken`, `Start day ${progress.day}`) : L("Nach eng Kéier", "Play again"),
        stars:result.rating,
      };
    }
    const fresh = newToday(progress.day);
    return {
      title:L(`Dag ${progress.day}`, `Day ${progress.day}`),
      message:L(`Zil: ${coinsText(levelFor(progress.day).goal)}.`, `Goal: ${coinsText(levelFor(progress.day).goal)}.`),
      detail:fresh.length ? newTodayText(fresh) : "",
      howto:progress.day <= TUTORIAL_LAST_DAY,
      start:L(`Dag ${progress.day} ufänken`, `Start day ${progress.day}`),
      stars:null,
    };
  },
});
