import test from 'node:test';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';
test('repl', { timeout: 7_000_000 }, async () => {
  const w = await returnedUnitWorld('repl');
  (globalThis as any).W = w;
  writeFileSync('/tmp/ru/ready', '');
  for (let n = 0; ; n += 1) {
    while (!existsSync('/tmp/ru/go')) await new Promise((r) => setTimeout(r, 200));
    const code = readFileSync('/tmp/ru/go', 'utf8');
    renameSync('/tmp/ru/go', '/tmp/ru/done-' + n);
    if (code.trim() === 'quit') break;
    let out = '';
    try {
      const AsyncFunction = (async () => undefined).constructor as any;
      const v = await new AsyncFunction('w', 'log', code)(w, (x: unknown) => { out += JSON.stringify(x) + '\n'; });
      out += 'OK ' + JSON.stringify(v ?? null);
    } catch (e: any) { out += 'ERR ' + e?.code + ' ' + (e?.stack ?? e) + ' ' + JSON.stringify(e?.details ?? {}) + (e?.cause?.stack ?? ''); }
    writeFileSync('/tmp/ru/out', out);
  }
  await w.world.close();
});
