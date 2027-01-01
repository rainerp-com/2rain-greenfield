/** READ-CHANGE-MUST: one ordinary save and one edit, on a type without the mark. Run it on both commits. */
import test from 'node:test';
import { oneCompany } from '../helpers/taken-back-world.js';
test('speed', { timeout: 600_000 }, () => oneCompany('read-speed', async (a) => {
  await a.makeZorbles();
  for (let i = 0; i < 100; i += 1) await a.add({ name: 'warm' });
  const mid = (all: number[]) => all.toSorted((x, y) => x - y)[Math.floor(all.length / 2)]!.toFixed(2);
  for (let round = 0; round < 8; round += 1) {
    const add: number[] = [];
    for (let i = 0; i < 300; i += 1) { const t = performance.now(); await a.add({ name: 'x' }); add.push(performance.now() - t); }
    console.log('# SAVE ms, median of 300', mid(add));
  }
}));
