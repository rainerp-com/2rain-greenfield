// postgres-suite: postgres-847 (estimate 140 s)
/**
 * CHANGE-1 on PostgreSQL: what ended, or stands in another form, stays so on a
 * newer version of ours, which asks nobody about it; and what ended before
 * that version comes back after it, with what was saved.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { id, type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  openedBy,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const NOTE = id('field', 'zorble_note');
const ends = (of: string, more: Json = {}): Json => ({
  kind: 'declareLiveChange',
  of,
  ...more,
});
const last = async (company: Company) =>
  (await company.service.status()).activeChain.at(-1)!.patchId;
const finish = (asks?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [
    { label: 'Finish', from: 'Open', to: 'Closed', ...(asks && { asks }) },
  ],
});
/** The company's own part of its design. */
const own = async (company: Company) => {
  const design = await company.design();
  return ['fields', 'stateMachines', 'operations'].map((table) =>
    ((design[table] ?? []) as Json[]).filter((row) =>
      JSON.stringify(row).includes('custom_zorble'),
    ),
  );
};

test(
  'what ended stays ended on our next version, and comes back after it',
  { timeout: 1_800_000 },
  () =>
    oneCompany('live-upgrade', async (a) => {
      await a.makeZorbles();
      await a.ship(field('Weight'), 'a field');
      const weight = await last(a);
      const one = await a.add({ name: 'One', weight: 'heavy' });
      await a.ship(finish(), 'an action');
      const action = await last(a);
      await a.ship(field('Note'), 'a later field');
      await a.ship(
        ends(action, { instead: finish([NOTE]) }),
        'the action asks for the later field',
      );
      await a.ship(ends(weight), 'the first field ends');
      const ending = await last(a);
      const before = await own(a);

      const newer = await openedBy(
        a,
        platformLabelVariant('Stock number').envelope,
      );
      try {
        const { upgrade } = newer;
        assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        await newer.publish(upgrade.upgradeId, 'the upgrade');
        assert.deepEqual(await own(newer), before);
        const other = await newer.add({ name: 'Other' });
        assert.equal(
          await newer.press(other, 'finish', { note: 'said' }),
          'saved',
        );
        // Older than the version it stands on by now, and ended all the same.
        await newer.ship(ends(ending), 'the ending ends');
        assert.match(
          JSON.stringify((await newer.read(one)).values),
          /heavy/u,
          'what was saved is not there any more',
        );
        await newer.ship(ends(weight), 'and it ends again');
        assert.deepEqual(await own(newer), before);
      } finally {
        await newer.close();
      }
    }),
);
