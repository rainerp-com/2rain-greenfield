// postgres-suite: postgres-670 (estimate 300 s)
/**
 * LOST-UNIT-2: “Report lost” and its undo where invoices carry sales tax: each
 * line takes the tax code of the company's own setting.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { TAX_CASES } from '../helpers/lost-unit-told-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import { CODE_CASES } from '../helpers/says-cases.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit-taxed', { taxed: true }).then(async (w) => {
    await w.receive(['9400', '9400', '9400', '9400']);
    return w;
  }));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of [...TAX_CASES, ...CODE_CASES])
  test(name, async () => run(await world()));
