/* gitter-acct.js — header account button of the Gitter look: "Umellen" for visitors, the username once signed in.
 * Usage: <button class="gt-acct" id="gtAcct">Umellen</button> + <script type="module" src="gitter-acct.js?v=10"></script>. */
import * as auth from "./auth.js?v=51";

const button = document.getElementById("gtAcct");

function sync() {
  const english = window.SiteLang?.get() === "en";
  button.textContent = auth.session() ? auth.username() || (english ? "Account" : "Kont") : (english ? "Sign in" : "Umellen");
}

if (button) {
  button.addEventListener("click", () => auth.openAuthModal());
  sync();
  document.addEventListener("i18n:change", sync);
  auth.onAuth(sync);
  auth.client().then(sync).catch(sync);
}
