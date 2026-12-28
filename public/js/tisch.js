// Geometrie und Anordnung für den runden Tisch, ohne DOM. Alle Maße in Millimetern, Ursprung in der Tischmitte.

/** Vorgaben des Tischplaners, müssen zum Formular in index.html passen (Test). Die Seite „stand/“ nutzt sie direkt. */
export const VORGABEN = { tisch: 770, rand: 3, korken: 30, abstand: 0.3, muster: 'ringe', anordnung: 'regenbogen' };

const WABE = Math.sqrt(3) / 2;
const UNBUNT = 0.035; // OKLab-Buntheit, darunter gilt ein Korken als weiß, grau oder schwarz

/** Mittelpunkte aller Plätze, von innen nach außen sortiert. masse: { tisch, rand, korken, abstand } */
export function plaetze({ tisch, rand, korken, abstand }, muster) {
  const radius = tisch / 2 - rand - korken / 2;
  if (radius < 0) return [];
  const punkte = muster === 'ringe' ? ringe(radius, korken + abstand) : waben(radius, korken + abstand);
  return punkte
    .map(([x, y]) => ({ x, y, r: Math.hypot(x, y), winkel: Math.atan2(y, x) }))
    .sort((a, b) => a.r - b.r || a.winkel - b.winkel);
}

/** Dichteste Packung. Je nach Tischgröße passt mit anderer Lage der Mitte einer mehr hinein. */
function waben(radius, teilung) {
  const mitten = [[0, 0], [teilung / 2, 0], [teilung / 2, (teilung * WABE) / 3]];
  const n = Math.ceil(radius / (teilung * WABE)) + 1;
  let beste = [];
  for (const [mx, my] of mitten) {
    const punkte = [];
    for (let zeile = -n; zeile <= n; zeile++) {
      for (let spalte = -n - 1; spalte <= n + 1; spalte++) {
        const x = (spalte + (zeile & 1) / 2) * teilung - mx;
        const y = zeile * teilung * WABE - my;
        if (Math.hypot(x, y) <= radius + 1e-6) punkte.push([x, y]);
      }
    }
    if (punkte.length > beste.length) beste = punkte;
  }
  return beste;
}

/** Konzentrische Ringe, der äußerste liegt genau am Rand. */
function ringe(radius, teilung) {
  const punkte = [];
  let r = radius;
  for (; r >= teilung / 2; r -= teilung) {
    const anzahl = Math.floor(Math.PI / Math.asin(teilung / (2 * r)) + 1e-6);
    for (let i = 0; i < anzahl; i++) {
      const winkel = (2 * Math.PI * i) / anzahl;
      punkte.push([r * Math.cos(winkel), r * Math.sin(winkel)]);
    }
  }
  if (r > -teilung / 2 && (r >= 0 || punkte.length === 0)) punkte.push([0, 0]);
  return punkte;
}

/** Kleinster Tischdurchmesser in mm, auf den die Anzahl passt. */
export function mindestdurchmesser(anzahl, masse, muster) {
  // Untergrenze: Die Korkenflächen allein können nicht größer als die nutzbare Fläche sein.
  let tisch = Math.max(Math.floor(Math.sqrt(anzahl) * masse.korken), masse.korken) + 2 * masse.rand;
  while (plaetze({ ...masse, tisch }, muster).length < anzahl) tisch++;
  return tisch;
}

/** Mittlere Farbe der bedruckten Fläche (ohne Zackenrand) in OKLab, aus quadratischen RGBA-Pixeln. */
export function mittlereFarbe(daten, kante) {
  const summe = [0, 0, 0];
  let anzahl = 0;
  const mitte = (kante - 1) / 2;
  for (let y = 0; y < kante; y++) {
    for (let x = 0; x < kante; x++) {
      if (Math.hypot(x - mitte, y - mitte) > kante * 0.37) continue;
      const i = 4 * (y * kante + x);
      const lab = oklab(daten[i], daten[i + 1], daten[i + 2]);
      for (let k = 0; k < 3; k++) summe[k] += lab[k];
      anzahl++;
    }
  }
  const [l, a, b] = summe.map((s) => s / anzahl);
  return { helligkeit: l, buntheit: Math.hypot(a, b), farbton: Math.atan2(b, a) };
}

export function oklab(...rgb) {
  const [r, g, b] = rgb.map((w) => (w <= 10.31475 ? w / 3294.6 : ((w / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7825172650 * m - 0.8086757660 * s,
  ];
}

/**
 * Verteilt Korken auf Plätze und liefert [{ platz, korken }].
 * Sind es weniger Korken als Plätze, wird von innen gefüllt; überzählige bleiben weg.
 * korken: [{ farbe, ... }], start: Startwert für die zufällige Mischung.
 */
export function anordnen(alleKorken, allePlaetze, art, start = 1) {
  const korken = alleKorken.slice(0, allePlaetze.length);
  const plaetze = allePlaetze.slice(0, korken.length);
  if (art === 'regenbogen') return regenbogen(korken, plaetze);
  const reihenfolge =
    art === 'hell-dunkel' ? sortiert(korken, (k) => -k.farbe.helligkeit)
    : art === 'farbverlauf' ? nachFarbton(korken)
    : gemischt(korken, start);
  return plaetze.map((platz, i) => ({ platz, korken: reihenfolge[i] }));
}

const sortiert = (liste, wert) => [...liste].sort((a, b) => wert(a) - wert(b));

/** Unbunte zuerst (hell nach dunkel), danach einmal durch den Farbkreis, beginnend bei Rot. */
export function nachFarbton(korken) {
  const [unbunt, bunt] = trennen(korken);
  return [...sortiert(unbunt, (k) => -k.farbe.helligkeit), ...sortiert(bunt, (k) => abRot(k.farbe.farbton))];
}

/** Unbunte in der Mitte, die bunten nach Farbton rundherum, je Tortenstück innen hell und außen dunkel. */
function regenbogen(korken, plaetze) {
  const [unbunt, bunt] = trennen(korken);
  const mitte = sortiert(unbunt, (k) => -k.farbe.helligkeit).map((k, i) => ({ platz: plaetze[i], korken: k }));
  const aussen = sortiert(plaetze.slice(unbunt.length), (p) => p.winkel);
  const farben = sortiert(bunt, (k) => abRot(k.farbe.farbton));
  const stueck = Math.max(1, Math.round(Math.sqrt(bunt.length) / 2));
  const kranz = [];
  for (let i = 0; i < farben.length; i += stueck) {
    const plaetzeImStueck = sortiert(aussen.slice(i, i + stueck), (p) => p.r);
    const korkenImStueck = sortiert(farben.slice(i, i + stueck), (k) => -k.farbe.helligkeit);
    korkenImStueck.forEach((k, j) => kranz.push({ platz: plaetzeImStueck[j], korken: k }));
  }
  return [...mitte, ...kranz];
}

const trennen = (korken) => [
  korken.filter((k) => k.farbe.buntheit < UNBUNT),
  korken.filter((k) => k.farbe.buntheit >= UNBUNT),
];

/** Der Farbkreis beginnt kurz vor Rot, damit Rottöne nicht auf Anfang und Ende verteilt werden. */
const abRot = (farbton) => (farbton + 4 * Math.PI) % (2 * Math.PI);

/** Fisher-Yates mit festem Startwert, damit dieselbe Mischung beim Neuzeichnen erhalten bleibt. */
function gemischt(korken, start) {
  const liste = [...korken];
  let zustand = (start % 2147483646) + 1;
  for (let i = liste.length - 1; i > 0; i--) {
    zustand = (zustand * 48271) % 2147483647;
    const j = zustand % (i + 1);
    [liste[i], liste[j]] = [liste[j], liste[i]];
  }
  return liste;
}
