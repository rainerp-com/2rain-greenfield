// postgres-suite: postgres-113 (estimate 100 s)
/**
 * SANDBOXED-LOGIC-2 third review on PostgreSQL: an approved calculation that
 * sets a line's measured quantity (the entered amount and its unit), on a
 * line type that also carries a two-step formula chain:
 *
 *   Required   = Quantity per x the header's Quantity      (block input)
 *   Net price  = Unit price x the header's Factor          (header-derived)
 *   Amount     = Net price x the entered amount            (block-set)
 *
 * The block packs the required count: by the each below twelve, by the box
 * of twelve from twelve. The base quantity and its evidence follow the
 * block's entered amount and unit through the platform's own conversion
 * (review follow-up 2: the quantity entry is prepared again after the block,
 * on create and on an edit). A formula may not read the base quantity of an
 * entry whose base unit its header names (`invalidQuantityEntry`, the
 * compiler refuses it), so the amount reads the entered amount the block
 * sets. A header edit that changes both the Factor and the Quantity
 * re-derives the line (review L-A): the stored amount is the NEW net price
 * times the NEW entered amount, never the old net price times the new
 * amount. Each assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 *
 * Packing is a test case only: every block is general (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  rentalApplication,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import { derived, headerPath } from '../helpers/linked-reads-s2-fixture.js';
import { measuredTemplateFixture } from '../helpers/measured-entry-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app';
const HEADER = `${NS}:entity.custom_specification`;
const LINES = `${NS}:entity.custom_specification_lines`;
const hf = (slug: string) => `${NS}:field.custom_specification_${slug}`;
const lf = (slug: string) => `${NS}:field.custom_specification_lines_${slug}`;
const QUANTITY = hf('quantity');
const FACTOR = hf('factor');
const QUANTITY_PER = lf('quantity_per');
const REQUIRED = lf('required');
const UNIT_PRICE = lf('unit_price');
const NET_PRICE = lf('net_price');
const AMOUNT = lf('amount');

const times = (left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
const field = (fieldId: string) => ({ kind: 'field', fieldId });

/** Review L-A: the re-derived line kept the old net price in its amount. */
const STALE_CHAIN =
  'a re-derived line stored its amount from the old header-derived net price';
/** Review follow-up 2: the quantity entry was not prepared after the block. */
const STALE_BASE =
  'the base quantity did not follow the quantity a calculation set';

function quantityAuthored() {
  const { authored: measured, entry } = measuredTemplateFixture();
  const parent = entry.owner!.relationId;
  // A line editor shows at most fifteen fields and the quantity entry uses
  // thirteen; its nine evidence fields are platform outputs nobody types, so
  // the fixture takes them off the editor (they stay on the line) to make
  // room for the five fields this scenario adds.
  const evidence = new Set(Object.values(entry.evidence));
  for (const surface of measured.surfaces as Authored[]) {
    const editor = surface.documentEditor as Authored | undefined;
    if (editor?.parentRelationId === parent)
      editor.lineFields = (editor.lineFields as { fieldId: string }[]).filter(
        (f) => !evidence.has(f.fieldId),
      );
  }
  const decimal = (label: string) => ({ label, type: 'decimal', scale: 2 });
  const result = customization.applyCustomizationPatches(
    measured,
    [
      ...[decimal('Quantity'), decimal('Factor')].map((f) => ({
        kind: 'addField',
        entity: HEADER,
        field: f,
      })),
      ...[
        decimal('Quantity per'),
        decimal('Required'),
        decimal('Unit price'),
        decimal('Net price'),
        decimal('Amount'),
      ].map((f) => ({ kind: 'addField', entity: LINES, field: f })),
      derived(
        LINES,
        REQUIRED,
        times(field(QUANTITY_PER), headerPath(QUANTITY, parent)),
      ),
      derived(
        LINES,
        NET_PRICE,
        times(field(UNIT_PRICE), headerPath(FACTOR, parent)),
      ),
      derived(
        LINES,
        AMOUNT,
        times(field(NET_PRICE), field(entry.enteredFieldId)),
      ),
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const block = LogicBlockDefinitionSchema.parse({
    logicBlockId: 'line-pack-size',
    label: 'Line pack size',
    description:
      'Packs the required count (rounded up): by the each below twelve, by the box of twelve from twelve.',
    inputs: [
      { key: 'required', label: 'Required (hundredths)', type: 'integer' },
    ],
    outputs: [
      { key: 'count', label: 'Entered count', type: 'integer' },
      { key: 'unit', label: 'Entered unit', type: 'text' },
    ],
    body: 'const each = Math.ceil(input.required / 100); return each >= 12 ? { count: Math.ceil(each / 12), unit: "BOX" } : { count: each, unit: "EA" };',
    examples: [
      {
        label: 'Six required',
        input: { required: 600 },
        output: { count: 6, unit: 'EA' },
      },
      {
        label: 'Twenty-four required',
        input: { required: 2400 },
        output: { count: 2, unit: 'BOX' },
      },
    ],
    uses: [
      {
        entityId: LINES,
        inputs: [{ port: 'required', fieldId: REQUIRED, decimals: 2 }],
        sets: [
          {
            port: 'count',
            fieldId: entry.enteredFieldId,
            when: 'always',
            decimals: 0,
          },
          { port: 'unit', fieldId: entry.enteredCodeId, when: 'always' },
        ],
        guards: [],
      },
    ],
  });
  const authored = {
    ...(result.authored as Authored),
    logicBlocks: [{ ...block, compiled: compileLogicBlock(block) }],
  } as Authored;
  return { authored, bindings: result.permissionBindings, entry, parent };
}

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId: string) =>
  `north_star_module.${physicalNameFor('table', entityId)}`;
const column = (fieldId: string) => physicalNameFor('column', fieldId);

test(
  'a calculation that sets a line quantity: the base follows it on create and edit, and a header re-derivation stores the new chain',
  { timeout: 900_000 },
  async () => {
    const { authored, bindings, entry: b, parent } = quantityAuthored();
    await withEphemeralPostgres(
      'logic-block-quantity-entry',
      async ({ connection, pool }) => {
        const tenantSlug = 'logic-block-quantity-entry';
        const compiledApplication = rentalApplication(authored, bindings);
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, tenantSlug, 'production');
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
            true,
          ),
        );
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, tenantSlug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const u = b.unit,
            c = b.conversion;
          const unit = async (code: string) => {
            const created = await world.invoke('custom_measure_create', {
              recordId: randomUUID(),
              values: {
                [u.labelId]: code,
                [u.codeId]: code,
                [u.placesId]: '0',
              },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return created.readBack!.recordId;
          };
          const each = await unit('EA');
          const box = await unit('BOX');
          const ratio = await world.invoke('custom_ratio_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            relations: { [c.fromRelationId]: box, [c.toRelationId]: each },
            values: {
              [`${NS}:field.custom_ratio_name`]: 'Box of twelve',
              [c.numeratorId]: '12',
              [c.denominatorId]: '1',
            },
          });
          assert.equal(ratio.outcome, 'succeeded', JSON.stringify(ratio));

          const header = await world.invoke('custom_specification_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [hf('name')]: 'Order',
              [b.owner!.baseCodeId]: 'EA',
              [QUANTITY]: '2',
              [FACTOR]: '1.5',
            },
          });
          assert.equal(header.outcome, 'succeeded', JSON.stringify(header));
          const headerId = header.readBack!.recordId;

          const lineRow = async (recordId: string) => {
            const row = await pool.query<Record<string, unknown>>(
              `SELECT ${[
                REQUIRED,
                b.enteredFieldId,
                b.enteredCodeId,
                b.fieldId,
                b.baseCodeId,
                b.evidence.numerator,
                b.evidence.denominator,
                NET_PRICE,
                AMOUNT,
              ]
                .map((id, i) => `${column(id)}::text AS c${i}`)
                .join(', ')}
                 FROM ${table(LINES)} WHERE record_id = $1`,
              [recordId],
            );
            const r = row.rows[0] ?? {};
            return {
              required: canonical(r.c0 ?? null),
              entered: canonical(r.c1 ?? null),
              unit: r.c2 ?? null,
              base: canonical(r.c3 ?? null),
              baseUnit: r.c4 ?? null,
              ratio: `${String(r.c5 ?? null)}/${String(r.c6 ?? null)}`,
              net: canonical(r.c7 ?? null),
              amount: canonical(r.c8 ?? null),
            };
          };

          // Create: Required 3 x 2 = 6 -> 6 EA; base 6 EA; Net 10 x 1.5 =
          // 15; Amount 15 x 6 = 90. The clerk types no quantity.
          const lineId = randomUUID();
          const created = await world.invoke(
            'custom_specification_lines_create',
            {
              recordId: lineId,
              legalEntityId: COMPANY,
              values: {
                [lf('line_number')]: '1',
                [lf('name')]: 'Bolts',
                [QUANTITY_PER]: '3',
                [UNIT_PRICE]: '10',
              },
              relations: { [parent]: headerId },
            },
          );
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          assert.deepEqual(
            await lineRow(lineId),
            {
              required: '6',
              entered: '6',
              unit: 'EA',
              base: '6',
              baseUnit: 'EA',
              ratio: '1/1',
              net: '15',
              amount: '90',
            },
            STALE_BASE,
          );

          // Edit: Quantity per 3 -> 12 makes Required 24 -> 2 BOX; the base
          // is converted (24 EA, ratio 12/1); Amount 15 x 2 = 30.
          const edit = async (patch: Record<string, string>) => {
            const current = await world.read(
              'custom_specification_lines',
              lineId,
            );
            const result = await world.invoke(
              'custom_specification_lines_update',
              {
                recordId: lineId,
                expectedRevision: current.revision,
                patch,
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          await edit({ [QUANTITY_PER]: '12' });
          assert.deepEqual(
            await lineRow(lineId),
            {
              required: '24',
              entered: '2',
              unit: 'BOX',
              base: '24',
              baseUnit: 'EA',
              ratio: '12/1',
              net: '15',
              amount: '30',
            },
            STALE_BASE,
          );
          // And back: Quantity per 12 -> 3 makes Required 6 -> 6 EA.
          await edit({ [QUANTITY_PER]: '3' });
          assert.deepEqual(
            await lineRow(lineId),
            {
              required: '6',
              entered: '6',
              unit: 'EA',
              base: '6',
              baseUnit: 'EA',
              ratio: '1/1',
              net: '15',
              amount: '90',
            },
            STALE_BASE,
          );

          // Review L-A: one header edit changes the Factor (Net price 15 ->
          // 20) and the Quantity (Required 6 -> 24, so the block packs 2
          // BOX, base 24). Amount = 20 x 2 = 40, never 15 x 2 = 30.
          const current = await world.read('custom_specification', headerId);
          const headerEdit = await world.invoke('custom_specification_update', {
            recordId: headerId,
            expectedRevision: current.revision,
            patch: { [QUANTITY]: '8', [FACTOR]: '2' },
          });
          assert.equal(
            headerEdit.outcome,
            'succeeded',
            JSON.stringify(headerEdit),
          );
          assert.deepEqual(
            await lineRow(lineId),
            {
              required: '24',
              entered: '2',
              unit: 'BOX',
              base: '24',
              baseUnit: 'EA',
              ratio: '12/1',
              net: '20',
              amount: '40',
            },
            STALE_CHAIN,
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
