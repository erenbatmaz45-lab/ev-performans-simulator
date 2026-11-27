/**
 * `npm run analiz` — hata kaynağı analizini üretir: docs/HATA-ANALIZI.md
 * Belgedeki her sayı koddan hesaplanır (src/validation/errorAnalysis.ts).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadLeafCycles } from '../src/validation/data';
import { buildErrorAnalysis } from '../src/validation/errorAnalysis';
import { renderErrorAnalysisMarkdown } from '../src/validation/errorAnalysisReport';
import { runLeafValidation } from '../src/validation/leafValidation';
import { LEAF_CALIBRATION } from '../src/vehicle/garage';

const cycles = loadLeafCycles();
const validations = runLeafValidation(LEAF_CALIBRATION, cycles);
const md = renderErrorAnalysisMarkdown(buildErrorAnalysis(LEAF_CALIBRATION, cycles, validations), validations);
const dir = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(dir, { recursive: true });
const file = fileURLToPath(new URL('../docs/HATA-ANALIZI.md', import.meta.url));
writeFileSync(file, md);
console.log(`Yazıldı: ${file} (${md.split('\n').length} satır)`);
