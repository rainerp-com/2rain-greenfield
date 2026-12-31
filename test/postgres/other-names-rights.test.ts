// postgres-suite: postgres-597 (estimate 96 s)
/**
 * OTHER-NAMES-1: another name gives nobody a right. Who may not open the names,
 * or the record that is called so, is told what somebody is told who typed a
 * word that nobody has; a name of one company is told in that company alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { recordChoices } from '../../packages/postgres-provider/src/record-choices.js';
import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import { COMPANY } from '../agent/agent-world.js';
import { findPageOf, plain } from '../helpers/find-anything-page.js';
import {
  entity,
  keyedRoleReadsRelease,
  MACHINE,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { readyList } from '../helpers/source-lists.js';

const OF_MACHINES = 'custom_other_names_of_machines';
const named = (type: string) =>
  ({
    kind: 'declareOtherNames',
    entity: entity(type),
    names: 'on',
  }) as never;

test('another name gives nobody a right', { timeout: 600_000 }, async (t) => {
  const release = keyedRoleReadsRelease(
    named(MACHINE),
    { kind: 'declareOtherNames', names: 'on' } as never,
    readyList(FIND_SOURCE) as never,
  );
  const w = await roleReadsWorldOf('other-names-rights', release);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release as never,
  });
  try {
    const page = await findPageOf(app.baseUrl, w.ana.actor, MACHINE, COMPANY);
    const { queryGateway } = w.world.runtime;
    type Who = typeof w.ana;
    /** What every way of looking says to one person. */
    const looked = async (
      who: Who,
      text: string,
      company: string = COMPANY,
    ) => {
      const { rows, body, status } = await page.find(text, who.actor, company);
      return {
        rows: rows.map(([name]) => name),
        status,
        words: plain(body).replaceAll(text, ''),
        ...(await w.run(who.actor, async (view) => ({
          scanned: (
            await recordsNamed({ view, company, queries: queryGateway }, text)
          ).records.map(({ label }) => label),
          offered: (
            await recordChoices(
              queryGateway,
              view,
              entity(MACHINE),
              [text],
              [],
              company,
            )
          ).map(({ label }) => label),
        }))),
      };
    };
    const kiln = await w.made(MACHINE, { name: 'Kestrel kiln' });
    await w.made(OF_MACHINES, { other_name: 'Vexwort' }, { machines: kiln });
    const far = await w.made(MACHINE, { name: 'Far' }, {}, w.ana, w.companyB);
    await w.made(
      OF_MACHINES,
      { other_name: 'Faraway' },
      { machines: far },
      w.ana,
      w.companyB,
    );
    /** The same as for a word that nobody has. */
    const nothing = async (who: Who, text: string) => {
      const [there, never] = [
        await looked(who, text),
        await looked(who, 'qxzqxz'),
      ];
      assert.deepEqual(there, never);
      assert.deepEqual(there.scanned, []);
    };

    await t.test('who may open both finds it', async () => {
      const { scanned, offered, status } = await looked(w.ana, 'vexwort');
      assert.equal(status, 303);
      assert.deepEqual(scanned, ['Kestrel kiln']);
      assert.deepEqual(offered, ['Kestrel kiln, also called Vexwort']);
    });
    await t.test('a name of another company is not told here', async () => {
      await nothing(w.ana, 'faraway');
      const there = await looked(w.ana, 'faraway', w.companyB);
      assert.deepEqual(there.scanned, ['Far']);
    });
    await t.test(
      'who may not open the names finds nothing by them',
      async () => {
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) => !id.includes(OF_MACHINES),
        });
        await nothing(w.ben, 'vexwort');
        const own = await looked(w.ben, 'kestrel kiln');
        assert.deepEqual(
          own.offered,
          ['Kestrel kiln'],
          'the machine is his to see',
        );
      },
    );
    await t.test('who may not open the record is not told of it', async () => {
      await w.holdsOnly(w.ben, {
        key: TECHNICIAN,
        may: (id) =>
          !new RegExp(`permission\\.${MACHINE}(?:_|$)`, 'u').test(id),
      });
      await nothing(w.ben, 'vexwort');
    });
    await t.test('nor by words that somebody may not open', async () => {
      const words = 'custom_words_that_mean_the_same';
      const made = await w.invoke(w.ana.actor, `${words}_create`, {
        recordId: '7b1f0f62-54a3-4c44-9a53-0f5f3b6a1d11',
        values: {
          [`northstar.app:field.${words}_words`]: 'wexquorl = kestrel kiln',
        },
        relations: {},
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      assert.deepEqual((await looked(w.ana, 'wexquorl')).rows, [
        'Kestrel kiln',
      ]);
      await w.holdsOnly(w.ben, {
        key: TECHNICIAN,
        may: (id) => !id.includes(words),
      });
      await nothing(w.ben, 'wexquorl');
    });
  } finally {
    await app.close();
    await w.close();
  }
});
