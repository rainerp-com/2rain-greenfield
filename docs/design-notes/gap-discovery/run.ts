import { writeFileSync } from 'node:fs';
import { run } from './lib.js';
import { rentalEdits, rentalSteps } from './rental.steps.js';
import { distributorEdits, distributorSteps } from './distributor.steps.js';
import { fabricationEdits, fabricationSteps } from './fabrication.steps.js';
import { productionSteps } from './production.steps.js';

const app = process.argv[2] ?? 'rental';
const steps = { rental: [...rentalSteps, ...rentalEdits], distributor: [...distributorSteps, ...distributorEdits], fabrication: [...fabricationSteps, ...fabricationEdits], production: productionSteps }[app];
if (!steps) throw new Error(`unknown app ${app}`);
const out = run(steps);
const lines = out.results.map((r) => `${r.layer} ${r.id.padEnd(8)} ${r.status}${r.detail === undefined ? '' : '  ' + JSON.stringify(r.detail).slice(0, 1400)}`);
console.log(lines.join('\n'));
writeFileSync(`docs/design-notes/gap-discovery/${app}.results.txt`, lines.join('\n') + '\n');
