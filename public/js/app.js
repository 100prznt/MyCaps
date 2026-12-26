import * as api from './api.js';
import { Aufnahme } from './aufnahme.js';
import { alleDrehungen, fingerabdruck, ladefortschritt, vorbereiten } from './erkennung.js';
import { MODELL_KENNUNG } from './modell.js';
import { aehnlichste } from './vergleich.js';

const $ = (id) => document.getElementById(id);
const aufnahme = new Aufnahme({ video: $('video'), flaeche: $('flaeche'), zoom: $('zoom') });

let caps = [];
let ziel = 500;
let ansicht = 'pruefen';
let pruefung = null; // { bild, vektor } des gerade geprüften Fotos
let detailCap = null;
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

const korkenbild = (cap) => element('img', { src: api.fotoUrl(cap), alt: '', loading: 'lazy' });
const bezeichnung = (cap) => cap.notiz || `Nr. ${cap.id}`;

async function sammlungLaden() {
  caps = await api.sammlung();
  sammlungZeigen();
}

function sammlungZeigen() {
  $('anzahl').textContent = caps.length;
  $('ziel').textContent = ziel;
  $('zaehler').max = ziel;
  $('zaehler').value = Math.min(caps.length, ziel);
  $('leer').hidden = caps.length > 0;
  $('raster').replaceChildren(
    ...caps.map((cap) =>
      element('li', {}, element('button', { onclick: () => detailOeffnen(cap) }, korkenbild(cap), element('span', { textContent: bezeichnung(cap) }))),
    ),
  );

  const veraltet = caps.filter((cap) => cap.modell !== MODELL_KENNUNG).length;
  $('veraltet').hidden = veraltet === 0;
  if (!rechnetNeu) {
    $('veraltet-text').textContent = `${veraltet} Kronkorken wurden mit einem anderen Modell erfasst und fehlen deshalb in der Dublettensuche.`;
  }
}

function ansichtWechseln(name) {
  ansicht = name;
  for (const knopf of document.querySelectorAll('nav button')) {
    if (knopf.dataset.ansicht === name) knopf.setAttribute('aria-current', 'page');
    else knopf.removeAttribute('aria-current');
  }
  $('pruefen').hidden = name !== 'pruefen';
  $('sammlung').hidden = name !== 'sammlung';
  melden('');
  kameraAbgleichen();
  if (name === 'sammlung') sammlungLaden().catch((f) => melden(f.message, true));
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

$('ausloesen').addEventListener('click', async () => {
  const bild = aufnahme.ausschneiden();
  if (!bild) return melden('Noch kein Bild. Bitte die Kamera freigeben oder ein Foto wählen.', true);

  const aktuell = { bild, vektor: null };
  pruefung = aktuell;
  const abbruch = () => pruefung !== aktuell;
  aufnahme.kameraStoppen();
  melden('');
  $('vorschau').src = bild.toDataURL('image/jpeg', 0.8);
  $('treffer').replaceChildren();
  $('speichern-form').reset();
  $('speichern').disabled = true;
  $('schritt-aufnahme').hidden = true;
  $('schritt-ergebnis').hidden = false;
  fortschritt('Bilderkennung wird vorbereitet …');

  try {
    await vorbereiten();
    if (abbruch()) return;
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
  } catch (fehler) {
    if (abbruch()) return;
    console.error(fehler);
    fortschritt('', 1);
    melden(`Die Bilderkennung ist fehlgeschlagen: ${fehler.message}`, true);
  }
});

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
  let text = treffer.length ? 'Ist einer davon derselbe?' : 'Noch nichts zum Vergleichen vorhanden.';
  if (ausgelassen) text += ` ${ausgelassen} Einträge mit altem Modell wurden nicht verglichen.`;
  fortschritt(text, 1);
  $('treffer').replaceChildren(
    ...treffer.map(({ cap, wert }) =>
      element(
        'li',
        {},
        korkenbild(cap),
        element('span', {}, bezeichnung(cap), element('br'), element('small', { className: 'hinweis', textContent: `Ähnlichkeit ${(wert * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %` })),
        element('button', { textContent: 'Habe ich', onclick: () => pruefungBeenden(`Schon vorhanden: ${bezeichnung(cap)}`) }),
      ),
    ),
  );
}

function pruefungBeenden(text = '') {
  pruefung = null;
  $('schritt-ergebnis').hidden = true;
  $('schritt-aufnahme').hidden = false;
  melden(text);
  window.scrollTo(0, 0);
  zurKamera();
}

$('verwerfen').addEventListener('click', () => pruefungBeenden());

$('speichern-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pruefung?.vektor || $('speichern').disabled) return;
  const { bild, vektor } = pruefung;
  let neu;
  const gesperrt = $('schritt-ergebnis').querySelectorAll('button');
  gesperrt.forEach((knopf) => { knopf.disabled = true; });
  try {
    const foto = await new Promise((fertig) => bild.toBlob(fertig, 'image/jpeg', 0.92));
    neu = await api.anlegen(foto, vektor, MODELL_KENNUNG, e.target.elements.notiz.value);
  } catch (fehler) {
    return melden(fehler.message, true);
  } finally {
    gesperrt.forEach((knopf) => { knopf.disabled = false; });
  }
  // Lokal ergänzen statt neu laden. Ein paralleles Neuladen kann den Eintrag schon enthalten.
  caps = [neu, ...caps.filter((cap) => cap.id !== neu.id)];
  sammlungZeigen();
  pruefungBeenden('Gespeichert.');
});

// ---------- Sammlung ----------

function detailOeffnen(cap) {
  detailCap = cap;
  $('detail-titel').textContent = `Nr. ${cap.id}`;
  $('detail-foto').src = api.fotoUrl(cap);
  $('detail-datum').textContent = `Erfasst am ${new Date(cap.erstellt_am.replace(' ', 'T')).toLocaleDateString('de-DE')}`;
  $('detail-form').elements.notiz.value = cap.notiz;
  $('detail-fehler').textContent = '';
  $('detail').showModal();
}

async function detailAktion(aktion) {
  try {
    await aktion();
    $('detail').close();
    await sammlungLaden();
  } catch (fehler) {
    if ($('detail').open) $('detail-fehler').textContent = fehler.message;
    else melden(fehler.message, true);
  }
}

$('detail-form').addEventListener('submit', (e) => {
  e.preventDefault();
  detailAktion(() => api.notizAendern(detailCap.id, e.target.elements.notiz.value));
});
$('detail-loeschen').addEventListener('click', () => {
  if (confirm(`Nr. ${detailCap.id} mit Foto endgültig löschen?`)) detailAktion(() => api.loeschen(detailCap.id));
});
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

// ---------- Anmeldung und Start ----------

function anmeldungZeigen() {
  $('detail').close();
  $('app').hidden = true;
  $('login').hidden = false;
  aufnahme.kameraStoppen();
}

async function appStarten() {
  await sammlungLaden();
  $('login').hidden = true;
  $('app').hidden = false;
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
    await appStarten();
  } catch (fehler) {
    $('login-fehler').textContent = fehler.message;
  }
});

$('abmelden').addEventListener('click', async () => {
  try {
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
  knopf.addEventListener('click', () => ansichtWechseln(knopf.dataset.ansicht));
}

try {
  const zustand = await api.status();
  ziel = zustand.ziel;
  if (zustand.angemeldet) await appStarten();
  else anmeldungZeigen();
} catch (fehler) {
  anmeldungZeigen();
  $('login-fehler').textContent = fehler.message;
}
