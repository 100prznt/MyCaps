// Kopiert Transformers.js und die WebAssembly-Laufzeit nach public/vendor, damit kein CDN nötig ist.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ziel = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor');
const modules = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules');
// Genau die ONNX-Version verwenden, die Transformers.js selbst auflöst.
const ort = dirname(createRequire(join(modules, '@huggingface/transformers/package.json')).resolve('onnxruntime-web'));

rmSync(ziel, { recursive: true, force: true });
mkdirSync(ziel, { recursive: true });
copyFileSync(join(modules, '@huggingface/transformers/dist/transformers.min.js'), join(ziel, 'transformers.min.js'));
for (const endung of ['mjs', 'wasm']) {
  const datei = `ort-wasm-simd-threaded.asyncify.${endung}`;
  copyFileSync(join(ort, datei), join(ziel, datei));
}
// Die App zeigt das Changelog an, gepflegt wird es nur im Projektverzeichnis.
copyFileSync(join(modules, '..', 'CHANGELOG.md'), join(ziel, 'CHANGELOG.md'));
console.log(`Bibliotheken nach ${ziel} kopiert.`);
