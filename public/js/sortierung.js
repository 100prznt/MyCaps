import { nachFarbton } from './tisch.js';

const text = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
const neueste = (a, b) => b.erstellt_am.localeCompare(a.erstellt_am) || b.id - a.id;

/** 0 = Brauerei bekannt, 1 = leer oder „Unbekannt“, 2 = „Uni“ (einfarbig, ohne Aufdruck). */
function gruppe(cap) {
  const name = cap.notiz.trim().toLowerCase();
  if (name === 'uni') return 2;
  return name === '' || name === 'unbekannt' ? 1 : 0;
}

/**
 * Sortierte Kopie der Kronkorken. art: neu, alt, brauerei oder farbe.
 * farbeVon liefert die mittlere Farbe eines Korkens oder undefined; ohne Farbe steht er am Ende.
 */
export function sortieren(caps, art, farbeVon = () => undefined) {
  const liste = [...caps].sort(neueste);
  if (art === 'alt') return liste.reverse();
  // Innerhalb einer Brauerei und in den Gruppen am Ende die neuesten zuerst.
  if (art === 'brauerei') return liste.sort((a, b) => gruppe(a) - gruppe(b) || (gruppe(a) ? 0 : text.compare(a.notiz.trim(), b.notiz.trim())));
  if (art === 'farbe') {
    const korken = liste.map((cap) => ({ cap, farbe: farbeVon(cap) }));
    return [...nachFarbton(korken.filter((k) => k.farbe)), ...korken.filter((k) => !k.farbe)].map((k) => k.cap);
  }
  return liste;
}
