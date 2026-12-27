// Öffentliche Seite „stand/“, kommt ohne Anmeldung aus.
import { anordnen, mittlereFarbe, plaetze, VORGABEN } from './tisch.js';
import { tischZeichnen } from './tischbild.js';

const API = new URL('../api.php', import.meta.url);
const $ = (id) => document.getElementById(`stand-${id}`);

try {
  const antwort = await fetch(`${API}?aktion=stand`);
  if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
  const stand = await antwort.json();
  zahlenZeigen(stand);
  freundeZeigen(stand.freunde);
  $('meldung').hidden = true;
  // Ohne Tischbild bleibt die Seite trotzdem brauchbar.
  if (stand.anzahl) await tischZeigen(stand).catch((fehler) => console.warn('Tischvorschau:', fehler));
} catch (fehler) {
  console.error(fehler);
  $('meldung').textContent = 'Der aktuelle Stand lässt sich gerade nicht laden. Bitte später noch einmal versuchen.';
}

function zahlenZeigen({ anzahl, ziel, zuletzt }) {
  $('anzahl').textContent = anzahl;
  $('ziel').textContent = ziel;
  $('balken').max = ziel;
  $('balken').value = Math.min(anzahl, ziel);
  const rest = anzahl < ziel ? `${Math.floor((anzahl / ziel) * 100)} % geschafft, es fehlen noch ${ziel - anzahl}.` : 'Ziel erreicht!';
  const datum = zuletzt ? ` Zuletzt ergänzt am ${new Date(zuletzt.replace(' ', 'T')).toLocaleDateString('de-DE')}.` : '';
  $('rest').textContent = rest + datum;
  $('zahlen').hidden = false;
}

function freundeZeigen(freunde) {
  $('freunde').hidden = freunde.length === 0;
  $('liste').replaceChildren(
    ...freunde.map(({ name, anzahl }) => {
      // Gleichstand ergibt denselben Platz.
      const platz = freunde.findIndex((f) => f.anzahl === anzahl) + 1;
      const zeile = document.createElement('li');
      for (const [tag, text] of [['span', ['🥇', '🥈', '🥉'][platz - 1] ?? `${platz}.`], ['span', name], ['strong', anzahl]]) {
        zeile.append(Object.assign(document.createElement(tag), { textContent: text }));
      }
      return zeile;
    }),
  );
}

/** Schneidet die Kronkorken aus dem Sammelbild und ordnet sie wie im Tischplaner an. */
async function tischZeigen({ anzahl, bild: { version, spalten, kachel } }) {
  const blatt = new Image();
  blatt.src = `${API}?aktion=stand-bild&v=${version}`;
  await blatt.decode();
  const korken = Array.from({ length: anzahl }, (_, i) => {
    const bild = document.createElement('canvas');
    bild.width = bild.height = kachel;
    const ctx = bild.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(blatt, (i % spalten) * kachel, Math.floor(i / spalten) * kachel, kachel, kachel, 0, 0, kachel, kachel);
    return { bild, farbe: mittlereFarbe(ctx.getImageData(0, 0, kachel, kachel).data, kachel) };
  });
  const alle = plaetze(VORGABEN, VORGABEN.muster);
  const belegt = anordnen(korken, alle, VORGABEN.anordnung);
  tischZeichnen($('flaeche'), VORGABEN, [...belegt, ...alle.slice(belegt.length).map((platz) => ({ platz, korken: null }))]);
  $('tisch').hidden = false;
}
