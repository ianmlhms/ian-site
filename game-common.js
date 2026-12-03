/* game-common.js — shared plumbing for the two-player realtime games.
 * Load AFTER pixelbreak-config.js and the supabase-js UMD bundle:
 *   <script src="pixelbreak-config.js"></script>
 *   <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/dist/umd/supabase.js" integrity="sha384-..." crossorigin="anonymous"></script>
 *   <script src="game-common.js?v=4"></script>
 *
 * Provides (window.GameCommon):
 *   room / AI / role / other / clientId — parsed + sanitised URL context
 *   esc(s)                              — HTML escape
 *   createChannel(prefix[, key])        — realtime-only channel for this room
 *   joinRoom(ch, hooks)                 — presence + refresh-safe state resync
 *   recordResult(game, result)          — leaderboard via the shared auth client
 *   difficultyFromUrl()                 — easy | normal | hard from ?diff=
 *   mountDifficulty(get, set)           — difficulty picker in the top bar
 */
window.GameCommon = (() => {
  const params = new URLSearchParams(location.search);

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Room codes land in innerHTML and channel names — restrict them to a safe
  // charset instead of trusting the URL.
  const room = ((params.get("room") || "demo").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "demo").slice(0, 40);
  const AI = params.get("ai") === "1";
  const role = params.get("role") === "guest" ? "guest" : "host";
  const other = role === "host" ? "guest" : "host";
  const clientId = Math.random().toString(36).slice(2, 10);

  function createChannel(prefix, presenceKey = role) {
    const cfg = window.PB_CONFIG;
    // Realtime-only client: never persist/refresh auth, or it races the shared
    // signed-in client on the same localStorage (see HANDOFF §4).
    const sb = window.supabase.createClient(cfg.url.replace(/\/$/, ""), cfg.anonKey,
      { auth: { persistSession: false, autoRefreshToken: false } });
    return sb.channel(prefix + ":" + room, { config: { broadcast: { self: false }, presence: { key: presenceKey } } });
  }

  // Awaited on purpose: the result used to be discarded, so a failed write was
  // invisible and — with v2's lazy request builders — the request could go out
  // late or not at all. Returns whether the result actually landed. No retry:
  // duplicate submissions are not handled anywhere downstream.
  async function recordResult(game, result) {
    const a = window.__pbAuth;
    if (!a || !a.session || !a.sb) return false;
    try {
      const { error } = await a.sb.rpc("record_match", { p_game: game, p_result: result });
      if (error) throw error;
      return true;
    } catch (e) {
      console.warn("[game] result not saved", e);
      return false;
    }
  }

  /* Presence + state sync that survives refreshes:
   *  - every client asks for the current state when it (re)joins ("gc-req");
   *  - a peer whose game has already progressed answers with the full state —
   *    nobody pushes a fresh board over a live one (that used to wipe the
   *    match for both players whenever the host refreshed);
   *  - two tabs claiming the same seat: the newer one backs off (onSeatTaken).
   *
   * hooks: getState() → payload            state to send to a rejoining peer
   *        setState(payload)               apply a peer's state
   *        isStarted() → bool              has this client's game progressed?
   *        onPeers(oppHere, presenceState) presence changed
   *        onSeatTaken()                   my role is already taken in this room
   */
  function joinRoom(ch, { getState, setState, isStarted, onPeers, onSeatTaken }) {
    let seated = true;
    const seatTime = Date.now();
    ch.on("broadcast", { event: "gc-req" }, () => {
        if (seated && isStarted()) ch.send({ type: "broadcast", event: "gc-state", payload: getState() });
      })
      .on("broadcast", { event: "gc-state" }, ({ payload }) => { if (seated) setState(payload); })
      .on("presence", { event: "sync" }, () => {
        const st = ch.presenceState();
        const mine = st[role] || [];
        const olderClaim = (m) => m.id !== clientId && (m.t < seatTime || (m.t === seatTime && m.id < clientId));
        if (seated && mine.length > 1 && mine.some(olderClaim)) {
          seated = false;
          try { ch.untrack(); } catch {}
          if (onSeatTaken) onSeatTaken();
          return;
        }
        if (seated && onPeers) onPeers(!!(st[other] && st[other].length), st);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await ch.track({ role, id: clientId, t: seatTime });
          ch.send({ type: "broadcast", event: "gc-req", payload: {} });
        }
      });
  }

  function difficultyFromUrl() {
    const d = (params.get("diff") || "normal").toLowerCase();
    return ["easy", "normal", "hard"].includes(d) ? d : "normal";
  }

  /* language: SiteLang (lang.js) when the page loads it, else Luxembourgish. T(key, vars) = shared texts, makeT(table) = page texts + shared ones */
  const lang = () => (window.SiteLang && window.SiteLang.get() === "en" ? "en" : "lb");
  const onLang = (fn) => { if (window.SiteLang) window.SiteLang.onChange((l) => fn(l)); };
  const COMMON = {
    draw: { lb: "Onentschidden.", en: "It's a draw." },
    win: { lb: "Du hues gewonn!", en: "You won!" },
    lose: { lb: "Du hues verluer.", en: "You lost." },
    waiting: { lb: "Waart op de Géigner …", en: "Waiting for your opponent …" },
    shareCode: { lb: "Deel de Raumcode <code>{room}</code> oder invitéier iwwer Frënn.", en: "Share the room code <code>{room}</code> or invite through friends." },
    thinking: { lb: "De Computer denkt …", en: "The computer is thinking …" },
    theirTurn: { lb: "De Géigner ass drun", en: "Your opponent's turn" },
    yourTurn: { lb: "Du bass drun", en: "Your turn" },
    seatTaken: { lb: "Plaz scho besat", en: "Seat already taken" },
    seatTakenSub: { lb: "Dësen Raum huet schonn e(n) {role} — trëtt mat der anerer Roll bäi oder maach en neie Raum op.", en: "This room already has a {role}. Join with the other role or open a new room." },
    rematch: { lb: "Nach eng Partie", en: "Play again" },
    connecting: { lb: "Verbindung …", en: "Connecting …" },
    diffEasy: { lb: "Einfach", en: "Easy" },
    diffNormal: { lb: "Mëttel", en: "Medium" },
    diffHard: { lb: "Schwéier", en: "Hard" },
    vsComputer: { lb: "Computer", en: "Computer" },
  };
  const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
  const makeT = (table) => (key, vars) => { const row = (table && table[key]) || COMMON[key]; return row ? fill(row[lang()] || row.lb, vars) : key; };
  const T = makeT(null);

  function mountDifficulty(get, set) {
    const bar = document.querySelector(".bar");
    if (!bar || document.getElementById("diffPick")) return;
    // The shared Arcade bar keeps one fixed layout, so extra controls live in the context row under it.
    let host = document.querySelector(".arcade-context");
    if (!host && bar.classList.contains("arcade-bar")) {
      host = document.createElement("div");
      host.className = "arcade-context";
      bar.insertAdjacentElement("afterend", host);
    }
    const wrap = document.createElement("div");
    wrap.id = "diffPick";
    wrap.style.cssText = "display:flex;gap:4px;margin-left:auto";
    const paint = () => wrap.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.d === get();
      b.style.background = on ? "var(--ink, var(--accent))" : "transparent";
      b.style.color = on ? "var(--paper, #fff)" : "var(--ink, var(--muted))";
    });
    [["easy", "diffEasy"], ["normal", "diffNormal"], ["hard", "diffHard"]].forEach(([d, key]) => {
      const b = document.createElement("button");
      const setLabel = () => { b.textContent = T(key); };
      setLabel(); onLang(setLabel);
      b.dataset.d = d;
      b.style.cssText = "background:transparent;border:1px solid var(--ink, var(--border));color:var(--ink, var(--muted));border-radius:0;padding:5px 14px;min-height:44px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit";
      b.onclick = () => { set(d); paint(); };
      wrap.appendChild(b);
    });
    (host || bar).appendChild(wrap);
    paint();
  }

  return { T, makeT, lang, onLang, params, esc, room, AI, role, other, clientId, createChannel, joinRoom, recordResult, difficultyFromUrl, mountDifficulty };
})();
