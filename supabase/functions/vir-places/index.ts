// Google Maps search for vir.html, for places OpenStreetMap does not know (businesses). Uses Gemini's Google Maps
// grounding with the site's existing GEMINI_API_KEY; only the two front seat accounts may call it.
//   supabase functions deploy vir-places --no-verify-jwt --project-ref lvksqmgfwkfbblfsozfk
// Grounding returns no coordinates: the page looks the address up on OpenStreetMap.

const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODEL = "gemini-3.5-flash-lite";   // Maps grounding did nothing on 2.5-flash-lite
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

async function isMember(authorization: string): Promise<boolean> {
  const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/front_seat_member`, {
    method: "POST",
    headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization, "content-type": "application/json" },
    body: "{}",
  });
  return response.ok && (await response.json()) === true;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    if (!(await isMember(request.headers.get("authorization") ?? ""))) return json({ error: "forbidden" }, 403);
    const { q, lat, lon } = await request.json();
    if (typeof q !== "string" || q.length < 3 || q.length > 200 || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return json({ error: "bad request" }, 400);
    }
    // keep the wording: an added sentence about spelling made the model stop searching Maps
    const prompt = `Find this place on Google Maps: ${JSON.stringify(q)}. Answer with up to 3 lines and nothing else, ` +
      "each: name | street and number, postcode town, country.";
    // the model does not search every time: one more try before giving up
    let candidate, sources: { title?: string; uri?: string }[] = [];
    for (let attempt = 0; attempt < 2 && !sources.length; attempt++) {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": KEY },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ googleMaps: {} }],
          toolConfig: { retrievalConfig: { latLng: { latitude: lat, longitude: lon } } },
        }),
      });
      if (!response.ok) {
        console.error("[vir-places] gemini", response.status, await response.text());
        return json({ error: "search failed" }, 502);
      }
      candidate = (await response.json()).candidates?.[0];
      sources = (candidate?.groundingMetadata?.groundingChunks ?? [])
        .map((c: { maps?: { title?: string; uri?: string } }) => c.maps)
        .filter((m: { uri?: string } | undefined) => m?.uri?.startsWith("https://"));
    }
    // without a Maps source the answer is the model's own memory, which invents addresses
    if (!sources.length) return json({ places: [], sources: [] });
    const text: string = (candidate.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    const places = text.split("\n").map((line) => line.split("|").map((x) => x.trim()))
      .filter(([name, address]) => name && address).slice(0, 3)
      .map(([name, address]) => ({ name, address: address.replace(/\bRte\b/g, "Route") }));
    return json({ places, sources: sources.slice(0, 3).map((m) => ({ title: m.title, uri: m.uri })) });
  } catch (error) {
    console.error("[vir-places]", error);
    return json({ error: "search failed" }, 500);
  }
});
