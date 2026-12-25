// Aircraft and airlines as the sim sees them. Speeds are play speeds: about 1.8 times real life, so a ten minute day holds enough flights.

/** app/rot = approach and rotation speed (m/s), acc = take-off acceleration, climb = climb slope, pax = seats, tons = cargo.
 *  needs = seconds each job takes once its vehicle stands at the plane; people = seconds to get off and on. */
export const TYPES = {
  prop: { size: "S", people: 20, app: 106, rot: 86, acc: 8.4, climb: 0.13, pax: 70, tons: 0, needs: { stairs: 5, bags: 16, fuel: 13 } },
  regio: { size: "S", people: 24, app: 116, rot: 102, acc: 9, climb: 0.16, pax: 95, tons: 0, needs: { stairs: 6, bags: 18, fuel: 15, catering: 12 } },
  narrow: { size: "M", people: 32, app: 126, rot: 110, acc: 8.8, climb: 0.15, pax: 160, tons: 0, needs: { stairs: 7, bags: 24, fuel: 20, catering: 16 } },
  narrowL: { size: "M", people: 38, app: 128, rot: 114, acc: 8.4, climb: 0.14, pax: 215, tons: 0, needs: { stairs: 8, bags: 30, fuel: 22, catering: 20 } },
  wide: { size: "L", people: 52, app: 132, rot: 120, acc: 7.4, climb: 0.12, pax: 320, tons: 0, needs: { stairs: 10, bags: 42, fuel: 36, catering: 32 } },
  freighter: { size: "L", people: 0, app: 132, rot: 122, acc: 7.2, climb: 0.12, pax: 0, tons: 95, needs: { belt: 52, fuel: 36 } },
  jumbo: { size: "XL", people: 0, app: 134, rot: 124, acc: 6.8, climb: 0.11, pax: 0, tons: 135, needs: { belt: 70, fuel: 46 } },
  // Rare special visitors (from tier 2 on, enabled via createSim({ specials: true })).
  heli: { size: "S", special: true, people: 10, app: 98, rot: 76, acc: 9.5, climb: 0.2, pax: 8, tons: 0, needs: { fuel: 9 } },
  bizjet: { size: "S", special: true, people: 12, app: 118, rot: 104, acc: 9.6, climb: 0.19, pax: 14, tons: 0, needs: { stairs: 4, bags: 10, fuel: 12 } },
  oldie: { size: "S", special: true, people: 18, app: 100, rot: 82, acc: 7.8, climb: 0.12, pax: 48, tons: 0, needs: { stairs: 5, bags: 14, fuel: 14 } },
};
export const SPECIAL_TYPES = ["heli", "bizjet", "oldie"];
export const isSpecial = type => !!TYPES[type]?.special;

/** Invented airlines (fixed list, DESIGN 2.5). `ladder` = what they fly at contract level 1, 2, 3. */
export const AIRLINES = {
  gutland: { name: "Gutland Air", code: "GU", tier: 1, character: "punctual", ladder: [["prop"], ["prop", "regio"], ["regio", "narrow"]], routes: ["Paräis", "Frankfurt", "München", "Hamburg", "Genf", "Zürich", "Amsterdam", "Bréissel", "Basel", "Stuttgart", "Lyon"] },
  eislek: { name: "Éislek Wings", code: "EW", tier: 1, character: "reliable", ladder: [["prop"], ["regio"], ["regio", "narrow"]], routes: ["Wien", "Berlin", "Kopenhagen", "Prag", "Edinburgh", "Warschau", "Budapest", "Salzburg", "Hannover", "Dresden", "Göteborg", "Vilnius"] },
  minett: { name: "Minett Jet", code: "MJ", tier: 2, character: "sprinter", ladder: [["regio"], ["narrow"], ["narrow", "narrowL"]], routes: ["Porto", "Lissabon", "Mailand", "Nice", "Barcelona", "Marseille", "Turin", "Bilbao", "Valencia", "Bologna", "Toulouse", "Venedeg"] },
  sonn: { name: "Sonnefligger", code: "SF", tier: 2, character: "holiday", ladder: [["narrow"], ["narrow", "narrowL"], ["narrowL", "wide"]], routes: ["Palma", "Teneriffa", "Kreta", "Djerba", "Madeira", "Faro", "Malaga", "Rhodos", "Antalya", "Lanzarote", "Zypern", "Dubrovnik"] },
  musel: { name: "Musel Airways", code: "MA", tier: 3, character: "comfort", ladder: [["narrow"], ["narrowL"], ["narrowL", "wide"]], routes: ["London", "Dublin", "Madrid", "Roum", "Athen", "Istanbul", "Neapel", "Florenz", "Sevilla", "Manchester", "Glasgow"] },
  kueb: { name: "Kueb Cargo", code: "KC", tier: 4, character: "cargo", ladder: [["freighter"], ["freighter"], ["freighter", "jumbo"]], routes: ["Baku", "Doha", "Nairobi", "Chicago"] },
  nordpol: { name: "Nordpol", code: "NP", tier: 5, character: "longHaul", ladder: [["narrowL"], ["narrowL", "wide"], ["narrowL", "wide"]], routes: ["Reykjavik", "Oslo", "New York", "Montréal", "Toronto", "Helsinki", "Stockholm", "Boston", "Riga", "Tallinn"] },
  grouss: { name: "Grouss Fracht", code: "GF", tier: 5, character: "heavyCargo", ladder: [["freighter"], ["freighter", "jumbo"], ["jumbo"]], routes: ["Hong Kong", "Shanghai", "Tokyo", "São Paulo", "Los Angeles"] },
};
/** Too far for a small plane: never for long-haul, the sun islands not by turboprop. */
const LONG_HAUL = ["New York", "Montréal", "Toronto", "Boston"];
const TOO_FAR_FOR_PROPS = [...LONG_HAUL, "Teneriffa", "Madeira", "Lanzarote", "Djerba", "Antalya", "Zypern", "Reykjavik"];
/** Where this airline can go with this type of plane. */
export function citiesFor(airline, type) {
  const size = TYPES[type].size, far = type === "prop" ? TOO_FAR_FOR_PROPS : size === "S" ? LONG_HAUL : null;
  return far ? AIRLINES[airline].routes.filter(city => !far.includes(city)) : AIRLINES[airline].routes;
}
export const isCargo = type => TYPES[type].tons > 0;
