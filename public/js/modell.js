// Festlegung des Modells. Jede Änderung hier oder an der Verarbeitung in erkennung.js und erkennung-worker.js
// macht gespeicherte Vektoren unvergleichbar, deshalb steckt alles in der Kennung.
export const MODELL = 'Xenova/dinov2-small';
export const REVISION = 'c2bb04a51fab207c420665f1946016107bffc701';
export const DTYPE = 'fp16'; // q8 wäre kleiner, verwechselt aber ähnliche Varianten deutlich öfter
const VORVERARBEITUNG = 'raster2-v1';

export const MODELL_KENNUNG = `${MODELL}@${REVISION}/${DTYPE}/${VORVERARBEITUNG}`;
