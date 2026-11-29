import { writeFileSync } from 'node:fs';
import { run } from './lib.js';
import { commerceEdits, commerceSteps } from './commerce.steps.js';

const out = run([...commerceSteps, ...commerceEdits]);
const lines = out.results.map((r) => `${r.layer} ${r.id.padEnd(6)} ${r.status}${r.detail === undefined ? '' : '  ' + JSON.stringify(r.detail).slice(0, 700)}`);
console.log(lines.join('\n'));
writeFileSync('docs/design-notes/gap-discovery/commerce.results.txt', lines.join('\n') + '\n');
