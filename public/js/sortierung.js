import { nachFarbton } from './tisch.js';

const text = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
const neueste = (a, b) => b.erstellt_am.localeCompare(a.erstellt_am) || b.id - a.id;
const ohneNamen = (cap) => /^(unbekannt)?$/i.test(cap.notiz.trim());

/**
 * Sortierte Kopie der Kronkorken. art: neu, alt, brauerei oder farbe.
 * farbeVon liefert die mittlere Farbe eines Korkens oder undefined; ohne Farbe steht er am Ende.
 */
export function sortieren(caps, art, farbeVon = () => undefined) {
  const liste = [...caps].sort(neueste);
  if (art === 'alt') return liste.reverse();
  // Leere und „Unbekannt“ ans Ende, innerhalb einer Brauerei die neuesten zuerst.
  if (art === 'brauerei') return liste.sort((a, b) => ohneNamen(a) - ohneNamen(b) || (ohneNamen(a) ? 0 : text.compare(a.notiz.trim(), b.notiz.trim())));
  if (art === 'farbe') {
    const korken = liste.map((cap) => ({ cap, farbe: farbeVon(cap) }));
    return [...nachFarbton(korken.filter((k) => k.farbe)), ...korken.filter((k) => !k.farbe)].map((k) => k.cap);
  }
  return liste;
}
