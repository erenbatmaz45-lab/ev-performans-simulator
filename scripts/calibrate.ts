/**
 * `npm run calibrate` — Leaf modelini veriden kalibre eder ve sonucu
 * `src/validation/leaf-calibration.json` dosyasına yazar. Uygulama ve testler bu dosyayı okur.
 *
 * Ayrıca "bir döngüyü dışarıda bırak" çapraz doğrulaması yapar: her döngü sırayla
 * kalibrasyondan çıkarılır, model kalan iki döngüyle kalibre edilir ve yalnız dışarıda
 * bırakılan döngüde sınanır. Böylece hatanın ne kadarının "aynı veriye uydurma"dan
 * geldiği görülür.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calibrate } from '../src/validation/calibrate';
import { loadLeafCycles } from '../src/validation/data';
import { summarizeForLoco, validateCycle, type LocoRow } from '../src/validation/leafValidation';

const cycles = loadLeafCycles();
const t0 = Date.now();
const calibration = calibrate(cycles);

const loco: LocoRow[] = [];
for (const held of cycles) {
  const cal = calibrate(cycles.filter((c) => c.key !== held.key));
  loco.push(...summarizeForLoco(validateCycle(cal, held, 'tahmin')));
  loco.push(...summarizeForLoco(validateCycle(cal, held, 'dogrulama')));
}

const out = { calibration, loco };
const path = fileURLToPath(new URL('../src/validation/leaf-calibration.json', import.meta.url));
writeFileSync(path, JSON.stringify(out, null, 2) + '\n');
console.log(`Kalibrasyon ${((Date.now() - t0) / 1000).toFixed(1)} s sürdü → ${path}`);
console.log(JSON.stringify(calibration, null, 2));
