// postgres-suite: postgres-348 (estimate 49 s)
/**
 * OTHER-NAMES-1: the assistant finds a record by what people call it and says by
 * which name; a name it proposes is written after a person's yes and not before.
 * And a type with more texts than are kept ready for a search is searched in all
 * of them. The types are a made-up kennel's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import { SEARCH_PROFILE_FIELD_CAP } from '../../packages/canonical-model/src/search-key.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { shopRelease, withShop } from '../helpers/file-import-world.js';
import {
  HARNESS,
  HARNESS_NAMES,
  kennelTypes,
  named,
} from '../helpers/other-names-types.js';

const NS = 'northstar.app';
const TEXTS = SEARCH_PROFILE_FIELD_CAP + 3;

test('the assistant finds by other names, and proposes them', async (t) => {
  await withShop(
    async (w) => {
      const red = await w.add(
        'custom_harness',
        { name: 'Harness RX-1' },
        {},
        'manager',
      );
      const names = async () =>
        (await w.live(`${NS}:entity.${HARNESS_NAMES}`)).length;
      const cards: PlanForApproval[] = [];
      let yes = false;
      const session = new OperationsAgentSession({
        runtime: w.f.app.runtime,
        personHeaders: { cookie: 'northstar-demo-actor=manager' },
        companyId: w.f.scope,
        approve: (card) => {
          cards.push(card);
          return Promise.resolve(yes);
        },
        immediateEdits: [],
      });
      const call = async (
        tool: Parameters<typeof session.call>[0],
        input: unknown,
      ) =>
        (await session.call(tool, input as never)).content as unknown as Record<
          string,
          unknown
        >;
      const looked = (search = 'old betsy') =>
        call('erp_discover', {
          mode: 'resolve',
          search,
          canonicalIds: ['custom_harness'],
        });
      const propose = () =>
        call('erp_plan', {
          intents: [
            {
              operationId: `${HARNESS_NAMES}_create`,
              values: { other_name: 'Old Betsy' },
              relations: { harness: red.recordId },
            },
          ],
        });

      await t.test('a name it proposes waits for a yes', async () => {
        assert.equal((await looked()).outcome, 'not-found');
        // It has to find the record first, as for every link it writes.
        assert.equal(
          (await looked('Harness RX-1')).outcome !== 'not-found',
          true,
        );
        const no = await propose();
        assert.equal(no.approval, 'declined by the person', JSON.stringify(no));
        assert.match(JSON.stringify(cards.at(-1)), /Old Betsy/u);
        await call('erp_execute', {
          planId: no.planId,
          executionIdempotencyKey: 'no',
        });
        assert.equal(await names(), 0, 'a no writes nothing');
        yes = true;
        const plan = await propose();
        assert.equal(await names(), 0, 'nor does a plan');
        const done = await call('erp_execute', {
          planId: plan.planId,
          executionIdempotencyKey: 'yes',
        });
        assert.equal(done.outcome, 'executed', JSON.stringify(done));
        assert.equal(await names(), 1);
      });

      await t.test('it finds the record, and says by which name', async () => {
        const found = await looked();
        assert.equal(found.outcome, 'exact', JSON.stringify(found));
        const [one] = found.candidates as Record<string, unknown>[];
        assert.equal(one!.recordId, red.recordId);
        assert.equal(one!.otherName, 'Old Betsy');
        // Part of a name is a reason to ask, not the record itself.
        const part = await looked('bets');
        assert.equal(part.outcome, 'ambiguous', JSON.stringify(part));
        assert.equal(
          (part.candidates as Record<string, unknown>[])[0]!.otherName,
          'Old Betsy',
        );
      });

      await t.test('a text past the ready ones is searched too', async () => {
        const at = (n: number) => `text_${String(n)}`;
        const made = await w.add(
          'custom_chart',
          {
            name: 'Chart one',
            [at(TEXTS)]: 'Wexquorl',
            [at(1)]: `${'x '.repeat(400)}Zubbern`,
          },
          {},
          'manager',
        );
        for (const [search, matchMode] of [
          ['wexquorl', 'substring'],
          ['zubbern', 'substring'],
          ['wexqorl', 'nearly'],
          ['wexquorl', 'exactly'],
        ])
          assert.deepEqual(
            await w.as('manager', async (view) =>
              (
                await w.f.app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.custom_chart_list`,
                  arguments: {
                    includeArchived: false,
                    [`${NS}:parameter.custom_chart_list_legal_entity_scope`]:
                      w.f.scope,
                    list: {
                      schemaVersion: SHARED_LIST_QUERY_VERSION,
                      cursor: null,
                      pageSize: 25,
                      relationLabels: [],
                      search,
                      sort: [],
                      matchMode,
                    },
                  } as never,
                })
              ).records.map(({ recordId }) => recordId),
            ),
            [made.recordId],
            `${search!}, ${matchMode!}`,
          );
      });
    },
    shopRelease([
      ...kennelTypes(),
      named(HARNESS),
      {
        kind: 'addRecordType',
        label: 'Chart',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          ...Array.from({ length: TEXTS }, (_, n) => ({
            label: `Text ${String(n + 1)}`,
            type: n === 0 ? 'longText' : 'text',
          })),
        ],
      },
    ]),
  );
});
