// Holt jeden Dienstag die aktuellen Migros-Aktionen und schreibt aktionen.json für den Familienplaner.
// Nutzt das inoffizielle npm-Paket migros-api-wrapper (keine offizielle Migros-Schnittstelle).
import pkg from "migros-api-wrapper";
const { MigrosAPI } = pkg;
import { writeFileSync } from "fs";

// Stichworte aus euren Rezepten -> passende Migros-Produkte erkennen
const KW = ["hackfleisch","hähnchen","poulet","kartoffel","gruyère","gruyere","emmentaler","rahm","rüebli","karotte","basmati",
  "bratwurst","wienerli","nuggets","pommes","spaghetti","guanciale","speck","parmigiano","parmesan","pecorino","risotto",
  "linsen","tomaten","passata","zucchetti","zucchini","lauch","spinat","milch","eier","butter","blätterteig","rösti",
  "lamm","truten","pute","crème fraîche","sellerie","hörnli","toastbrot","mozzarella"];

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
    const name = [c.brand || c.brandLine, c.name || c.title].filter(Boolean).join(" ").trim();
    if (!name || seen.has(name)) continue;
    const low = name.toLowerCase();
    const k = KW.filter(w => low.includes(w));
    if (!k.length) continue;
    seen.add(name);
    items.push({ s: "Migros", p: name, r: pct(c) || 20, k });
  }
  await sleep(400);
}
writeFileSync("debug-cards.json", JSON.stringify(sample, null, 1));
const stand = new Date().toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });
writeFileSync("aktionen.json", JSON.stringify({ stand, quelle: "Migros", items }, null, 1));
console.log("Passend zu euren Rezepten:", items.length);
if (!ids.length) process.exitCode = 1;
