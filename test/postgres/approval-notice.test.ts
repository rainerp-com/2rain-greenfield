// postgres-suite: postgres-751 (estimate 550 s)
/**
 * Batch 286, where SOURCES-MORE-1 meets FIND-AND-NOTICE-1, on PostgreSQL: a view
 * that asks for what waits for the person looking tells that person, with no
 * link that names them. Only who may decide a request is told of it, on record
 * types a company invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  approvalFigureId,
  WAITS_FOR,
} from '../../packages/canonical-model/src/index.js';
import {
  NOTICE,
  NOTICE_SOURCE,
} from '../../packages/canonical-model/src/notice-source.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { withAmounts, type Run } from '../helpers/approve-by-amount-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const NOTICES = `${NS}:surface.custom_notices_list`;
const WORDS = 'A claim waits for your yes.';
const asks = (answer: string) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.custom_claim_list`,
  label: 'Waits for you',
  columns: [`${NS}:list_column.custom_claim_list_name`],
  sort: [],
  filters: [],
  conditions: {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: {
      kind: 'engine',
      schemaVersion: 'v6',
      valueId: approvalFigureId(`${NS}:entity.custom_claim`),
    },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: answer },
    },
  },
  tells: WORDS,
});

test(
  'what waits for a person’s yes tells that person',
  { timeout: 900_000 },
  async (t) => {
    await withAmounts('approval-notice', false, async (c) => {
      await assert.rejects(
        c.publish([asks(WAITS_FOR.others)]),
        /Say whom it tells/u,
        'what waits for somebody else names nobody',
      );
      await c.publish([asks(WAITS_FOR.me)]);
      const ready = (await c.service.targets()).lists.find(
        ({ surfaceId }) => surfaceId === NOTICE_SOURCE,
      )?.ofSource?.ready?.[0]?.patches;
      assert.ok(ready, 'Customize offers no list of what a person is told');
      await c.publish([...ready]);
      const buyer: Run = (work) =>
        c.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          work,
        );
      const small = await c.claim('1200');
      const large = await c.claim('12000');
      await c.claim('1400');
      for (const asked of [small, large]) await c.ask(asked);
      const { lea, ada } = c.people;
      const toldTo = async (who: Run) => {
        const { rows } = await who((view) =>
          readSourceView(
            c.app.runtime.queryGateway,
            view,
            NOTICES,
            'For you',
            COMPANY,
          ),
        );
        for (const { values } of rows)
          assert.equal(values[NOTICE.words], WORDS);
        return rows.map(({ recordId }) => recordId).sort();
      };

      await t.test('who may decide it, and nobody else', async () => {
        assert.deepEqual(
          await toldTo(lea),
          [small.recordId, large.recordId].sort(),
        );
        // Who asked, and who neither asks nor decides, is told nothing.
        assert.deepEqual(await toldTo(buyer), []);
        assert.deepEqual(await toldTo(ada), []);
      });
      await t.test('it ends with the yes, and goes to the next', async () => {
        const [waits] = await c.waiting(large);
        assert.equal(await c.decide(lea, waits!.id), 'nextStep');
        assert.deepEqual(await toldTo(lea), [small.recordId]);
        assert.deepEqual(await toldTo(c.owner), [large.recordId]);
      });
      await t.test('a right that is taken away counts at once', async () => {
        await c.nowIs('lea', 'Admin');
        assert.deepEqual(await toldTo(lea), []);
      });
    });
  },
);
