// postgres-suite: postgres-784 (estimate 200 s)
/**
 * BATCH-279: STAGE-BILLS-1 with LINES-FOLLOW-1. A repair of 5 hoses at 20.00,
 * 3 of them taken, and a seal in words alone, for 90.00 agreed in all. While
 * that total stands for them, no line of the repair is lowered, put back,
 * removed or given its item; an extra on top still is, and so is every line
 * once the total is taken off. Repairs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billRuleButtons,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import { withFollowing } from '../helpers/lines-follow-designs.js';
import { linesFollowWorld, refusal } from '../helpers/lines-follow-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  type Json,
  ns,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LINES = `${JOB}_lines`;
const kind = (label: string) => `${ns}option.${LINES}_kind_${label}`;
/** Repairs billed by the amount of their lines, with a choice that says what a
 * line is. */
function design(): Json {
  const chosen = changed(withFollowing({ billed: true, itemLater: true }), {
    kind: 'addField',
    entity: entity(LINES),
    field: {
      label: 'Kind',
      type: 'choice',
      options: ['Agreed total', 'Extra'],
    },
  });
  const buttons = billRuleButtons(chosen);
  const button = buttons.find((one) => one.button.includes(`.${JOB}_`));
  assert.ok(button);
  return changed(
    chosen,
    draftBillRules(buttons, {
      button: button.button,
      rules: {
        marks: {
          fieldId: field(`${LINES}_kind`),
          agreed: [kind('agreed_total')],
          extra: [kind('extra')],
        },
      },
    }),
  );
}
const HELD = /the agreed total of its record stands for it, so it cannot be /u;

test(
  'BATCH-279: a line an agreed total stands for is held as billed work is',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'batch-279-total-holds',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          design(),
          'batch-279-total-holds',
          connection,
          pool,
        );
        const r = w.of(JOB);
        try {
          const [hose, ring] = [await w.item('HOSE'), await w.item('RING')];
          await w.shelve(hose, '20');
          await w.shelve(ring, '20');
          const a = await r.open(
            'Agreed',
            [
              [hose, '5'],
              [ring, '4'],
            ],
            w.main,
            '20',
          );
          const [line, extra] = a.lines as [string, string];
          await r.take(a.recordId, { [line]: '3', [extra]: '2' });
          const seal = await r.describe(a.recordId, 'Seal', '1', '3', '40');
          const total = await r.describe(a.recordId, 'All', '1', '4', '90');
          w.succeeded(await r.save(extra, { kind: kind('extra') }));
          w.succeeded(await r.save(total, { kind: kind('agreed_total') }));

          const lowered = await refusal(r.save(line, { needed: '4' }));
          assert.match(lowered, HELD);
          assert.match(lowered, /lowered to 4/u);
          // Below what was taken: the page asks nothing back, it says why.
          assert.match(await refusal(r.ask(line, '2')), HELD);
          assert.match(await refusal(r.remove(line)), /removed/u);
          const chosen = await refusal(r.choose(seal, ring));
          assert.match(chosen, HELD);
          assert.match(chosen, /given another item/u);
          assert.equal(await r.needs(line), 5);
          assert.deepEqual(await w.shelf(hose), {
            here: 17,
            held: 2,
            free: 15,
          });

          // An extra comes on top of the total: it is lowered as ever.
          await r.need(extra, '3');
          assert.deepEqual(await w.shelf(ring), {
            here: 18,
            held: 1,
            free: 17,
          });
          // The total is taken off: every line is free again.
          w.succeeded(await r.save(total, { kind: null }));
          await r.need(line, '4');
          assert.deepEqual(await w.shelf(hose), {
            here: 17,
            held: 1,
            free: 16,
          });
          assert.match(await refusal(r.choose(seal, ring)), /^saved/u);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
