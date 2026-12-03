/* Burger-Restaurant: the active language (SiteLang from /lang.js; falls back to Luxembourgish). */
export const isEn = () => window.SiteLang?.get?.() === "en";
export const L = (lb, en) => (isEn() ? en : lb);
