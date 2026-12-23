// Opslag op de tablet (IndexedDB). De gegevens zijn opgebouwd als
// seizoen -> tornooi (enkel of dubbel) -> ronde -> poule -> wedstrijd.
// In een dubbeltornooi verwijzen poules en wedstrijden naar ploegen in plaats van spelers
// (de velden spelerId / spelerA / spelerB bevatten dan het id van een ploeg).
import { STANDAARD_REGELS, speelvolgorde } from './rules.js';

export const SCHEMA_VERSIE = 2;
const DB_NAAM = 'clubtornooi';
const TABELLEN = ['seizoenen', 'tornooien', 'rondes', 'spelers', 'klassementen', 'ploegen', 'deelnames', 'poules', 'pouleSpelers', 'wedstrijden', 'instellingen'];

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
      const uit = {};
      const req = tx.objectStore('tabellen').openCursor();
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

export function huidigSeizoenNaam(datum = new Date()) {
  const j = datum.getFullYear();
  return datum.getMonth() >= 6 ? `${j}–${j + 1}` : `${j - 1}–${j}`;
}
export function verschuifSeizoen(naam, stap) {
  const j = Number(naam.slice(0, 4)) + stap;
  return `${j}–${j + 1}`;
}

// Oudere gegevens (versie 1: één clubtornooi, klassement per reeks) omzetten naar versie 2.
export function migreer(d) {
  const versie = (d.meta && d.meta.schemaVersie) || 1;
  if (versie < 2) {
    for (const t of d.tornooien) { if (!t.type) t.type = 'enkel'; if (t.datum === undefined) t.datum = null; }
    for (const s of d.seizoenen) delete s.actief;
    for (const s of d.spelers) delete s.reeks;
    for (const i of d.instellingen) {
      if (i.tornooiSoort === 'clubtornooi') i.tornooiSoort = 'enkel';
      if (i.regels && i.regels.handicap && !Array.isArray(i.regels.handicap)) i.regels.handicap = i.regels.handicap.H;
    }
  }
  if (!d.instellingen.some((i) => i.tornooiSoort === 'enkel')) d.instellingen.push({ id: nieuwId(), tornooiSoort: 'enkel', regels: structuredClone(STANDAARD_REGELS) });
  if (!d.instellingen.some((i) => i.tornooiSoort === 'dubbel')) d.instellingen.push({ id: nieuwId(), tornooiSoort: 'dubbel', regels: structuredClone(STANDAARD_REGELS) });
  d.meta = { schemaVersie: SCHEMA_VERSIE };
  return d;
}

// ---------- gegevensmodel ----------
export class Store {
  constructor(opslag, { vandaag = () => new Date() } = {}) {
    this.opslag = opslag;
    this.vandaag = vandaag;
    this.d = {};
    this.tornooiId = null;
    this.wachtrij = Promise.resolve();
    this.fout = null;
  }

  async laad() {
    const ruw = await this.opslag.leesAlles();
    for (const t of TABELLEN) this.d[t] = Array.isArray(ruw[t]) ? ruw[t] : [];
    this.d.meta = ruw.meta || { schemaVersie: this.d.seizoenen.length ? 1 : SCHEMA_VERSIE };
    migreer(this.d);
    this.seizoenOpNaam(huidigSeizoenNaam(this.vandaag()), true);
    await this.bewaar(...TABELLEN);
    return this;
  }

  bewaar(...tabellen) {
    const deel = {};
    for (const t of tabellen) deel[t] = this.d[t];
    deel.meta = this.d.meta;
    this.wachtrij = this.wachtrij.then(() => this.opslag.schrijf(structuredClone(deel))).catch((e) => { this.fout = e; console.error(e); });
    return this.wachtrij;
  }

  // --- seizoenen ---
  seizoenen() { return this.d.seizoenen.slice().sort((a, b) => a.naam.localeCompare(b.naam)); }
  seizoenOpNaam(naam, maak = false) {
    let s = this.d.seizoenen.find((x) => x.naam === naam);
    if (!s && maak) { s = { id: nieuwId(), naam }; this.d.seizoenen.push(s); this.bewaar('seizoenen'); }
    return s;
  }
  seizoenVan(id) { return this.d.seizoenen.find((s) => s.id === id); }
  get huidigSeizoen() { return this.seizoenOpNaam(huidigSeizoenNaam(this.vandaag()), true); }
  vorigSeizoen(seizoenId) {
    const s = this.seizoenVan(seizoenId); if (!s) return null;
    return this.seizoenen().filter((x) => x.naam < s.naam).pop() || null;
  }

  // --- tornooien ---
  sorteerDatum(t) { return t.datum || `${(this.seizoenVan(t.seizoenId) || { naam: '0000' }).naam.slice(0, 4)}-09-01`; }
  tornooien() { return this.d.tornooien.slice().sort((a, b) => this.sorteerDatum(b).localeCompare(this.sorteerDatum(a))); }
  kies(tornooiId) { this.tornooiId = tornooiId; }
  get tornooi() { return this.d.tornooien.find((t) => t.id === this.tornooiId) || null; }
  get seizoen() { const t = this.tornooi; return (t && this.seizoenVan(t.seizoenId)) || this.huidigSeizoen; }
  regelsVoor(type) { const i = this.d.instellingen.find((x) => x.tornooiSoort === type); return i ? i.regels : STANDAARD_REGELS; }
  get regels() { return this.regelsVoor(this.tornooi ? this.tornooi.type : 'enkel'); }
  rondesVan(tornooiId) { return this.d.rondes.filter((r) => r.tornooiId === tornooiId); }
  ronde(soort, volgnr = 1) { return this.d.rondes.find((r) => r.tornooiId === this.tornooiId && r.soort === soort && r.volgnr === volgnr); }
  setMaxPoule(rondeId, n) { const r = this.d.rondes.find((x) => x.id === rondeId); r.maxPoule = n; this.bewaar('rondes'); }

  voegTornooiToe({ naam, type, seizoenNaam, datum }) {
    const seizoen = this.seizoenOpNaam(seizoenNaam, true);
    const t = { id: nieuwId(), seizoenId: seizoen.id, naam: (naam || '').trim() || (type === 'dubbel' ? 'Dubbeltornooi' : 'Enkeltornooi'), type, datum: datum || null };
    this.d.tornooien.push(t);
    const soorten = type === 'dubbel' ? [['dubbel', 4]] : [['voorronde', 4], ['finale', 4], ['troostfinale', 5]];
    for (const [soort, maxPoule] of soorten) this.d.rondes.push({ id: nieuwId(), tornooiId: t.id, soort, volgnr: 1, datum: null, maxPoule });
    this.bewaar('seizoenen', 'tornooien', 'rondes');
    return t.id;
  }
  wijzigTornooi(id, { naam, datum }) {
    const t = this.d.tornooien.find((x) => x.id === id); if (!t) return;
    if (naam != null && naam.trim()) t.naam = naam.trim();
    if (datum !== undefined) t.datum = datum || null;
    this.bewaar('tornooien');
  }
  verwijderTornooi(id) {
    const rondes = new Set(this.rondesVan(id).map((r) => r.id));
    const poules = new Set(this.d.poules.filter((p) => rondes.has(p.rondeId)).map((p) => p.id));
    this.d.tornooien = this.d.tornooien.filter((t) => t.id !== id);
    this.d.rondes = this.d.rondes.filter((r) => !rondes.has(r.id));
    this.d.deelnames = this.d.deelnames.filter((x) => !rondes.has(x.rondeId));
    this.d.poules = this.d.poules.filter((p) => !poules.has(p.id));
    this.d.pouleSpelers = this.d.pouleSpelers.filter((x) => !poules.has(x.pouleId));
    this.d.wedstrijden = this.d.wedstrijden.filter((w) => !rondes.has(w.rondeId));
    this.d.ploegen = this.d.ploegen.filter((p) => p.tornooiId !== id);
    if (this.tornooiId === id) this.tornooiId = null;
    this.bewaar(...TABELLEN);
  }

  // --- spelers en klassement per seizoen ---
  spelers(seizoenId = this.seizoen.id) {
    return this.d.spelers
      .map((s) => ({ ...s, klassement: this.klassementVan(s.id, seizoenId) }))
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }
  speler(id) {
    const s = this.d.spelers.find((x) => x.id === id);
    return s ? { ...s, klassement: this.klassementVan(id) } : { id, naam: '(verwijderd)', klassement: 'NG' };
  }
  // Eigen klassement in dat seizoen, anders dat van het laatste vorige seizoen, anders NG.
  klassementVan(spelerId, seizoenId = this.seizoen.id) {
    const eigen = this.d.klassementen.find((k) => k.spelerId === spelerId && k.seizoenId === seizoenId);
    if (eigen) return eigen.klassement;
    const s = this.seizoenVan(seizoenId);
    const naamVan = (id) => (this.seizoenVan(id) || { naam: '' }).naam;
    const ouder = this.d.klassementen
      .filter((k) => k.spelerId === spelerId && (!s || naamVan(k.seizoenId) < s.naam))
      .sort((a, b) => naamVan(a.seizoenId).localeCompare(naamVan(b.seizoenId)));
    return ouder.length ? ouder[ouder.length - 1].klassement : 'NG';
  }
  heeftEigenKlassement(spelerId, seizoenId) { return this.d.klassementen.some((k) => k.spelerId === spelerId && k.seizoenId === seizoenId); }
  voegSpelerToe(naam, klassement = 'NG', seizoenId = this.huidigSeizoen.id) {
    const s = { id: nieuwId(), naam: naam.trim() || 'Nieuwe speler' };
    this.d.spelers.push(s);
    this.d.klassementen.push({ id: nieuwId(), spelerId: s.id, seizoenId, klassement });
    this.bewaar('spelers', 'klassementen');
    return s.id;
  }
  wijzigSpeler(id, velden) {
    const s = this.d.spelers.find((x) => x.id === id); if (!s) return;
    if (velden.naam != null) s.naam = velden.naam.trim() || s.naam;
    this.bewaar('spelers');
  }
  zetKlassement(spelerId, klassement, seizoenId = this.huidigSeizoen.id) {
    let k = this.d.klassementen.find((x) => x.spelerId === spelerId && x.seizoenId === seizoenId);
    if (!k) { k = { id: nieuwId(), spelerId, seizoenId }; this.d.klassementen.push(k); }
    k.klassement = klassement;
    this.bewaar('klassementen');
  }
  isSpelerInGebruik(id) {
    return this.d.deelnames.some((x) => x.spelerId === id) || this.d.pouleSpelers.some((x) => x.spelerId === id)
      || this.d.ploegen.some((p) => p.spelerA === id || p.spelerB === id);
  }
  verwijderSpeler(id) {
    if (this.isSpelerInGebruik(id)) throw new Error('Deze speler is al aangeduid in een tornooi en kan niet verwijderd worden.');
    this.d.spelers = this.d.spelers.filter((x) => x.id !== id);
    this.d.klassementen = this.d.klassementen.filter((x) => x.spelerId !== id);
    this.bewaar('spelers', 'klassementen');
  }

  // --- ploegen (dubbel) ---
  ploegen(tornooiId = this.tornooiId) { return this.d.ploegen.filter((p) => p.tornooiId === tornooiId); }
  ploeg(id) { return this.d.ploegen.find((p) => p.id === id); }
  isPloeg(id) { return this.d.ploegen.some((p) => p.id === id); }
  voegPloegToe(spelerA, spelerB, tornooiId = this.tornooiId) {
    if (!spelerA || !spelerB || spelerA === spelerB) throw new Error('Kies twee verschillende spelers.');
    const bezet = new Set(this.ploegen(tornooiId).flatMap((p) => [p.spelerA, p.spelerB]));
    if (bezet.has(spelerA) || bezet.has(spelerB)) throw new Error('Een van deze spelers zit al in een ploeg.');
    const p = { id: nieuwId(), tornooiId, spelerA, spelerB };
    this.d.ploegen.push(p);
    this.bewaar('ploegen');
    return p.id;
  }
  verwijderPloeg(id) { this.d.ploegen = this.d.ploegen.filter((p) => p.id !== id); this.bewaar('ploegen'); }
  deelnemerNaam(id) {
    const p = this.ploeg(id);
    if (p) return `${this.speler(p.spelerA).naam} / ${this.speler(p.spelerB).naam}`;
    return this.speler(id).naam;
  }

  // --- deelnemers per ronde (enkel) ---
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
  // Nieuwe indeling: bestaande poules, wedstrijden en uitslagen van deze ronde verdwijnen.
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
    const nieuw = {};
    for (const t of TABELLEN) {
      if (Array.isArray(json[t])) nieuw[t] = json[t];
      else if (t === 'ploegen' && (json.schemaVersie || 1) < 2) nieuw[t] = [];
      else throw new Error(`Back-up onvolledig: ${t} ontbreekt.`);
    }
    nieuw.meta = { schemaVersie: json.schemaVersie || 1 };
    migreer(nieuw);
    for (const t of TABELLEN) this.d[t] = nieuw[t];
    this.d.meta = nieuw.meta;
    this.tornooiId = null;
    this.seizoenOpNaam(huidigSeizoenNaam(this.vandaag()), true);
    await this.bewaar(...TABELLEN);
  }
  async wisAlles() {
    for (const t of TABELLEN) this.d[t] = [];
    this.tornooiId = null;
    migreer(this.d);
    this.seizoenOpNaam(huidigSeizoenNaam(this.vandaag()), true);
    await this.bewaar(...TABELLEN);
  }
}
