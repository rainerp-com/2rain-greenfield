// postgres-suite: postgres-356 (estimate 110 s)
/**
 * HISTORY-1, review round 1 on PostgreSQL: a field that became a calculated
 * one keeps what people typed before; three hundred lines are read in a few
 * bounded reads through the index there was; two close changes never change
 * places; each line is judged by itself; and somebody of another company is
 * not named.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import {
  CHANGES_OF_RECORDS,
  recordChangesRead,
} from '../../packages/postgres-provider/src/record-changes-read.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  historyRelease,
  ITEM_TYPE,
  LINES,
  NS,
  ORDER,
  orderTypes,
  shows,
} from '../helpers/change-history-fixture.js';
import { PEOPLE, withHistoryWorld } from '../helpers/change-history-world.js';
import { ITEM } from '../helpers/item-cost-people.js';

const { buyer: ANNA, manager: BEN } = PEOPLE;
const QUOTE = `${NS}:entity.custom_quote`;
const LINE_COUNT = 300;
const databaseUrlOf = (at: {
  readonly user?: string | undefined;
  readonly host?: string | undefined;
  readonly port?: number | undefined;
  readonly database?: string | undefined;
}) => `postgresql://${at.user!}@${at.host!}:${String(at.port)}/${at.database!}`;

test('changes told later, of many lines, and across companies', async (t) => {
  const release = historyRelease([
    ...orderTypes(),
    {
      kind: 'addRecordType',
      label: 'Quote',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Drawing', type: 'text' },
        { label: 'Cost', type: 'decimal', scale: 2 },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    },
    shows(ORDER),
    shows(QUOTE),
    shows(ITEM_TYPE),
  ]);
  await withHistoryWorld(async (w) => {
    const { f } = w;
    const { pool } = f;

    await t.test(
      'a drawing revision from "1.10" to "1.1" is a change; a price of 85.00 kept as 85 is none',
      async () => {
        const quote = await w.add('custom_quote', {
          name: 'Bracket',
          drawing: '1.10',
          price: '85',
        });
        await w.edit(
          'custom_quote',
          quote,
          { drawing: '1.1', price: '85' },
          'manager',
        );
        const { cells, notes } = await w.rows(QUOTE, quote.recordId);
        assert.deepEqual(cells, [
          [BEN, 'Drawing', '1.10', '1.1'],
          [ANNA, 'Created', '', ''],
        ]);
        assert.deepEqual(notes, []);
      },
    );

    await t.test(
      'two close changes keep their order, whatever the two clocks say',
      async () => {
        const quote = await w.add('custom_quote', { name: 'Close', cost: '1' });
        const second = await w.edit(
          'custom_quote',
          quote,
          { cost: '2' },
          'buyer',
        );
        await w.edit('custom_quote', second, { cost: '3' }, 'manager');
        // The third is told by a clock that is a little behind the second's.
        await w.onDays(quote.recordId, [
          '2026-03-05T10:00:00.000000Z',
          '2026-03-05T10:00:00.123600Z',
          '2026-03-05T10:00:00.123000Z',
        ]);
        const { cells } = await w.rows(QUOTE, quote.recordId);
        assert.deepEqual(cells, [
          [BEN, 'Cost', '2', '3'],
          [ANNA, 'Cost', '1', '2'],
          [ANNA, 'Created', '', ''],
        ]);
      },
    );

    await t.test(
      `${String(LINE_COUNT)} lines: a few bounded reads, through the index there was`,
      async (step) => {
        const order = await w.add('custom_order', {
          name: 'Long order',
          currency: 'CAD',
        });
        const lines: Awaited<ReturnType<typeof w.add>>[] = [];
        for (let at = 0; at < LINE_COUNT; at += 4)
          lines.push(
            ...(await Promise.all(
              [0, 1, 2, 3].map((n) =>
                w.add(
                  'custom_order_lines',
                  {
                    line_number: String(at + n + 1),
                    item: `Part ${String(at + n + 1)}`,
                    quantity: '1',
                    unit_price: '7',
                  },
                  { parent: order.recordId },
                ),
              ),
            )),
          );
        const gateway = f.app.runtime.queryGateway;
        const asked: string[] = [];
        /** The last line of the last read. */
        let last: string | undefined;
        // As the served application connects.
        const reader = rolePool(
          databaseUrlOf(pool.options),
          'north_star_runtime',
          4,
        );
        const ask = (hidden?: string, whole = false) => {
          const queryGateway = {
            previewEligibility: gateway.previewEligibility.bind(gateway),
            invoke: async (
              ...[view, request, ...rest]: Parameters<typeof gateway.invoke>
            ) => {
              asked.push((request as { queryId: string }).queryId);
              const answer = await gateway.invoke(view, request, ...rest);
              if (!('listCoverage' in answer) || !answer.listCoverage)
                return answer;
              last = answer.records.at(-1)?.recordId;
              if (last !== hidden) return answer;
              const { returnedCount, totalCount } = answer.listCoverage;
              return {
                ...answer,
                records: answer.records.slice(0, -1),
                listCoverage: {
                  ...answer.listCoverage,
                  returnedCount: returnedCount - 1,
                  totalCount: totalCount - 1,
                },
              };
            },
          } as unknown as SemanticQueryGateway;
          return f.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              recordChangesRead({
                pool: reader,
                queryGateway,
                storage: () => storageOf(reader, view),
              })(
                view,
                f.scope,
                { entityId: ORDER, recordId: order.recordId },
                whole,
              ),
          );
        };
        await ask();
        const hidden = last!;
        await w.edit(
          'custom_order_lines',
          { recordId: hidden, revision: 1 },
          { item: 'Hidden part' },
          'manager',
        );
        await w.archive(
          'custom_order_lines',
          lines.find(({ recordId }) => recordId !== hidden)!,
          'manager',
        );
        asked.length = 0;
        const began = performance.now();
        const found = await ask();
        const took = performance.now() - began;
        step.diagnostic(
          `${String(asked.length)} reads, ${took.toFixed(0)} ms for ${String(LINE_COUNT)} lines`,
        );
        assert.ok(found && found !== 'withheld');
        // The order itself, and its lines a hundred at a time.
        assert.deepEqual(
          asked.map((id) => id.split('.').at(-1)),
          [
            'custom_order_get',
            ...Array<string>(3).fill('custom_order_lines_list'),
          ],
        );
        assert.equal(found.leftOut, false);
        assert.equal(found.older, true);
        assert.equal(found.changes[0]!.what.kind, 'archived');

        // A role with the right to only some lines: every line is asked for
        // itself, so one the read does not answer with is not told.
        const all = (await ask(undefined, true)) as typeof found;
        const without = (await ask(hidden, true)) as typeof found;
        assert.equal(all.leftOut, false);
        assert.equal(without.leftOut, true);
        assert.match(JSON.stringify(all), /Hidden part/u);
        assert.doesNotMatch(JSON.stringify(without), /Hidden part/u);
        await reader.end();

        // What the plan uses, with the statistics a used table has.
        await pool.query(
          'ANALYZE platform.trust_business_change_documents, platform.trust_action_invocations',
        );
        const { rows: plan } = await pool.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN ${CHANGES_OF_RECORDS}`,
          [
            [ORDER, ...lines.map(() => LINES)],
            [order.recordId, ...lines.map(({ recordId }) => recordId)],
            f.app.runtime.identity.tenantId,
            f.app.runtime.identity.environmentId,
            26,
            [ORDER, ...lines.map(() => LINES)],
          ],
        );
        step.diagnostic(plan.map((row) => row['QUERY PLAN']).join('\n'));
        const one = await pool.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN ${CHANGES_OF_RECORDS}`,
          [
            [ORDER],
            [order.recordId],
            f.app.runtime.identity.tenantId,
            f.app.runtime.identity.environmentId,
            26,
            [ORDER],
          ],
        );
        assert.match(
          JSON.stringify(one.rows),
          /trust_business_change_documents_record_revision_idx/u,
        );
      },
    );

    await t.test(
      'a colleague is named; somebody of another company is not',
      async () => {
        const other = randomUUID();
        await f.create(
          'legal_entity',
          {
            name: 'Second company',
            code: 'HISTB',
            is_default: false,
            status: `${NS}:option.legal_entity_status_active`,
          },
          {},
          false,
          other,
        );
        await w.edit(
          'item',
          { recordId: ITEM, revision: 2 },
          { price_cad: '13' },
          'manager',
        );
        const anna = await w.rolesFor('buyer');
        const ben = await w.rolesFor('manager');
        const alone = async (
          give: typeof ben,
          who: string,
          company: string | null,
        ) => {
          // One role reads what every company shares, one works in a company.
          await give({ company: null, only: ['item_read'] }, { company });
          await pool.query(
            `DELETE FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NOT NULL`,
            [who],
          );
        };
        const who = async () =>
          (await w.rows(ITEM_TYPE, ITEM, 'buyer')).cells
            .filter(([, what]) => /^Price \(CAD\)/u.test(what!))
            .map(([name]) => name)[0];
        try {
          await alone(anna, w.principals.buyer, f.scope);
          await alone(ben, w.principals.manager, f.scope);
          assert.equal(await who(), BEN, 'a colleague lost the name');
          await alone(ben, w.principals.manager, other);
          assert.equal(await who(), 'Somebody at Second company');
          assert.doesNotMatch(
            JSON.stringify((await w.rows(ITEM_TYPE, ITEM, 'buyer')).found),
            new RegExp(BEN, 'u'),
          );
        } finally {
          await alone(anna, w.principals.buyer, null);
          await alone(ben, w.principals.manager, null);
        }
      },
    );

    await t.test(
      'a price typed before it was calculated stays listed; what is worked out since is only said',
      async () => {
        const { rows: live } = await pool.query<{ id: string }>(
          `SELECT record_id AS id FROM platform.trust_business_change_documents WHERE record_type=$1
            GROUP BY record_id HAVING NOT bool_or(changes @> '[{"fieldId":"archiveStatus"}]')`,
          [QUOTE],
        );
        const quote = await w.add('custom_quote', {
          name: 'Gate',
          cost: '50',
          price: '85',
        });
        /** A record as it stands: its last change says its revision. */
        const now = async (recordId: string) => ({
          recordId,
          revision: Number(
            (
              await pool.query<{ revision: string }>(
                `SELECT max(revision)::text AS revision FROM platform.trust_business_change_documents WHERE record_id=$1`,
                [recordId],
              )
            ).rows[0]!.revision,
          ),
        });
        await w.edit('custom_quote', quote, { price: '90' }, 'buyer');
        // The owner may change the rule of a type only while no record of it
        // is in use, so these are put away first.
        for (const recordId of [quote.recordId, ...live.map((one) => one.id)])
          await w.archive('custom_quote', await now(recordId), 'manager');
        const { service, close } = await openCustomizeService({
          databaseUrl: databaseUrlOf(pool.options),
          tenantSlug: 'order-entry',
          compiledApplication: release as never,
        });
        try {
          const field = (name: string) => `${NS}:field.custom_quote_${name}`;
          const drafted = await service.draft(
            {
              kind: 'addDerivedValue',
              schemaVersion: 'v6',
              entity: QUOTE,
              value: {
                kind: 'derived',
                fieldId: field('price'),
                expression: {
                  kind: 'arithmetic',
                  operator: 'multiply',
                  left: { kind: 'field', fieldId: field('cost') },
                  right: { kind: 'decimalLiteral', value: '1.6' },
                },
              },
            },
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          assert.equal(
            (await service.activate(drafted.patchId)).status,
            'activated',
          );
        } finally {
          await close();
        }
        const typed = [
          [BEN, 'Archived', '', ''],
          [ANNA, 'Price', '85', '90'],
          [ANNA, 'Created', '', ''],
        ];
        const before = await w.rows(QUOTE, quote.recordId);
        assert.deepEqual(before.cells, typed);
        assert.deepEqual(before.notes, []);

        // Back in use, and its cost changed: the price is worked out now.
        await w.restore('custom_quote', await now(quote.recordId), 'manager');
        await w.edit(
          'custom_quote',
          await now(quote.recordId),
          { cost: '60' },
          'manager',
        );
        const after = await w.rows(QUOTE, quote.recordId);
        assert.deepEqual(after.cells, [
          [BEN, 'Cost', '50', '60'],
          [BEN, 'Restored', '', ''],
          ...typed,
        ]);
        assert.deepEqual(after.notes, [
          'Values worked out from others changed with them and are not listed.',
        ]);
      },
    );
  }, release);
});
