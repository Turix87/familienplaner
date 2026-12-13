// Holt jeden Dienstag die aktuellen Migros-Aktionen und schreibt aktionen.json für den Familienplaner.
// Nutzt das inoffizielle npm-Paket migros-api-wrapper (keine offizielle Migros-Schnittstelle).
import pkg from "migros-api-wrapper";
const { MigrosAPI } = pkg;
import { writeFileSync } from "fs";

// Regeln: Migros-Produktname -> Stichwort, wie es in euren Rezept-Zutaten vorkommt
const RULES = [
  [/hackfleisch/, ["hackfleisch"]],
  [/(poulet|hähnchen)\s?(brust|schenkel|geschnetzeltes|filet|minifilet|steak)/, ["hähnchen", "pute"]],
  [/nuggets/, ["nuggets"]],
  [/^(?!.*süss).*kartoffel(?!.*(chips|stock|salat|gratin))/, ["kartoffel"]],
  [/gruy[eè]re/, ["gruyère"]], [/emmentaler/, ["emmentaler"]],
  [/(voll|halb)rahm|^(?!.*kaffee).*\brahm\b/, ["rahm"]],
  [/rüebli|karotte/, ["rüebli"]], [/basmati/, ["basmati"]],
  [/bratwurst/, ["bratwurst"]], [/wienerli|wienerli/, ["wienerli"]],
  [/pommes frites|frites/, ["pommes"]], [/spaghetti/, ["spaghetti"]],
  [/speck|guanciale|pancetta/, ["speck", "guanciale"]],
  [/parmigiano|parmesan|grana padano/, ["parmigiano", "parmesan"]], [/pecorino/, ["pecorino"]],
  [/risotto/, ["risotto"]], [/linsen/, ["linsen"]], [/passata/, ["passata"]],
  [/tomaten.*(gehackt|pelati|dose|stück)|pelati/, ["tomaten dose"]],
  [/zucchetti|zucchini/, ["zucchetti"]], [/\blauch/, ["lauch"]], [/spinat/, ["spinat"]],
  [/\beier\b|freilandeier/, ["eier"]],
  [/^(?!.*(zopf|gipfeli|guetzli|kekse)).*\bbutter\b/, ["butter"]], [/blätterteig/, ["blätterteig"]],
  [/rösti(?!.*chips)/, ["rösti"]], [/lamm/, ["lamm"]], [/truten|puten/, ["pute"]],
  [/hörnli/, ["hörnli"]], [/toastbrot/, ["toastbrot"]], [/crème fraîche|creme fraiche/, ["crème fraîche"]],
  [/mozzarella/, ["mozzarella"]], [/sellerie/, ["sellerie"]], [/kirsch\b/, ["kirsch"]],
];
// Eure Favoriten (unabhängig von Rezepten) – hier weitere ergänzen
const FAV = [
  [/mandel.*(drink|milch)|almond/, "Mandelmilch"],
  [/alpro.*skyr|skyr.*alpro/, "Alpro Skyr"],
];
const SKIP = /lindt|kugeln|pralin|schoggi|truffes|drink|glace|schokolade|chips|snack|cordon|crispy|paniert|knusper|riegel|joghurt|kaffeerahm|sauce|dip|tiefkühl-?pizza/;

const H = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
function findIds(o, out = new Set()) {
  if (Array.isArray(o)) o.forEach(x => findIds(x, out));
  else if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      if (["uid", "productId", "id"].includes(k) && (typeof v === "number" || /^\d{5,}$/.test(String(v)))) out.add(Number(v));
      else findIds(v, out);
    }
  }
  return out;
}
function pct(card) {
  const s = JSON.stringify(card);
  const m = s.match(/[-–](\d{1,2})\s?%/) || s.match(/"(\d{1,2})\s?%/) || s.match(/(\d{1,2})%/);
  return m ? Number(m[1]) : null;
}

const guest = await MigrosAPI.account.oauth2.getGuestToken();
H.leshopch = guest.token;
const promo = await MigrosAPI.products.productDisplay.getProductPromotionSearch({ language: "de", from: 0, until: 2000 }, H);
writeFileSync("debug-promotion.json", JSON.stringify(promo, null, 1).slice(0, 20000));
const ids = [...findIds(promo.items || promo)];
console.log("Aktions-Produkte gefunden:", ids.length);

const items = [], seen = new Set();
let sample = [];
for (let i = 0; i < ids.length; i += 40) {
  const batch = ids.slice(i, i + 40);
  let cards;
  try { cards = await MigrosAPI.products.productDisplay.getProductCards({ productFilter: { uids: batch } }, H); }
  catch (e) { console.warn("product-cards Fehler", e.message); continue; }
  const list = Array.isArray(cards) ? cards : (cards.productCards || cards.items || Object.values(cards).find(Array.isArray) || []);
  if (!sample.length) sample = list.slice(0, 3);
  for (const c of list) {
    const name = [c.brand, c.name, c.versioning].filter(Boolean).join(" ").trim();
    if (!name || seen.has(name)) continue;
    const low = name.toLowerCase();
    const fav = (FAV.find(([re]) => re.test(low)) || [])[1] || "";
    if (!fav && SKIP.test(low)) continue;
    const k = fav ? [] : [...new Set(RULES.filter(([re]) => re.test(low)).flatMap(([, w]) => w))];
    if (!k.length && !fav) continue;
    seen.add(name);
    const o = c.offer || {}, badge = (o.badges || [])[0] || {};
    let r = badge.type === "PERCENTAGE_PROMOTION" ? parseInt(badge.description) : 0;
    const was = o.price && o.price.effectiveValue, now = o.promotionPrice && o.promotionPrice.effectiveValue;
    if (!r && was && now && now < was) r = Math.round((1 - now / was) * 100);
    const l = badge.type !== "PERCENTAGE_PROMOTION" && badge.description ? badge.description : "";
    items.push({ s: "Migros", p: name, r: r || 0, l, preis: now || was || null, menge: o.quantity || "", bis: (o.promotionDateRange || {}).endDate || "", k, ...(fav ? { fav } : {}) });
  }
  await sleep(400);
}
writeFileSync("debug-cards.json", JSON.stringify(sample, null, 1));
const stand = new Date().toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });
writeFileSync("aktionen.json", JSON.stringify({ stand, quelle: "Migros", items }, null, 1));
console.log("Passend zu euren Rezepten:", items.length);
if (!ids.length) process.exitCode = 1;
