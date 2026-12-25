/* Findel test phase: only the owner gets through to the game. */
import * as auth from "./auth.js?v=51";
const OWNER = "konto@ian.lu", KEY = "findel_tester", wrap = document.getElementById("wrap");
function show(html) { wrap.innerHTML = `<div role="status">${html}</div>`; }
async function check() {
  try {
    await auth.client();
    const user = auth.session()?.user;
    if ((user?.email || "").toLowerCase() === OWNER) {
      localStorage.setItem(KEY, "1");
      show(`<p>D'Spill ass prett fir ze testen.</p><p><a class="gt-btn" href="/pb/findel.html">Findel spillen</a></p>`);
      return;
    }
    localStorage.removeItem(KEY);
    show(user ? "<p>Dës Säit ass nach net op.</p>" : `<p>Mell dech un fir ze testen.</p><p><button type="button" class="gt-btn" id="signIn">Umellen</button></p>`);
    document.getElementById("signIn")?.addEventListener("click", () => auth.openAuthModal());
  } catch (error) {
    console.error("findel-test: check failed", error);
    show("<p>Dat huet net geklappt. Lued d'Säit nach eng Kéier.</p>");
  }
}
auth.onAuth(check);
check();
