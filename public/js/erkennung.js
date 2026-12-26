const KANTE = 224;
const SCHRITT_GRAD = 15;
const MITTEL = [0.485, 0.456, 0.406];
const STREUUNG = [0.229, 0.224, 0.225];

export const ANZAHL_DREHUNGEN = 360 / SCHRITT_GRAD;

let worker;
let laufendeNr = 0;
const offen = new Map();
let beiLadefortschritt = () => {};

export function ladefortschritt(rueckruf) {
  beiLadefortschritt = rueckruf;
}

function senden(nachricht, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL('./erkennung-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.typ === 'laden') return beiLadefortschritt(data.anteil);
      const auftrag = offen.get(data.nr);
      offen.delete(data.nr);
      if (data.typ === 'fertig') auftrag.resolve(data.vektor);
      else auftrag.reject(new Error(data.text));
    };
    worker.onerror = (ereignis) => {
      ereignis.preventDefault();
      for (const auftrag of offen.values()) auftrag.reject(new Error('Die Bilderkennung konnte nicht gestartet werden.'));
      offen.clear();
      worker.terminate();
      worker = undefined;
    };
  }
  return new Promise((resolve, reject) => {
    const nr = ++laufendeNr;
    offen.set(nr, { resolve, reject });
    worker.postMessage({ ...nachricht, nr }, transfer);
  });
}

/** Lädt das Modell vorab. */
export const vorbereiten = () => senden({});

/** Vektor eines quadratischen Fotos, gedreht um grad. Der Bereich außerhalb des Kreises wird neutral gefüllt. */
export function fingerabdruck(bild, grad = 0) {
  const flaeche = document.createElement('canvas');
  flaeche.width = flaeche.height = KANTE;
  const ctx = flaeche.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = `rgb(${MITTEL.map((m) => Math.round(m * 255)).join(',')})`;
  ctx.fillRect(0, 0, KANTE, KANTE);
  ctx.translate(KANTE / 2, KANTE / 2);
  ctx.beginPath();
  ctx.arc(0, 0, KANTE / 2, 0, 2 * Math.PI);
  ctx.clip();
  ctx.rotate((grad * Math.PI) / 180);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bild, -KANTE / 2, -KANTE / 2, KANTE, KANTE);

  const { data } = ctx.getImageData(0, 0, KANTE, KANTE);
  const flaechenpunkte = KANTE * KANTE;
  const pixel = new Float32Array(3 * flaechenpunkte);
  for (let i = 0; i < flaechenpunkte; i++) {
    for (let k = 0; k < 3; k++) {
      pixel[k * flaechenpunkte + i] = (data[4 * i + k] / 255 - MITTEL[k]) / STREUUNG[k];
    }
  }
  return senden({ pixel, kante: KANTE }, [pixel.buffer]);
}

/** Vektoren aller Drehungen, die ungedrehte zuerst. abbruch() wird zwischen den Schritten abgefragt. */
export async function alleDrehungen(bild, { fortschritt, abbruch }) {
  const vektoren = [];
  for (let i = 0; i < ANZAHL_DREHUNGEN && !abbruch(); i++) {
    vektoren.push(await fingerabdruck(bild, i * SCHRITT_GRAD));
    fortschritt(vektoren.length / ANZAHL_DREHUNGEN);
  }
  return vektoren;
}
