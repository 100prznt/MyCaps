// Zugriff auf api.php. Fehlertexte kommen vom Server und sind für die Anzeige gedacht.
export class ApiFehler extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}

async function anfrage(aktion, { id, daten } = {}) {
  const url = new URL('api.php', document.baseURI);
  url.searchParams.set('aktion', aktion);
  if (id !== undefined) url.searchParams.set('id', id);

  const optionen = { headers: { 'X-MyCaps': '1' }, credentials: 'same-origin' };
  if (daten) {
    optionen.method = 'POST';
    optionen.body = new FormData();
    for (const [name, wert] of Object.entries(daten)) optionen.body.append(name, wert);
  }

  let antwort;
  try {
    antwort = await fetch(url, optionen);
  } catch {
    throw new ApiFehler(0, 'Server nicht erreichbar. Bitte Verbindung prüfen.');
  }
  const inhalt = await antwort.json().catch(() => null);
  if (!antwort.ok || !inhalt) {
    if (antwort.status === 401 && aktion !== 'anmelden') document.dispatchEvent(new Event('abgemeldet'));
    throw new ApiFehler(antwort.status, inhalt?.fehler ?? `Unerwartete Antwort vom Server (${antwort.status}).`);
  }
  return inhalt;
}

export const status = () => anfrage('status');
export const anmelden = (user, passwort) => anfrage('anmelden', { daten: { user, passwort } });
export const passwortAendern = (passwort) => anfrage('passwort', { daten: { passwort } });
export const abmelden = () => anfrage('abmelden', { daten: {} });
export const notizAendern = (id, notiz) => anfrage('notiz', { id, daten: { notiz } });
export const vorschlagen = (id, name) => anfrage('vorschlag', { id, daten: { name } });
export const vorschlagEntscheiden = (cap, annehmen) =>
  anfrage(annehmen ? 'vorschlag-annehmen' : 'vorschlag-ablehnen', { id: cap.id, daten: { name: cap.vorschlag } });
export const loeschen = (id) => anfrage('loeschen', { id, daten: {} });
export const einbuchen = (id) => anfrage('einbuchen', { id, daten: {} });
export const freunde = async () => (await anfrage('freunde')).freunde;
export const freundAnlegen = async (name) => (await anfrage('freund-anlegen', { daten: { name } })).passwort;
export const freundPasswort = async (name) => (await anfrage('freund-passwort', { daten: { name } })).passwort;
export const freundLoeschen = (name) => anfrage('freund-loeschen', { daten: { name } });
export const fotoUrl = (cap) => `api.php?aktion=foto&id=${cap.id}&v=${cap.foto}`;

export const fotoKleinUrl = (cap) => `${fotoUrl(cap)}&klein=1`;
export const pushSchluessel = async () => (await anfrage('push')).schluessel;
export const pushEin = (endpunkt, p256dh, auth) => anfrage('push-ein', { daten: { endpunkt, p256dh, auth } });
export const pushAus = (endpunkt) => anfrage('push-aus', { daten: { endpunkt } });
export const pushTest = () => anfrage('push-test', { daten: {} });
export const backupUrl = 'api.php?aktion=backup';

export async function sammlung() {
  const { caps } = await anfrage('caps');
  return caps.map(mitVektor);
}

const mitVektor = (cap) => ({ ...cap, vektor: vonBase64(cap.vektor) });

export async function anlegen(foto, vektor, modell, notiz) {
  const { cap } = await anfrage('anlegen', { daten: { foto, vektor: zuBase64(vektor), modell, notiz } });
  return mitVektor(cap);
}

export async function fotoAustauschen(id, foto, vektor, modell) {
  const { cap } = await anfrage('foto', { id, daten: { foto, vektor: zuBase64(vektor), modell } });
  return mitVektor(cap);
}

export const vektorAendern = (id, vektor, modell) =>
  anfrage('vektor', { id, daten: { vektor: zuBase64(vektor), modell } });

// Alle relevanten Plattformen sind Little Endian, passend zu unpack('g*') auf dem Server.
function zuBase64(vektor) {
  const bytes = new Uint8Array(vektor.buffer, vektor.byteOffset, vektor.byteLength);
  return btoa(String.fromCharCode(...bytes));
}

function vonBase64(text) {
  return new Float32Array(Uint8Array.from(atob(text), (z) => z.charCodeAt(0)).buffer);
}
