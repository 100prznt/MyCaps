// Läuft als eigener Thread, damit die Oberfläche während der Berechnung bedienbar bleibt.
import { AutoModel, Tensor, env } from '../vendor/transformers.min.js';
import { MODELL, REVISION, DTYPE } from './modell.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let modell;

function laden() {
  modell ??= AutoModel.from_pretrained(MODELL, {
    revision: REVISION,
    dtype: DTYPE,
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.file.endsWith('.onnx') && p.total) {
        self.postMessage({ typ: 'laden', anteil: p.loaded / p.total });
      }
    },
  }).catch((fehler) => {
    modell = undefined; // nächster Aufruf versucht es erneut
    throw fehler;
  });
  return modell;
}

/**
 * Mittelt die Bildfeld-Merkmale je Quadrant und hängt die vier Ergebnisse aneinander.
 * So bleibt erhalten, was wo steht; das trennt ähnliche Varianten besser als das CLS-Token allein.
 */
function rasterVektor(daten, tokens, tiefe) {
  const seite = Math.sqrt(tokens - 1); // Token 0 ist CLS, danach folgen seite * seite Bildfelder
  const vektor = new Float32Array(4 * tiefe);
  for (let feld = 0; feld < tokens - 1; feld++) {
    const zeile = Math.floor(feld / seite);
    const spalte = feld % seite;
    const quadrant = (zeile < seite / 2 ? 0 : 2) + (spalte < seite / 2 ? 0 : 1);
    for (let i = 0; i < tiefe; i++) vektor[quadrant * tiefe + i] += daten[(feld + 1) * tiefe + i];
  }
  return vektor;
}

async function berechnen({ pixel, kante }) {
  const netz = await laden();
  const { last_hidden_state: ausgabe } = await netz({
    pixel_values: new Tensor('float32', pixel, [1, 3, kante, kante]),
  });
  const vektor = rasterVektor(ausgabe.data, ausgabe.dims[1], ausgabe.dims[2]);
  const laenge = Math.hypot(...vektor);
  return vektor.map((w) => w / laenge);
}

self.onmessage = async ({ data }) => {
  try {
    const vektor = data.pixel ? await berechnen(data) : (await laden(), null);
    self.postMessage({ typ: 'fertig', nr: data.nr, vektor });
  } catch (fehler) {
    self.postMessage({ typ: 'fehler', nr: data.nr, text: String(fehler?.message ?? fehler) });
  }
};
