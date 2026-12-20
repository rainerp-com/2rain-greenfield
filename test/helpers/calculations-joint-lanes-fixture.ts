/**
 * CALCULATIONS-JOINT-1 round 2: the writes of the Order fixture that were
 * still unproven, and the lanes merged after it (priced lines).
 *
 *   job    Linked percent  = [Client].[Discount percent]   (no line reads it)
 *          Lines total     = sum([Lines].[Net])
 *          Pieces          (entered quantity) set by a block from Lines total
 *   line   Net             = Count x Unit price
 *          Amount          = Count x List price, less Percent off (pricing)
 *          Percent off     set by a block from Tier
 *   kit    Linked pieces   = Pieces (base) + [Client].[Discount percent]
 *          Lines total, Pieces and the block as on the job
 *
 * Approval refuses the kit's calculation (a line write would read the linked
 * record again); the fixture installs it to prove the write refuses it too.
 * Jobs and kits are test cases only; every block is general (rule 17).
 */
import assert from 'node:assert/strict';

import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { applyJoint, NS, ORDER_UNIT } from './calculations-joint-fixture.js';
import type { Authored } from './line-totals-fixture.js';
import { derived, headerPath } from './linked-reads-s2-fixture.js';
import {
  fixedEntry,
  fixedEntryFields,
  measuredFixture,
} from './measured-entry-fixture.js';

export const LANE_UNIT = ORDER_UNIT;
const CLIENT = `${NS}:entity.custom_joint_client`;
export const clientField = (slug: string) =>
  `${NS}:field.custom_joint_client_${slug}`;
export type LaneType = 'joint_job' | 'joint_kit';
const entity = (type: string) => `${NS}:entity.custom_${type}`;
export const laneField = (type: string, slug: string) =>
  `${NS}:field.custom_${type}_${slug}`;
export const laneParent = (type: LaneType) =>
  `${NS}:relation.custom_${type}_lines_parent`;
export const laneClient = (type: LaneType) =>
  `${NS}:relation.custom_${type}_joint_client`;
export const JOB_LINES = entity('joint_job_lines');

const decimal = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
});
const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'USD' },
});
const field = (fieldId: string) => ({ kind: 'field', fieldId });
const arithmetic = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});

const typeOf = (type: LaneType, label: string, linked: string) => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      decimal('Lines total'),
      decimal(linked, 9),
    ],
  },
  {
    kind: 'addLink',
    entity: entity(type),
    label: 'Joint client',
    target: CLIENT,
    required: false,
  },
  {
    kind: 'addLineTable',
    entity: entity(type),
    label: 'Lines',
    fields: [
      { label: 'Name', type: 'text' },
      decimal('Count', 0),
      decimal('Unit price'),
      decimal('Net'),
      ...(type === 'joint_job'
        ? [
            decimal('Tier', 0),
            decimal('Percent off'),
            money('List price'),
            money('Amount'),
          ]
        : []),
    ],
  },
  ...fixedEntryFields().map((entry) => ({
    kind: 'addField',
    entity: entity(type),
    field: entry,
  })),
];
const formulasOf = (type: LaneType) => {
  const lines = `${type}_lines`;
  return [
    derived(
      entity(lines),
      laneField(lines, 'net'),
      arithmetic(
        'multiply',
        field(laneField(lines, 'count')),
        field(laneField(lines, 'unit_price')),
      ),
    ),
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(type),
      value: {
        kind: 'total',
        label: 'Sum of Net (Lines)',
        relationId: laneParent(type),
        operator: 'sum',
        aggregandFieldId: laneField(lines, 'net'),
      },
    },
    derived(entity(type), laneField(type, 'lines_total'), {
      kind: 'value',
      label: 'Sum of Net (Lines)',
    }),
  ];
};

/** Pieces 2 from 1000.00 of lines, else 1, entered in the type's unit. */
const piecesBlock = (type: LaneType, enteredFieldId: string) =>
  LogicBlockDefinitionSchema.parse({
    logicBlockId: `${type.replace('_', '-')}-pieces`,
    label: `${type === 'joint_job' ? 'Job' : 'Kit'} pieces`,
    description: 'One piece, or two from a thousand of lines.',
    inputs: [{ key: 'from', label: 'Lines total', type: 'integer' }],
    outputs: [{ key: 'value', label: 'Pieces', type: 'integer' }],
    body: 'return { value: input.from >= 100000 ? 2 : 1 };',
    examples: [
      { label: 'Small', input: { from: 0 }, output: { value: 1 } },
      { label: 'Large', input: { from: 100000 }, output: { value: 2 } },
    ],
    uses: [
      {
        entityId: entity(type),
        inputs: [
          {
            port: 'from',
            fieldId: laneField(type, 'lines_total'),
            decimals: 2,
          },
        ],
        sets: [{ port: 'value', fieldId: enteredFieldId, when: 'always' }],
        guards: [],
      },
    ],
  });

/** Percent off 50 for tier 2, 150 (no price) for tier 3, else none. */
const TIER_PERCENT = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'joint-tier-percent',
  label: 'Tier percent',
  description: 'The percent off of a tier.',
  inputs: [{ key: 'tier', label: 'Tier', type: 'integer' }],
  outputs: [{ key: 'percent', label: 'Percent off', type: 'integer' }],
  body: 'return { percent: input.tier === 2 ? 50 : input.tier === 3 ? 150 : 0 };',
  examples: [
    { label: 'Tier 1', input: { tier: 1 }, output: { percent: 0 } },
    { label: 'Tier 2', input: { tier: 2 }, output: { percent: 50 } },
  ],
  uses: [
    {
      entityId: JOB_LINES,
      inputs: [{ port: 'tier', fieldId: laneField('joint_job_lines', 'tier') }],
      sets: [
        {
          port: 'percent',
          fieldId: laneField('joint_job_lines', 'percent_off'),
          when: 'always',
        },
      ],
      guards: [],
    },
  ],
});

/** A loop: the percent off from the amount it prices. Approval refuses it. */
export const AMOUNT_LOOP = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'joint-amount-loop',
  label: 'Amount loop',
  description: 'The percent off from the amount.',
  inputs: [{ key: 'amount', label: 'Amount', type: 'integer' }],
  outputs: [{ key: 'percent', label: 'Percent off', type: 'integer' }],
  body: 'return { percent: input.amount > 100 ? 10 : 0 };',
  examples: [{ label: 'None', input: { amount: 0 }, output: { percent: 0 } }],
  uses: [
    {
      entityId: JOB_LINES,
      inputs: [
        {
          port: 'amount',
          fieldId: laneField('joint_job_lines', 'amount'),
          decimals: 2,
        },
      ],
      sets: [
        {
          port: 'percent',
          fieldId: laneField('joint_job_lines', 'percent_off'),
          when: 'always',
        },
      ],
      guards: [],
    },
  ],
});

/**
 * The job and kit types, their quantity entries in stones, and the blocks
 * (or `only` the ones named instead).
 */
export function lanesAuthored(only?: readonly LogicBlockDefinition[]) {
  const typed = applyJoint(measuredFixture(true).authored, [
    {
      kind: 'addRecordType',
      label: 'Joint client',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }, decimal('Discount percent')],
    },
    ...typeOf('joint_job', 'Joint job', 'Linked percent'),
    ...typeOf('joint_kit', 'Joint kit', 'Linked pieces'),
  ]);
  assert.ok(typed.status === 'applied', JSON.stringify(typed));
  const types = typed.authored as Authored;
  const job = fixedEntry(types, 'joint_job', LANE_UNIT);
  const kit = fixedEntry(types, 'joint_kit', LANE_UNIT);
  const percent = (type: LaneType) =>
    headerPath(clientField('discount_percent'), laneClient(type));
  const line = (slug: string) => field(laneField('joint_job_lines', slug));
  const result = applyJoint(types, [
    ...formulasOf('joint_job'),
    ...formulasOf('joint_kit'),
    derived(
      entity('joint_job'),
      laneField('joint_job', 'linked_percent'),
      percent('joint_job'),
    ),
    derived(
      entity('joint_kit'),
      laneField('joint_kit', 'linked_pieces'),
      arithmetic('add', field(kit.fieldId), percent('joint_kit')),
    ),
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: JOB_LINES,
      value: {
        kind: 'derived',
        fieldId: laneField('joint_job_lines', 'amount'),
        expression: arithmetic('multiply', line('count'), line('list_price')),
        pricing: {
          percentOffFieldId: laneField('joint_job_lines', 'percent_off'),
        },
      },
    },
  ]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  authored.quantityEntries = [job, kit];
  const blocks: readonly LogicBlockDefinition[] = only ?? [
    piecesBlock('joint_job', job.enteredFieldId),
    piecesBlock('joint_kit', kit.enteredFieldId),
    TIER_PERCENT,
  ];
  authored.logicBlocks = blocks.map((block) => ({
    ...block,
    compiled: compileLogicBlock(block),
  }));
  return { authored, job, kit };
}
