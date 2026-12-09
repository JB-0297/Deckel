/* Der Deckel – Logik für Handy, Fernseher (#tafel) und Admin (#admin).
   Daten über Supabase-RPC (sql/schema.sql). Ohne config.js läuft alles als Demo im Browser. */
(() => {
"use strict";

// ===================== Grundlagen =====================
const CFG = window.DECKEL || {};
const DEMO = !CFG.url || !CFG.key;
const EVENT = (new URLSearchParams(location.search).get("e") || "").trim().slice(0, 40) || "jga";

// Bier und Shot mit je zwei Varianten, Mische als Mittelweg. Gezählt wird in "Bier": 1 = großes Bier (0,5 l, 5 %).
const DRINKS = [
  { k: "bier_gross", n: "Bier groß",  o: "Groß",    d: "0,5 l",  a: "0,5 l, 5 %",                                 ml: 500, v: 5.0,  gr: "bier" },
  { k: "bier_klein", n: "Bier klein", o: "Klein",   d: "0,33 l", a: "0,33 l, 5 %",                                ml: 330, v: 5.0,  gr: "bier" },
  { k: "mische",     n: "Mische",     o: "Mische",  d: "6 cl",   a: "6 cl Wodka (37,5 %) + Limo",                 ml: 60,  v: 37.5, gr: "mische" },
  { k: "schnaps",    n: "Schnaps",    o: "Schnaps", d: "37 %",   a: "2 cl, 37,5 % (Wodka, Korn, Kräuter)",        ml: 20,  v: 37.5, gr: "shot" },
  { k: "likoer",     n: "Likör",      o: "Likör",   d: "18 %",   a: "2 cl, 18 % (Pfeffi, Mexikaner, Sahnelikör)", ml: 20,  v: 18,   gr: "shot" },
].map(x => ({ ...x, g: Math.round(x.ml * x.v / 100 * 0.789 * 10) / 10 }));
const BYK = Object.fromEntries(DRINKS.map(x => [x.k, x]));
const SORTEN = [["bier", "Bier"], ["mische", "Mische"], ["shot", "Shot"]];
const EINHEIT = BYK.bier_gross.g; // 19,7 g Alkohol
// Ehrengast: je Rolle eigene Deko am Comic-Kopf
const ROLLEN = { braeutigam: { n: "Bräutigam", deko: ["zylinder", "fliege"] }, geburtstag: { n: "Geburtstagskind", deko: ["partyhut", "ballon"] } };
const DEKO_BOX = { zylinder: "0 0 40 34", fliege: "0 0 40 19", partyhut: "0 0 30 40", ballon: "0 0 24 44" };
DRINKS.forEach(x => { x.h = x.g / EINHEIT; });

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f1 = n => n.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const uhr = t => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const initialen = s => s.split(" ").filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase();
const normName = s => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
const plural = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const BILD_OK = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const UUID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ----- Speicher im Browser (kann fehlen) -----
const mem = {};
const ls = {
  get(k, d) { if (k in mem) return mem[k]; try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const K = n => `deckel-${n}-${EVENT}`;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

let GERAET = ls.get("deckel-geraet", null);
if (!UUID_OK.test(GERAET || "")) { GERAET = uuid(); ls.set("deckel-geraet", GERAET); }
let ich = ls.get(K("ich"), null);
let extraNamen = ls.get(K("namen"), []);
const meine = new Set(ls.get(K("meine"), []));       // Einträge, die dieses Handy angelegt hat
let queue = ls.get(K("queue"), []);                    // noch nicht gesendete Änderungen
let unterwegs = [];                                    // gesendet, aber noch nicht wieder geladen
let srv = { e: [], a: null, al: [], b: [], n: [], ...(ls.get(K("stand"), null) || {}) };
let standZeit = ls.get(K("standzeit"), 0);
let bilder = ls.get(K("bilder"), {});
let bildStand = ls.get(K("bildstand"), {});
let netz = navigator.onLine === false ? "aus" : "ok";
let ansicht = "handy";
let aliasCache = null;

// ===================== Demo-Daten (nur ohne config.js) =====================
const DEMOPRE = "deckel-demo6-", DEMOKEY = DEMOPRE + EVENT, DEMOCODE = "deckel-democode";
function demoEvents() {
  const k = new Set(Object.keys(mem)); try { for (let i = 0; i < localStorage.length; i++) k.add(localStorage.key(i)); } catch {}
  return [...k].filter(x => x && x.startsWith(DEMOPRE)).map(x => x.slice(DEMOPRE.length));
}
function abendStart(t, tw) { const d = new Date(t - tw * 3600e3); d.setHours(0, 0, 0, 0); return d.getTime() + tw * 3600e3; }
function demoStart() {
  const jetzt = Date.now(), m = 60000, heuteStart = abendStart(jetzt, 6), vorabend = heuteStart - 24 * 3600e3 + 13 * 3600e3;
  const gestern = [["Felix", "bier_gross", 0], ["Tom", "bier_gross", 5], ["Jonas", "bier_gross", 10], ["Max", "bier_klein", 15], ["Leon", "mische", 20], ["Paul", "bier_gross", 25], ["Nico", "mische", 30], ["Ben", "bier_klein", 35],
    ["Felix", "mische", 40], ["Jonas", "bier_gross", 60], ["Tom", "bier_gross", 70], ["Felix", "schnaps", 90], ["Tom", "schnaps", 90], ["Jonas", "schnaps", 90], ["Leon", "schnaps", 90], ["Paul", "schnaps", 90], ["Max", "likoer", 90], ["Nico", "likoer", 90],
    ["Max", "bier_klein", 100], ["Leon", "mische", 110], ["Paul", "bier_gross", 120], ["Jonas", "bier_gross", 130], ["Felix", "mische", 150], ["Tom", "bier_klein", 160], ["Nico", "mische", 170], ["Ben", "bier_klein", 190],
    ["Max", "bier_klein", 200], ["Felix", "bier_gross", 210], ["Leon", "bier_gross", 230], ["Tom", "mische", 240], ["Jonas", "bier_gross", 260], ["Felix", "mische", 280], ["Felix", "schnaps", 330]]
    .map(([n, k, min]) => [n, k, vorabend + min * m]);
  const heute = [["Tom", "bier_gross", 170], ["Jonas", "bier_gross", 165], ["Felix", "mische", 160], ["Leon", "bier_gross", 150], ["Paul", "bier_klein", 140], ["Max", "bier_klein", 130], ["Nico", "mische", 125], ["Tom", "mische", 120], ["Jonas", "bier_gross", 110], ["Ben", "bier_klein", 100],
    ["Tom", "schnaps", 95], ["Jonas", "schnaps", 95], ["Felix", "schnaps", 95], ["Leon", "schnaps", 95], ["Paul", "schnaps", 95], ["Max", "likoer", 95], ["Nico", "likoer", 95],
    ["Felix", "mische", 70], ["Tom", "bier_gross", 60], ["Leon", "mische", 50], ["Jonas", "bier_gross", 40], ["Paul", "bier_gross", 30], ["Nico", "mische", 20], ["Tom", "bier_gross", 15], ["Leon", "bier_klein", 10]]
    .map(([n, k, min]) => [n, k, Math.max(heuteStart + m, jetzt - min * m)]);
  const plan = gestern.concat(heute);
  return {
    e: plan.map(([name, k, t], i) => ({ id: i + 1, cid: uuid(), name, k, g: BYK[k].g, t, geraet: "demo" })).sort((a, b) => a.t - b.t),
    a: { titel: "JGA Tom", ehrengast: "Tom", rolle: "braeutigam", tagwechsel: 6 }, al: [], b: {}, n: [...new Set(plan.map(x => x[0]))], reg: Object.fromEntries(plan.map(x => [x[0], "demo"])), naechste: plan.length + 1,
  };
}
function demoDaten() { let d = ls.get(DEMOKEY, null); if (!d) { d = demoStart(); ls.set(DEMOKEY, d); } return d; }
const demoSpeichern = d => ls.set(DEMOKEY, d);
const demoAlias = (d, n) => (d.al.find(x => x[0] === n) || [n, n])[1];
const DEMO_API = {
  stand() { const d = demoDaten(); return { e: d.e.map(x => [x.id, x.cid, x.name, x.k, x.g, x.t]), a: d.a, al: d.al, b: Object.entries(d.b).map(([n, v]) => [n, v.t]), n: [...new Set([...(d.n || []), ...Object.keys(d.b)])].sort() }; },
  bilder() { return Object.entries(demoDaten().b).map(([n, v]) => [n, v.bild]); },
  sync(ops) {
    const d = demoDaten();
    for (const o of ops) {
      if (o.t === "neu" && !d.e.some(x => x.cid === o.cid)) d.e.push({ id: d.naechste++, cid: o.cid, name: demoAlias(d, normName(o.name)), k: o.k, g: o.g, t: Math.min(Date.now(), o.zeit), geraet: GERAET });
      if (o.t === "weg") d.e = d.e.filter(x => !(x.cid === o.cid && x.geraet === GERAET));
      if (o.t === "name") { const nm = demoAlias(d, normName(o.name)); d.n = d.n || []; d.reg = d.reg || {}; if (nm && !d.n.includes(nm)) d.n.push(nm); if (nm && (!d.reg[nm] || o.ueber)) d.reg[nm] = GERAET; }
    }
    d.e.sort((a, b) => a.t - b.t); demoSpeichern(d); return ops.length;
  },
  namePruefen(name) {
    const d = demoDaten(), nm = demoAlias(d, normName(name)), wem = (d.reg || {})[nm];
    if (!wem) return { status: "frei" };
    if (wem === GERAET) return { status: "meins" };
    const t = d.e.filter(x => x.name === nm && x.geraet === wem).map(x => x.t);
    return { status: "anderes", zuletzt: t.length ? Math.max(...t) : null };
  },
  bildSetzen(name, bild) {
    const d = demoDaten(); name = demoAlias(d, normName(name));
    if (d.b[name] && d.b[name].geraet !== GERAET) return false;
    d.b[name] = { bild, t: Date.now(), geraet: GERAET }; demoSpeichern(d); return true;
  },
  admin(fn, a) {
    const d = demoDaten(), code = ls.get(DEMOCODE, null);
    if (fn === "admin_status") return code ? "gesetzt" : "offen";
    if (fn === "admin_festlegen") { if ((a.p_code || "").length < 6) throw new Error("Der Code braucht mindestens 6 Zeichen."); if (code) return false; ls.set(DEMOCODE, a.p_code); return true; }
    if (fn === "admin_pruefen") return !!code && a.p_code === code;
    if (!code || a.p_code !== code) return { ok: false, fehler: "Falscher Admin-Code" };
    let antwort = { ok: true };
    if (fn === "admin_code_aendern") { if ((a.p_neu || "").length < 6) return { ok: false, fehler: "Der neue Code braucht mindestens 6 Zeichen." }; ls.set(DEMOCODE, a.p_neu); }
    if (fn === "admin_anlaesse") {
      demoSpeichern(d);
      return { ok: true, liste: demoEvents().map(ev => { const x = ls.get(DEMOPRE + ev, { e: [], a: null }), t = x.e.map(y => y.t); return { event: ev, titel: x.a?.titel || null, anzahl: x.e.length, von: t.length ? Math.min(...t) : null, bis: t.length ? Math.max(...t) : null }; }).sort((p, q) => (q.bis || 0) - (p.bis || 0)) };
    }
    if (fn === "admin_anlass_anlegen") {
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(a.p_event)) return { ok: false, fehler: "Ungültige Kennung" };
      if (demoEvents().includes(a.p_event)) return { ok: false, fehler: "Diesen Anlass gibt es schon" };
      ls.set(DEMOPRE + a.p_event, { e: [], a: { titel: String(a.p_titel || "").trim() || null, ehrengast: null, rolle: "braeutigam", tagwechsel: 6 }, al: [], b: {}, n: [], naechste: 1 });
      return { ok: true, event: a.p_event };
    }
    if (fn === "admin_eintrag_loeschen") { const vor = d.e.length; d.e = d.e.filter(x => x.id !== a.p_id); antwort.geloescht = vor - d.e.length; }
    if (fn === "admin_bild_loeschen") { const nm = normName(a.p_name); d.n = [...new Set([...(d.n || []), nm])]; delete d.b[nm]; }
    if (fn === "admin_anlass_setzen") d.a = { titel: String(a.p_titel || "").trim() || null, ehrengast: normName(a.p_ehrengast) || null, rolle: ROLLEN[a.p_rolle] ? a.p_rolle : "braeutigam", tagwechsel: a.p_tagwechsel ?? 6 };
    if (fn === "admin_anlass_loeschen") { antwort.eintraege = d.e.length; d.e = []; d.b = {}; d.a = null; d.al = []; d.n = []; }
    if (fn === "admin_umbenennen") {
      const alt = normName(a.p_alt), neu = normName(a.p_neu);
      if (!neu) return { ok: false, fehler: "Der neue Name braucht 1 bis 24 Zeichen." };
      if (alt === neu) return { ok: true, verschoben: 0, zusammengelegt: false };
      const vorhanden = d.e.some(x => x.name === neu) || !!d.b[neu];
      let n = 0; d.e.forEach(x => { if (x.name === alt) { x.name = neu; n++; } });
      if (d.b[alt]) { if (!d.b[neu]) d.b[neu] = { ...d.b[alt], t: Date.now() }; delete d.b[alt]; }
      if (d.a && d.a.ehrengast === alt) d.a.ehrengast = neu;
      d.n = [...new Set((d.n || []).map(x => (x === alt ? neu : x)))];
      d.al = d.al.filter(x => x[0] !== neu).map(x => [x[0], x[1] === alt ? neu : x[1]]).filter(x => x[0] !== alt);
      d.al.push([alt, neu]); d.al = d.al.filter(x => x[0] !== x[1]);
      antwort = { ok: true, verschoben: n, zusammengelegt: vorhanden };
    }
    demoSpeichern(d); return antwort;
  },
};

// ===================== Server =====================
async function rpc(fn, args = {}) {
  const kopf = { apikey: CFG.key, "Content-Type": "application/json" };
  if (!String(CFG.key).startsWith("sb_")) kopf.Authorization = "Bearer " + CFG.key;
  const r = await fetch(`${String(CFG.url).replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, { method: "POST", headers: kopf, body: JSON.stringify(args), cache: "no-store" });
  const text = await r.text();
  let daten = null; try { daten = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) { const f = new Error((daten && daten.message) || `Fehler ${r.status}`); f.status = r.status; throw f; }
  return daten;
}
const api = {
  stand: () => DEMO ? DEMO_API.stand() : rpc("stand", { p_event: EVENT }),
  bilder: () => DEMO ? DEMO_API.bilder() : rpc("bilder", { p_event: EVENT }),
  sync: ops => DEMO ? DEMO_API.sync(ops) : rpc("sync", { p_event: EVENT, p_geraet: GERAET, p_ops: ops.map(o => o.t === "neu" ? { ...o, zeit: new Date(o.zeit).toISOString() } : o) }),
  namePruefen: name => DEMO ? DEMO_API.namePruefen(name) : rpc("name_pruefen", { p_event: EVENT, p_name: name, p_geraet: GERAET }),
  bildSetzen: (name, bild) => DEMO ? DEMO_API.bildSetzen(name, bild) : rpc("bild_setzen", { p_event: EVENT, p_name: name, p_bild: bild, p_geraet: GERAET }),
  admin: (fn, args = {}) => DEMO ? DEMO_API.admin(fn, args) : rpc(fn, args),
};

// ===================== Daten zusammenführen =====================
const anlass = () => { const a = { titel: null, ehrengast: null, rolle: "braeutigam", tagwechsel: 6, ...(srv.a || {}) }; if (!ROLLEN[a.rolle]) a.rolle = "braeutigam"; return a; };
const titel = () => anlass().titel || EVENT.toUpperCase();
const alias = () => aliasCache || (aliasCache = Object.fromEntries(srv.al || []));
const aufloesen = n => alias()[n] || n;
const istGast = n => !!n && n === anlass().ehrengast;
const rolle = () => ROLLEN[anlass().rolle];

// Server-Stand + eigene, noch wartende Änderungen
function eintraege() {
  const weg = new Set(), neu = [], wartend = new Set(queue.filter(o => o.t === "neu").map(o => o.cid));
  for (const o of unterwegs.concat(queue)) { if (o.t === "weg") weg.add(o.cid); else if (o.t === "neu") neu.push(o); }
  const out = [], da = new Set();
  for (const [id, cid, name, k, g, t] of srv.e) { da.add(cid); if (!weg.has(cid)) out.push({ id, cid, name, k, g: Number(g), t: Number(t) }); }
  for (const o of neu) {
    if (da.has(o.cid) || weg.has(o.cid)) continue;
    da.add(o.cid);
    out.push({ id: null, cid: o.cid, name: aufloesen(normName(o.name)), k: o.k, g: Number(o.g), t: Number(o.zeit), wartet: wartend.has(o.cid) });
  }
  return out.sort((a, b) => a.t - b.t);
}
const srvEintraege = () => srv.e.map(([id, cid, name, k, g, t]) => ({ id, cid, name, k, g: Number(g), t: Number(t) }));

// ----- Abende: ein Abend läuft vom Tageswechsel (Standard 6 Uhr) bis zum nächsten -----
const WT = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const tw = () => { const v = Number(anlass().tagwechsel); return Number.isFinite(v) ? v : 6; };
function tagKey(t) { const d = new Date(t - tw() * 3600e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
const heute = () => tagKey(Date.now());
const datum = key => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
function tagName(key, alle = [], kurz = false) {
  const dt = datum(key), wt = WT[dt.getDay()], name = kurz ? wt.slice(0, 2) : wt;
  return alle.some(k => k !== key && datum(k).getDay() === dt.getDay()) ? `${name} ${dt.getDate()}.${dt.getMonth() + 1}.` : name;
}
const tage = E => [...new Set(E.map(e => tagKey(e.t)))].sort();

function auswerten(E, periode) {
  const h = heute(), p = {};
  for (const e of E) {
    const tag = tagKey(e.t);
    if (periode !== "alle" && tag !== periode) continue;
    const s = p[e.name] || (p[e.name] = { name: e.name, g: 0, n: 0, gr: { bier: 0, mische: 0, shot: 0 }, tage: {}, letzt: 0, letztK: null });
    s.g += e.g; s.n++;
    if (e.t >= s.letzt) { s.letzt = e.t; s.letztK = e.k; }
    const gr = BYK[e.k]?.gr; if (gr) s.gr[gr]++;
    const d = s.tage[tag] || (s.tage[tag] = { von: e.t, bis: e.t });
    d.von = Math.min(d.von, e.t); d.bis = Math.max(d.bis, e.t);
  }
  return Object.values(p).map(s => {
    let std = 0;
    for (const [tag, d] of Object.entries(s.tage)) std += Math.max(1, ((tag === h ? Math.max(Date.now(), d.bis) : d.bis) - d.von) / 3.6e6);
    return { ...s, h: s.g / EINHEIT, tempo: s.g / EINHEIT / std };
  }).sort((a, b) => b.h - a.h || a.letzt - b.letzt || a.name.localeCompare(b.name, "de"));
}
function abende(E) {
  const h = heute(), tl = tage(E);
  return tl.map(tag => ({ tag, sieger: auswerten(E, tag)[0] || null, laeuft: tag === h })).filter(x => x.sieger && x.sieger.h > 0);
}
function siegeZaehlen(E) { const s = {}; for (const x of abende(E)) if (!x.laeuft) s[x.sieger.name] = (s[x.sieger.name] || 0) + 1; return s; }
const aktuellGr = s => s && Date.now() - s.letzt < 60 * 60000 ? BYK[s.letztK]?.gr || null : null;
const mixText = gr => [["bier", "Bier", "Bier"], ["mische", "Mische", "Mische"], ["shot", "Shot", "Shots"]].filter(([k]) => gr[k]).map(([k, e, m]) => `${gr[k]} ${gr[k] === 1 ? e : m}`).join(" · ");
function mixZeile(s, siege, periode) {
  return [mixText(s.gr), periode === "alle" && siege[s.name] ? `${siege[s.name]}× Abendsieger` : "", `Ø ${f1(s.tempo)}/h`].filter(Boolean).join(" · ");
}
function titelListe(r) {
  const best = (fn, min = 1) => { const t = [...r].sort((a, b) => fn(b) - fn(a))[0]; return t && fn(t) >= min ? t : null; };
  return [
    ["Bierkönig", best(s => s.gr.bier), s => plural(s.gr.bier, "Bier", "Bier")],
    ["Mischmeister", best(s => s.gr.mische), s => plural(s.gr.mische, "Mische", "Mische")],
    ["Shot-Kanone", best(s => s.gr.shot), s => plural(s.gr.shot, "Shot", "Shots")],
    ["Schnellster", best(s => s.tempo, 0.1), s => f1(s.tempo) + " Bier/h"],
  ].filter(t => t[1]);
}
function namenListe(E) {
  const s = new Set([...E.map(e => e.name), ...(srv.n || []), ...queue.filter(o => o.t === "name").map(o => aufloesen(normName(o.name))), ...extraNamen.map(aufloesen), ...Object.keys(bilder)]);
  if (anlass().ehrengast) s.add(anlass().ehrengast);
  if (ich) s.add(ich);
  return [...s].sort((a, b) => a.localeCompare(b, "de"));
}
function avatar(name, gr, krone) {
  const b = bilder[name];
  const kopf = b && BILD_OK.test(b) ? `<img src="${b}" alt="">` : `<span class="ph" style="--hue:${hue(name)}">${esc(initialen(name))}</span>`;
  const gast = istGast(name);
  return `<span class="av${gr ? " g-" + gr : ""}${gast ? " gast" : ""}">${kopf}` +
    (gast ? rolle().deko.map(d => `<svg class="${d}" viewBox="${DEKO_BOX[d]}" aria-hidden="true"><use href="#p-${d}"/></svg>`).join("") : "") +
    (gr ? `<svg class="prop" viewBox="0 0 40 48" aria-hidden="true"><use href="#p-${gr}"/></svg>` : "") +
    (krone ? '<svg class="krone" viewBox="0 0 40 24" aria-hidden="true"><use href="#p-krone"/></svg>' : "") + "</span>";
}
const gastTag = n => istGast(n) ? `<span class="tagb">${rolle().n}</span>` : "";

// ===================== Senden und Laden (offline-fest) =====================
function queueSpeichern() { ls.set(K("queue"), queue); ls.set(K("meine"), [...meine].slice(-500)); }
function neuerOp(name, d, zeit = Date.now()) {
  const op = { t: "neu", cid: uuid(), name, k: d.k, g: d.g, zeit };
  queue.push(op); meine.add(op.cid); queueSpeichern();
  return op.cid;
}
let syncLaeuft = null;
function sync() {
  if (syncLaeuft) return syncLaeuft;
  if (!queue.length) return Promise.resolve();
  syncLaeuft = (async () => {
    const ops = queue.slice(0, 100), ids = new Set(ops.map(o => o.t + o.cid));
    let weiter = false;
    try {
      await api.sync(ops);
      queue = queue.filter(o => !ids.has(o.t + o.cid)); queueSpeichern();
      unterwegs.push(...ops); netz = "ok"; weiter = queue.length > 0;
    } catch { netz = "aus"; }
    finally { syncLaeuft = null; }
    renderNetz();
    if (weiter) await sync();
  })();
  return syncLaeuft;
}
function rueckgaengig(cids) {
  for (const cid of cids) {
    const i = queue.findIndex(o => o.t === "neu" && o.cid === cid);
    if (i >= 0) queue.splice(i, 1);
    if (i < 0 || syncLaeuft) queue.push({ t: "weg", cid });
  }
  queueSpeichern(); render(); senden();
}
function aliasePruefen() {
  const al = alias();
  if (ich && al[ich]) { const alt = ich; ich = al[ich]; ls.set(K("ich"), ich); toast(`Aus „${alt}“ wurde „${ich}“.`); }
  if (extraNamen.some(n => al[n])) { extraNamen = [...new Set(extraNamen.map(n => al[n] || n))]; ls.set(K("namen"), extraNamen); }
}
// Wer schon einen Namen gewählt hat, ist auch beim Server angemeldet (z. B. nach "Anlass löschen" oder alter Version)
function anmeldungPruefen() {
  if (ich && !srv.n.includes(ich) && !queue.some(o => o.t === "name" && o.name === ich)) { queue.push({ t: "name", cid: uuid(), name: ich }); queueSpeichern(); }
}
async function bilderPruefen() {
  const st = Object.fromEntries(srv.b);
  const anders = Object.keys(st).length !== Object.keys(bildStand).length || Object.entries(st).some(([n, t]) => bildStand[n] !== t);
  if (!anders) return;
  const b = await api.bilder();
  bilder = Object.fromEntries((Array.isArray(b) ? b : []).filter(x => Array.isArray(x) && BILD_OK.test(x[1])));
  bildStand = st; ls.set(K("bilder"), bilder); ls.set(K("bildstand"), bildStand);
}
let ladenLaeuft = null;
function laden() {
  if (ladenLaeuft) return ladenLaeuft;
  ladenLaeuft = (async () => {
    const vorher = unterwegs.slice();
    try {
      const s = await api.stand();
      srv = { e: Array.isArray(s?.e) ? s.e : [], a: s?.a || null, al: Array.isArray(s?.al) ? s.al : [], b: Array.isArray(s?.b) ? s.b : [], n: Array.isArray(s?.n) ? s.n : [] };
      aliasCache = null; standZeit = Date.now(); netz = "ok";
      ls.set(K("stand"), srv); ls.set(K("standzeit"), standZeit);
      unterwegs = unterwegs.filter(o => !vorher.includes(o));
      aliasePruefen();
      anmeldungPruefen();
      await bilderPruefen();
    } catch { netz = "aus"; }
    finally { ladenLaeuft = null; }
    render();
  })();
  return ladenLaeuft;
}
const senden = () => sync().then(laden);
let taktT = null;
function takt() {
  clearTimeout(taktT);
  taktT = setTimeout(async () => { if (!document.hidden) await senden(); takt(); }, ansicht === "tv" ? 5000 : 15000);
}

// ===================== QR-Code (Byte-Modus, Fehlerkorrektur M, Version 1–10) =====================
const QR = (() => {
  const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BL = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const AL = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const roh = v => { let n = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; } return Math.floor(n / 8); };
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  const teiler = g => { const r = new Array(g).fill(0); r[g - 1] = 1; let w = 1; for (let i = 0; i < g; i++) { for (let j = 0; j < g; j++) { r[j] = mul(r[j], w); if (j + 1 < g) r[j] ^= r[j + 1]; } w = mul(w, 2); } return r; };
  const rest = (daten, t) => { const r = t.map(() => 0); for (const b of daten) { const f = b ^ r.shift(); r.push(0); t.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
  const MASKEN = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  function strafe(m) {
    const n = m.length; let p = 0, dunkel = 0;
    for (let a = 0; a < n; a++) for (const zeile of [m[a], m.map(r => r[a])]) {
      let lauf = 1;
      for (let b = 1; b <= n; b++) { if (b < n && zeile[b] === zeile[b - 1]) lauf++; else { if (lauf >= 5) p += lauf - 2; lauf = 1; } }
      const s = zeile.map(v => (v ? 1 : 0)).join("");
      for (const muster of ["10111010000", "00001011101"]) for (let i = s.indexOf(muster); i !== -1; i = s.indexOf(muster, i + 1)) p += 40;
    }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    for (const r of m) for (const v of r) if (v) dunkel++;
    return p + Math.floor(Math.abs(dunkel * 100 / (n * n) - 50) / 5) * 10;
  }
  return text => {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1;
    while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > (roh(v) - EC[v - 1] * BL[v - 1]) * 8) v++;
    if (v > 10) throw new Error("Link zu lang");
    const kap = (roh(v) - EC[v - 1] * BL[v - 1]) * 8, bits = [];
    const schreib = (wert, len) => { for (let i = len - 1; i >= 0; i--) bits.push((wert >>> i) & 1); };
    schreib(4, 4); schreib(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => schreib(b, 8));
    schreib(0, Math.min(4, kap - bits.length)); schreib(0, (8 - bits.length % 8) % 8);
    for (let f = 0xec; bits.length < kap; f ^= 0xec ^ 0x11) schreib(f, 8);
    const daten = []; for (let i = 0; i < bits.length; i += 8) daten.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    const nb = BL[v - 1], ec = EC[v - 1], gesamt = roh(v), kurz = nb - gesamt % nb, kurzLen = Math.floor(gesamt / nb), t = teiler(ec), bloecke = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const d = daten.slice(k, k + kurzLen - ec + (i < kurz ? 0 : 1)); k += d.length;
      const e = rest(d, t); if (i < kurz) d.push(0); bloecke.push(d.concat(e));
    }
    const cw = []; for (let i = 0; i < bloecke[0].length; i++) for (let j = 0; j < nb; j++) if (i !== kurzLen - ec || j >= kurz) cw.push(bloecke[j][i]);
    const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(false)), fest = Array.from({ length: n }, () => new Array(n).fill(false));
    const setz = (x, y, an) => { m[y][x] = an; fest[y][x] = true; };
    for (let i = 0; i < n; i++) { setz(6, i, i % 2 === 0); setz(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) setz(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    const al = AL[v - 1], na = al.length;
    for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setz(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const format = maske => {
      let r = maske; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((maske << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) setz(8, i, bit(i));
      setz(8, 7, bit(6)); setz(8, 8, bit(7)); setz(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setz(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setz(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setz(8, n - 15 + i, bit(i));
      setz(8, n - 8, true);
    };
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const an = ((b >>> i) & 1) === 1, a = n - 11 + i % 3, c = Math.floor(i / 3); setz(a, c, an); setz(c, a, an); }
    }
    format(0);
    let i = 0;
    for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
      if (rechts === 6) rechts = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = rechts - j, y = ((rechts + 1) & 2) === 0 ? n - 1 - vert : vert;
        if (!fest[y][x] && i < cw.length * 8) { m[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    const maskieren = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fest[y][x] && MASKEN[k](x, y)) m[y][x] = !m[y][x]; };
    let beste = 0, min = Infinity;
    for (let k = 0; k < 8; k++) { maskieren(k); format(k); const p = strafe(m); if (p < min) { min = p; beste = k; } maskieren(k); }
    maskieren(beste); format(beste);
    return m;
  };
})();
function qrSvg(text) {
  const m = QR(text), n = m.length, r = 4; let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + r},${y + r}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * r} ${n + 2 * r}" shape-rendering="crispEdges" role="img" aria-label="QR-Code zum Mitmachen"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
function mitmachLink() {
  const zusatz = EVENT !== "jga" ? "e=" + encodeURIComponent(EVENT) : "";
  if (CFG.link) return CFG.link + (zusatz ? (CFG.link.includes("?") ? "&" : "?") + zusatz : "");
  const u = new URL(location.href); u.hash = ""; u.search = zusatz ? "?" + zusatz : "";
  return u.toString();
}
function qrZeichnen(el) { try { el.innerHTML = qrSvg(mitmachLink()); } catch { el.textContent = mitmachLink(); } }

// ===================== Comic-Filter fürs Foto =====================
async function comicBild(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const S = 240, c = document.createElement("canvas"); c.width = c.height = S;
  const x = c.getContext("2d", { willReadFrequently: true });
  const w = img.naturalWidth, h = img.naturalHeight, seite = Math.min(w, h);
  x.drawImage(img, (w - seite) / 2, (h - seite) * 0.3, seite, seite, 0, 0, S, S);
  URL.revokeObjectURL(url);
  const d = x.getImageData(0, 0, S, S), p = d.data, N = S * S;
  let R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0; i < N; i++) { R[i] = p[i * 4]; G[i] = p[i * 4 + 1]; B[i] = p[i * 4 + 2]; }
  const blur = a => { const o = new Float32Array(N); for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, x2 = xx + dx; if (yy >= 0 && yy < S && x2 >= 0 && x2 < S) { s += a[yy * S + x2]; n++; } } o[y * S + xx] = s / n; } return o; };
  for (let k = 0; k < 2; k++) { R = blur(R); G = blur(G); B = blur(B); }
  const L = new Float32Array(N); for (let i = 0; i < N; i++) L[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
  const mag = new Float32Array(N);
  for (let y = 1; y < S - 1; y++) for (let xx = 1; xx < S - 1; xx++) {
    const i = y * S + xx;
    const gx = L[i - S + 1] + 2 * L[i + 1] + L[i + S + 1] - L[i - S - 1] - 2 * L[i - 1] - L[i + S - 1];
    const gy = L[i + S - 1] + 2 * L[i + S] + L[i + S + 1] - L[i - S - 1] - 2 * L[i - S] - L[i - S + 1];
    mag[i] = Math.hypot(gx, gy);
  }
  const T = Math.max(40, [...mag].sort((a, b) => a - b)[Math.floor(N * 0.9)]);
  const kante = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (mag[i] > T) { kante[i] = 1; if (i + 1 < N) kante[i + 1] = 1; if (i + S < N) kante[i + S] = 1; }
  const stufe = v => Math.round(Math.min(255, Math.max(0, v)) / 255 * 5) / 5 * 255;
  for (let i = 0; i < N; i++) {
    const o = i * 4, l = L[i], xx = i % S, y = (i / S) | 0;
    if (kante[i]) { p[o] = 28; p[o + 1] = 20; p[o + 2] = 8; continue; }
    let r = l + (R[i] - l) * 1.55, g = l + (G[i] - l) * 1.55, b = l + (B[i] - l) * 1.55;
    r = (r - 128) * 1.15 + 138; g = (g - 128) * 1.15 + 138; b = (b - 128) * 1.15 + 138;
    const k = l < 105 && xx % 4 === 0 && y % 4 === 0 ? 0.55 : 1;
    p[o] = stufe(r) * k; p[o + 1] = stufe(g) * k; p[o + 2] = stufe(b) * k;
  }
  x.putImageData(d, 0, 0);
  return c.toDataURL("image/jpeg", 0.82);
}

// ===================== Handy =====================
let handyPeriode = null, werOffen = false, fotoMeldung = "";
const runde = { offen: false, k: null, namen: new Set() };
function periodeWahl(wahl, E) {
  const tl = tage(E);
  if (wahl === "alle" || (wahl && tl.includes(wahl))) return wahl;
  return tl.includes(heute()) ? heute() : "alle";
}
function renderKarte() {
  $("karte").innerHTML = SORTEN.map(([gr, t]) => `<div class="dr"><svg viewBox="0 0 40 48" aria-hidden="true"><use href="#p-${gr}"/></svg><b>${t}</b><div class="opts">${
    DRINKS.filter(d => d.gr === gr).map(d => `<button class="opt" data-k="${d.k}" aria-label="${esc(d.n)}"><span>${esc(d.o)}</span><small>${esc(d.d)} · ${f1(d.h)}</small></button>`).join("")}</div></div>`).join("");
  $("umrechnung").innerHTML = DRINKS.map(d => `<tr><td>${esc(d.n)}</td><td>${esc(d.a)}</td><td class="n">${f1(d.g)}</td><td class="n">${f1(d.h)}</td></tr>`).join("");
}
function renderHandy() {
  const E = eintraege(), tl = tage(E), h = heute(), namen = namenListe(E), rAlle = auswerten(E, "alle"), siege = siegeZaehlen(E);
  $("evt").textContent = titel();
  $("wechseltext").textContent = `${tw()} Uhr`;
  const wahl = !ich || werOffen;
  $("werwahl").hidden = !wahl; $("foto").hidden = wahl; $("werzu").hidden = !ich;
  if (wahl) $("namen").innerHTML = namen.map(n => `<button class="chip" data-n="${esc(n)}" aria-pressed="${n === ich}">${avatar(n, null, false)}<span>${esc(n)}</span></button>`).join("") || '<span class="mute">Noch niemand da. Du bist der Erste:</span>';
  else {
    $("fotoav").innerHTML = avatar(ich, aktuellGr(rAlle.find(s => s.name === ich)), false);
    $("hallo").textContent = `Hallo ${ich}!`;
    $("werauf").textContent = `Nicht ${ich}?`;
    $("fotolabel").textContent = bilder[ich] ? "Neues Foto" : "Foto machen";
    $("fotostatus").textContent = fotoMeldung || (bilder[ich] ? "So fährst du im Rennen mit. Dein letztes Getränk hast du dort immer in der Hand." : "Mach noch ein Selfie: Es wird comic-mäßig gezeichnet und fährt für dich im Rennen mit.");
  }
  $("trinktitel").textContent = ich ? `Was hast du getrunken, ${ich}?` : "Was hast du getrunken?";
  renderRunde(namen);
  renderMein(E, rAlle);

  const per = periodeWahl(handyPeriode, E), r = auswerten(E, per), max = r[0]?.h || 1;
  $("tabs").hidden = tl.length < 2;
  $("tabs").innerHTML = [["alle", "Wochenende"], ...tl.map(k => [k, k === h ? "Heute" : tagName(k, tl, true)])]
    .map(([k, t]) => `<button class="tab" role="tab" data-p="${k}" aria-selected="${k === per}">${esc(t)}</button>`).join("");
  $("periodetext").textContent = per === "alle" ? (tl.length > 1 ? `Wochenende gesamt, ${tl.length} Abende` : "") : (per === h ? `Heute Abend (${tagName(per, tl)})` : `${tagName(per, tl)}abend`);
  $("rangliste").innerHTML = r.length ? r.map((s, i) => `<div class="reihe${i === 0 ? " eins" : ""}"><span class="rang">${i + 1}</span>${avatar(s.name, aktuellGr(s), i === 0)}<span class="nm">${esc(s.name)}${gastTag(s.name)}</span><span class="wert">${f1(s.h)} <small>Bier</small></span><div class="balken"><i style="width:${(s.h / max * 100).toFixed(1)}%"></i></div><div class="mix">${esc(mixZeile(s, siege, per))}</div></div>`).join("")
    : `<p class="mute">${per === h ? "Heute noch nichts getrunken. Wer macht den Anfang?" : "Noch nichts getrunken. Wer macht den Anfang?"}</p>`;
  $("titel").innerHTML = titelListe(r).map(([t, s, fn]) => `<div><b>${t}</b><span>${esc(s.name)}</span><br><small class="mute">${esc(fn(s))}</small></div>`).join("");
  const n = r.reduce((a, s) => a + s.n, 0), sum = r.reduce((a, s) => a + s.g, 0);
  $("stand").textContent = n ? `${plural(n, "Getränk", "Getränke")}, zusammen ${f1(sum / EINHEIT)} Bier.` : "";

  const ab = abende(E);
  $("siegerbox").hidden = !ab.length;
  $("sieger").innerHTML = ab.map(x => `<li><span class="tg">${esc(tagName(x.tag, tl))}</span>${avatar(x.sieger.name, null, !x.laeuft)}<span class="nm">${esc(x.sieger.name)}</span><span class="wert">${f1(x.sieger.h)}</span><small>${x.laeuft ? "führt gerade" : "Abendsieger"}</small></li>`).join("");
  $("verlauf").innerHTML = E.slice(-10).reverse().map(e => `<li><span><time>${uhr(e.t)}</time>${esc(e.name)}: ${esc(BYK[e.k]?.n || e.k)}${e.wartet ? '<span class="wartet">wartet</span>' : ""}</span><span class="mute">${f1(e.g / EINHEIT)}</span></li>`).join("") || '<li class="mute">Noch leer.</li>';
}
function renderMein(E, rAlle) {
  if (!ich) { $("meintitel").textContent = "Dein Deckel"; $("meininhalt").innerHTML = '<span class="mute">Wähl oben deinen Namen.</span>'; return; }
  const h = heute(), meinE = E.filter(e => e.name === ich), heuteE = meinE.filter(e => tagKey(e.t) === h);
  const rH = auswerten(E, h), sH = rH.find(s => s.name === ich), sA = rAlle.find(s => s.name === ich);
  const platzH = rH.findIndex(s => s.name === ich) + 1, platzA = rAlle.findIndex(s => s.name === ich) + 1;
  const striche = heuteE.map((_, i) => ((i + 1) % 5 === 0 ? "/ " : "|")).join("");
  const frisch = Date.now() - 30 * 60000;
  $("meintitel").textContent = "Deckel von " + ich;
  $("meininhalt").innerHTML = `<div class="mein">${avatar(ich, aktuellGr(sA), platzH === 1)}<div><span class="big">${f1(sH?.h || 0)}</span> <b>Bier heute</b><br><span class="mute">${platzH ? `Platz ${platzH} heute · ` : ""}Wochenende ${f1(sA?.h || 0)}${platzA ? ` · Platz ${platzA}` : ""}</span></div></div>
    <div class="striche" aria-label="${heuteE.length} Striche heute">${striche || "&nbsp;"}</div>
    <ul class="liste">${meinE.slice(-6).reverse().map(x => `<li><span><time>${uhr(x.t)}</time>${esc(BYK[x.k]?.n || x.k)}${x.wartet ? '<span class="wartet">wartet</span>' : ""}</span>${meine.has(x.cid) && x.t > frisch ? `<button class="weg" data-cid="${esc(x.cid)}">Löschen</button>` : ""}</li>`).join("")}</ul>`;
}
function renderRunde(namen) {
  $("runde").hidden = !runde.offen;
  $("rundeauf").setAttribute("aria-expanded", String(runde.offen));
  $("rundeauf").textContent = runde.offen ? "Runde schließen" : "Runde schmeißen";
  if (!runde.offen) return;
  for (const n of [...runde.namen]) if (!namen.includes(n)) runde.namen.delete(n);
  $("rundegetraenk").innerHTML = DRINKS.map(d => `<button class="chip" data-k="${d.k}" aria-pressed="${d.k === runde.k}">${esc(d.n)}</button>`).join("");
  $("rundenamen").innerHTML = namen.map(n => `<button class="chip" data-n="${esc(n)}" aria-pressed="${runde.namen.has(n)}">${avatar(n, null, false)}<span>${esc(n)}</span></button>`).join("") || '<span class="mute">Noch keine Namen.</span>';
  const alle = namen.length > 0 && namen.every(n => runde.namen.has(n)), d = BYK[runde.k], anz = runde.namen.size;
  $("rundealle").setAttribute("aria-pressed", String(alle)); $("rundealle").textContent = alle ? "Keinen" : "Alle";
  $("rundelos").disabled = !d || !anz;
  $("rundelos").textContent = d && anz ? `${anz} × ${d.n} eintragen` : "Getränk und Leute wählen";
}
function renderNetz() {
  const wart = queue.filter(o => o.t === "neu").length, el = $("netz");
  let text = "", art = "";
  if (wart && netz === "aus") { text = `Kein Netz: ${wart === 1 ? "1 Eintrag wartet" : wart + " Einträge warten"} und ${wart === 1 ? "wird" : "werden"} automatisch nachgeschickt.`; art = "warte"; }
  else if (wart) { text = `${wart === 1 ? "1 Eintrag wird" : wart + " Einträge werden"} gesendet …`; art = "warte"; }
  else if (netz === "aus") { text = `Kein Netz${standZeit ? `: Stand von ${uhr(standZeit)}` : ""}. Eintragen geht trotzdem.`; art = "aus"; }
  el.hidden = !text; el.textContent = text; el.className = "netz " + art;
}
let letzterTipp = { k: null, t: 0 };
function trinken(k, btn) {
  if (!ich) { const w = $("wer"); w.scrollIntoView({ behavior: "smooth", block: "center" }); w.classList.remove("shake"); void w.offsetWidth; w.classList.add("shake"); return; }
  const d = BYK[k]; if (!d) return;
  if (letzterTipp.k === k && Date.now() - letzterTipp.t < 700) return;   // Doppeltipper
  letzterTipp = { k, t: Date.now() };
  btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
  toast(`${d.n} eingetragen`, [neuerOp(ich, d)]);
  render(); senden();
}
function rundeEintragen() {
  const d = BYK[runde.k]; if (!d || !runde.namen.size) return;
  const zeit = Date.now(), cids = [...runde.namen].map(n => neuerOp(n, d, zeit));
  toast(`Runde: ${cids.length} × ${d.n} eingetragen`, cids);
  runde.offen = false; runde.namen.clear(); runde.k = null;
  render(); senden();
}
// Läuft der Name schon auf einem anderen Handy? Dann erst nachfragen (zwei "Max", Vertipper auf "Tom" statt "Tim").
let wahlWartet = null;
async function nameAntippen(n) {
  if (n === ich) { werOffen = false; render(); return; }
  let st = null;
  try { st = await api.namePruefen(n); } catch {}   // ohne Netz einfach weiter
  if (st && st.status === "anderes") {
    wahlWartet = n;
    $("namewarntext").textContent = `„${n}“ ist schon auf einem anderen Handy angemeldet${st.zuletzt ? ` (dort zuletzt um ${uhr(st.zuletzt)} eingetragen)` : ""}. Bist du das wirklich, z. B. mit neuem Handy? Gibt es zwei ${n}, nimm lieber einen anderen Namen, z. B. „${n} B.“.`;
    $("namewarnung").hidden = false; $("namewarnung").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  waehle(n);
}
function waehle(n, uebernehmen = false) {
  const neu = n !== ich;
  ich = n; ls.set(K("ich"), ich); werOffen = false; fotoMeldung = ""; wahlWartet = null; $("namewarnung").hidden = true;
  if (neu || uebernehmen) { queue.push({ t: "name", cid: uuid(), name: n, ueber: uebernehmen }); queueSpeichern(); senden(); }
  render();
  if (!bilder[n]) { const f = $("fotoknopf"); f.classList.remove("puls"); void f.offsetWidth; f.classList.add("puls"); }
}

// ===================== Alle Einträge (#verlauf) =====================
const vf = { name: "", tag: "" };
function renderVerlauf() {
  const E = eintraege(), tl = tage(E), namen = [...new Set(E.map(e => e.name))].sort((a, b) => a.localeCompare(b, "de"));
  if (vf.name && !namen.includes(vf.name)) vf.name = "";
  if (vf.tag && !tl.includes(vf.tag)) vf.tag = "";
  $("alleevt").textContent = titel();
  $("vName").innerHTML = '<option value="">Alle Namen</option>' + namen.map(n => `<option value="${esc(n)}"${n === vf.name ? " selected" : ""}>${esc(n)}</option>`).join("");
  $("vTag").innerHTML = '<option value="">Alle Abende</option>' + tl.map(k => `<option value="${k}"${k === vf.tag ? " selected" : ""}>${esc(tagName(k, tl))}</option>`).join("");
  const liste = E.filter(e => (!vf.name || e.name === vf.name) && (!vf.tag || tagKey(e.t) === vf.tag)).reverse();
  $("vSumme").textContent = liste.length ? `${plural(liste.length, "Getränk", "Getränke")}, zusammen ${f1(liste.reduce((a, e) => a + e.g, 0) / EINHEIT)} Bier.` : "";
  $("vListe").innerHTML = liste.map(e => `<li><span><time>${esc(tagName(tagKey(e.t), tl, true))} ${uhr(e.t)}</time>${esc(e.name)}: ${esc(BYK[e.k]?.n || e.k)}${e.wartet ? '<span class="wartet">wartet</span>' : ""}</span><span class="mute">${f1(e.g / EINHEIT)}</span></li>`).join("") || '<li class="mute">Keine Einträge.</li>';
}

// ===================== Siegerehrung (#siegerehrung) =====================
const lieblings = (E, name) => { const z = {}; for (const e of E) if (e.name === name) z[e.k] = (z[e.k] || 0) + 1; const k = Object.entries(z).sort((a, b) => b[1] - a[1])[0]; return k ? BYK[k[0]]?.n || k[0] : null; };
function siegDaten(E) {
  const tl = tage(E), r = auswerten(E, "alle"), ab = abende(E), fakten = [];
  const laeuft = tl.includes(heute());
  if (!E.length) return { tl, r, ab, fakten, laeuft };
  const g = anlass().ehrengast;
  if (g) {
    const s = r.find(x => x.name === g);
    fakten.push([rolle().n, g, s ? `Platz ${r.indexOf(s) + 1} mit ${f1(s.h)} Bier, am liebsten ${lieblings(E, g)}` : "hat nichts eingetragen"]);
  }
  const sum = E.reduce((a, e) => a + e.g, 0);
  fakten.push(["Zusammen", `${f1(sum / EINHEIT)} Bier`, `${plural(E.length, "Getränk", "Getränke")}, rechnerisch ${f1(sum / EINHEIT * 0.5)} Liter Bier`]);
  const erster = E[0];
  fakten.push(["Hat angefangen", erster.name, `${BYK[erster.k]?.n || erster.k}, ${tagName(tagKey(erster.t), tl)} um ${uhr(erster.t)}`]);
  const spaet = E.reduce((b, e) => { const x = e.t - abendStart(e.t, tw()); return !b || x >= b.x ? { e, x } : b; }, null).e;
  fakten.push(["Nachteule", spaet.name, `${BYK[spaet.k]?.n || spaet.k} um ${uhr(spaet.t)} (${tagName(tagKey(spaet.t), tl)}abend)`]);
  const stunden = {};
  for (const e of E) { const d = new Date(e.t); d.setMinutes(0, 0, 0); const k = d.getTime(); const st = stunden[k] || (stunden[k] = { g: 0, n: 0 }); st.g += e.g; st.n++; }
  const [hk, hv] = Object.entries(stunden).sort((a, b) => b[1].g - a[1].g)[0];
  fakten.push(["Stärkste Stunde", `${uhr(+hk)} bis ${uhr(+hk + 3600e3)}`, `${tagName(tagKey(+hk), tl)}: ${plural(hv.n, "Getränk", "Getränke")}, ${f1(hv.g / EINHEIT)} Bier`]);
  let turbo = null; const proName = {};
  for (const e of E) (proName[e.name] || (proName[e.name] = [])).push(e);
  for (const [n, L] of Object.entries(proName)) {
    let j = 0, sg = 0;
    for (let i = 0; i < L.length; i++) { sg += L[i].g; while (L[i].t - L[j].t > 3600e3) { sg -= L[j].g; j++; } if (!turbo || sg > turbo.g + 1e-9) turbo = { n, g: sg, von: L[j].t, bis: L[i].t }; }
  }
  fakten.push(["Turbo-Stunde", turbo.n, `${f1(turbo.g / EINHEIT)} Bier innerhalb einer Stunde (${tagName(tagKey(turbo.von), tl, true)} ${uhr(turbo.von)} bis ${uhr(turbo.bis)})`]);
  const runden = {};
  for (const e of E) (runden[e.k + "|" + e.t] || (runden[e.k + "|" + e.t] = [])).push(e);
  const gr = Object.values(runden).filter(x => x.length >= 3).sort((a, b) => b.length - a.length || a[0].t - b[0].t)[0];
  if (gr) fakten.push(["Größte Runde", `${gr.length} × ${BYK[gr[0].k]?.n || gr[0].k}`, `${tagName(tagKey(gr[0].t), tl)} um ${uhr(gr[0].t)}`]);
  let dh = null;
  for (const x of r) for (const [tag, d] of Object.entries(x.tage)) if (!dh || d.bis - d.von > dh.sp) dh = { n: x.name, sp: d.bis - d.von, tag };
  if (dh && dh.sp > 0) fakten.push(["Durchhalter", dh.n, `${f1(dh.sp / 3.6e6)} Stunden am Stück dabei (${tagName(dh.tag, tl)})`]);
  const proK = {}; for (const e of E) proK[e.k] = (proK[e.k] || 0) + 1;
  const [lk, ln] = Object.entries(proK).sort((a, b) => b[1] - a[1])[0];
  fakten.push(["Meistbestellt", BYK[lk]?.n || lk, `${ln}× bestellt`]);
  return { tl, r, ab, fakten, laeuft };
}
let siegKey = "";
function renderSieg() {
  const E = eintraege(), d = siegDaten(E), top = d.r.slice(0, 3);
  $("siegevt").textContent = titel();
  $("siegstand").textContent = !E.length ? "" : d.laeuft ? `Zwischenstand von ${uhr(Date.now())} Uhr, es wird noch getrunken` : `Endstand nach ${plural(d.tl.length, "Abend", "Abenden")}`;
  $("teilen").disabled = !E.length;
  const key = top.map(s => s.name + f1(s.h) + (bilder[s.name] || "").length).join("|") + anlass().ehrengast;
  if (key !== siegKey) {   // nur neu zeichnen, wenn sich das Podium ändert (sonst startet die Animation neu)
    siegKey = key;
    const reihenfolge = [[1, top[1]], [0, top[0]], [2, top[2]]];
    $("podium").innerHTML = E.length ? reihenfolge.map(([i, s]) => s ? `<div class="stufe p${i + 1}">${avatar(s.name, null, i === 0)}<b>${esc(s.name)}</b><small>${f1(s.h)} Bier${istGast(s.name) ? " · " + rolle().n : ""}</small><div class="sockel">${i + 1}</div></div>` : "<div></div>").join("")
      : '<p class="mute leer" style="grid-column:1/-1">Noch nichts getrunken.</p>';
  }
  $("siegabendebox").hidden = !d.ab.length;
  $("siegabende").innerHTML = d.ab.map(x => {
    const r = auswerten(E, x.tag), dahinter = r.slice(1, 3).map(s => `${esc(s.name)} ${f1(s.h)}`).join(" · ");
    return `<li><span class="tg">${esc(tagName(x.tag, d.tl))}</span>${avatar(x.sieger.name, null, !x.laeuft)}<span class="nm">${esc(x.sieger.name)}</span><span class="wert">${f1(x.sieger.h)}</span><small class="dahinter">${x.laeuft ? "führt gerade" : "Abendsieger"}${dahinter ? " · dahinter " + dahinter : ""}</small></li>`;
  }).join("");
  $("siegtitel").innerHTML = titelListe(d.r).map(([t, s, fn]) => `<div><b>${t}</b><span>${esc(s.name)}</span><br><small class="mute">${esc(fn(s))}</small></div>`).join("") || '<p class="mute">Noch keine.</p>';
  $("fakten").innerHTML = d.fakten.map(([t, w, x]) => `<div><b>${esc(t)}</b><span class="big">${esc(w)}</span><small>${esc(x)}</small></div>`).join("") || '<p class="mute">Kommt, sobald getrunken wird.</p>';
  $("siegliste").innerHTML = d.r.map((s, i) => `<div class="reihe${i === 0 ? " eins" : ""}"><span class="rang">${i + 1}</span>${avatar(s.name, null, i === 0)}<span class="nm">${esc(s.name)}${gastTag(s.name)}</span><span class="wert">${f1(s.h)} <small>Bier</small></span><div class="mix">${esc(mixText(s.gr))}</div></div>`).join("") || '<p class="mute">Noch niemand.</p>';
}
// Teilbares Bild 1080 × 1350 (passt in WhatsApp)
async function siegBild() {
  const E = eintraege(), d = siegDaten(E), W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), font = (w, px) => `${w} ${px}px "Arial Black", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const kurz = (t, max) => { t = String(t); if (x.measureText(t).width <= max) return t; while (t.length > 1 && x.measureText(t + "…").width > max) t = t.slice(0, -1); return t + "…"; };
  const tinte = "#1b1300";
  x.fillStyle = "#ffc629"; x.fillRect(0, 0, W, H);
  x.fillStyle = tinte; x.textBaseline = "alphabetic";
  x.font = font(900, 100); x.fillText("Siegerehrung", 60, 150);
  x.font = font(700, 40); x.fillText(kurz(`${titel()} · ${d.laeuft ? "Zwischenstand " + uhr(Date.now()) : plural(d.tl.length, "Abend", "Abende")}`, W - 120), 60, 212);
  async function kopf(name, cx, cy, r) {
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath();
    const b = bilder[name];
    if (b && BILD_OK.test(b)) { const img = new Image(); img.src = b; try { await img.decode(); } catch {} x.clip(); x.drawImage(img, cx - r, cy - r, 2 * r, 2 * r); }
    else { x.fillStyle = `hsl(${hue(name)} 85% 62%)`; x.fill(); x.fillStyle = tinte; x.font = font(900, Math.round(r * 0.8)); x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(initialen(name), cx, cy + r * 0.05); }
    x.restore();
    x.lineWidth = Math.max(6, r * 0.08); x.strokeStyle = tinte; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
  }
  function krone(cx, oben, w) {
    const h = w * 0.55; x.beginPath();
    x.moveTo(cx - w / 2, oben + h); x.lineTo(cx - w / 2 - w * 0.05, oben + h * 0.2); x.lineTo(cx - w / 4, oben + h * 0.55); x.lineTo(cx, oben);
    x.lineTo(cx + w / 4, oben + h * 0.55); x.lineTo(cx + w / 2 + w * 0.05, oben + h * 0.2); x.lineTo(cx + w / 2, oben + h); x.closePath();
    x.fillStyle = "#ffe27a"; x.fill(); x.lineWidth = 6; x.lineJoin = "round"; x.strokeStyle = tinte; x.stroke();
  }
  const plaetze = [{ i: 1, cx: 200, r: 82, oben: 770 }, { i: 0, cx: 540, r: 110, oben: 690 }, { i: 2, cx: 880, r: 82, oben: 830 }], boden = 970;
  for (const p of plaetze) {
    const s = d.r[p.i]; if (!s) continue;
    const ay = p.oben - 120 - p.r;
    await kopf(s.name, p.cx, ay, p.r);
    if (p.i === 0) krone(p.cx, ay - p.r - 62, 120);
    x.fillStyle = tinte; x.textAlign = "center"; x.textBaseline = "alphabetic";
    x.font = font(900, p.i === 0 ? 48 : 38); x.fillText(kurz(s.name, 300), p.cx, p.oben - 60);
    x.font = font(700, 30); x.fillText(`${f1(s.h)} Bier`, p.cx, p.oben - 20);
    x.fillStyle = p.i === 0 ? tinte : "#fff8e1"; x.fillRect(p.cx - 150, p.oben, 300, boden - p.oben);
    x.lineWidth = 6; x.strokeStyle = tinte; x.strokeRect(p.cx - 150, p.oben, 300, boden - p.oben);
    x.fillStyle = p.i === 0 ? "#ffc629" : tinte; x.font = font(900, 90); x.fillText(String(p.i + 1), p.cx, p.oben + 100);
  }
  x.fillStyle = tinte; x.fillRect(40, boden, W - 80, 10);
  const zeilen = [...d.ab.map(a => [tagName(a.tag, d.tl), `${a.sieger.name} (${f1(a.sieger.h)} Bier${a.laeuft ? ", führt" : ""})`]),
    ...titelListe(d.r).slice(0, 3).map(([t, s, fn]) => [t, `${s.name} (${fn(s)})`]),
    ...d.fakten.filter(f => ["Turbo-Stunde", "Nachteule", "Größte Runde"].includes(f[0])).map(f => [f[0], f[1]])].slice(0, 6);
  x.fillStyle = "#fff8e1"; x.fillRect(40, 1010, W - 80, 290); x.strokeRect(40, 1010, W - 80, 290);
  x.textAlign = "left";
  zeilen.forEach(([a, b], i) => {
    const y = 1062 + i * 44;
    x.fillStyle = "#5c4a10"; x.font = font(700, 30); x.fillText(kurz(a, 300), 70, y);
    x.fillStyle = tinte; x.font = font(900, 30); x.fillText(kurz(b, W - 450), 380, y);
  });
  x.textAlign = "right"; x.fillStyle = tinte; x.font = font(700, 26); x.fillText("Der Deckel", W - 50, H - 18);
  return new Promise(res => c.toBlob(res, "image/png"));
}
async function teilen() {
  $("teilen").disabled = true; $("teilen").textContent = "Wird gemalt …";
  try {
    const blob = await siegBild(), datei = new File([blob], "siegerehrung.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      try { await navigator.share({ files: [datei], title: "Siegerehrung" }); return; }
      catch (f) { if (f.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob);
    $("siegbild").src = url; $("siegbildladen").href = url; $("bildbox").hidden = false;
    $("bildbox").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch { toast("Das Bild ließ sich nicht erzeugen."); }
  finally { $("teilen").disabled = false; $("teilen").textContent = "Bild teilen"; }
}

// ===================== Fernseher: Rennen =====================
const ROT_MS = 30000;
const tv = { bahnen: new Map(), striche: new Map(), zust: {}, gesehen: null, bannerQ: [], bannerAn: false, sim: [], modus: ls.get("deckel-tvmodus", "auto"), rot: { key: "", idx: 0, seit: 0 }, balken: -1, simT: null, rotT: null };
const mitSim = E => (DEMO && tv.sim.length ? E.concat(tv.sim).sort((a, b) => a.t - b.t) : E);
function tvFolge(E) {
  const tl = tage(E), h = heute(), heuteDa = tl.includes(h);
  if (tv.modus === "heute") return [heuteDa ? h : "alle"];
  if (tv.modus === "alle") return ["alle"];
  const f = []; if (heuteDa) f.push(h); if (tl.length > 1 || !heuteDa) f.push("alle");
  return f;
}
function sichtfenster(lead) {
  if (lead <= 4) return [0, Math.max(4, lead + 1)];
  const lo = Math.max(0, lead - Math.max(4, lead * 0.55));
  return [lo, lead + Math.max(1, (lead - lo) * 0.16)];
}
function neueBahn() {
  const el = document.createElement("div"); el.className = "bahn";
  el.innerHTML = '<div class="tvinfo"><span class="rang"></span><span class="nm"><b></b><span class="tagb" hidden></span></span><span class="wert"></span><span class="mix"></span></div><div class="track"><div class="spur"></div><span class="abtext"></span><div class="fahrer"><span class="kopf"></span></div></div>';
  const q = s => el.querySelector(s);
  return { el, rang: q(".rang"), nm: q(".nm b"), tag: q(".tagb"), wert: q(".wert"), mix: q(".mix"), spur: q(".spur"), ab: q(".abtext"), fahrer: q(".fahrer"), kopf: q(".kopf"), key: "" };
}
function banner(t) { if (tv.bannerQ.length < 4) tv.bannerQ.push(t); if (!tv.bannerAn) naechsterBanner(); }
function naechsterBanner() {
  const t = tv.bannerQ.shift();
  if (!t) { tv.bannerAn = false; $("banner").classList.remove("an"); return; }
  tv.bannerAn = true; $("banner").textContent = t; $("banner").classList.add("an");
  setTimeout(naechsterBanner, 3800);
}
function renderTV() {
  const E = mitSim(eintraege()), tl = tage(E), h = heute(), folge = tvFolge(E), key = folge.join("|");
  if (tv.rot.key !== key) tv.rot = { key, idx: 0, seit: Date.now() };
  const per = folge[tv.rot.idx % folge.length], r = auswerten(E, per), siege = siegeZaehlen(E);
  const lead = r[0]?.h || 0, [lo, hi] = sichtfenster(lead);
  const pos = x => (x < lo - 0.001 ? null : 3 + (x - lo) / (hi - lo) * 92);

  $("tvevt").textContent = titel();
  $("tvperiode").textContent = per === "alle" ? "Wochenende gesamt" : per === h ? "Heute Abend" : `${tagName(per, tl)}abend`;
  $("tvtag").textContent = per === "alle" ? (tl.length ? plural(tl.length, "Abend", "Abende") : "") : tagName(per, tl);
  $("tvwechselbox").hidden = folge.length < 2;
  if (folge.length > 1 && tv.balken !== tv.rot.seit) {
    tv.balken = tv.rot.seit; const b = $("tvwechsel");
    b.style.animation = "none"; void b.offsetWidth; b.style.animation = `fuellen ${ROT_MS}ms linear forwards`;
  }
  document.querySelectorAll("[data-modus]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.modus === tv.modus)));
  const ziel = tvZiel(E);
  $("tvumschalten").hidden = !ziel;
  if (ziel) $("tvumschalten").textContent = ziel === "alle" ? "Zum Wochenende →" : "Zu heute Abend →";
  const k = r[0];
  // König der gezeigten Wertung, daneben immer der Ehrengast (egal wie viel er trinkt)
  const koenigTitel = per === "alle" ? "König des Wochenendes" : "König des Abends", gast = anlass().ehrengast;
  let kopf = "";
  if (k && k.h > 0) kopf += `<div class="koenig">${avatar(k.name, aktuellGr(k), true)}<div><small>${koenigTitel}${istGast(k.name) ? ` · ${rolle().n}` : ""}</small><div class="big">${esc(k.name)}</div><span>${f1(k.h)} Bier · ${f1(k.g)} g Alkohol</span></div></div>`;
  if (gast && !(k && k.h > 0 && k.name === gast)) {
    const sg = r.find(x => x.name === gast), platz = r.indexOf(sg) + 1;
    kopf += `<div class="koenig gastkarte">${avatar(gast, aktuellGr(sg), false)}<div><small>${rolle().n}</small><div class="big">${esc(gast)}</div><span>${sg ? `Platz ${platz} · ${f1(sg.h)} Bier` : per === "alle" ? "noch nichts getrunken" : "heute noch nichts getrunken"}</span></div></div>`;
  }
  $("tvkoenig").innerHTML = kopf;
  const anz = r.reduce((a, s) => a + s.n, 0), sum = r.reduce((a, s) => a + s.g, 0);
  $("tvzahlen").innerHTML = `<span><b>${anz}</b> Getränke</span><span><b>${f1(sum / EINHEIT)}</b> Bier</span><span><b>${uhr(Date.now())}</b> Uhr</span>`;
  const chips = titelListe(r).map(([t, s, fn]) => `<div><b>${t}</b>${esc(s.name)} <span>(${esc(fn(s))})</span></div>`);
  for (const x of abende(E)) chips.push(`<div class="abend"><b>${esc(tagName(x.tag, tl))}</b>${esc(x.sieger.name)} <span>(${f1(x.sieger.h)}${x.laeuft ? ", führt" : ""})</span></div>`);
  $("tvtitel").innerHTML = chips.join("");

  // Skala
  const schritt = hi - lo <= 6 ? 1 : hi - lo <= 14 ? 2 : 5, soll = new Set();
  for (let v = Math.ceil(lo / schritt) * schritt; v <= hi; v += schritt) {
    soll.add(v);
    let t = tv.striche.get(v);
    if (!t) { t = document.createElement("i"); t.innerHTML = `<b>${v}</b>`; $("skala").append(t); tv.striche.set(v, t); }
    t.style.left = pos(v) + "%";
  }
  for (const [v, t] of tv.striche) if (!soll.has(v)) { t.remove(); tv.striche.delete(v); }

  // Bahnen
  const z = tv.zust[per] || (tv.zust[per] = { rang: null, h: {} });
  $("tvleer").hidden = r.length > 0;
  $("strecke").style.height = r.length ? `calc(var(--lh) * ${r.length})` : "0";
  const neuRang = {}, da = new Set();
  r.forEach((s, i) => {
    neuRang[s.name] = i; da.add(s.name);
    let b = tv.bahnen.get(s.name);
    if (!b) { b = neueBahn(); tv.bahnen.set(s.name, b); b.el.style.top = `calc(var(--lh) * ${i})`; $("strecke").append(b.el); }
    b.el.style.top = `calc(var(--lh) * ${i})`;
    b.el.classList.toggle("u", i % 2 === 0);
    b.el.classList.toggle("eins", i === 0);
    b.el.classList.toggle("gast", istGast(s.name));
    b.rang.textContent = i + 1; b.nm.textContent = s.name; b.tag.hidden = !istGast(s.name); b.tag.textContent = rolle().n;
    b.wert.textContent = f1(s.h); b.mix.textContent = mixZeile(s, siege, per);
    const x = pos(s.h);
    b.el.classList.toggle("ab", x == null);
    b.ab.textContent = x == null ? `abgehängt, ${f1(lo - s.h)} Bier hinter dem Feld` : "";
    b.fahrer.style.left = (x ?? 3) + "%"; b.spur.style.width = (x ?? 0) + "%";
    const gr = aktuellGr(s), kk = [(bilder[s.name] || "").length, gr, i === 0, istGast(s.name), anlass().rolle].join("|");
    if (b.key !== kk) { b.kopf.innerHTML = avatar(s.name, gr, i === 0); b.key = kk; }
    if (z.rang && z.h[s.name] != null && s.h > z.h[s.name] + 0.001) {
      const p = document.createElement("span"); p.className = "plus"; p.textContent = "+" + f1(s.h - z.h[s.name]);
      b.fahrer.append(p); setTimeout(() => p.remove(), 2100);
      b.fahrer.classList.remove("hopp"); void b.fahrer.offsetWidth; b.fahrer.classList.add("hopp");
    }
    z.h[s.name] = s.h;
  });
  if (z.rang) for (const s of r) {
    const a = z.rang[s.name], n = neuRang[s.name];
    if (a == null || n >= a) continue;
    const opfer = r.filter(o => o.name !== s.name && z.rang[o.name] != null && z.rang[o.name] < a && neuRang[o.name] > n).map(o => o.name);
    if (!opfer.length) continue;
    const b = tv.bahnen.get(s.name); b.el.classList.remove("flash"); void b.el.offsetWidth; b.el.classList.add("flash");
    banner(n === 0 ? `${s.name} überholt ${opfer[0]} und übernimmt die Führung!` : `${s.name} zieht an ${opfer.slice(0, 2).join(" und ")} vorbei!`);
  }
  z.rang = neuRang;
  for (const [n, b] of tv.bahnen) if (!da.has(n)) { b.el.remove(); tv.bahnen.delete(n); }

  // Runden erkennen: mindestens drei gleiche Getränke mit derselben Uhrzeit
  if (!tv.gesehen) tv.gesehen = new Set(E.map(e => e.cid));
  else {
    const neu = E.filter(e => !tv.gesehen.has(e.cid)), gruppen = {};
    for (const e of neu) { tv.gesehen.add(e.cid); (gruppen[e.k + "|" + e.t] || (gruppen[e.k + "|" + e.t] = [])).push(e); }
    for (const g of Object.values(gruppen)) if (g.length >= 3) banner(`Runde! ${g.length} × ${BYK[g[0].k]?.n || g[0].k}`);
  }
  const letzte = E.slice(-6).reverse();
  $("ticker").innerHTML = (netz === "aus" ? `<span class="aus">Keine Verbindung${standZeit ? ", Stand " + uhr(standZeit) : ""}</span>` : "") +
    (letzte.map(e => `<span>${uhr(e.t)} <b>${esc(e.name)}</b> ${esc(BYK[e.k]?.n || e.k)} +${f1(e.g / EINHEIT)}</span>`).join("") || "<span>Noch keine Getränke. Prost!</span>");
}
// Wohin der Knopf (bzw. Leertaste/Pfeiltasten am Laptop) gerade wechselt
function tvZiel(E) {
  const tl = tage(E), h = heute(), jetzt = tvFolge(E)[tv.rot.idx % tvFolge(E).length];
  if (!tl.includes(h) || tl.length < 2) return null;
  return jetzt === "alle" ? h : "alle";
}
function tvUmschalten() {
  const E = mitSim(eintraege()), ziel = tvZiel(E); if (!ziel) return;
  if (tv.modus === "auto") { const f = tvFolge(E); tv.rot.idx = Math.max(0, f.indexOf(ziel)); tv.rot.seit = Date.now(); }
  else { tv.modus = ziel === "alle" ? "alle" : "heute"; ls.set("deckel-tvmodus", tv.modus); tv.rot.key = ""; }
  renderTV();
}
function tvRotation() {
  const folge = tvFolge(mitSim(eintraege()));
  if (folge.join("|") !== tv.rot.key) { renderTV(); return; }
  if (folge.length > 1 && Date.now() - tv.rot.seit >= ROT_MS) { tv.rot.idx = (tv.rot.idx + 1) % folge.length; tv.rot.seit = Date.now(); renderTV(); }
}
function simSchritt() {
  const r = auswerten(mitSim(eintraege()), heute()); if (!r.length) return;
  if (r[0].h > 14) { tv.sim = []; tv.zust = {}; renderTV(); return; }
  const verfolger = r.slice(1, -1), s = Math.random() < 0.2 || !verfolger.length ? r[0] : verfolger[Math.floor(Math.random() * verfolger.length)];
  const pool = ["bier_gross", "bier_gross", "bier_gross", "bier_klein", "mische", "mische", "schnaps", "schnaps", "likoer"], k = pool[Math.floor(Math.random() * pool.length)];
  tv.sim.push({ id: null, cid: uuid(), name: s.name, k, g: BYK[k].g, t: Date.now() });
  renderTV();
}
let sperre = null;
async function wachHalten(an) {
  try {
    if (an && !sperre && navigator.wakeLock) { sperre = await navigator.wakeLock.request("screen"); sperre.addEventListener("release", () => { sperre = null; }); }
    else if (!an && sperre) { await sperre.release(); sperre = null; }
  } catch {}
}

// ===================== Admin =====================
const adm = { code: ls.get("deckel-admin", null), ok: false, status: null, umben: null, fName: "", fTag: "", liste: null };
const kennung = t => String(t).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 36).replace(/-+$/, "") || "anlass";
function freieKennung(t) {
  const vorhanden = new Set((adm.liste || []).map(x => x.event)), basis = kennung(t);
  let k = basis; for (let i = 2; vorhanden.has(k); i++) k = `${basis}-${i}`;
  return k;
}
const linkFuer = ev => { const u = new URL(mitmachLink()); u.search = ev === "jga" ? "" : "?e=" + encodeURIComponent(ev); return u.toString(); };
function zeitraum(von, bis) {
  if (!von) return "noch leer";
  const f = t => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "numeric", year: "numeric" });
  return f(von) === f(bis) ? f(von) : `${f(von)} bis ${f(bis)}`;
}
async function adminListeLaden() {
  try { const r = await api.admin("admin_anlaesse", { p_code: adm.code }); if (r && r.ok) adm.liste = r.liste; } catch {}
  renderAnlaesse();
}
function renderAnlaesse() {
  const l = adm.liste;
  if (!l) return;
  const alle = l.some(x => x.event === EVENT) ? l : [{ event: EVENT, titel: anlass().titel, anzahl: srv.e.length, von: null, bis: null }, ...l];
  $("anlassliste").innerHTML = alle.map(x => `<li class="${x.event === EVENT ? "hier" : ""}"><span>${esc(x.titel || x.event)}${x.event === EVENT ? " (hier)" : ""}<small>${esc(linkFuer(x.event))}<br>${plural(x.anzahl || 0, "Getränk", "Getränke")} · ${esc(zeitraum(x.von, x.bis))}</small></span>${x.event === EVENT ? "" : `<a class="weg" href="?e=${encodeURIComponent(x.event)}#admin">Verwalten</a>`}</li>`).join("");
}
let meldungT = null;
function meldung(text, fehler = false) {
  const m = $("adminmeldung"); m.textContent = text; m.className = "meldung" + (fehler ? " fehler" : ""); m.hidden = false;
  clearTimeout(meldungT); meldungT = setTimeout(() => { m.hidden = true; }, 6000);
}
async function adminStart() {
  renderAdmin(true);
  try {
    adm.status = await api.admin("admin_status");
    if (adm.code && adm.status === "gesetzt") {
      adm.ok = (await api.admin("admin_pruefen", { p_code: adm.code })) === true;
      if (!adm.ok) { adm.code = null; ls.set("deckel-admin", null); }
    }
  } catch (f) { meldung(f.message || "Keine Verbindung zum Server.", true); }
  renderAdmin(true);
  if (adm.ok) adminListeLaden();
}
async function adminAufruf(fn, args, erfolg) {
  try {
    const r = await api.admin(fn, { p_code: adm.code, ...args });
    if (r && r.ok === false) {
      meldung(r.fehler || "Hat nicht geklappt.", true);
      if (r.fehler === "Falscher Admin-Code") { adm.ok = false; adm.code = null; ls.set("deckel-admin", null); renderAdmin(true); }
      return null;
    }
    if (erfolg) meldung(typeof erfolg === "function" ? erfolg(r) : erfolg);
    await laden(); renderAdmin(true); adminListeLaden();
    return r || {};
  } catch (f) { meldung(f.message || "Keine Verbindung zum Server.", true); return null; }
}
const adminNamen = E => [...new Set([...E.map(e => e.name), ...(srv.n || []), ...Object.keys(bilder)])].sort((a, b) => a.localeCompare(b, "de"));
function renderAdmin(voll = false) {
  $("adminevent").textContent = `„${EVENT}“`; $("loeschevent").textContent = EVENT;
  $("adminlogin").hidden = adm.ok; $("adminbereich").hidden = !adm.ok;
  if (!adm.ok) {
    const offen = adm.status === "offen";
    $("adminlogintitel").textContent = offen ? "Admin-Code festlegen" : "Admin-Code eingeben";
    $("adminloginhinweis").textContent = adm.status == null ? "Lade …" : offen
      ? "Noch gibt es keinen Admin. Wer jetzt einen Code festlegt (mindestens 6 Zeichen), ist Admin für alle Anlässe. Mach das am besten sofort."
      : "Der Admin-Bereich ist mit einem Code geschützt.";
    $("adminknopf").textContent = offen ? "Festlegen" : "Entsperren";
    $("admincode").setAttribute("autocomplete", offen ? "new-password" : "current-password");
    return;
  }
  const E = srvEintraege(), tl = tage(E), namen = adminNamen(E), a = anlass();
  $("admintitel").textContent = a.titel || EVENT;
  if (voll) {
    qrZeichnen($("adminqr")); $("adminlink").textContent = mitmachLink(); $("admintv").href = "#tafel";
    renderAnlaesse();
    $("aTitel").value = a.titel || "";
    $("aRolle").value = a.rolle;
    $("aWechsel").innerHTML = Array.from({ length: 13 }, (_, i) => `<option value="${i}"${i === tw() ? " selected" : ""}>${String(i).padStart(2, "0")}:00 Uhr</option>`).join("");
    if (adm.fName && !namen.includes(adm.fName)) adm.fName = "";
    if (adm.fTag && !tl.includes(adm.fTag)) adm.fTag = "";
    $("fName").innerHTML = '<option value="">Alle Namen</option>' + namen.map(n => `<option value="${esc(n)}"${n === adm.fName ? " selected" : ""}>${esc(n)}</option>`).join("");
    $("fTag").innerHTML = '<option value="">Alle Abende</option>' + tl.map(k => `<option value="${k}"${k === adm.fTag ? " selected" : ""}>${esc(tagName(k, tl))}</option>`).join("");
  }
  if (voll || document.activeElement !== $("aGast")) {   // Auswahl immer aktuell halten, ohne eine laufende Auswahl zu stören
    const wert = voll ? a.ehrengast || "" : $("aGast").value;
    $("aGast").innerHTML = '<option value="">kein Ehrengast</option>' + [...new Set([...namen, ...(wert ? [wert] : [])])].map(n => `<option value="${esc(n)}"${n === wert ? " selected" : ""}>${esc(n)}</option>`).join("");
  }
  if (voll || !adm.umben) {
    const leute = auswerten(E, "alle");
    $("adminleute").innerHTML = namen.map(n => {
      const s = leute.find(x => x.name === n), info = s ? `${plural(s.n, "Getränk", "Getränke")} · ${f1(s.h)} Bier` : "noch nichts getrunken";
      if (adm.umben === n) return `<div class="person">${avatar(n, null, false)}<div class="pinfo"><b>${esc(n)}</b><form class="zeile umben" data-alt="${esc(n)}"><input name="neu" value="${esc(n)}" maxlength="24" autocomplete="off" aria-label="Neuer Name für ${esc(n)}"><button class="knopf">Speichern</button><button type="button" class="knopf hell" data-abbr="1">Abbrechen</button></form><small class="hinweis" data-hinweis="1"></small></div></div>`;
      return `<div class="person">${avatar(n, null, false)}<div class="pinfo"><b>${esc(n)}</b>${gastTag(n)}<small>${info}</small></div><div class="paktion"><button class="weg" data-umben="${esc(n)}">Umbenennen</button>${bilder[n] ? `<button class="weg" data-bildweg="${esc(n)}">Foto löschen</button>` : ""}</div></div>`;
    }).join("") || '<p class="mute">Noch niemand.</p>';
  }
  const liste = E.filter(e => (!adm.fName || e.name === adm.fName) && (!adm.fTag || tagKey(e.t) === adm.fTag)).slice(-150).reverse();
  $("adminliste").innerHTML = liste.map(e => `<li><span><time>${esc(tagName(tagKey(e.t), tl, true))} ${uhr(e.t)}</time>${esc(e.name)}: ${esc(BYK[e.k]?.n || e.k)}</span><button class="weg" data-id="${Number(e.id)}">Löschen</button></li>`).join("") || '<li class="mute">Keine Einträge.</li>';
}

// ===================== Allgemein =====================
let toastT = null, toastCids = null;
function toast(text, cids = null) {
  $("toasttext").textContent = text; toastCids = cids; $("undo").hidden = !cids;
  $("toast").classList.add("an"); clearTimeout(toastT);
  toastT = setTimeout(() => $("toast").classList.remove("an"), cids ? 7000 : 4000);
}
function render() {
  if (ansicht === "tv") renderTV();
  else if (ansicht === "admin") renderAdmin(false);
  else if (ansicht === "verlauf") renderVerlauf();
  else if (ansicht === "sieg") renderSieg();
  else renderHandy();
  renderNetz();
}
function route() {
  const h = location.hash;
  ansicht = h === "#tafel" ? "tv" : h === "#admin" ? "admin" : h === "#verlauf" ? "verlauf" : h === "#siegerehrung" ? "sieg" : "handy";
  $("eingabe").hidden = ansicht !== "handy"; $("tv").hidden = ansicht !== "tv"; $("admin").hidden = ansicht !== "admin"; $("alle").hidden = ansicht !== "verlauf"; $("sieg").hidden = ansicht !== "sieg";
  if (ansicht === "sieg") { siegKey = ""; $("bildbox").hidden = true; }   // Podium beim Öffnen neu enthüllen
  document.body.classList.toggle("tv", ansicht === "tv");
  clearInterval(tv.simT); clearInterval(tv.rotT);
  if (ansicht === "tv") {
    qrZeichnen($("qrtv"));
    tv.rotT = setInterval(tvRotation, 1000);
    if (DEMO) tv.simT = setInterval(simSchritt, 4000);
    wachHalten(true);
  } else wachHalten(false);
  if (ansicht === "admin") adminStart();
  scrollTo(0, 0); render(); takt();
}

// ----- Ereignisse: Handy -----
$("karte").addEventListener("click", e => { const b = e.target.closest(".opt"); if (b) trinken(b.dataset.k, b); });
$("namen").addEventListener("click", e => { const b = e.target.closest(".chip"); if (b) nameAntippen(b.dataset.n); });
$("nameja").addEventListener("click", () => { if (wahlWartet) waehle(wahlWartet, true); });
$("namenein").addEventListener("click", () => { wahlWartet = null; $("namewarnung").hidden = true; });
$("neuform").addEventListener("submit", async e => {
  e.preventDefault();
  const eingabe = normName($("neuname").value); if (!eingabe) return;
  const n = namenListe(eintraege()).find(x => x.toLowerCase() === eingabe.toLowerCase()) || eingabe;   // "tom" = "Tom"
  if (!extraNamen.includes(n)) { extraNamen.push(n); ls.set(K("namen"), extraNamen); }
  $("neuname").value = "";
  await nameAntippen(n);
  if (ich === n) $("foto").scrollIntoView({ behavior: "smooth", block: "center" });
});
$("datei").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f || !ich) return;
  fotoMeldung = "Wird gezeichnet …"; renderHandy();
  try {
    const bild = await comicBild(f);
    const ok = await api.bildSetzen(ich, bild);
    if (ok === false) throw new Error("fremd");
    bilder[ich] = bild; bildStand[ich] = -1;
    fotoMeldung = "Fertig! So fährst du im Rennen mit.";
  } catch (f) {
    fotoMeldung = f.message === "fremd" ? "Für diesen Namen hat schon ein anderes Handy ein Bild hochgeladen. Der Admin kann es löschen." : netz === "aus" || f.status == null ? "Hat nicht geklappt. Ohne Netz geht das Foto nicht, probier es gleich nochmal." : "Hat nicht geklappt. Probier ein anderes Foto.";
  }
  render();
});
$("werauf").addEventListener("click", () => { werOffen = true; renderHandy(); $("wer").scrollIntoView({ behavior: "smooth", block: "start" }); });
$("werzu").addEventListener("click", () => { werOffen = false; renderHandy(); });
$("meininhalt").addEventListener("click", e => { const b = e.target.closest("[data-cid]"); if (b) { rueckgaengig([b.dataset.cid]); toast("Gelöscht"); } });
$("undo").addEventListener("click", () => { if (toastCids) { rueckgaengig(toastCids); toastCids = null; toast("Rückgängig gemacht"); } });
$("tabs").addEventListener("click", e => { const b = e.target.closest(".tab"); if (b) { handyPeriode = b.dataset.p; renderHandy(); } });
$("rundeauf").addEventListener("click", () => {
  runde.offen = !runde.offen;
  if (runde.offen && ich && !runde.namen.size) runde.namen.add(ich);
  renderRunde(namenListe(eintraege()));
});
$("rundegetraenk").addEventListener("click", e => { const b = e.target.closest(".chip"); if (b) { runde.k = b.dataset.k; renderRunde(namenListe(eintraege())); } });
$("rundenamen").addEventListener("click", e => {
  const b = e.target.closest(".chip"); if (!b) return;
  const n = b.dataset.n; runde.namen.has(n) ? runde.namen.delete(n) : runde.namen.add(n);
  renderRunde(namenListe(eintraege()));
});
$("rundealle").addEventListener("click", () => {
  const namen = namenListe(eintraege());
  if (namen.every(n => runde.namen.has(n))) runde.namen.clear(); else namen.forEach(n => runde.namen.add(n));
  renderRunde(namen);
});
$("rundelos").addEventListener("click", rundeEintragen);
$("qrauf").addEventListener("click", () => {
  const auf = $("qrbox").hidden;
  $("qrbox").hidden = !auf; $("qrauf").setAttribute("aria-expanded", String(auf));
  if (auf) { qrZeichnen($("qrhandy")); $("qrlink").textContent = mitmachLink(); }
});
$("kopieren").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(mitmachLink()); toast("Link kopiert"); }
  catch { toast("Kopieren ging nicht. Link oben markieren und kopieren."); }
});

$("teilen").addEventListener("click", teilen);
$("vName").addEventListener("change", e => { vf.name = e.target.value; renderVerlauf(); });
$("vTag").addEventListener("change", e => { vf.tag = e.target.value; renderVerlauf(); });

// ----- Ereignisse: Fernseher -----
document.querySelectorAll("[data-modus]").forEach(b => b.addEventListener("click", () => {
  tv.modus = b.dataset.modus; ls.set("deckel-tvmodus", tv.modus); tv.rot.key = ""; renderTV(); b.blur();
}));
$("tvumschalten").addEventListener("click", e => { tvUmschalten(); e.currentTarget.blur(); });
document.addEventListener("keydown", e => {
  if (ansicht !== "tv" || e.altKey || e.ctrlKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === " " && e.target.tagName === "BUTTON") return;   // Leertaste drückt sonst den Knopf mit Fokus
  if (e.key === " " || e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); tvUmschalten(); }
  if (e.key === "f" || e.key === "F") $("vollbild").click();
  if (e.key === "a" || e.key === "A") { tv.modus = "auto"; ls.set("deckel-tvmodus", "auto"); tv.rot.key = ""; renderTV(); }
});
$("vollbild").addEventListener("click", async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch {} });

// ----- Ereignisse: Admin -----
$("adminform").addEventListener("submit", async e => {
  e.preventDefault();
  const code = $("admincode").value; if (!code) return;
  try {
    if (adm.status === "offen") {
      if (code.length < 6) { meldung("Der Code braucht mindestens 6 Zeichen.", true); return; }
      if (!(await api.admin("admin_festlegen", { p_code: code }))) { adm.status = "gesetzt"; meldung("Es gibt schon einen Admin-Code. Gib ihn ein.", true); renderAdmin(true); return; }
      meldung("Admin-Code festgelegt. Merk ihn dir gut.");
    } else if ((await api.admin("admin_pruefen", { p_code: code })) !== true) { meldung("Falscher Code.", true); return; }
    adm.code = code; adm.ok = true; adm.status = "gesetzt"; ls.set("deckel-admin", code); $("admincode").value = "";
    renderAdmin(true); adminListeLaden();
  } catch (f) { meldung(f.message || "Keine Verbindung zum Server.", true); }
});
$("anlassform").addEventListener("submit", e => {
  e.preventDefault();
  adminAufruf("admin_anlass_setzen", { p_event: EVENT, p_titel: $("aTitel").value, p_ehrengast: $("aGast").value, p_rolle: $("aRolle").value, p_tagwechsel: Number($("aWechsel").value) }, "Gespeichert.");
});
$("adminleute").addEventListener("click", e => {
  const u = e.target.closest("[data-umben]"), w = e.target.closest("[data-bildweg]"), abbr = e.target.closest("[data-abbr]");
  if (u) { adm.umben = u.dataset.umben; renderAdmin(true); const i = $("adminleute").querySelector("form.umben input"); if (i) { i.focus(); i.select(); } }
  if (abbr) { adm.umben = null; renderAdmin(true); }
  if (w) adminAufruf("admin_bild_loeschen", { p_event: EVENT, p_name: w.dataset.bildweg }, `Foto von „${w.dataset.bildweg}“ gelöscht.`);
});
$("adminleute").addEventListener("input", e => {
  const f = e.target.closest("form.umben"); if (!f) return;
  const neu = normName(e.target.value), alt = f.dataset.alt, ziel = adminNamen(srvEintraege()).find(n => n === neu && n !== alt);
  f.parentElement.querySelector("[data-hinweis]").textContent = ziel ? `Wird mit „${ziel}“ zusammengelegt.` : "";
});
$("adminleute").addEventListener("submit", async e => {
  const f = e.target.closest("form.umben"); if (!f) return;
  e.preventDefault();
  const alt = f.dataset.alt, neu = normName(f.elements.neu.value);
  if (!neu) { meldung("Der Name darf nicht leer sein.", true); return; }
  adm.umben = null;
  await adminAufruf("admin_umbenennen", { p_event: EVENT, p_alt: alt, p_neu: neu }, r => r.zusammengelegt ? `„${alt}“ und „${neu}“ sind jetzt zusammengelegt.` : `„${alt}“ heißt jetzt „${neu}“.`);
});
$("adminliste").addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (b) adminAufruf("admin_eintrag_loeschen", { p_event: EVENT, p_id: Number(b.dataset.id) }, "Eintrag gelöscht."); });
$("fName").addEventListener("change", e => { adm.fName = e.target.value; renderAdmin(false); });
$("fTag").addEventListener("change", e => { adm.fTag = e.target.value; renderAdmin(false); });
$("codeform").addEventListener("submit", async e => {
  e.preventDefault();
  const neu = $("neuercode").value;
  if (neu.length < 6) { meldung("Der neue Code braucht mindestens 6 Zeichen.", true); return; }
  if (await adminAufruf("admin_code_aendern", { p_neu: neu }, "Admin-Code geändert.")) { adm.code = neu; ls.set("deckel-admin", neu); $("neuercode").value = ""; }
});
$("loeschform").addEventListener("submit", e => {
  e.preventDefault();
  if ($("loeschname").value.trim() !== EVENT) { meldung(`Zum Bestätigen genau „${EVENT}“ eintippen.`, true); return; }
  $("loeschname").value = "";
  adminAufruf("admin_anlass_loeschen", { p_event: EVENT }, r => `Anlass gelöscht (${plural(r.eintraege || 0, "Eintrag", "Einträge")}).`);
});
$("neuTitel").addEventListener("input", e => {
  const t = e.target.value.trim();
  $("neuVorschau").textContent = t ? `Link wird: ${linkFuer(freieKennung(t))}` : "";
});
$("neuanlass").addEventListener("submit", async e => {
  e.preventDefault();
  const t = $("neuTitel").value.trim(); if (!t) { meldung("Bitte einen Titel eingeben.", true); return; }
  const ev = freieKennung(t), r = await adminAufruf("admin_anlass_anlegen", { p_event: ev, p_titel: t }, `„${t}“ angelegt.`);
  if (r) { $("neuTitel").value = ""; $("neuVorschau").textContent = ""; location.href = `?e=${encodeURIComponent(ev)}#admin`; }
});
$("adminkopieren").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(mitmachLink()); meldung("Link kopiert."); } catch { meldung("Kopieren ging nicht. Link oben markieren und kopieren.", true); }
});
$("adminraus").addEventListener("click", () => { adm.ok = false; adm.code = null; ls.set("deckel-admin", null); renderAdmin(true); });

// ----- Start -----
$("demo").hidden = !DEMO; $("tvdemo").hidden = !DEMO;
renderKarte();
addEventListener("hashchange", route);
addEventListener("online", () => { netz = "ok"; senden(); });
addEventListener("offline", () => { netz = "aus"; render(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { senden(); if (ansicht === "tv") wachHalten(true); } });
if (!DEMO && "serviceWorker" in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});
route();
senden();
})();
