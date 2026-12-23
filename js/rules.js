// Rekenregels van het clubtornooi. Zuivere functies, zonder opslag of schermen,
// zodat ze los getest kunnen worden (zie tests/rules.test.mjs).

// Iedereen speelt met het herenklassement, ook dames.
export const KLASSEMENTEN = ['A', 'B0', 'B2', 'B4', 'B6', 'C0', 'C2', 'C4', 'C6', 'D0', 'D2', 'D4', 'D6', 'E0', 'E2', 'E4', 'E6', 'NG'];

// Standaardregels voor het clubtornooi. Bewaard als instellingen per soort tornooi,
// zodat een ander tornooi (bv. jeugd) later andere regels kan krijgen.
export const STANDAARD_REGELS = {
  // punten voor de winnaar volgens de sets van de verliezer (0, 1 of 2); de verliezer krijgt zijn sets
  totaalPuntenPerWedstrijd: 5,
  // plaatsingspunten na de voorronde: [poulegrootte] -> punten per plaats
  plaatsingspunten: { 5: [20, 15, 11, 8, 6], 4: [19, 13, 9, 6], 3: [18, 11, 6] },
  // KBTTB-handicap (herentabel): punten voorsprong per set, index = aantal stappen verschil
  handicap: [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9],
};

export const SETSTANDEN = [[3, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3]];

export function isGeldigeSetstand(a, b) {
  return SETSTANDEN.some(([x, y]) => x === a && y === b);
}

// Punten per wedstrijd: [punten links, punten rechts]
export function wedstrijdPunten(setsA, setsB, regels = STANDAARD_REGELS) {
  if (!isGeldigeSetstand(setsA, setsB)) throw new Error(`Ongeldige setstand ${setsA}-${setsB}`);
  const totaal = regels.totaalPuntenPerWedstrijd;
  return setsA > setsB ? [totaal - setsB, setsB] : [setsA, totaal - setsA];
}

// Vaste speelvolgorde van het clubformulier (poule van 5). Kleinere poules laten
// de wedstrijden met de ontbrekende spelers weg. [links, rechts, scheidsrechter]
const VOLGORDE_5 = [[1, 2, 3], [3, 4, 1], [1, 5, 4], [2, 3, 5], [4, 5, 2], [1, 4, 3], [3, 5, 2], [2, 4, 1], [1, 3, 5], [2, 5, 4]];

export function speelvolgorde(n) {
  if (n > 5) throw new Error(`Poulegrootte ${n} wordt niet ondersteund (maximaal 5)`);
  if (n < 2) return []; // een (nog) lege poule of een poule van 1 speelt geen wedstrijden
  return VOLGORDE_5
    .filter(([a, b]) => a <= n && b <= n)
    .map(([a, b, ref]) => {
      if (ref > n) {
        if (n === 4) ref = a === 2 && b === 3 ? 4 : 2;
        else ref = 6 - a - b; // poule van 3: de enige overblijvende speler
      }
      return { a, b, scheidsrechter: n === 2 ? null : ref };
    });
}

// Verdeling in poules: zo weinig mogelijk poules van maximaal `max`, zo gelijk mogelijk.
export function pouleGroottes(aantal, max) {
  if (aantal <= 0) return [];
  const k = Math.ceil(aantal / max);
  return verdeelIn(aantal, k);
}

export function verdeelIn(aantal, k) {
  const basis = Math.floor(aantal / k), extra = aantal % k;
  return Array.from({ length: k }, (_, i) => basis + (i < extra ? 1 : 0));
}

// Troostfinale: 1 poule bij 5 of minder, anders meestal 2 (max 5 per poule).
export function troostGroottes(aantal) {
  if (aantal <= 0) return [];
  if (aantal <= 5) return [aantal];
  return verdeelIn(aantal, Math.max(2, Math.ceil(aantal / 5)));
}

// Dubbeltornooi: 5 ploegen of minder = 1 poule; 6 tot 8 = 2 poules; meer = poules van maximaal `max`.
export function dubbelPouleGroottes(aantal, max = 4) {
  if (aantal <= 0) return [];
  if (aantal <= 5) return [aantal];
  if (aantal <= 8) return verdeelIn(aantal, 2);
  return pouleGroottes(aantal, max);
}

export function schud(lijst, rand = Math.random) {
  const b = lijst.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export function loot(spelerIds, groottes, rand = Math.random) {
  const geschud = schud(spelerIds, rand);
  const poules = [];
  let k = 0;
  for (const g of groottes) { poules.push(geschud.slice(k, k + g)); k += g; }
  return poules;
}

export function setverhouding(gewonnen, verloren) {
  if (verloren === 0) return gewonnen > 0 ? Infinity : 0;
  return gewonnen / verloren;
}

/**
 * Stand van een poule.
 * spelers: ids in volgorde van plaatsnummer
 * wedstrijden: [{a, b, setsA, setsB}] met setsA/setsB null als nog niet gespeeld
 * beslissing: optionele volgorde (ids) die de organisator koos voor een onbesliste gelijke stand
 * Geeft rijen met rang, punten, sets, gespeeld, en `gelijk` = true als de regels
 * de plaats niet konden beslissen (en er geen beslissing van de organisator is).
 */
export function pouleStand(spelers, wedstrijden, { regels = STANDAARD_REGELS, beslissing = null } = {}) {
  const rij = new Map(spelers.map((id) => [id, { id, punten: 0, setsGewonnen: 0, setsVerloren: 0, gespeeld: 0, gewonnen: 0 }]));
  const onderling = new Set();
  let open = 0;
  for (const w of wedstrijden) {
    if (w.setsA == null || w.setsB == null) { open++; continue; }
    const A = rij.get(w.a), B = rij.get(w.b);
    if (!A || !B) continue;
    const [pa, pb] = wedstrijdPunten(w.setsA, w.setsB, regels);
    A.punten += pa; B.punten += pb;
    A.setsGewonnen += w.setsA; A.setsVerloren += w.setsB;
    B.setsGewonnen += w.setsB; B.setsVerloren += w.setsA;
    A.gespeeld++; B.gespeeld++;
    if (w.setsA > w.setsB) { A.gewonnen++; onderling.add(`${w.a}>${w.b}`); } else { B.gewonnen++; onderling.add(`${w.b}>${w.a}`); }
  }
  const ratio = (r) => setverhouding(r.setsGewonnen, r.setsVerloren);
  const rijen = [...rij.values()].sort((x, y) => y.punten - x.punten || ratio(y) - ratio(x));
  for (const r of rijen) r.gelijk = false;

  const beslisVolgorde = (groep) => {
    if (!beslissing) return false;
    const pos = (id) => { const i = beslissing.indexOf(id); return i < 0 ? Infinity : i; };
    if (groep.some((r) => pos(r.id) === Infinity)) return false;
    groep.sort((x, y) => pos(x.id) - pos(y.id));
    return true;
  };

  let i = 0;
  while (i < rijen.length) {
    let j = i;
    while (j + 1 < rijen.length && rijen[j + 1].punten === rijen[i].punten) j++;
    const groep = rijen.slice(i, j + 1);
    if (groep.length === 2) {
      const [x, y] = groep;
      if (onderling.has(`${y.id}>${x.id}`)) { rijen[i] = y; rijen[j] = x; }
      else if (!onderling.has(`${x.id}>${y.id}`) && ratio(x) === ratio(y) && x.gespeeld + y.gespeeld > 0) {
        const sub = [x, y];
        if (beslisVolgorde(sub)) { rijen[i] = sub[0]; rijen[j] = sub[1]; } else { x.gelijk = y.gelijk = true; }
      }
    } else if (groep.length > 2) {
      // Bij 3 of meer gelijke spelers kan onderling resultaat rondlopen: meteen setverhouding.
      let k = 0;
      while (k < groep.length) {
        let l = k;
        while (l + 1 < groep.length && ratio(groep[l + 1]) === ratio(groep[k])) l++;
        if (l > k && groep[k].gespeeld > 0) {
          const sub = groep.slice(k, l + 1);
          if (beslisVolgorde(sub)) groep.splice(k, sub.length, ...sub);
          else for (const r of sub) r.gelijk = true;
        }
        k = l + 1;
      }
      rijen.splice(i, groep.length, ...groep);
    }
    i = j + 1;
  }
  rijen.forEach((r, k) => { r.rang = k + 1; r.setverhouding = ratio(r); });
  return { rijen, open, klaar: open === 0, gelijk: rijen.some((r) => r.gelijk) };
}

/**
 * Handicap tussen twee spelers: { punten, zwakste: 'a' | 'b' | null, onbekend }
 * Iedereen, ook dames, speelt met het herenklassement en de herentabel.
 */
export function handicap(spelerA, spelerB, regels = STANDAARD_REGELS) {
  const ia = KLASSEMENTEN.indexOf(spelerA.klassement), ib = KLASSEMENTEN.indexOf(spelerB.klassement);
  if (ia < 0 || ib < 0) return { punten: 0, zwakste: null, onbekend: true };
  const stappen = Math.abs(ia - ib);
  // oudere opslag (v1) bewaarde de tabel als { H: [...], D: [...] }
  const tabel = Array.isArray(regels.handicap) ? regels.handicap : regels.handicap.H;
  const punten = tabel[Math.min(stappen, tabel.length - 1)];
  if (!punten) return { punten: 0, zwakste: null, onbekend: false };
  return { punten, zwakste: ia > ib ? 'a' : 'b', onbekend: false };
}

/**
 * Rangschikking na de voorronde volgens plaatsingspunten.
 * poules: [{ naam, stand }] met stand = resultaat van pouleStand
 * Volgorde: plaatsingspunten, dan gemiddeld aantal wedstrijdpunten per gespeelde
 * wedstrijd, dan setverhouding. `gelijkMetVolgende` markeert wie niet te scheiden is.
 */
export function selectie(poules, { regels = STANDAARD_REGELS, aantalFinalisten = 8 } = {}) {
  const rijen = [];
  let open = 0;
  for (const p of poules) {
    open += p.stand.open;
    const n = p.stand.rijen.length;
    for (const r of p.stand.rijen) {
      rijen.push({
        id: r.id,
        poule: p.naam,
        plaats: r.rang,
        pouleGrootte: n,
        plaatsingspunten: (regels.plaatsingspunten[n] || [])[r.rang - 1] || 0,
        gemiddelde: r.gespeeld ? r.punten / r.gespeeld : 0,
        setverhouding: r.setverhouding,
      });
    }
  }
  const vgl = (x, y) => y.plaatsingspunten - x.plaatsingspunten || y.gemiddelde - x.gemiddelde || y.setverhouding - x.setverhouding;
  rijen.sort(vgl);
  rijen.forEach((r, i) => { r.positie = i + 1; r.voorstel = i < aantalFinalisten ? 'finale' : 'troostfinale'; });

  let grens = null;
  if (rijen.length > aantalFinalisten) {
    const a = rijen[aantalFinalisten - 1], b = rijen[aantalFinalisten];
    if (a.plaatsingspunten === b.plaatsingspunten) {
      if (vgl(a, b) === 0) grens = { beslist: false, op: null, punten: a.plaatsingspunten };
      else grens = { beslist: true, op: a.gemiddelde !== b.gemiddelde ? 'gemiddelde' : 'setverhouding', punten: a.plaatsingspunten };
    }
  }
  return { rijen, open, grens };
}

export const KRUISWEDSTRIJDEN = [
  { soort: 'hf1', titel: 'Halve finale 1', uitleg: 'A1 – B2' },
  { soort: 'hf2', titel: 'Halve finale 2', uitleg: 'A2 – B1' },
  { soort: 'finale', titel: 'Finale', uitleg: 'plaats 1 en 2' },
  { soort: 'kleine', titel: 'Kleine finale', uitleg: 'plaats 3 en 4' },
  { soort: 'p56', titel: 'Plaatsingswedstrijd', uitleg: 'A3 – B3 · plaats 5 en 6' },
  { soort: 'p78', titel: 'Plaatsingswedstrijd', uitleg: 'A4 – B4 · plaats 7 en 8' },
];

/**
 * Kruiswedstrijden en eindstand van de finale.
 * standA, standB: pouleStand van poule A en B
 * uitslagen: { [soort]: { a, b, setsA, setsB } } — een uitslag telt alleen als de
 * spelers nog overeenkomen met de huidige stand (anders `verouderd`).
 */
export function finaleSchema(standA, standB, uitslagen = {}) {
  const pos = (stand, n) => (stand.rijen[n - 1] ? stand.rijen[n - 1].id : null);
  const wedstrijden = {};
  const uitkomst = (soort, a, b) => {
    const u = uitslagen[soort];
    const w = { soort, a, b, setsA: null, setsB: null, winnaar: null, verliezer: null, verouderd: false };
    if (u && u.setsA != null) {
      if (u.a === a && u.b === b && a != null && b != null) {
        w.setsA = u.setsA; w.setsB = u.setsB;
        w.winnaar = u.setsA > u.setsB ? a : b;
        w.verliezer = u.setsA > u.setsB ? b : a;
      } else {
        w.verouderd = true;
      }
    }
    wedstrijden[soort] = w;
    return w;
  };
  const hf1 = uitkomst('hf1', pos(standA, 1), pos(standB, 2));
  const hf2 = uitkomst('hf2', pos(standA, 2), pos(standB, 1));
  const fin = uitkomst('finale', hf1.winnaar, hf2.winnaar);
  const kl = uitkomst('kleine', hf1.verliezer, hf2.verliezer);
  const p56 = uitkomst('p56', pos(standA, 3), pos(standB, 3));
  const p78 = uitkomst('p78', pos(standA, 4), pos(standB, 4));
  const eindstand = [fin.winnaar, fin.verliezer, kl.winnaar, kl.verliezer, p56.winnaar, p56.verliezer, p78.winnaar, p78.verliezer]
    .map((id, i) => ({ plaats: i + 1, id }));
  return { wedstrijden, eindstand };
}

export const DUBBEL_KRUISWEDSTRIJDEN = [
  { soort: 'hf1', titel: 'Halve finale 1', uitleg: 'A1 – B2' },
  { soort: 'hf2', titel: 'Halve finale 2', uitleg: 'A2 – B1' },
  { soort: 'finale', titel: 'Finale', uitleg: 'plaats 1 en 2' },
];

/**
 * Dubbeltornooi met 2 poules: halve finales A1–B2 en A2–B1, daarna de finale.
 * Geen kleine finale: beide verliezers van de halve finales worden samen 3e.
 */
export function dubbelSchema(standA, standB, uitslagen = {}) {
  const volledig = finaleSchema(standA, standB, uitslagen);
  const w = {};
  for (const k of ['hf1', 'hf2', 'finale']) w[k] = volledig.wedstrijden[k];
  const eindstand = [
    { plaats: 1, id: w.finale.winnaar },
    { plaats: 2, id: w.finale.verliezer },
    { plaats: 3, id: w.hf1.verliezer },
    { plaats: 3, id: w.hf2.verliezer },
  ];
  return { wedstrijden: w, eindstand };
}

/**
 * Puntenwaarde van een klassement voor de dubbelhandicap: NG = 0, E6 = 1, E4 = 2, … A = 17.
 */
export function klassementWaarde(klassement) {
  const i = KLASSEMENTEN.indexOf(klassement);
  return i < 0 ? null : KLASSEMENTEN.length - 1 - i;
}

/**
 * Handicap tussen twee ploegen (dubbel). Per ploeg worden de waarden van beide spelers opgeteld;
 * het verschil tussen de ploegen wordt door 4 gedeeld en gewoon afgerond (0,5 wordt 1).
 * De ploeg met het laagste totaal krijgt die punten voorsprong per set.
 * ploegA, ploegB: [klassement speler 1, klassement speler 2]
 */
export function dubbelHandicap(ploegA, ploegB) {
  const waarden = [...ploegA, ...ploegB].map(klassementWaarde);
  if (waarden.some((w) => w == null)) return { punten: 0, zwakste: null, onbekend: true, totaalA: null, totaalB: null };
  const totaalA = waarden[0] + waarden[1], totaalB = waarden[2] + waarden[3];
  const punten = Math.floor(Math.abs(totaalA - totaalB) / 4 + 0.5);
  if (!punten) return { punten: 0, zwakste: null, onbekend: false, totaalA, totaalB };
  return { punten, zwakste: totaalA < totaalB ? 'a' : 'b', onbekend: false, totaalA, totaalB };
}
