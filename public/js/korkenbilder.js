import { fotoKleinUrl } from './api.js';
import { mittlereFarbe } from './tisch.js';

const GLEICHZEITIG = 8;
const FARBKANTE = 48;

/** Foto-Name → { bild, farbe }, bild ist null bei Ladefehler. Gemeinsam für Tischplaner und Farbsortierung. */
export const korkenbilder = new Map();

/** Lädt fehlende Vorschaubilder samt Farbe. Bricht ab, sobald aktuell() false liefert. */
export async function bilderLaden(caps, { aktuell, fortschritt }) {
  const offen = caps.filter((cap) => !korkenbilder.has(cap.foto));
  let fertig = 0;
  const arbeiter = async () => {
    while (offen.length && aktuell()) {
      const cap = offen.shift();
      korkenbilder.set(cap.foto, await ladeKorken(cap));
      fertig++;
      if (aktuell()) fortschritt(`Lade Bilder: ${fertig} von ${fertig + offen.length} …`);
    }
  };
  await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeiter));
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
