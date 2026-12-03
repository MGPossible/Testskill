/**
 * Node-Testläufer für CI und lokale Prüfung:  node tests/run.mjs
 * Erfordert Node ≥ 18, keine npm-Abhängigkeiten.
 */
import { runAll } from './tests.js';

const started = Date.now();
const results = runAll();
let failed = 0;

for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
  console.log(`      ${r.detail}`);
}

console.log('---------------------------------------------');
console.log(`${results.length - failed}/${results.length} Modelltests bestanden in ${Date.now() - started} ms`);
if (failed > 0) {
  console.error(`${failed} Test(s) fehlgeschlagen.`);
  process.exit(1);
}
