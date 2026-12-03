/* P-ONLINE-B in English: Faarf roden, Zeechnen a roden, Meme-Party, Stadt-Land-Fluss, Lidd roden and Mau-Mau open with ?lang=en
 * (mocked room with one other player), show English UI and none of the Luxembourgish words, switch live to Luxembourgish and back,
 * and ?lang=lb stays Luxembourgish. Screenshots (FLOW_SHOTS_DIR) are the English look. */
import { runIfMain } from "./lib.mjs";

const PEER = { key: "peer0001", name: "Emma" };
const LB_WORDS = /\b(Waart|Spill|Ronn|Raum|Spiller|Verbindung|Däin|Faarf|Kopéieren|Zeechnen|Kategorie|Lidd|Punkten|Nach eng|Starten|Host ass)\b/;
const GAMES = [
  { id: "color", url: "/color.html?room=flowtest&role=host", ready: "#startBtn", en: /Start game/, lb: /Spill starten/ },
  { id: "draw", url: "/draw.html?room=flowtest&role=host", ready: "#startBtn", en: /Start game/, lb: /Spill starten/ },
  { id: "meme", url: "/meme.html?room=flowtest&role=host", ready: "#startBtn", en: /Start game/, lb: /Spill starten/ },
  { id: "slf", url: "/slf.html?room=flowtest&role=host", ready: "#startBtn", en: /Start round 1/, lb: /Ronn 1 starten/ },
  { id: "intro", url: "/intro.html?room=flowtest&role=host", ready: "#startBtn", en: /Start/, lb: /Starten/, root: "body" },
  { id: "maumau", url: "/maumau.html?ai=1", ready: "#hand .card", en: /Your turn|opponent|computer/i, lb: /Du bass drun|Computer/, root: "body" },
];

export const flow = {
  name: "online-b-english",
  locale: "en-US",
  realtime: { presence: () => ({ [PEER.key]: { name: PEER.name, role: "guest" } }) },
  async run(h) {
    const { page } = h;
    await h.signIn();
    for (const g of GAMES) {
      const root = g.root || "#app";
      h.step(`${g.id}: English with ?lang=en`);
      await h.goto(`${g.url}&lang=en`.replace("?ai=1&lang", "?ai=1&lang"));
      await page.waitForSelector(g.ready, { timeout: 20000 });
      await h.pause(500);
      let t = (await page.innerText(root)).replace(/\s+/g, " ");
      h.expect(g.en.test(t), `${g.id}: English text shown (${t.slice(0, 90)})`);
      h.expect(!LB_WORDS.test(t), `${g.id}: no Luxembourgish word left (${(t.match(LB_WORDS) || [""])[0]})`);
      await h.shot(`en-${g.id}`);

      h.step(`${g.id}: live switch to Luxembourgish and back`);
      await page.evaluate(() => window.SiteLang.set("lb", { remember: false }));
      await h.pause(500);
      t = (await page.innerText(root)).replace(/\s+/g, " ");
      h.expect(g.lb.test(t), `${g.id}: Luxembourgish after the switch`);
      await page.evaluate(() => window.SiteLang.set("en", { remember: false }));
      await h.pause(500);
      t = (await page.innerText(root)).replace(/\s+/g, " ");
      h.expect(g.en.test(t), `${g.id}: English again`);

      h.step(`${g.id}: ?lang=lb unchanged`);
      await h.goto(g.url + (g.url.includes("?") ? "&" : "?") + "lang=lb");
      await page.waitForSelector(g.ready, { timeout: 20000 });
      t = (await page.innerText(root)).replace(/\s+/g, " ");
      h.expect(g.lb.test(t), `${g.id}: ?lang=lb is Luxembourgish`);
    }
  },
};

runIfMain(import.meta.url, flow);
