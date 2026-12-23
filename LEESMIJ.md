# Clubtornooi-app – installatie en gebruik

Een app voor de Android-tablet die werkt zonder internet. Alle gegevens (spelers, poules, uitslagen) blijven op de tablet. De website hieronder bevat alleen de app zelf, nooit jullie gegevens.

## 1. De app online zetten (eenmalig, ongeveer 15 minuten)

De tablet moet de app één keer van een website kunnen halen. Daarna werkt ze offline. GitHub Pages is gratis en betrouwbaar.

1. Maak een gratis account op github.com.
2. Klik rechtsboven op **+** › **New repository**. Geef het een naam, bv. `clubtornooi`, kies **Public** en klik op **Create repository**.
3. Klik op **uploading an existing file**. Sleep de **inhoud** van de uitgepakte map naar het venster: `index.html`, `manifest.webmanifest`, `sw.js` en de mappen `css`, `js` en `icons`. De mappen `tests`, `LEESMIJ.md` en `package.json` mogen mee, maar zijn niet nodig. Klik op **Commit changes**.
4. Ga naar **Settings** › **Pages**. Kies bij *Branch* de waarde **main** en **/ (root)** en klik op **Save**.
5. Na een minuut verschijnt bovenaan het adres, bv. `https://jouwnaam.github.io/clubtornooi/`.

## 2. Installeren op de tablet

1. Open het adres in **Chrome** op de tablet, met internet.
2. Tik op het menu **⋮** › **App installeren** (of **Toevoegen aan startscherm**).
3. De app staat nu tussen je andere apps en werkt ook zonder internet.

Controle: zet de tablet in vliegtuigmodus en open de app. Ze moet gewoon starten.

## 3. Eerste gebruik

- Ga naar **Spelers** en voeg de clubleden toe met hun klassement. Het klassement geldt per seizoen; standaard het huidige. Wil je eerst rondkijken, dan kun je via **Back-up** › **Voorbeeld laden** 16 verzonnen spelers laden. Wis die daarna met **Alles wissen**.
- Op het startscherm **Tornooien** maak je een tornooi aan: naam, enkel of dubbel, seizoen en datum. Met **Openen** ga je naar het tornooi, met **← Alle tornooien** terug.
- **Enkel:** werk per avond van boven naar onder: **Voorronde** (deelnemers, poules maken, uitslagen) → **Selectie finale** → **Finale** en **Troostfinale**.
- **Dubbel:** **Ploegen** registreren → **Poules maken** (automatisch loten of handmatig indelen) → **Uitslagen**, met bij 2 poules de halve finales en de finale.

## 4. Back-up – belangrijk

De gegevens staan alleen op de tablet. Gaat de tablet stuk of wis je de gegevens van Chrome, dan zijn ze weg.

- Tik na elke speelavond op **Back-up** › **Back-up downloaden**. Het bestand komt in de map *Downloads*.
- Bewaar het bestand ook ergens anders, bv. mail het naar jezelf of zet het op Google Drive.
- Terugzetten gaat via **Back-up** › **Bestand kiezen**.

Verwijder de app niet en wis de sitegegevens van Chrome niet zonder eerst een back-up te maken.

## 5. Een nieuwe versie installeren

1. Upload de gewijzigde bestanden opnieuw naar dezelfde GitHub-repository.
2. Verhoog in `sw.js` het nummer bij `VERSIE` (bv. `clubtornooi-v2`). Zonder die stap blijft de tablet de oude versie gebruiken.
3. Open de app op de tablet met internet, sluit ze en open ze opnieuw. Je gegevens blijven behouden.

## Nieuw in deze versie

- Startscherm met alle tornooien van alle seizoenen; tornooien aanmaken, wijzigen en verwijderen.
- Klassement per seizoen. Iedereen, ook dames, speelt met het herenklassement.
- Dubbeltornooi met ploegen, automatische of handmatige poule-indeling, halve finales en finale.
- Handicap in het dubbel: NG = 0, E6 = 1 … A = 17; per ploeg opgeteld; verschil ÷ 4, afgerond (0,5 wordt 1).
- Je bestaande clubtornooi en spelers worden automatisch overgenomen.

## Voor wie verder bouwt

- `js/rules.js`: alle rekenregels (punten, stand, gelijke stand, handicap, selectie, finaleschema), zonder schermcode.
- `js/store.js`: opslag in IndexedDB, opgebouwd als seizoen → tornooi → ronde → poule → wedstrijd; klassement per speler per seizoen.
- `js/app.js`: de schermen.
- Tests: `node --test tests/*.test.mjs` (Node 20 of nieuwer).
