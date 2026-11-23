import {
  KLASSES, SETSTANDEN, KRUISWEDSTRIJDEN, pouleGroottes, loot, pouleStand, handicap, selectie, finaleSchema,
} from './rules.js';
import { Store, maakOpslag } from './store.js';

// ---------------------------------------------------------------- instellingen
const RONDES = {
  voorronde: { titel: 'Voorronde', avond: 'Avond 1 · iedereen tegen iedereen in poules' },
  finale: { titel: 'Finale', avond: 'Avond 2 · 2 poules van 4, daarna halve finales, finale, kleine finale en plaatsen 5–8' },
  troostfinale: { titel: 'Troostfinale', avond: 'Avond 2 · gelijktijdig met de finale, voor wie niet bij de 8 finalisten zit' },
};
const NAV = [
  ['spelers', 'Spelers', 'Clublijst en klassement'],
  ['voorronde', 'Voorronde', 'Avond 1'],
  ['selectie', 'Selectie finale', 'Beste 8 na de voorronde'],
  ['finale', 'Finale', 'Avond 2'],
  ['troostfinale', 'Troostfinale', 'Avond 2'],
];
const SUBS = [['deelnemers', 'Deelnemers'], ['poules', 'Poules maken'], ['uitslagen', 'Uitslagen']];
const AANTAL_FINALISTEN = 8;

const ui = {
  scherm: 'spelers',
  sub: { voorronde: 'deelnemers', finale: 'deelnemers', troostfinale: 'deelnemers' },
  pouleTab: { voorronde: 0, finale: 0, troostfinale: 0 },
  bewerk: null,
};
let store;

// ---------------------------------------------------------------- hulpjes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const komma = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '–');
const naam = (id) => store.speler(id).naam;
const kl = (id) => store.speler(id).klassement;
const vink = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const prullenbak = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';

function pouleNaam(soort, i) {
  if (soort === 'voorronde') return `Poule ${i + 1}`;
  if (soort === 'finale') return `Poule ${'AB'.charAt(i)}`;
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
  const deel = store.deelnemers(ronde.id).slice().sort();
  return inPoules.length !== deel.length || inPoules.some((x, i) => x !== deel[i]);
}

function handicapTekst(a, b) {
  const h = handicap(store.speler(a), store.speler(b), store.regels);
  if (h.onbekend) return ['(handicap ?)', '(handicap ?)'];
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
  return `
    <div class="logo">
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12" fill="none" stroke="#F08C2E" stroke-width="2.5"/><circle cx="14" cy="14" r="4" fill="#F08C2E"/></svg>
      <div><b>${esc(store.tornooi.naam)}</b><small>Seizoen ${esc(store.seizoen.naam)}</small></div>
    </div>
    ${NAV.map((n, i) => knop(n, i + 1)).join('')}
    <div class="onder">
      ${knop(['backup', 'Back-up', 'Bewaren en terugzetten'], '⤓')}
      <div class="voet">Werkt offline · gegevens staan op deze tablet</div>
    </div>`;
}

function schermHtml() {
  switch (ui.scherm) {
    case 'spelers': return spelersHtml();
    case 'selectie': return selectieHtml();
    case 'backup': return backupHtml();
    default: return rondeHtml(ui.scherm);
  }
}

// ---- 1. spelers
function klassementOpties(reeks, huidig) {
  return KLASSES[reeks].map((k) => `<option value="${k}" ${k === huidig ? 'selected' : ''}>${k}</option>`).join('');
}

function spelersHtml() {
  const spelers = store.spelers();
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
        <select data-wijzig="klassement" data-id="${s.id}" aria-label="Klassement van ${esc(s.naam)}">${klassementOpties(s.reeks, s.klassement)}</select>
        <select data-wijzig="reeks" data-id="${s.id}" aria-label="Reeks van ${esc(s.naam)}">
          <option value="H" ${s.reeks === 'H' ? 'selected' : ''}>Heren</option>
          <option value="D" ${s.reeks === 'D' ? 'selected' : ''}>Dames</option>
        </select>
        <span class="r"><button class="icoon-knop" data-actie="verwijder-speler" data-id="${s.id}" aria-label="${esc(s.naam)} verwijderen">${prullenbak}</button></span>
      </div>`;
  }).join('');
  return `
    <div class="kopregel"><div>
      <h1>Spelers</h1>
      <p class="uitleg">${spelers.length} spelers in de clublijst · deelnemers kies je per ronde · klassement geldt voor seizoen ${esc(store.seizoen.naam)}</p>
    </div></div>
    <form class="balk toevoegen" data-form="speler-toevoegen">
      <label>Naam<input type="text" name="naam" placeholder="Voornaam Achternaam" autocomplete="off" required></label>
      <label>Reeks<select name="reeks" data-wijzig="nieuwe-reeks"><option value="H">Heren</option><option value="D">Dames</option></select></label>
      <label>Klassement<select name="klassement">${klassementOpties('H', 'NG')}</select></label>
      <button class="knop primair">+ Speler toevoegen</button>
    </form>
    <div class="kaart">
      <div class="rij-kop spelers-grid"><span>Naam</span><span>Klassement</span><span>Reeks</span><span></span></div>
      ${rijen || '<div class="leeg">Nog geen spelers. Voeg hierboven een speler toe, of laad voorbeeldgegevens via Back-up.</div>'}
    </div>`;
}

// ---- 2/4/5. rondes
function rondeHtml(soort) {
  const ronde = store.ronde(soort);
  const sub = ui.sub[soort];
  const tabs = SUBS.map(([id, label]) => `<button role="tab" class="tab" aria-selected="${sub === id}" data-actie="sub" data-soort="${soort}" data-sub="${id}">${label}</button>`).join('');
  let inhoud = '';
  if (sub === 'deelnemers') inhoud = deelnemersHtml(soort, ronde);
  if (sub === 'poules') inhoud = poulesHtml(soort, ronde);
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
  const metKo = soort === 'finale' && poules.length === 2;
  let tab = ui.pouleTab[soort];
  if (tab > poules.length || (tab === poules.length && !metKo)) tab = ui.pouleTab[soort] = 0;
  const pillen = poules.map((p, i) => `<button class="pil" data-actie="pouletab" data-soort="${soort}" data-i="${i}" aria-pressed="${tab === i}">${esc(p.naam)} <span class="st">· ${standen[i].open ? `${standen[i].open} open` : 'klaar'}</span></button>`);
  let schema = null;
  if (metKo) {
    schema = finaleSchema(standen[0], standen[1], store.kruisUitslagen(ronde.id));
    const klaar = Object.values(schema.wedstrijden).filter((w) => w.winnaar).length;
    pillen.push(`<button class="pil" data-actie="pouletab" data-soort="${soort}" data-i="${poules.length}" aria-pressed="${tab === poules.length}">Halve finales en finales <span class="st">· ${klaar}/6</span></button>`);
  }
  const inhoud = tab === poules.length ? kruisHtml(ronde, schema, standen) : pouleUitslagHtml(poules[tab], standen[tab]);
  return `<div class="pillen">${pillen.join('')}</div>${inhoud}`;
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
      <span style="display:flex;align-items:center;gap:8px;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500">${esc(naam(r.id))}</span>
        ${kanHoger ? `<button class="knop klein" data-actie="hoger" data-poule="${poule.id}" data-id="${r.id}" aria-label="${esc(naam(r.id))} hoger zetten">▲ hoger</button>` : ''}</span>
      <span class="r stil">${r.gespeeld}</span>
      <span class="r stil">${r.setsGewonnen}-${r.setsVerloren}</span>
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
        <div class="rij-kop stand-grid"><span>#</span><span>Speler</span><span class="r">Gesp.</span><span class="r">Sets</span><span class="r">Punten</span></div>
        ${rijen}
        <div class="rij" style="font-size:13px;color:var(--inkt-2);line-height:1.5;display:block">Per wedstrijd 5 punten: 3-0 = 5/0, 3-1 = 4/1, 3-2 = 3/2. Gelijk: onderling resultaat, dan setverhouding.</div>
        ${gelijk}${beslist}
      </section>
    </div>`;
}

function kruisHtml(ronde, schema, standen) {
  const nogOpen = standen.some((s) => s.open);
  const kaarten = KRUISWEDSTRIJDEN.map((def) => {
    const w = schema.wedstrijden[def.soort];
    const bekend = w.a != null && w.b != null;
    const huidig = w.setsA != null ? [w.setsA, w.setsB] : null;
    const [ha, hb] = bekend ? handicapTekst(w.a, w.b) : ['', ''];
    const reserve = { finale: ['Winnaar halve finale 1', 'Winnaar halve finale 2'], kleine: ['Verliezer halve finale 1', 'Verliezer halve finale 2'] }[def.soort] || ['–', '–'];
    const lijn = (id, win, hc, res) => (id != null ? naamHtml(id, win, hc) : `<span class="stil">${res}</span>`);
    return `<div class="ko">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><span class="vet">${def.titel}</span><span class="stil" style="font-size:13px">${def.uitleg}</span></div>
      <div style="display:flex;flex-direction:column;gap:2px">${lijn(w.a, w.winnaar === w.a && w.a != null, ha, reserve[0])}${lijn(w.b, w.winnaar === w.b && w.b != null, hb, reserve[1])}</div>
      <div class="scores">${scoreKnoppen(huidig, 'kruis', `data-soort="${def.soort}"`, !bekend)}</div>
      ${w.verouderd ? '<div class="let-op" style="font-size:13px">De poulestand is veranderd: de vorige uitslag hoort bij andere spelers. Vul opnieuw in.</div>' : ''}
    </div>`;
  }).join('');
  const eind = schema.eindstand.map((r) => `
    <div class="rij" style="display:flex;gap:12px"><span class="plaats ${r.plaats <= 3 ? 'podium' : ''}">${r.plaats}</span><span style="font-weight:500">${r.id ? esc(naam(r.id)) : '–'}</span></div>`).join('');
  return `
    ${nogOpen ? '<div class="let-op" role="status">Poule A of B is nog niet afgewerkt. De kruiswedstrijden volgen de huidige stand.</div>' : ''}
    <div class="twee">
      <div class="ko-grid groot">${kaarten}</div>
      <section class="kaart smal" aria-label="Eindstand"><div class="kaart-kop donker"><span>Eindstand finale</span></div>${eind}</section>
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
      <div><div class="vet">Alles wissen</div><div class="stil">Wist spelers, rondes en uitslagen. Maak eerst een back-up.</div></div>
      <div class="rechts"><button class="knop gevaar" data-actie="wis-alles">Alles wissen</button></div>
    </div>
    <p class="stil" style="font-size:13px">Opslag: ${esc(opslagStatus)}</p>`;
}
let opslagStatus = 'wordt gecontroleerd…';

// ---------------------------------------------------------------- acties
const acties = {
  ga(el) { ui.scherm = el.dataset.scherm; ui.bewerk = null; document.getElementById('main').scrollTop = 0; },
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
    const deel = store.deelnemers(ronde.id);
    const groottes = groottesVoor(soort, ronde, deel.length);
    if (!groottes) return;
    const heeft = store.heeftUitslagen(ronde.id);
    if (heeft && !confirm('Opnieuw loten wist alle uitslagen van deze ronde. Doorgaan?')) return;
    store.zetPoules(ronde.id, loot(deel, groottes), (i) => pouleNaam(soort, i));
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
    const ronde = store.ronde('finale');
    const poules = store.poules(ronde.id);
    const schema = finaleSchema(standVan(poules[0]), standVan(poules[1]), store.kruisUitslagen(ronde.id));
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
    const ids = namen.map(([n, k]) => store.voegSpelerToe(n, 'H', k));
    store.zetDeelnemers(store.ronde('voorronde').id, ids.slice(0, 14));
    toon('Voorbeeldgegevens geladen: 16 spelers, 14 deelnemers voor de voorronde.');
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
  if (soort === 'klassement') { store.zetKlassement(el.dataset.id, el.value); render(); }
  if (soort === 'reeks') { store.wijzigSpeler(el.dataset.id, { reeks: el.value }); render(); }
  if (soort === 'nieuwe-reeks') {
    const sel = el.form.elements.klassement;
    sel.innerHTML = klassementOpties(el.value, 'NG');
  }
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
    store.voegSpelerToe(naamVeld, form.elements.reeks.value, form.elements.klassement.value);
    toon(`${naamVeld} toegevoegd.`);
    render();
    const nieuw = document.querySelector('[data-form="speler-toevoegen"] input[name="naam"]');
    if (nieuw) nieuw.focus();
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
