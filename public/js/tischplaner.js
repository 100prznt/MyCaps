import { fotoKleinUrl } from './api.js';
import { anordnen, mindestdurchmesser, mittlereFarbe, plaetze } from './tisch.js';

const SPEICHER = 'mycaps-tisch';
const GLEICHZEITIG = 8;
const FARBKANTE = 48;
const EXPORT_KANTE = 3000;

/** Formular und Zeichenfläche des Tischplaners. Einstellungen merkt sich das jeweilige Gerät. */
export class Tischplaner {
  #form;
  #flaeche;
  #info;
  #beiAuswahl;
  #geladen = new Map(); // Foto-Name → { bild, farbe }, bild null bei Ladefehler
  #caps = [];
  #ziel = 500;
  #start = 1;
  #belegung = [];
  #masse = null;
  #laufNr = 0;

  constructor({ form, flaeche, info, beiAuswahl }) {
    this.#form = form;
    this.#flaeche = flaeche;
    this.#info = info;
    this.#beiAuswahl = beiAuswahl;
    this.#einstellungenLaden();
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', () => {
      this.#einstellungenSpeichern();
      this.#aktualisieren();
    });
    flaeche.addEventListener('click', (e) => this.#antippen(e));
  }

  /** Lädt fehlende Vorschaubilder und zeichnet. Ein neuerer Aufruf löst einen laufenden ab. */
  async zeigen(caps, ziel) {
    const nr = ++this.#laufNr;
    // Älteste zuerst: Wird der Tisch voll, bleiben die zuletzt erfassten übrig.
    this.#caps = caps.filter((cap) => !cap.zu_pruefen).sort((a, b) => a.id - b.id);
    this.#ziel = ziel;
    const offen = this.#caps.filter((cap) => !this.#geladen.has(cap.foto));
    let fertig = 0;
    const arbeiter = async () => {
      while (offen.length && nr === this.#laufNr) {
        const cap = offen.shift();
        this.#geladen.set(cap.foto, await ladeKorken(cap));
        fertig++;
        if (nr === this.#laufNr) this.#info.textContent = `Lade Bilder: ${fertig} von ${fertig + offen.length} …`;
      }
    };
    await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeiter));
    if (nr === this.#laufNr) this.#aktualisieren();
  }

  neuMischen() {
    this.#start = Math.floor(Math.random() * 1e9);
    this.#form.elements.anordnung.value = 'gemischt';
    this.#einstellungenSpeichern();
    this.#aktualisieren();
  }

  /** Großes Bild als Blob, oder null, wenn die Maße ungültig sind. */
  async alsBild() {
    if (!this.#masse) return null;
    const flaeche = document.createElement('canvas');
    flaeche.width = flaeche.height = EXPORT_KANTE;
    this.#zeichnen(flaeche);
    return new Promise((fertig) => flaeche.toBlob(fertig, 'image/jpeg', 0.92));
  }

  #aktualisieren() {
    if (!this.#form.checkValidity()) {
      this.#masse = null;
      this.#info.textContent = 'Bitte die Maße prüfen, mindestens ein Wert liegt außerhalb des möglichen Bereichs.';
      return;
    }
    const f = this.#form.elements;
    this.#masse = {
      tisch: f.tisch.valueAsNumber * 10,
      rand: f.rand.valueAsNumber,
      korken: f.korken.valueAsNumber,
      abstand: f.abstand.valueAsNumber,
    };
    const alle = plaetze(this.#masse, f.muster.value);
    const korken = this.#caps.filter((cap) => this.#geladen.has(cap.foto)).map((cap) => ({ cap, ...this.#geladen.get(cap.foto) }));
    const belegt = anordnen(korken, alle, f.anordnung.value, this.#start);
    this.#belegung = [...belegt, ...alle.slice(belegt.length).map((platz) => ({ platz, korken: null }))];
    this.#zeichnen(this.#flaeche);
    this.#infoZeigen(alle.length, korken, f.muster.value);
  }

  #infoZeigen(anzahlPlaetze, korken, muster) {
    const zeilen = [`Platz für ${anzahlPlaetze} Kronkorken.`];
    if (korken.length > anzahlPlaetze) zeilen.push(`${korken.length - anzahlPlaetze} deiner Kronkorken passen nicht mehr drauf.`);
    else zeilen.push(`${korken.length} sind belegt, ${anzahlPlaetze - korken.length} noch frei.`);
    const cm = (mindestdurchmesser(this.#ziel, this.#masse, muster) / 10).toLocaleString('de-DE', { minimumFractionDigits: 1 });
    zeilen.push(`Für ${this.#ziel} Stück braucht der Tisch mindestens ${cm} cm.`);
    const ohneBild = korken.filter((k) => !k.bild).length;
    if (ohneBild) zeilen.push(`${ohneBild} Bilder ließen sich nicht laden und sind grau.`);
    this.#info.textContent = zeilen.join(' ');
  }

  #zeichnen(flaeche) {
    const ctx = flaeche.getContext('2d');
    const kante = flaeche.width;
    const m = (kante * 0.98) / this.#masse.tisch;
    const radius = (this.#masse.korken / 2) * m;
    ctx.fillStyle = '#fff'; // JPEG kennt keine Transparenz
    ctx.fillRect(0, 0, kante, kante);
    ctx.imageSmoothingQuality = 'high';
    kreis(ctx, kante / 2, kante / 2, (this.#masse.tisch / 2) * m);
    ctx.fillStyle = '#3a2a1f';
    ctx.fill();
    for (const { platz, korken } of this.#belegung) {
      const x = kante / 2 + platz.x * m;
      const y = kante / 2 + platz.y * m;
      kreis(ctx, x, y, radius);
      if (!korken) {
        ctx.strokeStyle = 'rgba(255,255,255,.28)';
        ctx.lineWidth = Math.max(1, kante / 1000);
        ctx.stroke();
      } else if (!korken.bild) {
        ctx.fillStyle = '#999';
        ctx.fill();
      } else {
        ctx.save();
        ctx.clip();
        ctx.drawImage(korken.bild, x - radius, y - radius, 2 * radius, 2 * radius);
        ctx.restore();
      }
    }
  }

  #antippen(e) {
    if (!this.#masse) return;
    const feld = this.#flaeche.getBoundingClientRect();
    const m = (feld.width * 0.98) / this.#masse.tisch;
    const x = (e.clientX - feld.left - feld.width / 2) / m;
    const y = (e.clientY - feld.top - feld.height / 2) / m;
    // Der nächstgelegene Platz zählt, damit auch ein Tipp in die Lücke daneben trifft.
    const abstand = ({ platz }) => Math.hypot(platz.x - x, platz.y - y);
    const treffer = this.#belegung.reduce((a, b) => (a && abstand(a) <= abstand(b) ? a : b), null);
    if (treffer?.korken && abstand(treffer) <= this.#masse.korken * 0.75) this.#beiAuswahl(treffer.korken.cap);
  }

  #einstellungenLaden() {
    try {
      const { start, ...werte } = JSON.parse(localStorage.getItem(SPEICHER)) ?? {};
      if (Number.isInteger(start)) this.#start = start;
      for (const [name, wert] of Object.entries(werte)) {
        const feld = this.#form.elements[name];
        const vorher = feld?.value;
        if (!feld) continue;
        feld.value = wert;
        if (!feld.checkValidity() || feld.value === '') feld.value = vorher;
      }
    } catch {
      // Unlesbare oder gesperrte Einstellungen: Vorgaben behalten.
    }
  }

  #einstellungenSpeichern() {
    try {
      localStorage.setItem(SPEICHER, JSON.stringify({ ...Object.fromEntries(new FormData(this.#form)), start: this.#start }));
    } catch {
      // Ohne Speicher funktioniert der Planer trotzdem.
    }
  }
}

function kreis(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}

async function ladeKorken(cap) {
  const bild = new Image();
  bild.src = fotoKleinUrl(cap);
  try {
    await bild.decode();
  } catch {
    return { bild: null, farbe: { helligkeit: 0.6, buntheit: 0, farbton: 0 } };
  }
  const flaeche = document.createElement('canvas');
  flaeche.width = flaeche.height = FARBKANTE;
  const ctx = flaeche.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bild, 0, 0, FARBKANTE, FARBKANTE);
  return { bild, farbe: mittlereFarbe(ctx.getImageData(0, 0, FARBKANTE, FARBKANTE).data, FARBKANTE) };
}
