import {
  KLASSEMENTEN, SETSTANDEN, KRUISWEDSTRIJDEN, DUBBEL_KRUISWEDSTRIJDEN, pouleGroottes, dubbelPouleGroottes, loot, pouleStand,
  handicap, dubbelHandicap, selectie, finaleSchema, dubbelSchema,
} from './rules.js';
import { Store, maakOpslag, verschuifSeizoen } from './store.js';

// ---------------------------------------------------------------- instellingen
const RONDES = {
  voorronde: { titel: 'Voorronde', avond: 'Avond 1 · iedereen tegen iedereen in poules' },
  finale: { titel: 'Finale', avond: 'Avond 2 · 2 poules van 4, daarna halve finales, finale, kleine finale en plaatsen 5–8' },
  troostfinale: { titel: 'Troostfinale', avond: 'Avond 2 · gelijktijdig met de finale, voor wie niet bij de 8 finalisten zit' },
  dubbel: { titel: 'Dubbeltornooi', avond: 'Eén speelavond · eerst poules, daarna directe uitschakeling' },
};
const NAV_START = [
  ['start', 'Tornooien', 'Alle seizoenen'],
  ['spelers', 'Spelers', 'Clublijst en klassement'],
];
const NAV_DUBBEL = [['dubbel', 'Dubbeltornooi', 'Ploegen, poules, uitslagen']];
const NAV_ENKEL = [
  ['voorronde', 'Voorronde', 'Avond 1'],
  ['selectie', 'Selectie finale', 'Beste 8 na de voorronde'],
  ['finale', 'Finale', 'Avond 2'],
  ['troostfinale', 'Troostfinale', 'Avond 2'],
];
const SUBS = [['deelnemers', 'Deelnemers'], ['poules', 'Poules maken'], ['uitslagen', 'Uitslagen']];
const SUBS_DUBBEL = [['ploegen', 'Ploegen'], ['poules', 'Poules maken'], ['uitslagen', 'Uitslagen']];
const MAAND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const AANTAL_FINALISTEN = 8;

const ui = {
  scherm: 'start',
  sub: { voorronde: 'deelnemers', finale: 'deelnemers', troostfinale: 'deelnemers', dubbel: 'ploegen' },
  pouleTab: { voorronde: 0, finale: 0, troostfinale: 0, dubbel: 0 },
  bewerk: null,
  spelerSeizoen: null, // seizoen-id voor het scherm Spelers (standaard het huidige)
  nieuwTornooi: false,
  bewerkTornooi: null,
  indeling: 'auto', // dubbel: 'auto' of 'hand'
  aantalPoules: null, // dubbel, handmatig
  selectie: [], // dubbel, handmatig: aangeduide ploegen
  teamSpelers: [], // dubbel, ploegen samenstellen: aangeduide spelers
};
let store;

// ---------------------------------------------------------------- hulpjes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const komma = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '–');
const naam = (id) => store.deelnemerNaam(id);
const kl = (id) => (store.isPloeg(id) ? '' : store.speler(id).klassement);
const inTornooi = () => !!store.tornooi;
const isDubbel = () => !!store.tornooi && store.tornooi.type === 'dubbel';
function datumTekst(d) {
  if (!d) return 'geen datum';
  return `${Number(d.slice(8, 10))} ${MAAND[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
}
const vink = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const prullenbak = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';

function pouleNaam(soort, i) {
  if (soort === 'voorronde') return `Poule ${i + 1}`;
  if (soort === 'finale' || soort === 'dubbel') return `Poule ${'ABCDEFGH'.charAt(i)}`;
  return `Troostpoule ${i + 1}`;
}

function toon(tekst) {
  const el = document.getElementById('melding');
  el.textContent = tekst;
  el.hidden = false;
  clearTimeout(toon.t);
  toon.t = setTimeout(() => { el.hidden = true; }, 3500);
}

function standVan(poule) {
  const wed = store.wedstrijden(poule.id).map((w) => ({ a: w.spelerA, b: w.spelerB, setsA: w.setsA, setsB: w.setsB }));
  return pouleStand(poule.spelers, wed, { regels: store.regels, beslissing: poule.beslissing });
}

function huidigeSelectie() {
  const voor = store.ronde('voorronde');
  const poules = store.poules(voor.id).map((p) => ({ naam: p.naam, stand: standVan(p) }));
  return selectie(poules, { regels: store.regels, aantalFinalisten: AANTAL_FINALISTEN });
}

function voorstel(soort) {
  const sel = huidigeSelectie();
  const top = sel.rijen.slice(0, AANTAL_FINALISTEN).map((r) => r.id);
  if (soort === 'finale') return top;
  const fin = store.deelnemers(store.ronde('finale').id);
  return store.deelnemers(store.ronde('voorronde').id).filter((id) => !fin.includes(id));
}

function isVerouderd(ronde) {
  const poules = store.poules(ronde.id);
  if (!poules.length) return false;
  const inPoules = poules.flatMap((p) => p.spelers).sort();
  const deel = (ronde.soort === 'dubbel' ? store.ploegen().map((p) => p.id) : store.deelnemers(ronde.id)).slice().sort();
  return inPoules.length !== deel.length || inPoules.some((x, i) => x !== deel[i]);
}

function handicapTekst(a, b) {
  if (isDubbel()) {
    const pa = store.ploeg(a), pb = store.ploeg(b);
    if (!pa || !pb) return ['', ''];
    const k = (id) => store.speler(id).klassement;
    const h = dubbelHandicap([k(pa.spelerA), k(pa.spelerB)], [k(pb.spelerA), k(pb.spelerB)]);
    if (h.onbekend || !h.punten) return ['', ''];
    const t = `(handicap ${h.punten})`;
    return h.zwakste === 'a' ? [t, ''] : ['', t];
  }
  const h = handicap(store.speler(a), store.speler(b), store.regels);
  if (h.onbekend) return ['', ''];
  if (!h.punten) return ['', ''];
  const t = `(handicap ${h.punten})`;
  return h.zwakste === 'a' ? [t, ''] : ['', t];
}

function scoreKnoppen(huidig, actie, extra, uit = false) {
  return SETSTANDEN.map(([a, b]) => {
    const aan = huidig && huidig[0] === a && huidig[1] === b;
    return `<button class="score" data-actie="${actie}" ${extra} data-s="${a}-${b}" aria-pressed="${aan}" aria-label="Setstand ${a}-${b}" ${uit ? 'disabled' : ''}>${a}-${b}</button>`;
  }).join('');
}

// ---------------------------------------------------------------- weergave
function render() {
  document.getElementById('nav').innerHTML = navHtml();
  const main = document.getElementById('main');
  main.innerHTML = schermHtml();
}

function navHtml() {
  const knop = ([id, label, sub], nr) => `
    <button class="nav-knop" data-actie="ga" data-scherm="${id}" aria-label="${label}" ${ui.scherm === id ? 'aria-current="page"' : ''}>
      <span class="nr">${nr}</span><span class="tekst">${label}<span class="sub">${sub}</span></span>
    </button>`;
  const t = store.tornooi;
  const lijst = t ? (t.type === 'dubbel' ? NAV_DUBBEL : NAV_ENKEL) : NAV_START;
  const kop = t ? `
    <button class="terug-knop" data-actie="naar-start" aria-label="Alle tornooien"><span aria-hidden="true">←</span><span class="tekst"> Alle tornooien</span></button>
    <div class="tornooi-kop"><small class="type">${t.type === 'dubbel' ? 'DUBBEL' : 'ENKEL'}</small><b>${esc(t.naam)}</b><small>Seizoen ${esc(store.seizoen.naam)} · ${datumTekst(t.datum)}</small></div>` : '';
  return `
    <div class="logo club-logo">
      <span class="logo-tegel"><img src="icons/logo.jpg" alt="Logo KTTK Pingouin" width="207" height="289"></span>
      <b>KTTK Pingouin</b>
    </div>
    ${kop}
    ${lijst.map((n, i) => knop(n, i + 1)).join('')}
    <div class="onder">
      ${knop(['backup', 'Back-up', 'Bewaren en terugzetten'], '⤓')}
      <div class="voet">Werkt offline · gegevens staan op deze tablet</div>
    </div>`;
}

function schermHtml() {
  if (!inTornooi() && !['start', 'spelers', 'backup'].includes(ui.scherm)) ui.scherm = 'start';
  switch (ui.scherm) {
    case 'start': return startHtml();
    case 'spelers': return spelersHtml();
    case 'selectie': return selectieHtml();
    case 'backup': return backupHtml();
    default: return rondeHtml(ui.scherm);
  }
}

// ---- 1. spelers
function klassementOpties(huidig) {
  return KLASSEMENTEN.map((k) => `<option value="${k}" ${k === huidig ? 'selected' : ''}>${k}</option>`).join('');
}

function spelersHtml() {
  const huidig = store.huidigSeizoen;
  if (!ui.spelerSeizoen || !store.seizoenVan(ui.spelerSeizoen)) ui.spelerSeizoen = huidig.id;
  const seizoen = store.seizoenVan(ui.spelerSeizoen);
  const vorig = store.vorigSeizoen(seizoen.id);
  const spelers = store.spelers(seizoen.id);
  const namen = new Set(store.seizoenen().map((x) => x.naam));
  [verschuifSeizoen(huidig.naam, -1), huidig.naam, verschuifSeizoen(huidig.naam, 1)].forEach((n) => namen.add(n));
  const seizoenOpties = [...namen].sort().map((n) => `<option value="${n}" ${n === seizoen.naam ? 'selected' : ''}>${n}${n === huidig.naam ? ' (huidig)' : ''}</option>`).join('');
  const rijen = spelers.map((s) => {
    const naamCel = ui.bewerk === s.id
      ? `<form data-form="hernoem" data-id="${s.id}" style="display:flex;gap:8px">
           <input type="text" name="naam" value="${esc(s.naam)}" aria-label="Naam" autocomplete="off" required>
           <button class="knop primair klein">Bewaar</button>
           <button type="button" class="knop klein" data-actie="annuleer">Annuleer</button>
         </form>`
      : `<span style="display:flex;align-items:center;gap:10px"><span style="font-weight:500">${esc(s.naam)}</span>
           <button class="knop klein" data-actie="bewerk" data-id="${s.id}" aria-label="Naam van ${esc(s.naam)} wijzigen">Wijzig</button></span>`;
    return `
      <div class="rij spelers-grid">
        ${naamCel}
        <span style="display:flex;align-items:center;gap:8px"><select data-wijzig="klassement" data-id="${s.id}" aria-label="Klassement van ${esc(s.naam)} in ${seizoen.naam}">${klassementOpties(s.klassement)}</select>${store.heeftEigenKlassement(s.id, seizoen.id) ? '' : '<small class="stil">overgenomen</small>'}</span>
        <span class="stil">${vorig ? store.klassementVan(s.id, vorig.id) : '–'}</span>
        <span class="r"><button class="icoon-knop" data-actie="verwijder-speler" data-id="${s.id}" aria-label="${esc(s.naam)} verwijderen">${prullenbak}</button></span>
      </div>`;
  }).join('');
  return `
    <div class="kopregel"><div>
      <h1>Spelers</h1>
      <p class="uitleg">${spelers.length} spelers in de clublijst · iedereen speelt met het herenklassement</p>
    </div></div>
    <div class="balk">
      <label class="vet" style="display:flex;align-items:center;gap:12px">Klassement voor seizoen
        <select data-wijzig="speler-seizoen">${seizoenOpties}</select></label>
      <span class="stil">${seizoen.id === huidig.id ? 'Nieuwe spelers en wijzigingen gelden standaard voor het huidige seizoen.' : 'Zonder eigen klassement neemt de app dat van het vorige seizoen over.'}</span>
    </div>
    <form class="balk toevoegen" data-form="speler-toevoegen">
      <label>Naam<input type="text" name="naam" placeholder="Voornaam Achternaam" autocomplete="off" required></label>
      <label>Klassement<select name="klassement">${klassementOpties('NG')}</select></label>
      <button class="knop primair">+ Speler toevoegen</button>
    </form>
    <div class="kaart">
      <div class="rij-kop spelers-grid"><span>Naam</span><span>Klassement ${esc(seizoen.naam)}</span><span>${vorig ? `Vorig seizoen (${esc(vorig.naam)})` : 'Vorig seizoen'}</span><span></span></div>
      ${rijen || '<div class="leeg">Nog geen spelers. Voeg hierboven een speler toe, of laad voorbeeldgegevens via Back-up.</div>'}
    </div>`;
}

// ---- 2/4/5. rondes
function rondeHtml(soort) {
  const ronde = store.ronde(soort);
  const sub = ui.sub[soort];
  const tabs = (soort === 'dubbel' ? SUBS_DUBBEL : SUBS).map(([id, label]) => `<button role="tab" class="tab" aria-selected="${sub === id}" data-actie="sub" data-soort="${soort}" data-sub="${id}">${label}</button>`).join('');
  let inhoud = '';
  if (sub === 'deelnemers') inhoud = deelnemersHtml(soort, ronde);
  if (sub === 'ploegen') inhoud = ploegenHtml(ronde);
  if (sub === 'poules') inhoud = soort === 'dubbel' ? dubbelPoulesHtml(ronde) : poulesHtml(soort, ronde);
  if (sub === 'uitslagen') inhoud = uitslagenHtml(soort, ronde);
  return `
    <div class="kopregel">
      <div><h1>${RONDES[soort].titel}</h1><p class="uitleg">${RONDES[soort].avond}</p></div>
      <div class="tabs" role="tablist" aria-label="Stap in de ronde">${tabs}</div>
    </div>
    ${inhoud}`;
}

function deelnemersHtml(soort, ronde) {
  const deel = store.deelnemers(ronde.id);
  let spelers = store.spelers();
  let tags = {};
  if (soort !== 'voorronde') {
    const sel = huidigeSelectie();
    const pos = Object.fromEntries(sel.rijen.map((r) => [r.id, r.positie]));
    const fin = soort === 'troostfinale' ? store.deelnemers(store.ronde('finale').id) : [];
    spelers = spelers.slice().sort((a, b) => (pos[a.id] || 999) - (pos[b.id] || 999));
    for (const s of spelers) {
      tags[s.id] = fin.includes(s.id) ? 'speelt in de finale' : pos[s.id] ? `plaats ${pos[s.id]} in de selectie` : 'speelde geen voorronde';
    }
  }
  const hint = {
    voorronde: 'Vink aan wie er deze avond speelt.',
    finale: 'Voorstel: de beste 8 uit de selectie. Kan iemand niet, vink hem uit en duid een vervanger aan.',
    troostfinale: 'Voorstel: wie in de voorronde speelde en niet in de finale zit. Je kunt spelers toevoegen of weglaten.',
  }[soort];
  const voorstelKnop = soort === 'voorronde' ? ''
    : `<button class="knop" data-actie="voorstel" data-soort="${soort}">${soort === 'finale' ? 'Voorstel uit selectie' : 'Voorstel: overige spelers'}</button>`;
  const waarschuwing = soort === 'finale' && deel.length !== AANTAL_FINALISTEN
    ? `<div class="let-op" role="status">De finale telt altijd ${AANTAL_FINALISTEN} spelers (2 poules van 4). Nu aangeduid: ${deel.length}.</div>` : '';
  const items = spelers.map((s) => {
    const aan = deel.includes(s.id);
    return `<button class="keuze" data-actie="deelname" data-soort="${soort}" data-id="${s.id}" aria-pressed="${aan}">
      <span class="vak">${aan ? vink : ''}</span>
      <span class="naam">${esc(s.naam)}${tags[s.id] ? `<span class="tag">${tags[s.id]}</span>` : ''}</span>
      <span>${s.klassement}</span>
    </button>`;
  }).join('');
  return `
    <div class="balk">
      <div><div class="vet" style="font-size:17px">${deel.length} deelnemers aangeduid</div><div class="stil">${hint}</div></div>
      <div class="rechts">${voorstelKnop}<button class="knop primair" data-actie="sub" data-soort="${soort}" data-sub="poules">Naar poules maken →</button></div>
    </div>
    ${waarschuwing}
    ${spelers.length ? `<div class="keuze-grid">${items}</div>` : '<div class="kaart leeg">Er staan nog geen spelers in de clublijst.</div>'}`;
}

function groottesVoor(soort, ronde, n) {
  if (soort === 'dubbel') return n >= 2 ? dubbelPouleGroottes(n, ronde.maxPoule) : null;
  if (soort === 'finale') return n === AANTAL_FINALISTEN ? [4, 4] : null;
  return pouleGroottes(n, ronde.maxPoule);
}

function verdelingTekst(n, groottes) {
  if (!groottes || !groottes.length) return `${n} deelnemers`;
  const tel = {};
  groottes.forEach((g) => { tel[g] = (tel[g] || 0) + 1; });
  const delen = Object.keys(tel).sort((a, b) => b - a).map((g) => `${tel[g]} ${tel[g] === 1 ? 'poule' : 'poules'} van ${g}`);
  return `${n} deelnemers → ${delen.join(' en ')}`;
}

function poulesHtml(soort, ronde) {
  const deel = store.deelnemers(ronde.id);
  const poules = store.poules(ronde.id);
  const groottes = groottesVoor(soort, ronde, deel.length);
  let blokkade = '';
  if (deel.length < 2) blokkade = 'Duid eerst minstens 2 deelnemers aan.';
  else if (!groottes) blokkade = `De finale heeft precies ${AANTAL_FINALISTEN} deelnemers nodig.`;
  const maten = soort === 'finale' ? '<span class="vet">Altijd 2 poules van 4 (A en B)</span>'
    : `<span class="vet">Poules van maximaal</span><span style="display:flex;gap:8px">${[3, 4, 5].map((n) => `<button class="maat" data-actie="maxpoule" data-soort="${soort}" data-n="${n}" aria-pressed="${ronde.maxPoule === n}">${n}</button>`).join('')}</span>`;
  const kaarten = poules.map((p) => `
    <div class="kaart">
      <div class="kaart-kop donker"><span>${esc(p.naam)}</span><small>${p.spelers.length} spelers</small></div>
      ${p.spelers.map((id, k) => `<div class="poule-speler"><span class="nr">${k + 1}</span><span style="flex:1;font-weight:500">${esc(naam(id))}</span><span class="stil">${kl(id)}</span></div>`).join('')}
    </div>`).join('');
  return `
    <div class="balk">
      ${maten}
      <span>${verdelingTekst(deel.length, groottes)}</span>
      <div class="rechts">
        <button class="knop" data-actie="loot" data-soort="${soort}" ${blokkade ? 'disabled' : ''}>${poules.length ? 'Opnieuw loten' : 'Poules loten'}</button>
        <button class="knop primair" data-actie="sub" data-soort="${soort}" data-sub="uitslagen" ${poules.length ? '' : 'disabled'}>Bevestigen →</button>
      </div>
    </div>
    ${blokkade ? `<div class="let-op" role="status">${blokkade}</div>` : ''}
    ${isVerouderd(ronde) ? '<div class="let-op" role="status">De deelnemers zijn gewijzigd sinds de loting. Tik op <strong>Opnieuw loten</strong> om de poules aan te passen.</div>' : ''}
    ${poules.length && store.heeftUitslagen(ronde.id) ? '<p class="stil" style="margin:0;font-size:13px;color:var(--let-op-tekst)">Let op: opnieuw loten wist de uitslagen die al in deze ronde zijn ingevoerd.</p>' : ''}
    ${poules.length ? `<div class="poule-grid">${kaarten}</div>` : '<div class="kaart leeg">Nog geen poules geloot.</div>'}`;
}

function uitslagenHtml(soort, ronde) {
  const poules = store.poules(ronde.id);
  if (!poules.length) return '<div class="let-op" role="status">Er zijn nog geen poules geloot voor deze ronde. Ga naar <strong>Poules maken</strong>.</div>';
  const standen = poules.map(standVan);
  const metKo = (soort === 'finale' || soort === 'dubbel') && poules.length === 2;
  let tab = ui.pouleTab[soort];
  if (tab > poules.length || (tab === poules.length && !metKo)) tab = ui.pouleTab[soort] = 0;
  const pillen = poules.map((p, i) => `<button class="pil" data-actie="pouletab" data-soort="${soort}" data-i="${i}" aria-pressed="${tab === i}">${esc(p.naam)} <span class="st">· ${standen[i].open ? `${standen[i].open} open` : 'klaar'}</span></button>`);
  let schema = null;
  if (metKo) {
    schema = (soort === 'dubbel' ? dubbelSchema : finaleSchema)(standen[0], standen[1], store.kruisUitslagen(ronde.id));
    const totaal = Object.keys(schema.wedstrijden).length;
    const klaar = Object.values(schema.wedstrijden).filter((w) => w.winnaar).length;
    pillen.push(`<button class="pil" data-actie="pouletab" data-soort="${soort}" data-i="${poules.length}" aria-pressed="${tab === poules.length}">${soort === 'dubbel' ? 'Halve finales en finale' : 'Halve finales en finales'} <span class="st">· ${klaar}/${totaal}</span></button>`);
  }
  let noot = '';
  if (soort === 'dubbel' && poules.length === 1) {
    noot = standen[0].klaar
      ? `<div class="info" role="status">Eén poule: deze stand is de eindstand. Winnaar: <strong>${esc(naam(standen[0].rijen[0].id))}</strong>.</div>`
      : '<div class="info" role="status">Eén poule: de stand van de poule is meteen de eindstand van het dubbeltornooi.</div>';
  }
  if (soort === 'dubbel' && poules.length > 2) noot = '<div class="let-op" role="status">Meer dan 2 poules: de kwartfinales zijn nog niet beschikbaar in de app (open punt). Noteer de uitschakeling voorlopig op papier.</div>';
  const inhoud = tab === poules.length ? kruisHtml(ronde, schema, standen) : pouleUitslagHtml(poules[tab], standen[tab]);
  return `<div class="pillen">${pillen.join('')}</div>${noot}${inhoud}`;
}

function naamHtml(id, winnaar, hc) {
  return `<span><span class="speler-naam ${winnaar ? 'winnaar' : ''}">${esc(naam(id))}</span> <span class="kl">${kl(id)}</span>${hc ? ` <span class="hc">${hc}</span>` : ''}</span>`;
}

function pouleUitslagHtml(poule, stand) {
  const wed = store.wedstrijden(poule.id).map((w) => {
    const huidig = w.setsA != null ? [w.setsA, w.setsB] : null;
    const [ha, hb] = handicapTekst(w.spelerA, w.spelerB);
    return `<div class="wedstrijd">
      <span class="nr">#${w.nr}</span>
      <span class="namen">${naamHtml(w.spelerA, huidig && w.setsA > w.setsB, ha)}${naamHtml(w.spelerB, huidig && w.setsB > w.setsA, hb)}</span>
      <span class="scores">${scoreKnoppen(huidig, 'uitslag', `data-w="${w.id}"`)}</span>
    </div>`;
  }).join('');
  const rijen = stand.rijen.map((r, k) => {
    const kanHoger = r.gelijk && k > 0 && stand.rijen[k - 1].gelijk && stand.rijen[k - 1].punten === r.punten;
    return `<div class="rij stand-grid">
      <span class="vet">${r.rang}</span>
      <span style="display:flex;align-items:center;gap:8px;min-width:0">${store.isPloeg(r.id) ? `<span style="display:flex;flex-direction:column;font-weight:500;line-height:1.3">${naam(r.id).split(' / ').map(esc).join('<br>')}</span>` : `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500">${esc(naam(r.id))}</span>`}
        ${kanHoger ? `<button class="knop klein" data-actie="hoger" data-poule="${poule.id}" data-id="${r.id}" aria-label="${esc(naam(r.id))} hoger zetten">▲ hoger</button>` : ''}</span>
      <span class="r stil">${r.gespeeld}</span>
      <span class="r stil">${r.setsGewonnen}-${r.setsVerloren}</span>
      <span class="r stil">${r.gewonnen}-${r.gespeeld - r.gewonnen}</span>
      <span class="r vet" style="font-size:17px">${r.punten}</span>
    </div>`;
  }).join('');
  const gelijk = stand.gelijk
    ? '<div class="let-op" role="status" style="margin:0 16px 16px">Gelijke stand die de regels niet beslissen. Tik op <strong>▲ hoger</strong> om de volgorde zelf te kiezen.</div>' : '';
  const beslist = poule.beslissing && !stand.gelijk
    ? `<div class="info" style="margin:0 16px 16px">Een gelijke stand is beslist door de organisator. <button class="knop klein" data-actie="wis-beslissing" data-poule="${poule.id}">Beslissing wissen</button></div>` : '';
  return `
    <div class="twee">
      <section class="kaart groot" aria-label="Wedstrijden">
        <div class="kaart-kop"><span>Wedstrijden in vaste volgorde</span><span>Setstand links – rechts</span></div>
        ${wed}
      </section>
      <section class="kaart smal" aria-label="Stand">
        <div class="kaart-kop donker"><span>Stand ${esc(poule.naam)}</span><small>${stand.open ? `${stand.open} wedstrijden open` : 'afgewerkt'}</small></div>
        <div class="rij-kop stand-grid"><span>#</span><span>${isDubbel() ? 'Ploeg' : 'Speler'}</span><span class="r">Gesp.</span><span class="r">Sets</span><span class="r" title="Gewonnen en verloren wedstrijden">Matchen</span><span class="r">Punten</span></div>
        ${rijen}
        <div class="rij" style="font-size:13px;color:var(--inkt-2);line-height:1.5;display:block">Per wedstrijd 5 punten: 3-0 = 5/0, 3-1 = 4/1, 3-2 = 3/2. Gelijk: onderling resultaat, dan setverhouding.</div>
        ${gelijk}${beslist}
      </section>
    </div>`;
}

function kruisHtml(ronde, schema, standen) {
  const nogOpen = standen.some((s) => s.open);
  const dubbel = ronde.soort === 'dubbel';
  const kaarten = (dubbel ? DUBBEL_KRUISWEDSTRIJDEN : KRUISWEDSTRIJDEN).map((def) => {
    const w = schema.wedstrijden[def.soort];
    const bekend = w.a != null && w.b != null;
    const huidig = w.setsA != null ? [w.setsA, w.setsB] : null;
    const [ha, hb] = bekend ? handicapTekst(w.a, w.b) : ['', ''];
    const reserve = { finale: ['Winnaar halve finale 1', 'Winnaar halve finale 2'], kleine: ['Verliezer halve finale 1', 'Verliezer halve finale 2'] }[def.soort] || ['–', '–'];
    const lijn = (id, win, hc, res) => (id != null ? naamHtml(id, win, hc) : `<span class="stil">${res}</span>`);
    return `<div class="ko">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><span class="vet">${def.titel}</span><span class="stil" style="font-size:13px">${def.uitleg}</span></div>
      <div style="display:flex;flex-direction:column;gap:2px">${lijn(w.a, w.winnaar === w.a && w.a != null, ha, reserve[0])}${lijn(w.b, w.winnaar === w.b && w.b != null, hb, reserve[1])}</div>
      <div class="scores">${scoreKnoppen(huidig, 'kruis', `data-soort="${def.soort}" data-ronde="${ronde.soort}"`, !bekend)}</div>
      ${w.verouderd ? `<div class="let-op" style="font-size:13px">De poulestand is veranderd: de vorige uitslag hoort bij andere ${dubbel ? 'ploegen' : 'spelers'}. Vul opnieuw in.</div>` : ''}
    </div>`;
  }).join('');
  const eind = schema.eindstand.map((r) => `
    <div class="rij" style="display:flex;gap:12px"><span class="plaats ${r.plaats <= 3 ? 'podium' : ''}">${r.plaats}</span><span style="font-weight:500">${r.id ? esc(naam(r.id)) : '–'}</span></div>`).join('');
  return `
    ${nogOpen ? '<div class="let-op" role="status">Poule A of B is nog niet afgewerkt. De kruiswedstrijden volgen de huidige stand.</div>' : ''}
    <div class="twee">
      <div class="ko-grid groot">${kaarten}</div>
      <section class="kaart smal" aria-label="Eindstand"><div class="kaart-kop donker"><span>${dubbel ? 'Eindstand dubbel' : 'Eindstand finale'}</span></div>${eind}</section>
    </div>`;
}

// ---- 3. selectie
function selectieHtml() {
  const sel = huidigeSelectie();
  const fin = store.deelnemers(store.ronde('finale').id);
  const troost = store.deelnemers(store.ronde('troostfinale').id);
  const top = sel.rijen.slice(0, AANTAL_FINALISTEN).map((r) => r.id);
  const weg = top.filter((id) => !fin.includes(id)).map(naam);
  const erbij = fin.filter((id) => !top.includes(id)).map(naam);
  const rijen = sel.rijen.map((r, i) => {
    const f = fin.includes(r.id), t = !f && troost.includes(r.id);
    const badge = f ? '<span class="badge fin">Finale</span>' : t ? '<span class="badge troost">Troostfinale</span>' : '<span class="stil" style="font-size:13px">nog niet aangeduid</span>';
    return `${i === AANTAL_FINALISTEN ? '<div class="grens">Grens voorstel finale (beste 8)</div>' : ''}
      <div class="rij sel-grid">
        <span class="vet">${r.positie}</span>
        <span style="font-weight:500">${esc(naam(r.id))}</span>
        <span class="stil verberg-smal">${esc(r.poule)}</span>
        <span class="stil">${r.plaats}e van ${r.pouleGrootte}</span>
        <span class="r vet" style="font-size:17px">${r.plaatsingspunten}</span>
        <span class="r stil verberg-smal">${komma(r.gemiddelde)}</span>
        <span>${badge}</span>
      </div>`;
  }).join('');
  let grens = '';
  if (sel.grens) {
    grens = sel.grens.beslist
      ? `<div class="info" role="status">Plaats 8 en 9 hebben allebei ${sel.grens.punten} plaatsingspunten. Beslist op ${sel.grens.op === 'gemiddelde' ? 'gemiddeld aantal punten per wedstrijd' : 'setverhouding'}.</div>`
      : '<div class="let-op" role="status">Plaats 8 en 9 staan helemaal gelijk. Kies zelf wie naar de finale gaat bij Finale › Deelnemers.</div>';
  }
  const pp = store.regels.plaatsingspunten;
  const tabel = [5, 4, 3].map((n) => `<span class="stil">van ${n}</span>${[0, 1, 2, 3, 4].map((i) => `<span>${pp[n][i] ?? ''}</span>`).join('')}`).join('');
  return `
    <div class="kopregel">
      <div><h1>Selectie finale</h1><p class="uitleg">Rangschikking na de voorronde volgens plaatsingspunten. De beste 8 zijn het voorstel voor de finale; aanpassen doe je bij Finale › Deelnemers.</p></div>
      <button class="knop primair" data-actie="voorstel-overnemen" ${sel.rijen.length ? '' : 'disabled'}>Voorstel overnemen →</button>
    </div>
    ${sel.open ? `<div class="let-op" role="status">Nog ${sel.open} wedstrijden in de voorronde zonder uitslag. Deze rangschikking is voorlopig.</div>` : ''}
    ${grens}
    ${fin.length && (weg.length || erbij.length) ? `<div class="info" role="status">De finalisten wijken af van het voorstel${weg.length ? `: ${esc(weg.join(', '))} niet aanwezig` : ''}${erbij.length ? `, vervangen door ${esc(erbij.join(', '))}` : ''}.</div>` : ''}
    <div class="twee">
      <div class="kaart groot">
        <div class="rij-kop sel-grid"><span>#</span><span>Speler</span><span class="verberg-smal">Poule</span><span>Plaats</span><span class="r">Plaatsingsp.</span><span class="r verberg-smal">Gem. ptn</span><span>Aangeduid voor</span></div>
        ${rijen || '<div class="leeg">Nog geen voorronde gespeeld.</div>'}
      </div>
      <div class="kaart smal" style="padding:16px 18px;display:flex;flex-direction:column;gap:10px;max-width:260px">
        <span class="vet">Plaatsingspunten</span>
        <div class="mini-tabel"><span class="stil">Poule</span><span>1e</span><span>2e</span><span>3e</span><span>4e</span><span>5e</span>${tabel}</div>
        <span class="stil" style="font-size:13px;line-height:1.5">Gelijk? Eerst gemiddeld aantal wedstrijdpunten per wedstrijd, dan setverhouding, dan beslist de organisator.</span>
      </div>
    </div>`;
}

// ---- startscherm
function statusVan(t) {
  const vorige = store.tornooiId;
  store.kies(t.id);
  try {
    if (t.type === 'dubbel') {
      const ronde = store.ronde('dubbel');
      const poules = store.poules(ronde.id);
      const n = store.ploegen().length;
      if (poules.length === 2) {
        const s = dubbelSchema(standVan(poules[0]), standVan(poules[1]), store.kruisUitslagen(ronde.id));
        if (s.eindstand[0].id) return `Afgewerkt · winnaar ${naam(s.eindstand[0].id)}`;
      }
      if (poules.length === 1) { const st = standVan(poules[0]); if (st.klaar && st.rijen.length) return `Afgewerkt · winnaar ${naam(st.rijen[0].id)}`; }
      if (poules.length) return `${n} ploegen · poules bezig`;
      return n ? `${n} ploegen geregistreerd` : 'Nog niet gestart';
    }
    const fin = store.ronde('finale'), voor = store.ronde('voorronde');
    const fp = store.poules(fin.id);
    if (fp.length === 2) {
      const s = finaleSchema(standVan(fp[0]), standVan(fp[1]), store.kruisUitslagen(fin.id));
      if (s.eindstand[0].id) return `Afgewerkt · winnaar ${naam(s.eindstand[0].id)}`;
      return 'Finale bezig';
    }
    if (store.poules(voor.id).length) return 'Voorronde bezig';
    const d = store.deelnemers(voor.id).length;
    return d ? `${d} deelnemers aangeduid` : 'Nog niet gestart';
  } finally { store.kies(vorige); }
}

function tornooiFormHtml(t) {
  const huidig = store.huidigSeizoen.naam;
  const namen = new Set(store.seizoenen().map((x) => x.naam));
  [verschuifSeizoen(huidig, -1), huidig, verschuifSeizoen(huidig, 1)].forEach((n) => namen.add(n));
  const bewerk = !!t;
  return `
    <form class="kaart tornooi-form" data-form="tornooi" ${bewerk ? `data-id="${t.id}"` : ''}>
      <h2>${bewerk ? 'Tornooi wijzigen' : 'Nieuw tornooi'}</h2>
      <div class="velden">
        <label>Naam<input type="text" name="naam" value="${bewerk ? esc(t.naam) : ''}" placeholder="bv. Dubbeltornooi" autocomplete="off" required></label>
        <label>Datum (speelavond)<input type="date" name="datum" value="${bewerk && t.datum ? t.datum : ''}"></label>
        ${bewerk ? '' : `<label>Type<select name="type"><option value="enkel">Enkel</option><option value="dubbel">Dubbel</option></select></label>
        <label>Seizoen (bepaalt het klassement)<select name="seizoen">${[...namen].sort().map((n) => `<option value="${n}" ${n === huidig ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
      </div>
      <div class="knoppen"><button type="button" class="knop" data-actie="annuleer-tornooi">Annuleren</button><button class="knop primair">${bewerk ? 'Bewaren' : 'Tornooi aanmaken'}</button></div>
    </form>`;
}

function startHtml() {
  const lijst = store.tornooien();
  const kaarten = lijst.map((t) => {
    if (ui.bewerkTornooi === t.id) return tornooiFormHtml(t);
    const d = t.datum;
    return `<div class="kaart tornooi-kaart">
      <div class="datum"><b>${d ? Number(d.slice(8, 10)) : '–'}</b><small>${d ? `${MAAND[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : 'geen datum'}</small></div>
      <div class="info-blok">
        <div><span class="titel">${esc(t.naam)}</span> <span class="badge ${t.type === 'dubbel' ? 'dubbel' : 'enkel'}">${t.type === 'dubbel' ? 'Dubbel' : 'Enkel'}</span></div>
        <span class="stil">Seizoen ${esc((store.seizoenVan(t.seizoenId) || {}).naam || '')} · ${esc(statusVan(t))}</span>
      </div>
      <div class="knoppen">
        <button class="knop klein" data-actie="bewerk-tornooi" data-id="${t.id}">Wijzig</button>
        <button class="knop klein gevaar" data-actie="verwijder-tornooi" data-id="${t.id}">Verwijderen</button>
        <button class="knop primair" data-actie="open-tornooi" data-id="${t.id}">Openen →</button>
      </div>
    </div>`;
  }).join('');
  return `
    <div class="kopregel">
      <div><h1>Tornooien</h1><p class="uitleg">Alle tornooien van alle seizoenen, het laatste bovenaan.</p></div>
      <button class="knop primair" data-actie="nieuw-tornooi">+ Nieuw tornooi</button>
    </div>
    ${ui.nieuwTornooi ? tornooiFormHtml(null) : ''}
    ${kaarten || '<div class="kaart leeg">Nog geen tornooien. Tik op <strong>+ Nieuw tornooi</strong>.</div>'}`;
}

// ---- dubbel: ploegen en poules
function ploegTotaal(p) {
  return [p.spelerA, p.spelerB].map((id) => KLASSEMENTEN.length - 1 - KLASSEMENTEN.indexOf(store.speler(id).klassement)).reduce((a, b) => a + b, 0);
}

function ploegenHtml(ronde) {
  const ploegen = store.ploegen();
  const bezet = new Set(ploegen.flatMap((p) => [p.spelerA, p.spelerB]));
  const vrij = store.spelers().filter((s) => !bezet.has(s.id));
  ui.teamSpelers = ui.teamSpelers.filter((id) => vrij.some((s) => s.id === id));
  const gekozen = ui.teamSpelers.length;
  const n = ploegen.length;
  const hint = n < 2 ? 'minstens 2 ploegen nodig' : n <= 5 ? '1 poule, de stand is de eindstand' : n <= 8 ? '2 poules, daarna halve finales en finale' : 'meer dan 8 ploegen: kies zelf de poulegrootte';
  const kaarten = ploegen.map((p, i) => `
    <div class="ploeg">
      <span class="ploeg-nr">${i + 1}</span>
      <span class="namen"><span><b>${esc(store.speler(p.spelerA).naam)}</b> <span class="kl">${store.speler(p.spelerA).klassement}</span></span><span><b>${esc(store.speler(p.spelerB).naam)}</b> <span class="kl">${store.speler(p.spelerB).klassement}</span></span></span>
      <span class="stil" style="font-size:13px;white-space:nowrap" title="Handicapwaarde van de ploeg">waarde ${ploegTotaal(p)}</span>
      <button class="icoon-knop" data-actie="verwijder-ploeg" data-id="${p.id}" aria-label="Ploeg ${i + 1} verwijderen">${prullenbak}</button>
    </div>`).join('');
  const spelers = vrij.map((s) => {
    const aan = ui.teamSpelers.includes(s.id);
    return `<button class="keuze speler-keuze" data-actie="kies-teamspeler" data-id="${s.id}" aria-pressed="${aan}">
      <span class="vak">${aan ? vink : ''}</span><span class="naam">${esc(s.naam)}</span><span>${s.klassement}</span>
    </button>`;
  }).join('');
  const status = gekozen === 2 ? 'Klaar: tik op Bevestig team.' : gekozen > 2 ? `${gekozen} spelers aangeduid: duid er precies 2 aan.` : `${gekozen} van 2 spelers aangeduid`;
  return `
    <div class="kopregel" style="align-items:center">
      <div class="vet" style="font-size:17px">${n} ploegen geregistreerd <span class="stil" style="font-weight:400;font-size:15px">· ${hint}</span></div>
      <button class="knop primair" data-actie="sub" data-soort="dubbel" data-sub="poules">Naar poules maken →</button>
    </div>
    ${isVerouderd(ronde) ? '<div class="let-op" role="status">De ploegen zijn gewijzigd sinds de poules gemaakt werden. Maak de poules opnieuw.</div>' : ''}
    <div class="team-kolommen">
      <section class="kaart team-kolom" aria-label="Samengestelde ploegen">
        <div class="kaart-kop donker"><span>Ploegen</span><small>${n} ${n === 1 ? 'ploeg' : 'ploegen'}</small></div>
        <div class="team-lijst">${kaarten || '<div class="kolom-leeg">Nog geen ploegen. Duid rechts 2 spelers aan en tik op <strong>Bevestig team</strong>.</div>'}</div>
      </section>
      <section class="kaart team-kolom" aria-label="Spelers">
        <div class="kaart-kop" style="align-items:center;flex-wrap:wrap">
          <span style="font-weight:400;color:var(--inkt-2)">${status}</span>
          <span style="display:flex;gap:8px;margin-left:auto">
            ${gekozen ? '<button class="knop klein" data-actie="wis-teamspelers">Wissen</button>' : ''}
            <button class="knop primair" data-actie="bevestig-team" ${gekozen === 2 ? '' : 'disabled'}>Bevestig team</button>
          </span>
        </div>
        <div class="team-lijst">${spelers || '<div class="kolom-leeg">Alle spelers zitten in een ploeg.</div>'}</div>
      </section>
    </div>
    <p class="stil" style="margin:0;font-size:13px">Handicap: NG = 0, E6 = 1, E4 = 2 … A = 17. Per ploeg worden beide waarden opgeteld; het verschil tussen twee ploegen ÷ 4, afgerond (0,5 wordt 1), is de voorsprong per set voor de zwakste ploeg.</p>`;
}

function aantalPoulesHand(ronde) {
  const poules = store.poules(ronde.id);
  if (ui.aantalPoules) return ui.aantalPoules;
  if (poules.length) return poules.length;
  const g = dubbelPouleGroottes(store.ploegen().length, ronde.maxPoule);
  return Math.max(1, g.length);
}
function huidigeGroepen(ronde, n) {
  const poules = store.poules(ronde.id);
  const geldig = new Set(store.ploegen().map((p) => p.id));
  return Array.from({ length: n }, (_, i) => (poules[i] ? poules[i].spelers.filter((id) => geldig.has(id)) : []));
}
function zetDubbelPoules(ronde, groepen) {
  store.zetPoules(ronde.id, groepen, (i) => pouleNaam('dubbel', i));
  store.d.wedstrijden.filter((w) => w.rondeId === ronde.id && w.pouleId == null).forEach((w) => store.zetKruisUitslag(ronde.id, w.soort, null, null, null, null));
  ui.pouleTab.dubbel = 0;
}
function bevestigWissen(ronde) {
  const kruis = store.d.wedstrijden.some((w) => w.rondeId === ronde.id && w.pouleId == null);
  if (!store.heeftUitslagen(ronde.id) && !kruis) return true;
  return confirm('Er zijn al uitslagen ingevoerd. Een poule wijzigen wist alle uitslagen van dit dubbeltornooi. Doorgaan?');
}

function dubbelPoulesHtml(ronde) {
  const ploegen = store.ploegen();
  const poules = store.poules(ronde.id);
  const modus = `<div class="tabs" role="tablist" aria-label="Manier van indelen" style="align-self:flex-start">
      <button role="tab" class="tab" aria-selected="${ui.indeling === 'auto'}" data-actie="indeling" data-mode="auto">Automatisch loten</button>
      <button role="tab" class="tab" aria-selected="${ui.indeling === 'hand'}" data-actie="indeling" data-mode="hand">Handmatig indelen</button>
    </div>`;
  if (ui.indeling === 'auto') {
    const n = ploegen.length;
    const groottes = groottesVoor('dubbel', ronde, n);
    const maten = n > 8 ? `<span class="vet">Poules van maximaal</span><span style="display:flex;gap:8px">${[3, 4, 5].map((m) => `<button class="maat" data-actie="maxpoule" data-soort="dubbel" data-n="${m}" aria-pressed="${ronde.maxPoule === m}">${m}</button>`).join('')}</span>` : '';
    const kaarten = poules.map((p) => `
      <div class="kaart">
        <div class="kaart-kop donker"><span>${esc(p.naam)}</span><small>${p.spelers.length} ${p.spelers.length === 1 ? 'ploeg' : 'ploegen'}</small></div>
        ${p.spelers.map((id, k) => `<div class="poule-speler"><span class="nr">${k + 1}</span><span style="flex:1;font-weight:500">${esc(naam(id))}</span></div>`).join('')}
      </div>`).join('');
    return `${modus}
      <div class="balk">
        ${maten}
        <span>${verdelingTekst(n, groottes).replace('deelnemers', 'ploegen')}</span>
        <div class="rechts">
          <button class="knop" data-actie="loot" data-soort="dubbel" ${groottes ? '' : 'disabled'}>${poules.length ? 'Opnieuw loten' : 'Poules loten'}</button>
          <button class="knop primair" data-actie="sub" data-soort="dubbel" data-sub="uitslagen" ${poules.length ? '' : 'disabled'}>Bevestigen →</button>
        </div>
      </div>
      <div class="info">5 ploegen of minder: 1 poule, de stand is de eindstand · 6 tot 8 ploegen: 2 poules, daarna halve finales A1–B2 en A2–B1 en finale · meer dan 8: kies zelf de poulegrootte.</div>
      ${groottes ? '' : '<div class="let-op" role="status">Registreer eerst minstens 2 ploegen.</div>'}
      ${isVerouderd(ronde) ? '<div class="let-op" role="status">De ploegen zijn gewijzigd sinds de loting. Tik op <strong>Opnieuw loten</strong>.</div>' : ''}
      ${poules.length && store.heeftUitslagen(ronde.id) ? '<p class="stil" style="margin:0;font-size:13px;color:var(--let-op-tekst)">Let op: opnieuw loten wist de uitslagen die al zijn ingevoerd.</p>' : ''}
      ${poules.length ? `<div class="poule-grid">${kaarten}</div>` : '<div class="kaart leeg">Nog geen poules geloot.</div>'}`;
  }
  // handmatig
  const aantal = aantalPoulesHand(ronde);
  const groepen = huidigeGroepen(ronde, aantal);
  const ingedeeld = new Set(groepen.flat());
  ui.selectie = ui.selectie.filter((id) => ploegen.some((p) => p.id === id));
  const item = (id, nr) => {
    const aan = ui.selectie.includes(id);
    const p = store.ploeg(id);
    return `<button class="keuze ploeg-keuze" data-actie="kies-ploeg" data-id="${id}" aria-pressed="${aan}">
      <span class="vak">${aan ? vink : ''}</span>
      <span class="naam"><span>${esc(store.speler(p.spelerA).naam)}</span><span>${esc(store.speler(p.spelerB).naam)}</span></span>
      <span class="vet">${nr}</span>
    </button>`;
  };
  const los = ploegen.filter((p) => !ingedeeld.has(p.id));
  const kolommen = [
    `<section class="kolom los" aria-label="Nog niet ingedeeld"><div class="kolom-kop"><b>Nog niet ingedeeld</b><span class="stil">${los.length} ${los.length === 1 ? 'ploeg' : 'ploegen'}</span></div>
      ${los.map((p) => item(p.id, '')).join('') || '<div class="kolom-leeg">Alle ploegen zijn ingedeeld.</div>'}</section>`,
    ...groepen.map((g, i) => `<section class="kolom" aria-label="${pouleNaam('dubbel', i)}"><div class="kolom-kop"><b>${pouleNaam('dubbel', i)}</b><span class="stil">${g.length} ${g.length === 1 ? 'ploeg' : 'ploegen'}</span></div>
      ${g.map((id, k) => item(id, k + 1)).join('') || `<div class="kolom-leeg">Nog leeg. Duid ploegen aan en tik op → ${pouleNaam('dubbel', i)}.</div>`}</section>`),
  ].join('');
  const slecht = groepen.some((g) => g.length < 2 || g.length > 5);
  const klaar = ploegen.length > 1 && los.length === 0 && !slecht;
  const waarschuwing = !klaar && ploegen.length ? `<div class="let-op" role="status">${los.length ? `Nog ${los.length} ${los.length === 1 ? 'ploeg' : 'ploegen'} niet ingedeeld.` : 'Elke poule moet 2 tot 5 ploegen hebben.'}</div>` : '';
  return `${modus}
    <div class="balk">
      <span class="vet">Aantal poules</span>
      <span style="display:flex;gap:8px">${[1, 2, 3, 4].map((n) => `<button class="maat" data-actie="aantal-poules" data-n="${n}" aria-pressed="${aantal === n}">${n}</button>`).join('')}</span>
      <span class="stil">${ingedeeld.size} van ${ploegen.length} ploegen ingedeeld</span>
      <div class="rechts">
        <button class="knop" data-actie="alles-leeg">Alles leegmaken</button>
        <button class="knop primair" data-actie="sub" data-soort="dubbel" data-sub="uitslagen" ${klaar ? '' : 'disabled'}>Bevestigen →</button>
      </div>
    </div>
    ${waarschuwing}
    <div class="kaart">
      <div class="kaart-kop" style="flex-wrap:wrap;align-items:center">
        <span class="vet" style="color:var(--inkt);font-size:15px">${ui.selectie.length} ${ui.selectie.length === 1 ? 'ploeg' : 'ploegen'} aangeduid</span>
        <span style="font-weight:400">Tik ploegen aan en kies de poule. De volgorde van toevoegen bepaalt het nummer in de poule.</span>
        <span style="display:flex;gap:8px;flex-wrap:wrap;margin-left:auto">
          ${groepen.map((_, i) => `<button class="knop primair klein" data-actie="zet-in-poule" data-i="${i}">→ ${pouleNaam('dubbel', i)}</button>`).join('')}
          <button class="knop klein" data-actie="uit-poule">Uit poule halen</button>
          <button class="knop klein" data-actie="wis-selectie">Selectie wissen</button>
        </span>
      </div>
      <div class="kolommen">${kolommen}</div>
    </div>`;
}

// ---- back-up
function backupHtml() {
  const laatste = localStorage.getItem('clubtornooi-laatste-backup');
  const leeg = store.d.spelers.length === 0;
  return `
    <div><h1>Back-up</h1><p class="uitleg">Alle gegevens staan alleen op deze tablet. Maak na elke speelavond een back-up en bewaar het bestand op een andere plek (bv. e-mail of Google Drive).</p></div>
    <div class="balk">
      <div><div class="vet">Back-up maken</div><div class="stil">${laatste ? `Laatste back-up: ${new Date(laatste).toLocaleString('nl-BE')}` : 'Nog geen back-up gemaakt op deze tablet.'}</div></div>
      <div class="rechts"><button class="knop primair" data-actie="exporteer">Back-up downloaden</button></div>
    </div>
    <div class="balk">
      <div><div class="vet">Back-up terugzetten</div><div class="stil">Vervangt alle gegevens op deze tablet door die uit het bestand.</div></div>
      <div class="rechts"><label class="knop" style="display:inline-flex;align-items:center">Bestand kiezen<input type="file" accept="application/json,.json" data-wijzig="importeer" hidden></label></div>
    </div>
    ${leeg ? `<div class="balk">
      <div><div class="vet">Voorbeeldgegevens</div><div class="stil">16 verzonnen spelers om de app uit te proberen. Alleen mogelijk zolang de clublijst leeg is.</div></div>
      <div class="rechts"><button class="knop" data-actie="voorbeeld">Voorbeeld laden</button></div>
    </div>` : ''}
    <div class="balk">
      <div><div class="vet">Alles wissen</div><div class="stil">Wist alle tornooien, spelers en uitslagen. Maak eerst een back-up.</div></div>
      <div class="rechts"><button class="knop gevaar" data-actie="wis-alles">Alles wissen</button></div>
    </div>
    <p class="stil" style="font-size:13px">Opslag: ${esc(opslagStatus)}</p>`;
}
let opslagStatus = 'wordt gecontroleerd…';

// ---------------------------------------------------------------- acties
const acties = {
  ga(el) { ui.scherm = el.dataset.scherm; ui.bewerk = null; document.getElementById('main').scrollTop = 0; },
  'naar-start'() { store.kies(null); ui.scherm = 'start'; document.getElementById('main').scrollTop = 0; },
  'open-tornooi'(el) {
    store.kies(el.dataset.id);
    ui.scherm = isDubbel() ? 'dubbel' : 'voorronde';
    ui.sub = { voorronde: 'deelnemers', finale: 'deelnemers', troostfinale: 'deelnemers', dubbel: 'ploegen' };
    ui.pouleTab = { voorronde: 0, finale: 0, troostfinale: 0, dubbel: 0 };
    ui.indeling = 'auto'; ui.selectie = []; ui.aantalPoules = null; ui.teamSpelers = [];
    document.getElementById('main').scrollTop = 0;
  },
  'nieuw-tornooi'() { ui.nieuwTornooi = !ui.nieuwTornooi; ui.bewerkTornooi = null; },
  'bewerk-tornooi'(el) { ui.bewerkTornooi = el.dataset.id; ui.nieuwTornooi = false; },
  'annuleer-tornooi'() { ui.bewerkTornooi = null; ui.nieuwTornooi = false; },
  'verwijder-tornooi'(el) {
    const t = store.d.tornooien.find((x) => x.id === el.dataset.id);
    if (!confirm(`"${t.naam}" (${store.seizoenVan(t.seizoenId).naam}) verwijderen, met alle rondes, poules en uitslagen? De spelers blijven bewaard.`)) return;
    store.verwijderTornooi(t.id);
    toon('Tornooi verwijderd.');
  },
  'verwijder-ploeg'(el) {
    const ronde = store.ronde('dubbel');
    if (store.poules(ronde.id).length && !confirm('De poules zijn al gemaakt. Ploeg toch verwijderen? Daarna moet je de poules opnieuw maken.')) return;
    store.verwijderPloeg(el.dataset.id);
  },
  indeling(el) { ui.indeling = el.dataset.mode; ui.selectie = []; },
  'aantal-poules'(el) {
    const ronde = store.ronde('dubbel');
    if (!bevestigWissen(ronde)) return;
    const n = Number(el.dataset.n);
    const groepen = huidigeGroepen(ronde, n);
    ui.aantalPoules = n;
    zetDubbelPoules(ronde, groepen);
  },
  'kies-ploeg'(el) {
    const id = el.dataset.id;
    ui.selectie = ui.selectie.includes(id) ? ui.selectie.filter((x) => x !== id) : ui.selectie.concat([id]);
  },
  'zet-in-poule'(el) {
    const ronde = store.ronde('dubbel');
    if (!ui.selectie.length) { toon('Duid eerst één of meer ploegen aan.'); return; }
    if (!bevestigWissen(ronde)) return;
    const i = Number(el.dataset.i);
    const groepen = huidigeGroepen(ronde, aantalPoulesHand(ronde)).map((g) => g.filter((id) => !ui.selectie.includes(id)));
    groepen[i] = groepen[i].concat(ui.selectie);
    ui.selectie = [];
    zetDubbelPoules(ronde, groepen);
  },
  'uit-poule'() {
    const ronde = store.ronde('dubbel');
    if (!ui.selectie.length) return;
    if (!bevestigWissen(ronde)) return;
    const groepen = huidigeGroepen(ronde, aantalPoulesHand(ronde)).map((g) => g.filter((id) => !ui.selectie.includes(id)));
    ui.selectie = [];
    zetDubbelPoules(ronde, groepen);
  },
  'alles-leeg'() {
    const ronde = store.ronde('dubbel');
    if (!bevestigWissen(ronde)) return;
    ui.selectie = [];
    zetDubbelPoules(ronde, huidigeGroepen(ronde, aantalPoulesHand(ronde)).map(() => []));
  },
  'wis-selectie'() { ui.selectie = []; },
  'kies-teamspeler'(el) {
    const id = el.dataset.id;
    ui.teamSpelers = ui.teamSpelers.includes(id) ? ui.teamSpelers.filter((x) => x !== id) : ui.teamSpelers.concat([id]);
  },
  'wis-teamspelers'() { ui.teamSpelers = []; },
  'bevestig-team'() {
    if (ui.teamSpelers.length !== 2) return;
    try {
      store.voegPloegToe(ui.teamSpelers[0], ui.teamSpelers[1]);
      ui.teamSpelers = [];
      toon('Ploeg toegevoegd.');
    } catch (err) { toon(err.message); }
  },
  sub(el) { ui.sub[el.dataset.soort] = el.dataset.sub; },
  pouletab(el) { ui.pouleTab[el.dataset.soort] = Number(el.dataset.i); },
  bewerk(el) { ui.bewerk = el.dataset.id; },
  annuleer() { ui.bewerk = null; },
  'verwijder-speler'(el) {
    const id = el.dataset.id;
    if (store.isSpelerInGebruik(id)) { toon('Deze speler is al aangeduid in een ronde en kan niet verwijderd worden.'); return; }
    if (confirm(`${naam(id)} verwijderen uit de clublijst?`)) { store.verwijderSpeler(id); toon('Speler verwijderd.'); }
  },
  deelname(el) { store.wisselDeelname(store.ronde(el.dataset.soort).id, el.dataset.id); },
  voorstel(el) {
    const soort = el.dataset.soort;
    store.zetDeelnemers(store.ronde(soort).id, voorstel(soort));
    toon('Voorstel overgenomen.');
  },
  maxpoule(el) { store.setMaxPoule(store.ronde(el.dataset.soort).id, Number(el.dataset.n)); },
  loot(el) {
    const soort = el.dataset.soort, ronde = store.ronde(soort);
    const deel = soort === 'dubbel' ? store.ploegen().map((p) => p.id) : store.deelnemers(ronde.id);
    const groottes = groottesVoor(soort, ronde, deel.length);
    if (!groottes) return;
    const heeft = store.heeftUitslagen(ronde.id);
    if (heeft && !confirm('Opnieuw loten wist alle uitslagen van deze ronde. Doorgaan?')) return;
    store.zetPoules(ronde.id, loot(deel, groottes), (i) => pouleNaam(soort, i));
    if (soort === 'dubbel') { store.d.wedstrijden.filter((w) => w.rondeId === ronde.id && w.pouleId == null).forEach((w) => store.zetKruisUitslag(ronde.id, w.soort, null, null, null, null)); ui.aantalPoules = groottes.length; }
    ui.pouleTab[soort] = 0;
    toon('Poules geloot.');
  },
  uitslag(el) {
    const w = store.d.wedstrijden.find((x) => x.id === el.dataset.w);
    const [a, b] = el.dataset.s.split('-').map(Number);
    if (w.setsA === a && w.setsB === b) store.zetUitslag(w.id, null, null);
    else store.zetUitslag(w.id, a, b);
  },
  kruis(el) {
    const soort = el.dataset.ronde || 'finale';
    const ronde = store.ronde(soort);
    const poules = store.poules(ronde.id);
    const schema = (soort === 'dubbel' ? dubbelSchema : finaleSchema)(standVan(poules[0]), standVan(poules[1]), store.kruisUitslagen(ronde.id));
    const w = schema.wedstrijden[el.dataset.soort];
    const [a, b] = el.dataset.s.split('-').map(Number);
    if (w.setsA === a && w.setsB === b) store.zetKruisUitslag(ronde.id, w.soort, w.a, w.b, null, null);
    else store.zetKruisUitslag(ronde.id, w.soort, w.a, w.b, a, b);
  },
  hoger(el) {
    const poule = store.d.poules.find((p) => p.id === el.dataset.poule);
    const volledig = store.poules(poule.rondeId).find((p) => p.id === poule.id);
    const volgorde = standVan(volledig).rijen.map((r) => r.id);
    const i = volgorde.indexOf(el.dataset.id);
    if (i > 0) [volgorde[i - 1], volgorde[i]] = [volgorde[i], volgorde[i - 1]];
    store.zetBeslissing(poule.id, volgorde);
  },
  'wis-beslissing'(el) { store.zetBeslissing(el.dataset.poule, null); },
  'voorstel-overnemen'() {
    const fin = store.ronde('finale'), troost = store.ronde('troostfinale');
    const top = voorstel('finale');
    const rest = store.deelnemers(store.ronde('voorronde').id).filter((id) => !top.includes(id));
    if (store.deelnemers(fin.id).length && !confirm('De deelnemers van de finale en troostfinale vervangen door het voorstel?')) return;
    store.zetDeelnemers(fin.id, top);
    store.zetDeelnemers(troost.id, rest);
    ui.scherm = 'finale'; ui.sub.finale = 'deelnemers';
    toon('Finalisten en troostfinale aangeduid.');
  },
  exporteer() {
    const blob = new Blob([JSON.stringify(store.exporteer(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `clubtornooi-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    localStorage.setItem('clubtornooi-laatste-backup', new Date().toISOString());
    toon('Back-up gedownload.');
  },
  voorbeeld() {
    const namen = [['Jan Peeters', 'C2'], ['Tom Claes', 'E2'], ['Pieter Maes', 'D0'], ['Koen Jacobs', 'C6'], ['Wim Willems', 'E6'], ['Bart Mertens', 'D4'], ['Luc Goossens', 'B6'], ['Dirk Wouters', 'NG'], ['Stijn Hermans', 'D6'], ['Geert De Smet', 'E0'], ['Kris Janssens', 'C4'], ['Marc Vermeulen', 'E4'], ['Joris Aerts', 'D2'], ['Sven Lambrechts', 'NG'], ['Ruben Dubois', 'E2'], ['Filip Martens', 'C0']];
    const ids = namen.map(([n, k]) => store.voegSpelerToe(n, k));
    toon(`Voorbeeldgegevens geladen: ${ids.length} spelers.`);
  },
  async 'wis-alles'() {
    if (!confirm('Alle spelers, rondes en uitslagen wissen?')) return;
    if (!confirm('Zeker? Dit kan niet ongedaan gemaakt worden zonder back-up.')) return;
    await store.wisAlles();
    toon('Alles gewist.');
    render();
  },
};

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-actie]');
  if (!el || el.disabled) return;
  const f = acties[el.dataset.actie];
  if (!f) return;
  await f(el);
  render();
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  const soort = el.dataset && el.dataset.wijzig;
  if (!soort) return;
  if (soort === 'klassement') { store.zetKlassement(el.dataset.id, el.value, ui.spelerSeizoen || store.huidigSeizoen.id); render(); }
  if (soort === 'speler-seizoen') { ui.spelerSeizoen = store.seizoenOpNaam(el.value, true).id; render(); }
  if (soort === 'importeer' && el.files && el.files[0]) {
    try {
      const json = JSON.parse(await el.files[0].text());
      if (!confirm('Alle gegevens op deze tablet vervangen door deze back-up?')) return;
      await store.importeer(json);
      toon('Back-up teruggezet.');
      render();
    } catch (err) {
      toon(`Terugzetten mislukt: ${err.message}`);
    } finally { el.value = ''; }
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  if (!form.dataset || !form.dataset.form) return;
  e.preventDefault();
  if (form.dataset.form === 'speler-toevoegen') {
    const naamVeld = form.elements.naam.value.trim();
    if (!naamVeld) return;
    store.voegSpelerToe(naamVeld, form.elements.klassement.value, ui.spelerSeizoen || store.huidigSeizoen.id);
    toon(`${naamVeld} toegevoegd.`);
    render();
    const nieuw = document.querySelector('[data-form="speler-toevoegen"] input[name="naam"]');
    if (nieuw) nieuw.focus();
  }
  if (form.dataset.form === 'tornooi') {
    const f = form.elements;
    if (form.dataset.id) {
      store.wijzigTornooi(form.dataset.id, { naam: f.naam.value, datum: f.datum.value });
      toon('Tornooi gewijzigd.');
    } else {
      store.voegTornooiToe({ naam: f.naam.value, type: f.type.value, seizoenNaam: f.seizoen.value, datum: f.datum.value });
      toon('Tornooi aangemaakt.');
    }
    ui.nieuwTornooi = false; ui.bewerkTornooi = null;
    render();
  }
  if (form.dataset.form === 'ploeg') {
    try {
      store.voegPloegToe(form.elements.a.value, form.elements.b.value);
      toon('Ploeg toegevoegd.');
    } catch (err) { toon(err.message); }
    render();
  }
  if (form.dataset.form === 'hernoem') {
    store.wijzigSpeler(form.dataset.id, { naam: form.elements.naam.value });
    ui.bewerk = null;
    render();
  }
});

// ---------------------------------------------------------------- start
async function start() {
  store = await new Store(await maakOpslag()).laad();
  render();
  try {
    if (navigator.storage && navigator.storage.persist) {
      const blijvend = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      opslagStatus = blijvend ? 'blijvend bewaard op deze tablet' : 'bewaard op deze tablet (de browser kan het bij plaatsgebrek opruimen; maak regelmatig een back-up)';
    } else opslagStatus = 'bewaard op deze tablet';
  } catch { opslagStatus = 'bewaard op deze tablet'; }
  if (ui.scherm === 'backup') render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker niet geregistreerd', e));
  }
}

start().catch((e) => {
  document.getElementById('main').innerHTML = `<div class="let-op">De app kon niet starten: ${esc(e.message)}</div>`;
  console.error(e);
});
