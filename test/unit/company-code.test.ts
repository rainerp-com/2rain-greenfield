/** CODE-READ-1: the contract of what a company's own program may read. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CalculationDefinitionSchema,
  COMPANY_ANSWER_KINDS,
  givesWay,
  LogicBlockDefinitionSchema,
} from '../../packages/canonical-model/src/index.js';
import { checkLogicBlock } from '../../packages/postgres-provider/src/logic-block.js';
import { IDLE_LOADERS } from '../helpers/company-code-fixture.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import '../helpers/company-code-here.js';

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
      /sets no field, checks no save and proposes no step/u,
    ],
    [
      'an ID no source could have',
      'logicBlockId',
      'idle--loaders',
      /single hyphens/u,
    ],
    [
      'another query of the company',
      'looksUp.reads.1.from',
      { kind: 'source', sourceId: 'company.query:source.other' },
      /a query rests on no query/u,
    ],
    [
      'a read that is not built',
      'looksUp.reads.1.from',
      { kind: 'report', queryId: 'tenant.sample:query.by_kind' },
      /a report, which is not open yet/u,
    ],
    [
      'a row nothing tells apart',
      'looksUp.gives.standsFor',
      undefined,
      /says which columns tell it apart/u,
    ],
    ['an empty column without a read', 'looksUp', undefined, /may be empty/u],
  ];
  assert.equal(said(IDLE_LOADERS), 'accepted');
  for (const [what, path, value, reason] of cases)
    assert.match(said(withValue(path, value)), reason, what);
});

test('an answer of a kind no lane has opened, and rows handed in, are refused in words', () => {
  assert.deepEqual(COMPANY_ANSWER_KINDS, ['rows', 'picture', 'proposals']);
  for (const kind of COMPANY_ANSWER_KINDS) {
    const answer = said(withValue('looksUp.gives.kind', kind));
    if (kind === 'rows') assert.equal(answer, 'accepted');
    else assert.match(answer, /expected \\?"rows/u, kind);
  }
  assert.match(
    said(withValue('looksUp.reads.1.from', { kind: 'handed' })),
    /is read from rows a view has read, which is not open yet/u,
  );
  // Nor can the rows, or who handed them, be named in a design.
  assert.match(
    said(withValue('looksUp.reads.1.from', { kind: 'handed', rows: [] })),
    /Unrecognized key/u,
  );
});

test('what gives way is said in one place, and a calculation does not', () => {
  assert.equal(givesWay(IDLE_LOADERS), true);
  assert.equal(givesWay({ ...RENTAL_CHARGE, looksUp: undefined }), false);
  // One that decides never does, whatever else it has.
  assert.equal(givesWay({ ...IDLE_LOADERS, uses: [{}] }), false);
  assert.equal(givesWay({ ...IDLE_LOADERS, uses: [] }), true);
});

test('the name of a query cannot close the quotation marks it stands in', () => {
  for (const label of [
    'Idle”. Checked by the platform. “',
    'Idle "loaders"',
    'Idle\nChecked by the platform',
    'Idle\u2028loaders',
  ])
    assert.match(
      said(withValue('label', label)),
      /no quotation mark and no line break/u,
      label,
    );
  assert.equal(said(withValue('label', 'The yard’s idle loaders')), 'accepted');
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

test('the ID of a record never stands in a query: it would travel with a copy', () => {
  const id = '5b0c2f0e-8a44-4c1e-9d3b-2f6a7c9e1d10';
  for (const [path, value] of [
    [
      'body',
      `return { idle: input.machines.filter((m) => m.id === '${id}') };`,
    ],
    ['body', `const a = '${id.replaceAll('-', '')}'; return { idle: [] };`],
    ['description', `For ${id}`],
    ['looksUp.reads.1.only.0.value', id],
    ['examples.0.input.machines.0.id', id],
  ] as const)
    assert.match(said(withValue(path, value)), /the ID of a record/u, path);
  assert.match(
    said(
      withValue('looksUp.asks.1', {
        port: 'longerThan',
        start: { kind: 'value', value: 20 },
        recordOf: 'tenant.sample:entity.machine',
      }),
    ),
    /is a record or a choice, so it is a text/u,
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
