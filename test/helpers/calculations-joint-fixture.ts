/**
 * CALCULATIONS-JOINT-1: one owner-built Order with lines that uses both
 * packets at once: formulas through a link (the client's discount), over the
 * totals of its lines and over header numbers; a measured quantity on the
 * order and on its lines; and approved calculations on the order.
 *
 *   order  Basis            = Factor x Count
 *          Linked discount  = [Client].[Discount percent]
 *          Lines total      = sum([Lines].[Charge])
 *          Discounted total = Lines total x (100 - Linked discount)   (admitted form)
 *          Rated total      = sum([Lines].[Charge]) x Rate            (Rate: block)
 *          Band discount    = Band x [Client].[Discount percent]      (Band: block)
 *   line   Net price        = Unit price x the order's Factor
 *          Extended         = Net price x the order's Count
 *          Charge           = Extended x (100 - the order's Linked discount) x 0.01
 *          Surcharged       = Extended + the order's Surcharge        (Surcharge: block)
 *
 * The Surcharge and Band calculations read Lines total, so a line write runs
 * them. Orders are a test case only; every block is general (rule 17).
 */
import assert from 'node:assert/strict';

import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import type { Authored } from './line-totals-fixture.js';
import { derived, headerPath } from './linked-reads-s2-fixture.js';
import {
  fixedEntry,
  fixedEntryFields,
  measuredFixture,
} from './measured-entry-fixture.js';

export const NS = 'northstar.app';
export const ORDER = `${NS}:entity.custom_joint_order`;
export const ORDER_LINES = `${NS}:entity.custom_joint_order_lines`;
export const ORDER_PARENT = `${NS}:relation.custom_joint_order_lines_parent`;
export const ORDER_CLIENT = `${NS}:relation.custom_joint_order_joint_client`;
const JOINT_CLIENT = `${NS}:entity.custom_joint_client`;
export const of = (slug: string) => `${NS}:field.custom_joint_order_${slug}`;
export const olf = (slug: string) =>
  `${NS}:field.custom_joint_order_lines_${slug}`;
export const cf = (slug: string) => `${NS}:field.custom_joint_client_${slug}`;

/**
 * The base unit. Release verification searches for it among generated names
 * of the letters a to p, so a code such as KG can be found there by chance.
 */
export const ORDER_UNIT = 'STONE';

const decimal = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
});
const field = (fieldId: string) => ({ kind: 'field', fieldId });
const literal = (value: string) => ({ kind: 'decimalLiteral', value });
const arithmetic = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const times = arithmetic.bind(null, 'multiply');
const LINES_SUM = { kind: 'value', label: 'Sum of Charge (Lines)' };

const TYPES = [
  {
    kind: 'addRecordType',
    label: 'Joint client',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, decimal('Discount percent')],
  },
  {
    kind: 'addRecordType',
    label: 'Joint order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      decimal('Factor'),
      decimal('Count'),
      decimal('Basis'),
      decimal('Grade', 0),
      decimal('Rate'),
      decimal('Surcharge'),
      decimal('Band', 0),
      decimal('Linked discount'),
      decimal('Lines total'),
      decimal('Discounted total'),
      decimal('Rated total'),
      decimal('Band discount'),
    ],
  },
  {
    kind: 'addLink',
    entity: ORDER,
    label: 'Joint client',
    target: JOINT_CLIENT,
    required: false,
  },
  {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [{ label: 'Name', type: 'text' }, decimal('Unit price')],
  },
  // A record type or line table is drafted with at most 24 fields.
  ...[ORDER, ORDER_LINES].flatMap((entity) =>
    fixedEntryFields().map((entry) => ({
      kind: 'addField',
      entity,
      field: entry,
    })),
  ),
];
const FORMULAS = [
  ...['Net price', 'Extended', 'Charge', 'Surcharged'].map((label) => ({
    kind: 'addField',
    entity: ORDER_LINES,
    field: decimal(label),
  })),
  // The order reads its own Factor and Count, so release verification writes
  // small ones: it fills a number only the lines read with up to nine digits,
  // and two of those overflow the line's chained product.
  derived(ORDER, of('basis'), times(field(of('factor')), field(of('count')))),
  derived(
    ORDER,
    of('linked_discount'),
    headerPath(cf('discount_percent'), ORDER_CLIENT),
  ),
  derived(
    ORDER_LINES,
    olf('net_price'),
    times(field(olf('unit_price')), headerPath(of('factor'), ORDER_PARENT)),
  ),
  derived(
    ORDER_LINES,
    olf('extended'),
    times(field(olf('net_price')), headerPath(of('count'), ORDER_PARENT)),
  ),
  derived(
    ORDER_LINES,
    olf('charge'),
    times(
      times(
        field(olf('extended')),
        arithmetic(
          'subtract',
          literal('100'),
          headerPath(of('linked_discount'), ORDER_PARENT),
        ),
      ),
      literal('0.01'),
    ),
  ),
  derived(
    ORDER_LINES,
    olf('surcharged'),
    arithmetic(
      'add',
      field(olf('extended')),
      headerPath(of('surcharge'), ORDER_PARENT),
    ),
  ),
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Sum of Charge (Lines)',
      relationId: ORDER_PARENT,
      operator: 'sum',
      aggregandFieldId: olf('charge'),
    },
  },
  derived(ORDER, of('lines_total'), LINES_SUM),
  derived(
    ORDER,
    of('discounted_total'),
    times(
      times(
        field(of('lines_total')),
        arithmetic('subtract', literal('100'), field(of('linked_discount'))),
      ),
      literal('0.01'),
    ),
  ),
  derived(ORDER, of('rated_total'), times(LINES_SUM, field(of('rate')))),
  derived(
    ORDER,
    of('band_discount'),
    times(field(of('band')), headerPath(cf('discount_percent'), ORDER_CLIENT)),
  ),
];

/** One whole-number input, one whole-number output, used on the order. */
export function orderBlock(block: {
  readonly id: string;
  readonly label: string;
  readonly reads: string;
  readonly decimals?: number;
  readonly sets: string;
  readonly body: string;
  readonly examples: readonly (readonly [number, number])[];
}): LogicBlockDefinition {
  return LogicBlockDefinitionSchema.parse({
    logicBlockId: block.id,
    label: block.label,
    description: `${block.label}, from one number of the order.`,
    inputs: [{ key: 'from', label: 'Reads', type: 'integer' }],
    outputs: [{ key: 'value', label: 'Gives', type: 'integer' }],
    body: block.body,
    examples: block.examples.map(([from, value]) => ({
      label: `From ${String(from)}`,
      input: { from },
      output: { value },
    })),
    uses: [
      {
        entityId: ORDER,
        inputs: [
          {
            port: 'from',
            fieldId: block.reads,
            ...(block.decimals ? { decimals: block.decimals } : {}),
          },
        ],
        sets: [{ port: 'value', fieldId: block.sets, when: 'always' }],
        guards: [],
      },
    ],
  });
}

/** Rate = Grade + 1: a calculation whose input no formula reads. */
export const GRADE_RATE = orderBlock({
  id: 'joint-grade-rate',
  label: 'Grade rate',
  reads: of('grade'),
  sets: of('rate'),
  body: 'return { value: input.from + 1 };',
  examples: [[1, 2]],
});
/** Surcharge 5 from 1000.00 of lines; the lines read the surcharge (M5). */
export const VOLUME_SURCHARGE = orderBlock({
  id: 'joint-volume-surcharge',
  label: 'Volume surcharge',
  reads: of('lines_total'),
  decimals: 2,
  sets: of('surcharge'),
  body: 'return { value: input.from >= 100000 ? 5 : 0 };',
  examples: [
    [0, 0],
    [100000, 5],
  ],
});
/** Band 2 for 500.00 to 700.00 of lines; a formula reads Band and the link. */
export const VOLUME_BAND = orderBlock({
  id: 'joint-volume-band',
  label: 'Volume band',
  reads: of('lines_total'),
  decimals: 2,
  sets: of('band'),
  body: 'return { value: input.from >= 50000 && input.from < 70000 ? 2 : 1 };',
  examples: [
    [0, 1],
    [50000, 2],
  ],
});

export function applyJoint(authored: Authored, members: readonly unknown[]) {
  return customization.applyCustomizationPatches(
    authored,
    members.map((member) =>
      customization.CustomizationPatchSchema.parse(member),
    ),
  );
}

/** The Order package, its quantity entries in stones, and the blocks. */
export function jointAuthored(
  blocks: readonly LogicBlockDefinition[] = [
    GRADE_RATE,
    VOLUME_SURCHARGE,
    VOLUME_BAND,
  ],
) {
  const base = measuredFixture(true).authored;
  const typed = applyJoint(base, TYPES);
  assert.ok(typed.status === 'applied', JSON.stringify(typed));
  const types = typed.authored as Authored;
  const entries = [
    fixedEntry(types, 'joint_order', ORDER_UNIT),
    fixedEntry(types, 'joint_order_lines', ORDER_UNIT),
  ] as const;
  // The evidence nobody types leaves the line editor (at most fifteen fields).
  const evidence = new Set(Object.values(entries[1].evidence));
  for (const surface of types.surfaces as Authored[])
    if (surface.documentEditor?.parentRelationId === ORDER_PARENT)
      surface.documentEditor.lineFields = (
        surface.documentEditor.lineFields as { fieldId: string }[]
      ).filter((entry) => !evidence.has(entry.fieldId));
  const result = applyJoint(types, FORMULAS);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  authored.quantityEntries = [...entries];
  if (blocks.length)
    authored.logicBlocks = blocks.map((block) => ({
      ...block,
      compiled: compileLogicBlock(block),
    }));
  return { authored, order: entries[0], line: entries[1] };
}
