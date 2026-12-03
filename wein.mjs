// Holt die aktuellen Wein-Aktionen von Denner (und versuchsweise Coop) und schreibt wein.json.
// Liest die öffentlichen Aktionsseiten als Text aus; keine offizielle Schnittstelle.
import { writeFileSync } from "fs";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "Accept-Language": "de-CH,de;q=0.9" };
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", eacute: "é", egrave: "è", agrave: "à", frac12: "½" };
function toLines(html) {
  return html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1))) : (ENT[e] ?? m))
    .split("\n").map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}
const isName = s => /[a-zäöüéè]{3}/i.test(s) && s.length > 6 && !/^(zusätzlich|flasche|statt|neu|bio|jahrgang|inhalt|reduktion|traubensorte|\(\d+\))/i.test(s) && !/^\d/.test(s) && !/%$/.test(s);
function typ(n) {
  const l = n.toLowerCase(), k = [];
  if (/spumante|prosecco|champagne|cava|crémant|sekt|brut|frizz|spriz/.test(l)) k.push("schaumwein");
  else if (/blanc\b|bianco|blanco|chardonnay|sauvignon|heida|fendant|chasselas|riesling|gewürztraminer|grigio|gris|viognier|arneis|petite arvine|johannisberg|silvaner|weiss|sémillon|semillon|vermentino|müller/.test(l)) k.push("weisswein");
  else if (/rosé|rosato|rosado/.test(l)) k.push("rosé");
  else k.push("rotwein");
  if (/barolo/.test(l)) k.push("barolo");
  if (/fendant|chasselas/.test(l)) k.push("fendant");
  return k;
}
function parse(lines, store) {
  const out = [], seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\d{1,2}) ?%$/), half = /^½ ?preis$/i.test(lines[i]);
    if (!m && !half) continue;
    let fl = null;
    for (let j = i + 1; j <= i + 4 && j < lines.length; j++) { const f = lines[j].match(/Flasche:\s*([\d.]+)\s*statt\s*([\d.]+)/i); if (f) { fl = f; break } }
    const any = fl || lines.slice(i + 1, i + 3).join(" ").match(/([\d.]+)\s*statt\s*([\d.]+)/);
    if (!any) continue;
    let name = null;
    for (let j = i - 1; j >= i - 4 && j >= 0; j--) if (isName(lines[j])) { name = lines[j]; break }
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const preis = Number(any[1]), statt = Number(any[2]);
    const r = m ? Number(m[1]) : 50;
    out.push({ s: store, p: name, r, preis, statt, flasche: !!fl, wine: 1, k: typ(name) });
  }
  return out;
}
async function grab(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(url + " → HTTP " + r.status);
  return r.text();
}

let items = [];
const debug = {};
for (const [store, urls] of [
  ["Denner", ["https://www.denner.ch/de/weinshop/wein-aktionen", "https://www.denner.ch/de/weinshop/wein-aktionen?page=2"]],
  ["Coop", ["https://www.coop.ch/de/aktionen/wochenaktionen/aktionen-weine/c/m_1808"]],
]) {
  for (const u of urls) {
    try {
      const lines = toLines(await grab(u));
      const found = parse(lines, store).filter(x => !items.some(y => y.p === x.p));
      items.push(...found);
      debug[u] = { lines: lines.length, found: found.length, sample: lines.slice(0, 400) };
      console.log(store, u, "→", found.length);
    } catch (e) { debug[u] = { error: e.message }; console.warn(store, e.message) }
  }
}
items.sort((a, b) => b.r - a.r);
writeFileSync("debug-wein.json", JSON.stringify(debug, null, 1).slice(0, 60000));
const stand = new Date().toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });
writeFileSync("wein.json", JSON.stringify({ stand, items }, null, 1));
console.log("Wein-Aktionen total:", items.length);
