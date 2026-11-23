// Opslag op de tablet (IndexedDB). De gegevens zijn opgebouwd als
// seizoen -> tornooi -> ronde -> poule -> wedstrijd, zodat later meerdere
// seizoenen en tornooien (bv. jeugdtornooi) kunnen worden toegevoegd.
import { STANDAARD_REGELS, speelvolgorde, KLASSES } from './rules.js';

export const SCHEMA_VERSIE = 1;
const DB_NAAM = 'clubtornooi';
const TABELLEN = ['seizoenen', 'tornooien', 'rondes', 'spelers', 'klassementen', 'deelnames', 'poules', 'pouleSpelers', 'wedstrijden', 'instellingen'];

function nieuwId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// ---------- lage laag: IndexedDB met terugval op localStorage ----------
function openIdb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('geen IndexedDB')); return; }
    const req = indexedDB.open(DB_NAAM, 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('tabellen')) db.createObjectStore('tabellen'); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

class IdbOpslag {
  constructor(db) { this.db = db; }
  leesAlles() {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('tabellen', 'readonly');
      const store = tx.objectStore('tabellen');
      const uit = {};
      const req = store.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { uit[c.key] = c.value; c.continue(); } else resolve(uit); };
      req.onerror = () => reject(req.error);
    });
  }
  schrijf(tabellen) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('tabellen', 'readwrite');
      const store = tx.objectStore('tabellen');
      for (const [naam, waarde] of Object.entries(tabellen)) store.put(waarde, naam);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

class LocalOpslag {
  leesAlles() { try { return Promise.resolve(JSON.parse(localStorage.getItem(DB_NAAM) || '{}')); } catch { return Promise.resolve({}); } }
  async schrijf(tabellen) { const alles = await this.leesAlles(); Object.assign(alles, tabellen); localStorage.setItem(DB_NAAM, JSON.stringify(alles)); }
}

class GeheugenOpslag { constructor() { this.d = {}; } async leesAlles() { return structuredClone(this.d); } async schrijf(t) { Object.assign(this.d, structuredClone(t)); } }

export async function maakOpslag({ geheugen = false } = {}) {
  if (geheugen) return new GeheugenOpslag();
  try { return new IdbOpslag(await openIdb()); } catch { return new LocalOpslag(); }
}

// ---------- gegevensmodel ----------
export class Store {
  constructor(opslag) {
    this.opslag = opslag;
    this.d = {};
    this.wachtrij = Promise.resolve();
    this.fout = null;
  }

  async laad() {
    const ruw = await this.opslag.leesAlles();
    for (const t of TABELLEN) this.d[t] = Array.isArray(ruw[t]) ? ruw[t] : [];
    this.d.meta = ruw.meta || { schemaVersie: SCHEMA_VERSIE };
    if (!this.d.seizoenen.length) await this.initialiseer();
    return this;
  }

  bewaar(...tabellen) {
    const deel = {};
    for (const t of tabellen) deel[t] = this.d[t];
    deel.meta = this.d.meta;
    this.wachtrij = this.wachtrij.then(() => this.opslag.schrijf(structuredClone(deel))).catch((e) => { this.fout = e; console.error(e); });
    return this.wachtrij;
  }

  async initialiseer(seizoenNaam = huidigSeizoenNaam()) {
    const seizoen = { id: nieuwId(), naam: seizoenNaam, actief: true };
    const tornooi = { id: nieuwId(), seizoenId: seizoen.id, naam: 'Clubtornooi', soort: 'clubtornooi' };
    this.d.seizoenen = [seizoen];
    this.d.tornooien = [tornooi];
    this.d.rondes = [
      { id: nieuwId(), tornooiId: tornooi.id, soort: 'voorronde', volgnr: 1, datum: null, maxPoule: 4 },
      { id: nieuwId(), tornooiId: tornooi.id, soort: 'finale', volgnr: 1, datum: null, maxPoule: 4 },
      { id: nieuwId(), tornooiId: tornooi.id, soort: 'troostfinale', volgnr: 1, datum: null, maxPoule: 5 },
    ];
    this.d.instellingen = [{ id: nieuwId(), tornooiSoort: 'clubtornooi', regels: structuredClone(STANDAARD_REGELS) }];
    for (const t of ['deelnames', 'poules', 'pouleSpelers', 'wedstrijden']) this.d[t] = [];
    // spelers en klassementen blijven bestaan
    this.d.meta = { schemaVersie: SCHEMA_VERSIE };
    await this.bewaar(...TABELLEN);
  }

  // --- seizoen, tornooi, regels ---
  get seizoen() { return this.d.seizoenen.find((s) => s.actief) || this.d.seizoenen[0]; }
  get tornooi() { return this.d.tornooien.find((t) => t.seizoenId === this.seizoen.id) || this.d.tornooien[0]; }
  get regels() { const i = this.d.instellingen.find((x) => x.tornooiSoort === this.tornooi.soort); return i ? i.regels : STANDAARD_REGELS; }
  ronde(soort, volgnr = 1) { return this.d.rondes.find((r) => r.tornooiId === this.tornooi.id && r.soort === soort && r.volgnr === volgnr); }
  setMaxPoule(rondeId, n) { const r = this.d.rondes.find((x) => x.id === rondeId); r.maxPoule = n; this.bewaar('rondes'); }

  // --- spelers en klassement per seizoen ---
  spelers() {
    return this.d.spelers
      .map((s) => ({ ...s, klassement: this.klassementVan(s.id) }))
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }
  speler(id) { const s = this.d.spelers.find((x) => x.id === id); return s ? { ...s, klassement: this.klassementVan(id) } : { id, naam: '(verwijderd)', reeks: 'H', klassement: 'NG' }; }
  klassementVan(spelerId) {
    const eigen = this.d.klassementen.find((k) => k.spelerId === spelerId && k.seizoenId === this.seizoen.id);
    if (eigen) return eigen.klassement;
    const ouder = this.d.klassementen.filter((k) => k.spelerId === spelerId);
    return ouder.length ? ouder[ouder.length - 1].klassement : 'NG';
  }
  voegSpelerToe(naam, reeks = 'H', klassement = 'NG') {
    const s = { id: nieuwId(), naam: naam.trim() || 'Nieuwe speler', reeks };
    this.d.spelers.push(s);
    this.d.klassementen.push({ id: nieuwId(), spelerId: s.id, seizoenId: this.seizoen.id, klassement });
    this.bewaar('spelers', 'klassementen');
    return s.id;
  }
  wijzigSpeler(id, velden) {
    const s = this.d.spelers.find((x) => x.id === id); if (!s) return;
    if (velden.naam != null) s.naam = velden.naam.trim() || s.naam;
    if (velden.reeks) {
      s.reeks = velden.reeks;
      const k = this.klassementVan(id);
      if (!KLASSES[s.reeks].includes(k)) this.zetKlassement(id, 'NG');
    }
    this.bewaar('spelers');
  }
  zetKlassement(spelerId, klassement) {
    let k = this.d.klassementen.find((x) => x.spelerId === spelerId && x.seizoenId === this.seizoen.id);
    if (!k) { k = { id: nieuwId(), spelerId, seizoenId: this.seizoen.id }; this.d.klassementen.push(k); }
    k.klassement = klassement;
    this.bewaar('klassementen');
  }
  isSpelerInGebruik(id) {
    return this.d.deelnames.some((x) => x.spelerId === id) || this.d.pouleSpelers.some((x) => x.spelerId === id);
  }
  verwijderSpeler(id) {
    if (this.isSpelerInGebruik(id)) throw new Error('Deze speler is al aangeduid in een ronde en kan niet verwijderd worden.');
    this.d.spelers = this.d.spelers.filter((x) => x.id !== id);
    this.d.klassementen = this.d.klassementen.filter((x) => x.spelerId !== id);
    this.bewaar('spelers', 'klassementen');
  }

  // --- deelnemers per ronde ---
  deelnemers(rondeId) { return this.d.deelnames.filter((x) => x.rondeId === rondeId).map((x) => x.spelerId); }
  zetDeelnemers(rondeId, ids) {
    this.d.deelnames = this.d.deelnames.filter((x) => x.rondeId !== rondeId).concat(ids.map((spelerId) => ({ id: nieuwId(), rondeId, spelerId })));
    this.bewaar('deelnames');
  }
  wisselDeelname(rondeId, spelerId) {
    const ids = this.deelnemers(rondeId);
    this.zetDeelnemers(rondeId, ids.includes(spelerId) ? ids.filter((x) => x !== spelerId) : ids.concat([spelerId]));
  }

  // --- poules en wedstrijden ---
  poules(rondeId) {
    return this.d.poules.filter((p) => p.rondeId === rondeId).sort((a, b) => a.volgnr - b.volgnr).map((p) => ({
      ...p,
      spelers: this.d.pouleSpelers.filter((x) => x.pouleId === p.id).sort((a, b) => a.plaatsnr - b.plaatsnr).map((x) => x.spelerId),
    }));
  }
  heeftUitslagen(rondeId) { return this.d.wedstrijden.some((w) => w.rondeId === rondeId && w.setsA != null); }
  // Nieuwe loting: bestaande poules, wedstrijden en uitslagen van deze ronde verdwijnen.
  zetPoules(rondeId, groepen, naamVoor) {
    const oudePoules = new Set(this.d.poules.filter((p) => p.rondeId === rondeId).map((p) => p.id));
    this.d.poules = this.d.poules.filter((p) => p.rondeId !== rondeId);
    this.d.pouleSpelers = this.d.pouleSpelers.filter((x) => !oudePoules.has(x.pouleId));
    this.d.wedstrijden = this.d.wedstrijden.filter((w) => w.rondeId !== rondeId);
    groepen.forEach((ids, i) => {
      const poule = { id: nieuwId(), rondeId, volgnr: i + 1, naam: naamVoor(i), beslissing: null };
      this.d.poules.push(poule);
      ids.forEach((spelerId, k) => this.d.pouleSpelers.push({ id: nieuwId(), pouleId: poule.id, spelerId, plaatsnr: k + 1 }));
      speelvolgorde(ids.length).forEach((m, k) => this.d.wedstrijden.push({
        id: nieuwId(), rondeId, pouleId: poule.id, soort: 'poule', nr: k + 1,
        spelerA: ids[m.a - 1], spelerB: ids[m.b - 1], scheidsrechter: m.scheidsrechter ? ids[m.scheidsrechter - 1] : null,
        setsA: null, setsB: null,
      }));
    });
    this.bewaar('poules', 'pouleSpelers', 'wedstrijden');
  }
  wedstrijden(pouleId) { return this.d.wedstrijden.filter((w) => w.pouleId === pouleId).sort((a, b) => a.nr - b.nr); }
  zetUitslag(wedstrijdId, setsA, setsB) {
    const w = this.d.wedstrijden.find((x) => x.id === wedstrijdId); if (!w) return;
    w.setsA = setsA; w.setsB = setsB;
    this.bewaar('wedstrijden');
  }
  zetBeslissing(pouleId, volgorde) {
    const p = this.d.poules.find((x) => x.id === pouleId); if (!p) return;
    p.beslissing = volgorde; this.bewaar('poules');
  }
  kruisUitslagen(rondeId) {
    const uit = {};
    for (const w of this.d.wedstrijden) if (w.rondeId === rondeId && w.pouleId == null) uit[w.soort] = { a: w.spelerA, b: w.spelerB, setsA: w.setsA, setsB: w.setsB };
    return uit;
  }
  zetKruisUitslag(rondeId, soort, a, b, setsA, setsB) {
    this.d.wedstrijden = this.d.wedstrijden.filter((w) => !(w.rondeId === rondeId && w.pouleId == null && w.soort === soort));
    if (setsA != null) this.d.wedstrijden.push({ id: nieuwId(), rondeId, pouleId: null, soort, nr: 0, spelerA: a, spelerB: b, scheidsrechter: null, setsA, setsB });
    this.bewaar('wedstrijden');
  }

  // --- back-up ---
  exporteer() {
    const uit = { app: 'clubtornooi', schemaVersie: SCHEMA_VERSIE, gemaakt: new Date().toISOString() };
    for (const t of TABELLEN) uit[t] = this.d[t];
    return uit;
  }
  async importeer(json) {
    if (!json || json.app !== 'clubtornooi') throw new Error('Dit is geen back-up van de clubtornooi-app.');
    if (json.schemaVersie > SCHEMA_VERSIE) throw new Error('Deze back-up komt van een nieuwere versie van de app.');
    for (const t of TABELLEN) if (!Array.isArray(json[t])) throw new Error(`Back-up onvolledig: ${t} ontbreekt.`);
    for (const t of TABELLEN) this.d[t] = json[t];
    this.d.meta = { schemaVersie: SCHEMA_VERSIE };
    await this.bewaar(...TABELLEN);
  }
  async wisAlles() {
    for (const t of TABELLEN) this.d[t] = [];
    await this.initialiseer();
  }
}

export function huidigSeizoenNaam(datum = new Date()) {
  const j = datum.getFullYear();
  return datum.getMonth() >= 6 ? `${j}–${j + 1}` : `${j - 1}–${j}`;
}
