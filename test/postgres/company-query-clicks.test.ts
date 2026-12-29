// postgres-suite: postgres-634 (estimate 330 s)
/**
 * CODE-READ-1 by clicking, in a real browser: a pottery, a trade no code names,
 * writes its own query in Customize, tries it with its own kilns, reads what it
 * does, puts it live, and takes it off again. Nothing of it was made by us.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { logicBlockForm } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  coldKilns,
  KILN,
  option,
  REQUEST,
  tradesRelease,
} from '../helpers/company-query-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

test('a pottery writes, tries, publishes and takes off a query of its own', async () => {
  const compiledApplication = tradesRelease();
  const w = await roleReadsWorldOf('company-query-clicks', compiledApplication);
  // Long ago by any calendar: the page says days, the test only the kiln.
  await w.made(KILN, {
    name: 'Tall kiln',
    kind: option(`${KILN}_kind_gas`),
    last_fired: '2020-01-10',
  });
  await w.made(KILN, { name: 'New kiln', kind: option(`${KILN}_kind_gas`) });
  await w.made(REQUEST, {
    name: 'Forty bowls',
    kind: option(`${REQUEST}_kind_gas`),
    day: '2020-02-01',
    answer: option(`${REQUEST}_answer_refused`),
  });
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  const { page, close } = await clicksOn(app.baseUrl);
  const publish = async () => {
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Activate now' }).click();
    await page.locator('[data-customize-result="activated"]').waitFor();
  };
  const live = () =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const queries = await app.runtime.companyQueries(view as never);
        return queries.ask({
          plan: queries.of('cold-kilns'),
          company: COMPANY,
        });
      },
    );
  try {
    page.setDefaultTimeout(180_000);
    await page.goto(`${app.baseUrl}/?customize`);
    await page.getByRole('button', { name: 'Set up a calculation' }).click();
    const { compiled, ...query } = coldKilns();
    void compiled;
    const { uses, draws, ...typed } = logicBlockForm(query);
    assert.equal(uses + draws, '');
    const form = page.locator('[data-customize-form="logicBlock"]');
    for (const [name, value] of Object.entries(typed))
      await form.locator(`[name="${name}"]`).fill(value);
    await form
      .getByRole('button', { name: 'Try it with your records' })
      .click();
    const rows = page.locator('[data-query-trial="done"]');
    await rows.waitFor();
    const tried = await rows.innerText();
    assert.match(tried, /1 row, as you may see them/u);
    assert.match(tried, /Tall kiln/u);
    assert.doesNotMatch(tried, /New kiln/u);

    await form.getByRole('button', { name: 'Draft calculation' }).click();
    const said = (
      await page.locator('[data-customize-diff]').innerText()
    ).replace(/\s+/gu, ' ');
    assert.match(said, /Adds query “Cold kilns while we refused a firing”/u);
    assert.match(said, /only where Answer \([^)]*\) is Refused/u);
    assert.match(said, /It changes nothing/u);
    // The rows of the trial are in no text that is stored.
    assert.doesNotMatch(said, /Tall kiln/u);
    await publish();
    const answer = await live();
    assert.ok(answer.outcome === 'done', JSON.stringify(answer));
    assert.deepEqual(
      answer.rows.map(({ titles }) => titles.kiln),
      ['Tall kiln'],
    );

    await page.goto(`${app.baseUrl}/?customize`);
    await page
      .locator('[data-program="cold-kilns"]')
      .getByRole('button', { name: 'Take off' })
      .click();
    await publish();
    const gone = await live();
    assert.ok(gone.outcome === 'refused');
    assert.equal(gone.reason, 'idle');
  } finally {
    await close();
    await app.close();
  }
});
