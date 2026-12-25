// Aircraft and airlines as the sim sees them. Speeds are play speeds: about 1.8 times real life, so a ten minute day holds enough flights.

/** app/rot = approach and rotation speed (m/s), acc = take-off acceleration, climb = climb slope, pax = seats, tons = cargo.
 *  needs = seconds each job takes once its vehicle stands at the plane; people = seconds to get off and on. */
export const TYPES = {
  prop: { size: "S", people: 26, app: 100, rot: 84, acc: 7.5, climb: 0.13, pax: 70, tons: 0, needs: { stairs: 5, bags: 16, fuel: 13 } },
  regio: { size: "S", people: 30, app: 112, rot: 100, acc: 8, climb: 0.16, pax: 95, tons: 0, needs: { stairs: 6, bags: 18, fuel: 15, catering: 12 } },
  narrow: { size: "M", people: 38, app: 118, rot: 106, acc: 7.6, climb: 0.15, pax: 160, tons: 0, needs: { stairs: 7, bags: 24, fuel: 20, catering: 16 } },
  narrowL: { size: "M", people: 46, app: 122, rot: 112, acc: 7.2, climb: 0.14, pax: 215, tons: 0, needs: { stairs: 8, bags: 30, fuel: 22, catering: 20 } },
  wide: { size: "L", people: 62, app: 126, rot: 118, acc: 6.4, climb: 0.12, pax: 320, tons: 0, needs: { stairs: 10, bags: 42, fuel: 36, catering: 32 } },
  freighter: { size: "L", people: 0, app: 126, rot: 120, acc: 6.2, climb: 0.12, pax: 0, tons: 95, needs: { belt: 52, fuel: 36 } },
  jumbo: { size: "XL", people: 0, app: 128, rot: 122, acc: 5.8, climb: 0.11, pax: 0, tons: 135, needs: { belt: 70, fuel: 46 } },
};

/** Invented airlines (fixed list, DESIGN 2.5). `ladder` = what they fly at contract level 1, 2, 3. */
export const AIRLINES = {
  gutland: { name: "Gutland Air", code: "GU", tier: 1, ladder: [["prop"], ["prop", "regio"], ["regio", "narrow"]], routes: ["Paräis", "Frankfurt", "München", "Hamburg", "Genf", "Zürich"] },
  eislek: { name: "Éislek Wings", code: "EW", tier: 1, ladder: [["prop"], ["regio"], ["regio", "narrow"]], routes: ["Wien", "Berlin", "Kopenhagen", "Prag", "Edinburgh"] },
  minett: { name: "Minett Jet", code: "MJ", tier: 2, ladder: [["regio"], ["narrow"], ["narrow", "narrowL"]], routes: ["Porto", "Lissabon", "Mailand", "Nice", "Barcelona"] },
  sonn: { name: "Sonnefligger", code: "SF", tier: 2, ladder: [["narrow"], ["narrow", "narrowL"], ["narrowL", "wide"]], routes: ["Palma", "Teneriffa", "Kreta", "Djerba", "Madeira", "Faro"] },
  musel: { name: "Musel Airways", code: "MA", tier: 3, ladder: [["narrow"], ["narrowL"], ["narrowL", "wide"]], routes: ["London", "Dublin", "Madrid", "Roum", "Athen"] },
  kueb: { name: "Kueb Cargo", code: "KC", tier: 4, ladder: [["freighter"], ["freighter"], ["freighter", "jumbo"]], routes: ["Baku", "Doha", "Nairobi", "Chicago"] },
  nordpol: { name: "Nordpol", code: "NP", tier: 5, ladder: [["narrowL"], ["wide"], ["wide"]], routes: ["Reykjavik", "Oslo", "New York", "Montréal", "Toronto"] },
  grouss: { name: "Grouss Fracht", code: "GF", tier: 5, ladder: [["freighter"], ["freighter", "jumbo"], ["jumbo"]], routes: ["Hong Kong", "Shanghai", "Tokyo", "São Paulo", "Los Angeles"] },
};
export const isCargo = type => TYPES[type].tons > 0;
