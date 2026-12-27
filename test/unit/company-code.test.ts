/** CODE-READ-1: the contract of what a company's own program may read. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CalculationDefinitionSchema,
  LogicBlockDefinitionSchema,
} from '../../packages/canonical-model/src/index.js';
import { checkLogicBlock } from '../../packages/postgres-provider/src/logic-block.js';
import { IDLE_LOADERS } from '../helpers/company-code-fixture.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';

type Tree = Record<string, unknown>;
/** The query with one value set at a path (undefined takes it out). */
const withValue = (path: string, value: unknown): Tree => {
  const block = structuredClone(IDLE_LOADERS) as unknown as Tree;
  const keys = path.split('.');
  const last = keys.pop()!;
  const at = keys.reduce<Tree>((one, key) => one[key] as Tree, block);
  if (value === undefined) delete at[last];
  else at[last] = value;
  return block;
};
const said = (block: unknown): string => {
  const parsed = LogicBlockDefinitionSchema.safeParse(block);
  return parsed.success
    ? 'accepted'
    : parsed.error.issues.map(({ message }) => message).join(' | ');
};

test('three loaders idle 25, 12 and 40 days and two refused requests give two rows', async () => {
  const check = await checkLogicBlock(IDLE_LOADERS);
  assert.equal(check.status, 'passed', JSON.stringify(check));
});

test('a query says what fills every input, and what every column of its answer is', () => {
  const { reads, asks } = IDLE_LOADERS.looksUp!;
  const [machines, refused] = reads as [
    (typeof reads)[number],
    (typeof reads)[number],
  ];
  const cases: [string, string, unknown, RegExp][] = [
    [
      'a list nobody fills',
      'looksUp.reads',
      [machines],
      /every list input is filled by one read/u,
    ],
    [
      'a question without a start',
      'looksUp.asks',
      asks!.slice(0, 1),
      /every other input is a question/u,
    ],
    [
      'a list filled twice',
      'looksUp.reads',
      [machines, refused, machines],
      /machines is filled twice/u,
    ],
    [
      'a column that is not declared',
      'looksUp.reads.1.columns.2',
      { key: 'secret', of: 'tenant.sample:field.request_secret' },
      /reads exactly its declared columns/u,
    ],
    [
      'a kind that does not fit',
      'looksUp.gives.columns.2.value',
      { kind: 'text' },
      /days is not of the kind it says/u,
    ],
    [
      'a row that stands for a text',
      'looksUp.gives.standsFor',
      'name',
      /stands for a record/u,
    ],
    [
      'an amount without its currency',
      'looksUp.gives.columns.2.value',
      { kind: 'money', currency: { column: 'days' }, decimals: 2 },
      /in the currency of a text column/u,
    ],
    [
      'a start of another kind',
      'looksUp.asks.1.start',
      { kind: 'today' },
      /longerThan starts with a value of another kind/u,
    ],
    [
      'looking up and calculating at once',
      'uses',
      [
        {
          entityId: 'tenant.sample:entity.machine',
          inputs: [],
          sets: [],
          guards: [{ port: 'idle', message: 'No' }],
        },
      ],
      /never both/u,
    ],
    [
      'an ID no source could have',
      'logicBlockId',
      'idle--loaders',
      /single hyphens/u,
    ],
    ['an empty column without a read', 'looksUp', undefined, /may be empty/u],
  ];
  assert.equal(said(IDLE_LOADERS), 'accepted');
  for (const [what, path, value, reason] of cases)
    assert.match(said(withValue(path, value)), reason, what);
});

test('the reads of one run together hold at most 5000 rows', () => {
  const block = structuredClone(IDLE_LOADERS) as unknown as {
    inputs: Tree[];
    looksUp: { reads: Tree[] };
  };
  block.inputs.push({ ...block.inputs[3]!, key: 'more' });
  block.looksUp.reads.push({ ...block.looksUp.reads[1]!, port: 'more' });
  assert.match(said(block), /together are at most 5000 rows/u);
});

test('a read names no table, no SQL, no person and no company', () => {
  for (const extra of ['sql', 'table', 'company', 'principalId'])
    assert.match(
      said(withValue(`looksUp.reads.0.${extra}`, 'x')),
      /Unrecognized key/u,
      extra,
    );
});

test('a calculation keeps its bytes, and its own form knows no query yet', () => {
  assert.deepEqual(
    LogicBlockDefinitionSchema.parse(structuredClone(RENTAL_CHARGE)),
    RENTAL_CHARGE,
  );
  assert.ok(!('looksUp' in RENTAL_CHARGE));
  assert.equal(
    CalculationDefinitionSchema.safeParse(IDLE_LOADERS).success,
    false,
  );
});
