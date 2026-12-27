// postgres-suite: postgres-667 (estimate 280 s)
/**
 * LOST-UNIT-1B clicked in a real browser: the owner adds the last step in
 * Customize, then a person hires a unit out, reports it lost, reads every
 * figure, finds the invoice, and takes it all back.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  chooseUndo,
  lostBrowser,
  lostJourney,
} from '../helpers/lost-unit-clicks.js';
import { lostWorld } from '../helpers/lost-unit-world.js';

test('a hired unit is reported lost, billed and taken back on the pages', async () => {
  const w = await lostWorld('lost-unit-clicks', { undoLeft: true });
  await w.receive(['9400']);
  await w.backdate(7);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: w.world.compiledApplication,
    port: 0,
  });
  const clicks = await lostBrowser(app.baseUrl);
  try {
    await chooseUndo(clicks);
    await w.backdate(90);
    await lostJourney(w, clicks);
  } finally {
    await clicks.browser.close();
    await app.close();
    await w.admin.end();
  }
});
