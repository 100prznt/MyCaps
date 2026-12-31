import * as api from './api.js';

/** Push-Abo dieses Geräts. Auf dem iPhone gibt es das nur in der App auf dem Home-Bildschirm. */
export const unterstuetzt = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const gesperrt = () => Notification.permission === 'denied';

let bereit = null; // { anmeldung, schluessel }

/** Lädt alles vorab, damit beim Antippen sofort nach der Erlaubnis gefragt werden kann. */
export async function vorbereiten() {
  const [anmeldung, schluessel] = await Promise.all([
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready),
    api.pushSchluessel(),
  ]);
  bereit = { anmeldung, schluessel: vonBase64url(schluessel) };
}

/** Ist dieses Gerät angemeldet? Erneuert dabei den Eintrag auf dem Server. */
export async function aktiv() {
  const abo = await bereit.anmeldung.pushManager.getSubscription();
  if (!abo || Notification.permission !== 'granted') return false;
  if (!passt(abo)) {
    await abo.unsubscribe();
    return false;
  }
  await melden(abo);
  return true;
}

/** Liefert false, wenn die Erlaubnis fehlt. */
export async function einschalten() {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const { pushManager } = bereit.anmeldung;
  const altes = await pushManager.getSubscription();
  if (altes && !passt(altes)) await altes.unsubscribe();
  await melden(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bereit.schluessel }));
  return true;
}

/** Entfernt die Zahl am App-Symbol. */
export async function gelesen() {
  const anmeldung = await navigator.serviceWorker?.getRegistration();
  anmeldung?.active?.postMessage('gelesen');
}

export async function ausschalten() {
  const abo = await bereit?.anmeldung.pushManager.getSubscription();
  if (!abo) return;
  await api.pushAus(abo.endpoint);
  await abo.unsubscribe();
}

function melden(abo) {
  const { endpoint, keys } = abo.toJSON();
  return api.pushEin(endpoint, keys.p256dh, keys.auth);
}

/** Gehört das Abo zum aktuellen Schlüssel des Servers? */
function passt(abo) {
  const key = abo.options?.applicationServerKey;
  return !key || new Uint8Array(key).every((byte, i) => byte === bereit.schluessel[i]);
}

const vonBase64url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (z) => z.charCodeAt(0));
