import * as api from './api.js';
import { Aufnahme } from './aufnahme.js';
import { changelogLesen } from './changelog.js';
import { alleDrehungen, fingerabdruck, ladefortschritt, vorbereiten } from './erkennung.js';
import { bilderLaden, korkenbilder } from './korkenbilder.js';
import { korkenAnteil, MESSKANTE, MINDESTANTEIL } from './groesse.js';
import { MODELL_KENNUNG } from './modell.js';
import * as push from './push.js';
import { sortieren } from './sortierung.js';
import { statistik } from './statistik.js';
import { Tischplaner } from './tischplaner.js';
import { aehnlichste } from './vergleich.js';

const $ = (id) => document.getElementById(id);
const aufnahme = new Aufnahme({ video: $('video'), flaeche: $('flaeche'), zoom: $('zoom') });

const planer = new Tischplaner({
  form: $('tisch-form'),
  flaeche: $('tisch-flaeche'),
  info: $('tisch-info'),
  beiAuswahl: (cap) => detailOeffnen(cap),
});

let caps = [];
let freundeNamen = [];
let ziel = 493;
let ich = { name: '', admin: false };
let ansicht = 'pruefen';
let pruefung = null; // { bild, vektor } des gerade geprüften Fotos
let detailCap = null;
let tausch = null; // Kronkorken, dessen Foto gerade ersetzt wird
let rechnetNeu = false;

// ---------- Allgemein ----------

function melden(text, fehler = false) {
  $('meldung').textContent = text;
  $('meldung').classList.toggle('fehler', fehler);
  $('meldung').hidden = !text;
}

function element(tag, eigenschaften = {}, ...kinder) {
  const el = Object.assign(document.createElement(tag), eigenschaften);
  el.append(...kinder);
  return el;
}

/** Foto, bei Kronkorken von Freunden mit deren Namen als Badge. */
const korkenbild = (cap) =>
  element(
    'div',
    { className: 'bild' },
    element('img', { src: api.fotoKleinUrl(cap), alt: '', loading: 'lazy', className: cap.zu_pruefen ? 'offen' : '' }),
    ...(cap.erfasst_von ? [element('b', { className: 'badge', textContent: cap.erfasst_von, title: `Von ${cap.erfasst_von}` })] : []),
  );
const kachel = (cap) =>
  element('li', {}, element('button', { onclick: () => detailOeffnen(cap) }, korkenbild(cap), element('span', { textContent: bezeichnung(cap) })));
const darfAendern = (cap) => ich.admin || (cap.zu_pruefen && cap.erfasst_von === ich.name);
const bezeichnung = (cap) => cap.notiz || `Nr. ${cap.id}`;

async function sammlungLaden() {
  caps = await api.sammlung();
  sammlungZeigen();
}

function sammlungZeigen() {
  const sortiert = sortieren(caps, $('sortierung').value, (cap) => {
    const geladen = korkenbilder.get(cap.foto);
    return geladen?.bild ? geladen.farbe : undefined;
  });
  const eingebucht = sortiert.filter((cap) => !cap.zu_pruefen);
  const offen = sortiert.filter((cap) => cap.zu_pruefen);
  $('anzahl').textContent = eingebucht.length;
  const vorschlaege = caps.filter((cap) => cap.vorschlag);
  $('offen-anzahl').textContent = [
    offen.length ? `+ ${offen.length} zu prüfen` : '',
    vorschlaege.length ? `${vorschlaege.length} ${vorschlaege.length === 1 ? 'Namensänderung' : 'Namensänderungen'}` : '',
  ].filter(Boolean).join(', ');
  vorschlaegeZeigen(vorschlaege);
  $('ziel').textContent = ziel;
  $('zaehler').max = ziel;
  $('zaehler').value = Math.min(eingebucht.length, ziel);
  $('leer').hidden = caps.length > 0;
  $('sortierung-zeile').hidden = caps.length < 2;
  $('raster').replaceChildren(...eingebucht.map(kachel));
  // Je Freund eine Gruppe, damit bei der Übergabe alles beisammen steht.
  const namen = [...new Set(offen.map((cap) => cap.erfasst_von))].sort((a, b) => a.localeCompare(b, 'de'));
  $('offen').replaceChildren(
    ...namen.map((name) => {
      const gruppe = offen.filter((cap) => cap.erfasst_von === name);
      return element(
        'section',
        {},
        element('h2', { textContent: `Zu prüfen von ${name === ich.name ? 'dir' : name} (${gruppe.length})` }),
        element('ul', { className: 'raster' }, ...gruppe.map(kachel)),
      );
    }),
  );

  if (ansicht === 'tisch') planer.zeigen(caps, ziel);
  farbenNachladen();
  statistikZeigen();

  const veraltet = caps.filter((cap) => cap.modell !== MODELL_KENNUNG).length;
  $('veraltet').hidden = veraltet === 0 || !ich.admin;
  if (!rechnetNeu) {
    $('veraltet-text').textContent = `${veraltet} Kronkorken wurden mit einem anderen Modell erfasst und fehlen deshalb in der Dublettensuche.`;
  }
}

// ---------- Sortierung ----------

const SORTIERUNG = 'mycaps-sortierung';
let farbLauf = 0;

/** Die Farben stecken in den Vorschaubildern. Fehlen welche, nach dem Laden neu sortieren. */
async function farbenNachladen() {
  const nr = ++farbLauf;
  const aktuell = () => nr === farbLauf && ansicht === 'sammlung' && $('sortierung').value === 'farbe';
  const info = $('sortierung-info');
  info.hidden = true;
  if (!aktuell() || caps.every((cap) => korkenbilder.has(cap.foto))) return;
  info.hidden = false;
  await bilderLaden(caps, { aktuell, fortschritt: (text) => { info.textContent = text; } });
  if (aktuell()) sammlungZeigen();
}

try {
  $('sortierung').value = localStorage.getItem(SORTIERUNG) ?? 'farbe';
} catch {
  // Gesperrter Speicher: Vorgabe behalten.
}
if (!$('sortierung').value) $('sortierung').value = 'farbe';

$('sortierung').addEventListener('change', () => {
  try {
    localStorage.setItem(SORTIERUNG, $('sortierung').value);
  } catch {
    // Ohne Speicher gilt die Auswahl bis zum Neuladen.
  }
  sammlungZeigen();
});

function vorschlaegeZeigen(vorschlaege) {
  $('vorschlaege').hidden = vorschlaege.length === 0;
  $('vorschlaege-titel').textContent = `Namensänderungen zu prüfen (${vorschlaege.length})`;
  $('vorschlaege-liste').replaceChildren(
    ...vorschlaege.map((cap) => {
      const bild = korkenbild(cap);
      bild.addEventListener('click', () => detailOeffnen(cap));
      const text = element(
        'span',
        {},
        element('small', { className: 'hinweis', textContent: `${cap.notiz || 'nicht angegeben'} →` }),
        element('br'),
        cap.vorschlag,
        element('br'),
        element('small', { className: 'hinweis', textContent: `Vorschlag von ${cap.vorschlag_von === ich.name ? 'dir' : cap.vorschlag_von}` }),
      );
      if (!ich.admin) return element('li', {}, bild, text);
      const knopf = (textContent, annehmen) =>
        element('button', { textContent, onclick: (e) => vorschlagEntscheiden(cap, annehmen, e.target.parentElement) });
      return element('li', {}, bild, text, element('div', { className: 'knoepfe' }, knopf('Übernehmen', true), knopf('Ablehnen', false)));
    }),
  );
}

async function vorschlagEntscheiden(cap, annehmen, knoepfe) {
  for (const knopf of knoepfe.children) knopf.disabled = true;
  try {
    await api.vorschlagEntscheiden(cap, annehmen);
    melden('');
  } catch (fehler) {
    melden(fehler.message, true);
  }
  // Auch nach einem Fehler neu laden: Meist hat sich der Vorschlag geändert.
  sammlungLaden().catch((fehler) => melden(fehler.message, true));
}

function ansichtWechseln(name) {
  ansicht = name;
  for (const knopf of document.querySelectorAll('nav button')) {
    if (knopf.dataset.ansicht === name) knopf.setAttribute('aria-current', 'page');
    else knopf.removeAttribute('aria-current');
  }
  $('pruefen').hidden = name !== 'pruefen';
  $('sammlung').hidden = name !== 'sammlung';
  $('tisch').hidden = name !== 'tisch';
  $('ich').hidden = name !== 'ich';
  melden('');
  groessePruefen();
  kameraAbgleichen();
  if (name === 'sammlung') {
    sammlungLaden().catch((f) => melden(f.message, true));
  }
  if (name === 'ich') {
    sammlungLaden().catch((f) => melden(f.message, true));
    if (ich.admin) freundeLaden().catch((f) => melden(f.message, true));
  } else {
    // Klartext-Passwörter nicht stehen lassen.
    $('zugang').hidden = true;
    $('passwort-form').reset();
    $('passwort-fehler').textContent = '';
  }
  if (name === 'tisch') {
    planer.zeigen(caps, ziel);
    sammlungLaden().catch((f) => melden(f.message, true));
  }
}

// ---------- Aufnahme ----------

/** Kamera nur laufen lassen, wenn sie zu sehen ist. */
async function kameraAbgleichen() {
  const noetig = !$('app').hidden && !document.hidden && ansicht === 'pruefen' && !pruefung && !aufnahme.ausDatei;
  $('kamera-fehler').textContent = '';
  if (!noetig) return aufnahme.kameraStoppen();
  try {
    await aufnahme.kameraStarten();
  } catch (fehler) {
    $('kamera-fehler').textContent = fehler.message;
  }
}

function quelleZeigen(ausDatei) {
  groessePruefen();
  $('flaeche').hidden = !ausDatei;
  $('zoom-zeile').hidden = !ausDatei;
  $('zur-kamera').hidden = !ausDatei;
  $('video').hidden = ausDatei;
}

async function zurKamera() {
  quelleZeigen(false);
  await aufnahme.kameraStarten().catch((f) => { $('kamera-fehler').textContent = f.message; });
}

$('datei').addEventListener('change', async (e) => {
  const [datei] = e.target.files;
  e.target.value = '';
  if (!datei) return;
  try {
    await aufnahme.dateiLaden(datei);
    $('kamera-fehler').textContent = '';
    melden('');
    quelleZeigen(true);
  } catch (fehler) {
    melden(fehler.message, true);
  }
});
$('zur-kamera').addEventListener('click', zurKamera);

// ---------- Dublettensuche ----------

/** Warnt, wenn der Kronkorken den Kreis nicht fast ausfüllt. Ohne Bild blendet der Aufruf die Warnung aus. */
function groessePruefen(bild = null) {
  let anteil = 1;
  if (bild) {
    const klein = element('canvas', { width: MESSKANTE, height: MESSKANTE });
    const ctx = klein.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bild, 0, 0, MESSKANTE, MESSKANTE);
    anteil = korkenAnteil(ctx.getImageData(0, 0, MESSKANTE, MESSKANTE).data);
  }
  const passt = anteil >= MINDESTANTEIL;
  $('zu-klein').hidden = $('trotzdem').hidden = passt;
  $('aufnahme-hinweis').hidden = !passt;
  if (!passt) {
    const abhilfe = aufnahme.ausDatei ? 'Vergrößere das Foto mit dem Zoom-Regler' : 'Geh näher heran';
    $('zu-klein-text').textContent =
      anteil < 0.2
        ? 'Im Kreis ist kein Kronkorken zu erkennen. Leg ihn mittig hinein, sodass er den Kreis fast ausfüllt, und tippe noch einmal.'
        : `Der Kronkorken ist zu klein im Bild, er füllt nur etwa ${Math.round(anteil * 100)} % der Kreisbreite. ${abhilfe}, bis er fast den Rand berührt, und tippe noch einmal.`;
  }
  return passt;
}

$('ausloesen').addEventListener('click', () => aufnehmen(true));
$('trotzdem').addEventListener('click', () => aufnehmen(false));

async function aufnehmen(mitGroessenpruefung) {
  const bild = aufnahme.ausschneiden();
  if (!bild) return melden('Noch kein Bild. Bitte die Kamera freigeben oder ein Foto wählen.', true);
  if (!groessePruefen(mitGroessenpruefung ? bild : null)) return melden('');

  const aktuell = { bild, vektor: null };
  pruefung = aktuell;
  const abbruch = () => pruefung !== aktuell;
  aufnahme.kameraStoppen();
  melden('');
  $('vorschau').src = bild.toDataURL('image/jpeg', 0.8);
  $('treffer').replaceChildren();
  $('speichern-form').reset();
  $('speichern').disabled = $('unbekannt').disabled = $('tausch-speichern').disabled = true;
  $('schritt-aufnahme').hidden = true;
  $('schritt-ergebnis').hidden = false;
  fortschritt('Bilderkennung wird vorbereitet …');

  try {
    await vorbereiten();
    if (abbruch()) return;
    if (tausch) {
      aktuell.vektor = await fingerabdruck(bild);
      if (abbruch()) return;
      fortschritt('Das neue Foto. Darunter das bisherige zum Vergleich:', 1);
      $('treffer').replaceChildren(element('li', {}, korkenbild(tausch), element('span', { textContent: bezeichnung(tausch) })));
      $('tausch-speichern').disabled = false;
      return;
    }
    fortschritt('Vergleiche mit der Sammlung …', 0);
    // Ohne vergleichbare Einträge genügt der Vektor zum Speichern.
    const vergleichbar = caps.some((cap) => cap.modell === MODELL_KENNUNG);
    const drehungen = vergleichbar
      ? await alleDrehungen(bild, { abbruch, fortschritt: (anteil) => abbruch() || fortschritt('Vergleiche mit der Sammlung …', anteil) })
      : [await fingerabdruck(bild)];
    if (abbruch()) return;
    aktuell.vektor = drehungen[0];
    trefferZeigen(aehnlichste(drehungen, caps, MODELL_KENNUNG));
    $('speichern').disabled = false;
    unbekanntAbgleichen();
  } catch (fehler) {
    if (abbruch()) return;
    console.error(fehler);
    fortschritt('', 1);
    melden(`Die Bilderkennung ist fehlgeschlagen: ${fehler.message}`, true);
  }
}

function fortschritt(text, anteil) {
  $('fortschritt-text').textContent = text;
  $('fortschritt').hidden = anteil === 1;
  if (anteil === undefined) $('fortschritt').removeAttribute('value');
  else $('fortschritt').value = anteil;
}

ladefortschritt((anteil) => {
  if (pruefung && !pruefung.vektor) fortschritt(`Modell wird einmalig geladen: ${Math.round(anteil * 100)} %`, anteil < 1 ? anteil : undefined);
});

function trefferZeigen(treffer) {
  const ausgelassen = caps.filter((cap) => cap.modell !== MODELL_KENNUNG).length;
  let text = treffer.length ? 'Ist dein Kronkorken schon in der Sammlung?' : 'Noch nichts zum Vergleichen vorhanden.';
  if (ausgelassen) text += ` ${ausgelassen} Einträge mit altem Modell wurden nicht verglichen.`;
  fortschritt(text, 1);
  $('treffer').replaceChildren(
    ...treffer.map(({ cap, wert }) =>
      element(
        'li',
        {},
        korkenbild(cap),
        element('span', {}, bezeichnung(cap), element('br'), element('small', { className: 'hinweis', textContent: `${cap.zu_pruefen ? 'Zu prüfen · ' : ''}Ähnlichkeit ${(wert * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0%` })),
        ich.admin && cap.zu_pruefen
          ? element('button', { textContent: 'Einbuchen', onclick: (e) => trefferEinbuchen(cap, e.target) })
          : element('button', { textContent: 'Das ist er', onclick: () => pruefungBeenden(`Schon vorhanden: ${bezeichnung(cap)}`) }),
      ),
    ),
  );
}

/** Übergebener Kronkorken wurde gescannt und in der Liste erkannt. */
async function trefferEinbuchen(cap, knopf) {
  knopf.disabled = true;
  try {
    await api.einbuchen(cap.id);
  } catch (fehler) {
    knopf.disabled = false;
    return melden(fehler.message, true);
  }
  caps = caps.map((c) => (c.id === cap.id ? { ...c, zu_pruefen: false } : c));
  sammlungZeigen();
  pruefungBeenden(`Eingebucht: ${bezeichnung(cap)}`);
}

function pruefungBeenden(text = '') {
  pruefung = null;
  $('schritt-ergebnis').hidden = true;
  $('schritt-aufnahme').hidden = false;
  melden(text);
  window.scrollTo(0, 0);
  zurKamera();
}

const alsJpeg = (bild) => new Promise((fertig) => bild.toBlob(fertig, 'image/jpeg', 0.92));

/** Steht schon eine Brauerei im Feld, wäre ein Tipp auf „Unbekannt“ ein Versehen. */
function unbekanntAbgleichen() {
  $('unbekannt').disabled = $('speichern').disabled || $('speichern-form').elements.notiz.value.trim() !== '';
}

$('speichern-form').elements.notiz.addEventListener('input', unbekanntAbgleichen);
$('unbekannt').addEventListener('click', () => neuSpeichern('Unbekannt'));
$('verwerfen').addEventListener('click', () => pruefungBeenden());

$('speichern-form').addEventListener('submit', (e) => {
  e.preventDefault();
  neuSpeichern(e.target.elements.notiz.value);
});

async function neuSpeichern(brauerei) {
  if (!pruefung?.vektor || $('speichern').disabled) return;
  const { bild, vektor } = pruefung;
  let neu;
  const gesperrt = $('schritt-ergebnis').querySelectorAll('button');
  gesperrt.forEach((knopf) => { knopf.disabled = true; });
  try {
    neu = await api.anlegen(await alsJpeg(bild), vektor, MODELL_KENNUNG, brauerei);
  } catch (fehler) {
    return melden(fehler.message, true);
  } finally {
    gesperrt.forEach((knopf) => { knopf.disabled = false; });
    unbekanntAbgleichen();
  }
  // Lokal ergänzen statt neu laden. Ein paralleles Neuladen kann den Eintrag schon enthalten.
  caps = [neu, ...caps.filter((cap) => cap.id !== neu.id)];
  sammlungZeigen();
  pruefungBeenden(ich.admin ? 'Gespeichert.' : 'Gespeichert und zu prüfen. Regulär zählt der Kronkorken, sobald er übergeben und eingebucht ist.');
}

// ---------- Foto austauschen ----------

function tauschSetzen(cap) {
  tausch = cap;
  $('tausch').hidden = $('tausch-knoepfe').hidden = !cap;
  $('speichern-form').hidden = Boolean(cap);
  $('ausloesen').textContent = cap ? 'Neues Foto aufnehmen' : 'Foto prüfen';
  if (cap) $('tausch-text').textContent = `Neues Foto für ${bezeichnung(cap)} (Nr. ${cap.id}). Alles andere bleibt unverändert.`;
}

$('detail-tauschen').addEventListener('click', () => {
  $('detail').close();
  tauschSetzen(detailCap);
  ansichtWechseln('pruefen');
  pruefungBeenden();
});
$('tausch-nochmal').addEventListener('click', () => pruefungBeenden());
$('tausch-abbrechen').addEventListener('click', () => {
  tauschSetzen(null);
  pruefungBeenden();
  ansichtWechseln('sammlung');
});
$('tausch-speichern').addEventListener('click', async () => {
  if (!pruefung?.vektor || !tausch) return;
  const { bild, vektor } = pruefung;
  const knoepfe = [$('tausch-speichern'), $('tausch-nochmal'), $('tausch-abbrechen')];
  knoepfe.forEach((knopf) => { knopf.disabled = true; });
  let neu;
  try {
    neu = await api.fotoAustauschen(tausch.id, await alsJpeg(bild), vektor, MODELL_KENNUNG);
  } catch (fehler) {
    return melden(fehler.message, true);
  } finally {
    knoepfe.forEach((knopf) => { knopf.disabled = false; });
  }
  caps = caps.map((cap) => (cap.id === neu.id ? neu : cap));
  tauschSetzen(null);
  pruefungBeenden();
  ansichtWechseln('sammlung');
  melden(`Foto ersetzt: ${bezeichnung(neu)}`);
  window.scrollTo(0, 0);
});

// ---------- Sammlung ----------

function detailOeffnen(cap) {
  detailCap = cap;
  $('detail-titel').textContent = `Nr. ${cap.id}`;
  $('detail-foto').src = api.fotoUrl(cap);
  const datum = new Date(cap.erstellt_am.replace(' ', 'T')).toLocaleDateString('de-DE');
  $('detail-datum').textContent =
    `Erfasst am ${datum}${cap.erfasst_von ? ` von ${cap.erfasst_von}` : ''}${cap.zu_pruefen ? ', zu prüfen' : ''}`;
  $('detail-einbuchen').hidden = !(ich.admin && cap.zu_pruefen);
  $('detail-loeschen').hidden = $('detail-tauschen').hidden = !darfAendern(cap);
  $('detail-brauerei').textContent = `Brauerei: ${cap.notiz || 'nicht angegeben'}`;
  $('detail-vorschlag').textContent = cap.vorschlag
    ? `${cap.vorschlag_von === ich.name ? 'Dein Vorschlag' : `Vorschlag von ${cap.vorschlag_von}`}: ${cap.vorschlag} (zu prüfen)`
    : '';
  $('detail-vorschlag').hidden = !cap.vorschlag;
  $('detail-entscheiden').hidden = !(ich.admin && cap.vorschlag);
  $('detail-fehler').textContent = '';
  detailEingabe(darfAendern(cap));
  $('detail').showModal();
  lensVorbereiten(cap);
}

/** Foto vorab ins Formular legen: Beim Tippen muss es sofort bereitliegen, sonst greift der Popup-Blocker. */
async function lensVorbereiten(cap) {
  $('detail-lens').disabled = true;
  $('lens-form').reset();
  try {
    const antwort = await fetch(api.fotoUrl(cap));
    if (!antwort.ok) return;
    const dateien = new DataTransfer();
    dateien.items.add(new File([await antwort.blob()], 'kronkorken.jpg', { type: 'image/jpeg' }));
    if (detailCap !== cap) return;
    $('lens-form').elements.encoded_image.files = dateien.files;
    $('detail-lens').disabled = false;
  } catch {
    // Ohne Foto bleibt der Knopf gesperrt.
  }
}

/** Eingabefeld nur zeigen, wenn wirklich etwas eingegeben werden soll, sonst reiner Text. */
function detailEingabe(offen) {
  const cap = detailCap;
  const direkt = darfAendern(cap);
  const eigenerVorschlag = Boolean(cap.vorschlag) && cap.vorschlag_von === ich.name;
  $('detail-brauerei').hidden = direkt;
  $('detail-eingabe').hidden = $('detail-speichern').hidden = !offen;
  $('detail-form').elements.notiz.value = !direkt && eigenerVorschlag ? cap.vorschlag : cap.notiz;
  $('detail-form').elements.notiz.required = !direkt;
  $('detail-speichern').textContent = direkt ? 'Speichern' : 'Änderung vorschlagen';
  $('detail-korrigieren').hidden = direkt || offen || (Boolean(cap.vorschlag) && !eigenerVorschlag);
  $('detail-korrigieren').textContent = eigenerVorschlag ? 'Vorschlag ändern' : 'Brauerei korrigieren';
  $('detail-zurueckziehen').hidden = direkt || offen || !eigenerVorschlag;
}

async function detailAktion(aktion, erfolg = '') {
  try {
    await aktion();
    $('detail').close();
    if (erfolg) melden(erfolg);
    await sammlungLaden();
  } catch (fehler) {
    if ($('detail').open) $('detail-fehler').textContent = fehler.message;
    else melden(fehler.message, true);
  }
}

$('detail-einbuchen').addEventListener('click', () => detailAktion(() => api.einbuchen(detailCap.id)));
$('detail-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('detail-eingabe').hidden) return;
  const name = e.target.elements.notiz.value.trim();
  if (darfAendern(detailCap)) detailAktion(() => api.notizAendern(detailCap.id, name));
  else if (name) detailAktion(() => api.vorschlagen(detailCap.id, name), 'Vorschlag gespeichert. Er gilt, sobald er geprüft und übernommen ist.');
});
$('detail-loeschen').addEventListener('click', () => {
  if (confirm(`Nr. ${detailCap.id} mit Foto endgültig löschen?`)) detailAktion(() => api.loeschen(detailCap.id));
});
$('detail-korrigieren').addEventListener('click', () => {
  detailEingabe(true);
  $('detail-form').elements.notiz.select();
});
$('detail-zurueckziehen').addEventListener('click', () => detailAktion(() => api.vorschlagen(detailCap.id, '')));
$('detail-annehmen').addEventListener('click', () => detailAktion(() => api.vorschlagEntscheiden(detailCap, true)));
$('detail-ablehnen').addEventListener('click', () => detailAktion(() => api.vorschlagEntscheiden(detailCap, false)));
$('detail-schliessen').addEventListener('click', () => $('detail').close());

$('neu-berechnen').addEventListener('click', async () => {
  const veraltet = caps.filter((cap) => cap.modell !== MODELL_KENNUNG);
  rechnetNeu = true;
  $('neu-berechnen').disabled = true;
  try {
    for (const [i, cap] of veraltet.entries()) {
      $('veraltet-text').textContent = `Berechne ${i + 1} von ${veraltet.length} …`;
      const bild = new Image();
      bild.src = api.fotoUrl(cap);
      await bild.decode().catch(() => { throw new Error(`Das Foto von Nr. ${cap.id} lässt sich nicht laden.`); });
      await api.vektorAendern(cap.id, await fingerabdruck(bild), MODELL_KENNUNG);
    }
    melden('Alle Vektoren sind wieder aktuell.');
  } catch (fehler) {
    melden(fehler.message, true);
  } finally {
    rechnetNeu = false;
    $('neu-berechnen').disabled = false;
    sammlungLaden().catch((fehler) => melden(fehler.message, true));
  }
});

// ---------- Tischplaner ----------

$('tisch-mischen').addEventListener('click', () => planer.neuMischen());
$('tisch-speichern').addEventListener('click', async () => {
  const bild = await planer.alsBild();
  if (!bild) return melden('Bitte zuerst die Maße korrigieren.', true);
  const url = URL.createObjectURL(bild);
  element('a', { href: url, download: 'kronkorken-tisch.jpg' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});

// ---------- Ich ----------

function statistikZeigen() {
  if (!ich.admin) {
    const eigene = statistik(caps).find((zeile) => zeile.name === ich.name);
    $('ich-gescannt').textContent = eigene?.gescannt ?? 0;
    $('ich-bestaetigt').textContent = eigene?.bestaetigt ?? 0;
    $('ich-offen').textContent = eigene?.offen ?? 0;
    return;
  }
  $('statistik-zeilen').replaceChildren(
    ...statistik(caps, freundeNamen).map((zeile) =>
      element(
        'tr',
        {},
        element('th', { scope: 'row', textContent: zeile.name || ich.name }),
        ...[zeile.gescannt, zeile.bestaetigt, zeile.offen].map((zahl) => element('td', { textContent: zahl })),
      ),
    ),
  );
}

$('passwort-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const formular = e.target;
  const { passwort, wiederholung } = formular.elements;
  $('passwort-fehler').textContent = '';
  if (passwort.value !== wiederholung.value) {
    $('passwort-fehler').textContent = 'Die beiden Eingaben stimmen nicht überein.';
    return;
  }
  try {
    await api.passwortAendern(passwort.value);
    formular.reset();
    melden('Passwort geändert. Andere Geräte müssen sich neu anmelden.');
    window.scrollTo(0, 0);
  } catch (fehler) {
    $('passwort-fehler').textContent = fehler.message;
  }
});

// ---------- Freunde (nur Admin) ----------

async function freundeLaden() {
  const freunde = await api.freunde();
  freundeNamen = freunde.map(({ name }) => name);
  statistikZeigen();
  $('freunde-liste').replaceChildren(
    ...freunde.map(({ name }) =>
      element(
        'li',
        {},
        element('span', { textContent: name }),
        element('button', {
          textContent: 'Neues Passwort',
          onclick: () => {
            if (confirm(`Neues Passwort für ${name}? Das alte gilt dann nicht mehr.`)) zugangAktion(name, () => api.freundPasswort(name));
          },
        }),
        element('button', {
          textContent: 'Entfernen',
          className: 'gefahr',
          onclick: () => {
            if (confirm(`Zugang von ${name} entfernen? Die erfassten Kronkorken bleiben erhalten.`)) zugangAktion(name, () => api.freundLoeschen(name));
          },
        }),
      ),
    ),
  );
}

/** Führt eine Aktion aus und zeigt das Passwort, falls sie eines liefert. */
async function zugangAktion(name, aktion) {
  $('zugang').hidden = true;
  try {
    const passwort = await aktion();
    if (typeof passwort === 'string') {
      $('zugang-text').textContent =
        'Wenn du mich beim Sammeln von Kronkorken unterstützen willst, melde dich hier an:\n' +
        `${new URL('.', document.baseURI)}\n\nBenutzername: ${name}\nPasswort: ${passwort}\n\n` +
        'So geht’s: Nach dem Scannen werden dir ähnliche Kronkorken angezeigt. ' +
        'Ist deiner nicht dabei, gib ganz unten den Namen der Brauerei an und füge ihn hinzu. ' +
        'Ist er schon in der Liste, kannst du den Scan verwerfen.\n\n' +
        'Neue Scans werden erst einmal als unbestätigt geführt („zu prüfen“). ' +
        'Sobald du mir die Kronkorken übergeben hast, bestätige ich sie.';
      $('zugang-kopieren').textContent = 'Zugangsdaten kopieren';
      $('zugang').hidden = false;
    }
    melden('');
    await freundeLaden();
    return true;
  } catch (fehler) {
    melden(fehler.message, true);
    window.scrollTo(0, 0);
    return false;
  }
}

$('freund-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = e.target.elements.name.value.trim();
  if (await zugangAktion(name, () => api.freundAnlegen(name))) e.target.reset();
});

// Bewusst kein navigator.share: Je nach Ziel-App kam dort eine leere Nachricht an.
$('zugang-kopieren').addEventListener('click', async () => {
  let kopiert;
  try {
    await navigator.clipboard.writeText($('zugang-text').textContent);
    kopiert = true;
  } catch {
    // Zwischenablage gesperrt: Text markieren und den älteren Weg versuchen.
    getSelection().selectAllChildren($('zugang-text'));
    kopiert = document.execCommand('copy');
  }
  $('zugang-kopieren').textContent = kopiert ? 'Kopiert, jetzt in eine Nachricht einfügen' : 'Text ist markiert, bitte von Hand kopieren';
});

// ---------- Benachrichtigungen (nur Admin) ----------

async function pushZeigen() {
  const text = $('push-text');
  if (!push.unterstuetzt()) {
    text.textContent = /iPhone|iPad/.test(navigator.userAgent)
      ? 'Auf dem iPhone geht das nur in der App auf dem Home-Bildschirm: Tippe auf „Teilen“ und „Zum Home-Bildschirm“, öffne die App von dort und melde dich neu an.'
      : 'Dieser Browser unterstützt keine Benachrichtigungen.';
    return;
  }
  try {
    await push.vorbereiten();
    pushStand(await push.aktiv());
  } catch (fehler) {
    text.textContent = `Benachrichtigungen sind gerade nicht verfügbar: ${fehler.message}`;
  }
}

function pushStand(an, text = an ? 'Auf diesem Gerät eingeschaltet.' : 'Auf diesem Gerät ausgeschaltet.') {
  $('push-schalter').hidden = false;
  $('push-schalter').dataset.an = an ? '1' : '';
  $('push-schalter').textContent = an ? 'Benachrichtigungen ausschalten' : 'Benachrichtigungen einschalten';
  $('push-test').hidden = !an;
  $('push-text').textContent = !an && push.gesperrt()
    ? 'Benachrichtigungen sind für diese App gesperrt. Erlaube sie in den Einstellungen des Geräts oder Browsers.'
    : text;
}

$('push-schalter').addEventListener('click', async () => {
  const an = Boolean($('push-schalter').dataset.an);
  $('push-schalter').disabled = true;
  try {
    if (an) await push.ausschalten();
    pushStand(an ? false : await push.einschalten());
  } catch (fehler) {
    $('push-text').textContent = `Das hat nicht geklappt: ${fehler.message}`;
  } finally {
    $('push-schalter').disabled = false;
  }
});

$('push-test').addEventListener('click', async () => {
  $('push-test').disabled = true;
  try {
    const { zugestellt, fehler } = await api.pushTest();
    $('push-text').textContent = [
      zugestellt ? `An ${zugestellt} ${zugestellt === 1 ? 'Gerät' : 'Geräte'} geschickt, die Nachricht sollte gleich da sein.` : 'Keine Nachricht verschickt.',
      ...fehler,
    ].join(' ');
  } catch (fehler) {
    $('push-text').textContent = fehler.message;
  } finally {
    $('push-test').disabled = false;
  }
});

// Wer die App öffnet oder zu ihr zurückkehrt, hat die Nachrichten gesehen.
function gesehen() {
  if (document.visibilityState === 'visible') push.gelesen().catch(console.warn);
}
document.addEventListener('visibilitychange', gesehen);
gesehen();

// Antippen einer Nachricht führt zu den Kronkorken, die zu prüfen sind.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data === 'sammlung' && !$('app').hidden) document.querySelector('nav [data-ansicht=sammlung]').click();
});

$('backup').addEventListener('click', async () => {
  try {
    // Vorher prüfen, sonst würde bei abgelaufener Sitzung die Fehlermeldung die Seite ersetzen.
    if (!(await api.status()).angemeldet) return anmeldungZeigen();
    location.assign(api.backupUrl);
    melden('Der Download startet. Bei vielen Fotos kann er etwas dauern.');
  } catch (fehler) {
    melden(fehler.message, true);
  }
});

// ---------- Neuerungen ----------

$('version').addEventListener('click', async () => {
  $('neuerungen-liste').textContent = 'Wird geladen …';
  $('neuerungen').showModal();
  try {
    const antwort = await fetch('vendor/CHANGELOG.md', { cache: 'no-cache' });
    if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
    $('neuerungen-liste').replaceChildren(
      ...changelogLesen(await antwort.text()).flatMap(({ version, datum, punkte }) => [
        element('h3', { textContent: `${version} · ${datum}` }),
        element('ul', {}, ...punkte.map((punkt) => element('li', { textContent: punkt }))),
      ]),
    );
  } catch {
    $('neuerungen-liste').textContent = 'Die Neuerungen lassen sich gerade nicht laden.';
  }
});
$('neuerungen-schliessen').addEventListener('click', () => $('neuerungen').close());

// ---------- Anmeldung und Start ----------

function anmeldungZeigen() {
  $('detail').close();
  $('app').hidden = true;
  $('login').hidden = false;
  aufnahme.kameraStoppen();
}

async function appStarten(zustand) {
  ich = { name: zustand.name, admin: zustand.admin };
  ziel = zustand.ziel;
  $('ich-name').textContent = `Hallo ${ich.name}!`;
  $('alle-statistik').hidden = $('freunde').hidden = $('push-bereich').hidden = $('backup-bereich').hidden = !ich.admin;
  $('ich-statistik').hidden = $('passwort-form').hidden = ich.admin;
  $('passwort-form').elements.username.value = $('passwort-form').elements.username.defaultValue = ich.name;
  $('speichern').textContent = ich.admin ? 'Neu, in die Sammlung' : 'Neu, zum Prüfen eintragen';
  await sammlungLaden();
  if (ich.admin && ansicht === 'ich') freundeLaden().catch((f) => melden(f.message, true));
  $('login').hidden = true;
  $('app').hidden = false;
  if (location.hash === '#sammlung') {
    history.replaceState(null, '', location.pathname);
    ansichtWechseln('sammlung');
  }
  if (ich.admin) pushZeigen();
  kameraAbgleichen();
  // Modell schon laden, während der erste Kronkorken ausgerichtet wird.
  vorbereiten().catch((fehler) => console.warn('Modell noch nicht geladen:', fehler));
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { user, passwort } = e.target.elements;
  $('login-fehler').textContent = '';
  try {
    await api.anmelden(user.value, passwort.value);
    e.target.reset();
    await appStarten(await api.status());
  } catch (fehler) {
    $('login-fehler').textContent = fehler.message;
  }
});

$('abmelden').addEventListener('click', async () => {
  try {
    // Ein abgemeldetes Gerät soll auch keine Nachrichten mehr zeigen.
    if (ich.admin && push.unterstuetzt()) await push.ausschalten().catch(console.warn);
    await api.abmelden();
    location.reload();
  } catch (fehler) {
    melden(fehler.message, true);
  }
});

document.addEventListener('abgemeldet', anmeldungZeigen);
document.addEventListener('visibilitychange', () => {
  if ($('app').hidden) return;
  kameraAbgleichen();
  // Inzwischen kann ein anderes Gerät etwas erfasst haben.
  if (!document.hidden && !rechnetNeu) sammlungLaden().catch(() => {});
});
for (const knopf of document.querySelectorAll('nav button')) {
  knopf.addEventListener('click', () => {
    // Wer woanders hin tippt, bricht den Fotoaustausch ab.
    if (tausch) {
      tauschSetzen(null);
      pruefungBeenden();
    }
    ansichtWechseln(knopf.dataset.ansicht);
  });
}

try {
  const zustand = await api.status();
  if (zustand.angemeldet) await appStarten(zustand);
  else anmeldungZeigen();
} catch (fehler) {
  anmeldungZeigen();
  $('login-fehler').textContent = fehler.message;
}
