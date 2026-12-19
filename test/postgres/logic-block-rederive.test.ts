// postgres-suite: postgres-111 (estimate 120 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, header-driven line re-derivation: an
 * approved logic block used on a LINE type reads the line's derived value
 * (quantity required = quantity per x the header quantity, G16-LINKED-READS-S2)
 * and sets an ordinary line field (the issue quantity, with a tenth more for
 * scrap), guarded by a bound on the quantity required. A header edit that
 * re-derives its lines runs the block on each re-derived line inside the same
 * transaction (`rederiveLine` -> `prepareMutationOnClient` ->
 * `applyLogicBlocksToWrite`): the calculated field follows the new derived
 * value, and a re-derivation past the guard refuses the header edit whole.
 *
 * Rental is a test case only: every block is general (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  contractType,
  h,
  l,
  lineTable,
  patchedAuthored,
  rentalApplication,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import {
  CONTRACT,
  LINES,
  MEMBERS,
  PARENT,
  QUANTITY,
  QUANTITY_PER,
  REQUIRED,
} from '../helpers/linked-reads-s2-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { withoutDocumentPosting } from '../helpers/without-document-posting.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';

/** The ordinary line field the block sets. */
const ISSUE = l('issue_quantity');

const ISSUE_BLOCK = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'line-issue-quantity',
  label: 'Line issue quantity',
  description:
    'Issues the quantity required plus a tenth for scrap (rounded up to the hundredth); a line may require at most 100.',
  inputs: [
    { key: 'required', label: 'Required (hundredths)', type: 'integer' },
  ],
  outputs: [
    { key: 'issue', label: 'Issue quantity (hundredths)', type: 'integer' },
    { key: 'allowed', label: 'Within the limit', type: 'boolean' },
  ],
  body: 'return { issue: input.required + Math.ceil(input.required / 10), allowed: input.required <= 10000 };',
  examples: [
    {
      label: 'Ten required',
      input: { required: 1000 },
      output: { issue: 1100, allowed: true },
    },
    {
      label: 'A hundred and fifty required',
      input: { required: 15000 },
      output: { issue: 16500, allowed: false },
    },
  ],
  uses: [
    {
      entityId: LINES,
      inputs: [{ port: 'required', fieldId: REQUIRED, decimals: 2 }],
      sets: [
        {
          port: 'issue',
          fieldId: ISSUE,
          when: 'always',
          decimals: 2,
          minimum: 0,
        },
      ],
      guards: [{ port: 'allowed', message: 'A line may require at most 100.' }],
    },
  ],
});

/**
 * The S2 fixture's header and line patches, the line table with one more
 * ordinary field (the issue quantity), the S2 derived values, and the block.
 */
function rederiveAuthored(): Authored {
  patchedAuthored();
  const base = withoutCapabilityMoves(
    withoutCommerceReaders(
      withoutDocumentPosting(
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
        ) as Record<string, unknown>,
      ),
    ),
  );
  const result = customization.applyCustomizationPatches(
    base,
    [
      {
        ...contractType,
        fields: [
          ...contractType.fields,
          { label: 'Quantity', type: 'decimal', scale: 2 },
          { label: 'Planned', type: 'decimal', scale: 2 },
          {
            label: 'Cost rate',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
          },
        ],
      },
      {
        ...lineTable,
        fields: [
          ...lineTable.fields,
          { label: 'Quantity per', type: 'decimal', scale: 2 },
          { label: 'Required', type: 'decimal', scale: 2 },
          { label: 'Planned required', type: 'decimal', scale: 2 },
          { label: 'Issue quantity', type: 'decimal', scale: 2 },
        ],
      },
      ...MEMBERS,
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  return {
    ...authored,
    logicBlocks: [{ ...ISSUE_BLOCK, compiled: compileLogicBlock(ISSUE_BLOCK) }],
  } as Authored;
}

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId: string) =>
  `north_star_module.${physicalNameFor('table', entityId)}`;
const column = (fieldId: string) => physicalNameFor('column', fieldId);

test(
  'a header edit that re-derives a line recomputes its calculated field and meets its guard',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'logic-block-rederive',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = rederiveAuthored();
        const runtime = await startRuntime(
          databaseUrl,
          'logic-block-rederive',
          {
            compiledApplication: rentalApplication(
              authored,
              customization.customPermissionBindings(authored),
            ),
          },
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const header = async (quantity: string) => {
            const result = await world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [h('name')]: 'Work order',
                [h('currency')]: 'USD',
                [QUANTITY]: quantity,
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          let number = 0;
          const addLine = async (headerId: string, per: string) => {
            const result = await world.invoke(
              'custom_rental_contract_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [l('line_number')]: String(++number),
                  [l('item')]: 'Steel',
                  [QUANTITY_PER]: per,
                  // Typed, but the block sets it on every save.
                  [ISSUE]: '1',
                },
                relations: { [PARENT]: headerId },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const lineRows = async (ids: readonly string[]) =>
            Promise.all(
              ids.map(async (recordId) => {
                const row = await pool.query<Record<string, unknown>>(
                  `SELECT ${column(REQUIRED)}::text AS required,
                          ${column(ISSUE)}::text AS issue,
                          revision
                     FROM ${table(LINES)} WHERE record_id = $1`,
                  [recordId],
                );
                return [
                  canonical(row.rows[0]?.required ?? null),
                  canonical(row.rows[0]?.issue ?? null),
                  Number(row.rows[0]?.revision),
                ];
              }),
            );
          const headerRow = async (recordId: string) => {
            const row = await pool.query<Record<string, unknown>>(
              `SELECT ${column(QUANTITY)}::text AS quantity, revision
                 FROM ${table(CONTRACT)} WHERE record_id = $1`,
              [recordId],
            );
            return [
              canonical(row.rows[0]?.quantity ?? null),
              Number(row.rows[0]?.revision),
            ];
          };
          const editHeader = async (recordId: string, quantity: string) => {
            const current = await world.read(
              'custom_rental_contract',
              recordId,
            );
            return world.invoke('custom_rental_contract_update', {
              recordId,
              expectedRevision: current.revision,
              patch: { [QUANTITY]: quantity },
            });
          };

          // On create, the block reads the derived quantity required.
          const order = await header('10');
          const ids = [
            (await addLine(order.recordId, '1')).recordId,
            (await addLine(order.recordId, '2')).recordId,
          ];
          assert.deepEqual(await lineRows(ids), [
            ['10', '11', 1],
            ['20', '22', 1],
          ]);

          // A header edit re-derives each line; the block recomputes the
          // calculated field from the new derived value in the same commit.
          const edited = await editHeader(order.recordId, '4');
          assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
          assert.deepEqual(
            await lineRows(ids),
            [
              ['4', '4.4', 2],
              ['8', '8.8', 2],
            ],
            'a re-derived line kept a stale calculated value',
          );
          const settledHeader = await headerRow(order.recordId);
          assert.equal(settledHeader[0], '4');

          // A header edit that would re-derive a line past the guard is
          // refused whole; neither the header nor any line changes.
          await assert.rejects(
            () => editHeader(order.recordId, '60'),
            (error: { code?: string; message?: string }) => {
              assert.equal(
                error.code,
                'MODULE_LOGIC_GUARD_REFUSED',
                'line re-derivation skipped the guard',
              );
              assert.equal(error.message, 'A line may require at most 100.');
              return true;
            },
            'line re-derivation skipped the guard',
          );
          assert.deepEqual(
            await headerRow(order.recordId),
            settledHeader,
            'line re-derivation skipped the guard',
          );
          assert.deepEqual(
            await lineRows(ids),
            [
              ['4', '4.4', 2],
              ['8', '8.8', 2],
            ],
            'line re-derivation skipped the guard',
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
