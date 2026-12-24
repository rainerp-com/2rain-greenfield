// postgres-suite: postgres-233 (estimate 128 s)
/**
 * BATCH-267, what COMPANY-RULES-1 and MANY-MAKERS-1 could not show alone: a
 * hire has two buttons that make an Extra charge, one from its parts and one
 * from its washing, and the company's rule asks for the washing. A charge of
 * 60.00 for parts stands already. The rule's 150.00 is still made, once, and
 * when the rule asks for nothing the page never advises to remove the parts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import {
  CHARGE,
  chargeStep,
  cleaningRule,
  HIRE,
  proposed,
  RETURNED_OP,
} from '../helpers/company-rule-fixture.js';
import {
  customerAChanges,
  customerARelease,
  hirePresses,
  RAISE_OP,
} from '../helpers/company-rule-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `northstar.app:${local}`;
const field = (local: string) => id(`field.custom_${local}`);
const parent = (table: string) => id(`relation.custom_${table}_parent`);

const table = (entity: string, label: string) => ({
  kind: 'addLineTable',
  entity,
  label,
  fields: [
    { label: 'What', type: 'text' },
    { label: 'Amount', type: 'decimal', scale: 2 },
  ],
});
const button = (label: string, lines: string) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: HIRE,
  target: {
    kind: 'create',
    entity: CHARGE,
    backLink: id('relation.custom_extra_charge_hire'),
    header: [
      { from: field('hire_name'), to: field('extra_charge_name') },
      { from: field('hire_currency'), to: field('extra_charge_currency') },
      {
        from: id('relation.custom_hire_client'),
        to: id('relation.custom_extra_charge_client'),
      },
    ],
    lines: {
      from: parent(lines),
      to: parent('extra_charge_lines'),
      map: ['what', 'amount'].map((one) => ({
        from: field(`${lines}_${one}`),
        to: field(`extra_charge_lines_${one}`),
      })),
    },
    repeat: 'once',
  },
});

/** A's application without the button that copies no lines: that one stands for
 * every other button of the hire, so it is never beside a second one. */
const own = () =>
  customerAChanges().map((change) => {
    const set = change as unknown as {
      patches?: { kind: string; label?: string }[];
    };
    return set.patches
      ? {
          ...change,
          patches: set.patches.filter(
            ({ label }) => label !== 'Raise cleaning charge',
          ),
        }
      : change;
  }) as ReturnType<typeof customerAChanges>;

/** The two buttons in place of the one the example draws. */
function release() {
  const more = [
    table(CHARGE, 'Lines'),
    table(HIRE, 'Parts'),
    table(HIRE, 'Washing'),
    button('Charge parts', 'hire_lines'),
    button('Charge washing', 'hire_washing'),
  ];
  const { authored } = customerARelease(more, own());
  const operationOf = (label: string) =>
    (
      authored.documentGenerations as { label: string; operationId: string }[]
    ).find((one) => one.label === label)!.operationId;
  const washing = operationOf('Charge washing');
  const { step } = chargeStep() as { step: Record<string, unknown> };
  return {
    parts: operationOf('Charge parts'),
    washing,
    compiled: customerARelease(
      [
        ...more,
        cleaningRule({
          steps: [
            proposed('charge', washing, {
              operationKind: step.operationKind,
            }),
          ],
        }),
      ],
      own(),
    ).compiled,
  };
}

test(
  'a rule asks for its own button’s charge: the one another button made neither stops it nor is named',
  { timeout: 900_000 },
  async () => {
    const { compiled, parts, washing } = release();
    assert.notEqual(washing, RAISE_OP);
    await withEphemeralPostgres(
      'company-rule-two-buttons',
      async ({ connection, pool }) => {
        const { user, host, port, database } = connection;
        const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
        const runtime = await openComposedApplicationRuntime({
          compiledApplication: compiled as never,
          databaseUrl,
          tenantSlug: 'rule-two',
        });
        try {
          const world = worldOver(
            runtime,
            String(database),
            databaseUrl,
            'rule-two',
          );
          const a = hirePresses(
            runtime as never,
            world,
            pool,
            runtime.identity.tenantId,
          );
          const client = (
            await world.invoke('custom_client_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [field('client_name')]: 'Acme' },
            })
          ).readBack!.recordId;
          const hire = async (name: string, hours: string) => {
            const { recordId } = await world.create(
              'custom_hire',
              { name, hours_used: hours, currency: 'CAD' },
              { client },
            );
            for (const [lines, what, amount] of [
              ['custom_hire_lines', 'Filter', '60'],
              ['custom_hire_washing', 'Wash', '150'],
            ] as const)
              await world.create(
                lines,
                { line_number: '1', what, amount },
                { parent: recordId },
              );
            await world.invoke(parts.replace(id('operation.'), ''), {
              recordId,
              expectedRevision: (await world.read('custom_hire', recordId))
                .revision,
            });
            return recordId;
          };
          const amounts = async (recordId: string) => {
            const { rows } = await pool.query<{ button: string }>(
              `SELECT operation_id AS button FROM platform.docgen_raised_records
                WHERE source_record_id=$1 AND released_at IS NULL ORDER BY raised_at`,
              [recordId],
            );
            return rows.map(({ button }) => button);
          };

          const over = await hire('H-over', '251');
          assert.deepEqual(await amounts(over), [parts]);
          const shown = await a.page('custom_hire', RETURNED_OP, over);
          assert.equal(shown.statusCode, 200, shown.html);
          assert.match(shown.text, /asks for “Charge washing”/u);
          assert.doesNotMatch(
            shown.text,
            /from an earlier press still stands/u,
          );
          assert.ok((await shown.confirm()).statusCode < 400);
          assert.deepEqual(
            await amounts(over),
            [parts, washing],
            'the parts charge kept the washing from being charged',
          );
          // Reopened: now its own charge stands, and no second one is made.
          await world.invoke('custom_hire_action_reopen', {
            recordId: over,
            expectedRevision: (await world.read('custom_hire', over)).revision,
          });
          const again = await a.page('custom_hire', RETURNED_OP, over);
          assert.match(again.text, /from an earlier press still stands/u);
          assert.ok((await again.confirm()).statusCode < 400);
          assert.deepEqual(await amounts(over), [parts, washing]);

          const under = await hire('H-under', '249');
          const less = await a.page('custom_hire', RETURNED_OP, under);
          assert.match(less.text, /nothing to add\./u);
          assert.doesNotMatch(
            less.text,
            /still stands|Open it to remove it/u,
            'the page advises to remove what another button made',
          );
          assert.ok((await less.confirm()).statusCode < 400);
          assert.deepEqual(await amounts(under), [parts]);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
