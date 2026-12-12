import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dirname, join } from 'node:path';
import type { Node, Expression } from 'typescript';

import {
  applyLineMapping,
  applyMapping,
  checkMappingFence,
  convertValue,
  mappingTargets,
  readSource,
  MAPPING_LIMITS,
  stampMappingRules,
  validateMappingRules,
  type MappingRule,
  type ResolveLink,
} from '../../packages/runtime/src/connection-mapping.js';
import type { RegisteredOperationInputContract } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  credentialShapedColumn,
  MAPPING_PROPOSAL_RECOMMENDED,
  PROPOSE_TOOL,
  proposeMapping,
  type MappingSourceColumn,
} from '../../packages/postgres-provider/src/connection-mapping-proposer.js';
import {
  confirmMapping,
  MappingRefusal,
  MemoryConnectionMappingStore,
  runMapping,
  runnableMapping,
  type MappingKey,
} from '../../packages/postgres-provider/src/connection-mapping-store.js';
import type { DraftingModel } from '../../packages/customization/src/ai-draft.js';
import { readMappingTable } from '../../apps/web/src/mapping-table.js';
import { renderMappingTable } from '../../apps/web/src/component-registry.js';

// INT-3 (INTEGRATIONS design §3.3, I3, I5; design read amendments 9-11). A
// generic record type: no connector and no first-party name appears here.

type Field = RegisteredOperationInputContract['fields'][number];
const field = (
  fieldId: string,
  fieldKind: Field['fieldKind'],
  extra: Partial<Field> = {},
): Field => ({
  bounds: { maximumLength: null, precision: null, scale: null },
  classification: 'PUBLIC',
  enumOptionIds: [],
  fieldId,
  fieldKind,
  normalization: 'none',
  required: false,
  temporal: { precision: null, timezoneSemantics: null },
  writable: true,
  ...extra,
});

const contract = {
  closedArgumentKeys: [],
  fields: [
    field('f.number', 'textFieldType'),
    field('f.name', 'textFieldType', {
      required: true,
      bounds: { maximumLength: 20, precision: null, scale: null },
    }),
    field('f.amount', 'moneyFieldType', {
      bounds: { maximumLength: null, precision: 18, scale: 2 },
    }),
    field('f.total', 'moneyFieldType', {
      bounds: { maximumLength: null, precision: 18, scale: 2 },
    }),
    field('f.rate', 'exactDecimalFieldType', {
      bounds: { maximumLength: null, precision: 9, scale: 4 },
    }),
    field('f.count', 'integerFieldType'),
    field('f.due', 'dateFieldType'),
    field('f.seen', 'dateTimeFieldType'),
    field('f.active', 'booleanFieldType'),
    field('f.tier', 'enumFieldType', { enumOptionIds: ['gold', 'silver'] }),
    field('f.code', 'textFieldType'),
    field('f.where', 'addressFieldType'),
    field('f.hidden', 'textFieldType'),
  ],
  relationInputs: [
    {
      archiveBehavior: 'restrict',
      relationId: 'r.owner',
      required: false,
      targetEntityId: 'example.office:entity.owner',
    },
  ],
  schemaVersion: 'northstar.module-input-contract/v4',
  assignedFields: [
    {
      classification: 'PUBLIC',
      fieldId: 'f.number',
      kind: 'documentSequence',
      minimumDigits: 4,
      prefix: 'N-',
      sequenceId: 's',
      start: 1,
    },
  ],
  derivedFields: [{ fieldId: 'f.total' }],
  createOnlyFieldIds: ['f.code'],
  writableFieldIds: [
    'f.number',
    'f.name',
    'f.amount',
    'f.total',
    'f.rate',
    'f.count',
    'f.due',
    'f.seen',
    'f.active',
    'f.tier',
    'f.code',
    'f.where',
  ],
} as unknown as RegisteredOperationInputContract;

const labels: Record<string, string> = {
  'f.name': 'Name',
  'f.amount': 'Amount',
  'f.rate': 'Rate',
  'f.count': 'Count',
  'f.due': 'Due date',
  'f.seen': 'Last seen',
  'f.active': 'Active',
  'f.tier': 'Tier',
  'f.code': 'Code',
  'r.owner': 'Owner',
};
const describe = (id: string) => ({
  label: labels[id] ?? id,
  ...(id === 'f.amount' ? { minorUnit: 2 } : {}),
  ...(id === 'f.tier'
    ? { optionLabels: { gold: 'Gold', silver: 'Silver' } }
    : {}),
  ...(id === 'r.owner' ? { linkKeys: ['f.owner_code'] } : {}),
});
const targets = mappingTargets(contract, 'create', describe);
const target = (id: string) => targets.find((t) => t.id === id)!;
const key: MappingKey = {
  company: 'company-a',
  connection: 'connection-1',
  objectKind: 'customer',
  targetEntityId: 'example.office:entity.customer',
};
const root = 'a'.repeat(64);
function authorization(
  allow = true,
  principalId = 'person',
  targetId = key.targetEntityId,
) {
  const operationId = 'example.office:operation.create';
  const view = {
    principalId,
    projections: {
      operation: {
        payload: {
          kind: 'operationCatalogPayload',
          schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
          operations: [
            {
              operationId,
              confirmation: 'none',
              lifecycle: 'active',
              tier: 'o0',
              permissionId: 'example.office:permission.create',
              readBackQueryId: 'example.office:query.get',
              precondition: {
                kind: 'booleanPredicate',
                schemaVersion: 'v0-experimental',
                value: true,
              },
              effect: {
                kind: 'createRecordEffect',
                schemaVersion: 'v0-experimental',
                entity: {
                  kind: 'entityReference',
                  schemaVersion: 'v0-experimental',
                  targetId,
                },
              },
            },
          ],
        },
      },
    },
  } as unknown as Parameters<typeof confirmMapping>[1]['view'];
  const gateway: Parameters<typeof confirmMapping>[1]['gateway'] = {
    previewEligibility: async (current, ops, company) => {
      assert.equal(current, view);
      assert.deepEqual(ops, [operationId]);
      assert.equal(company, key.company);
      return allow ? 'eligible' : 'ineligible';
    },
  };
  return { operationId, view, gateway };
}
const noLinks: ResolveLink = () => Promise.resolve({ outcome: 'notFound' });

test('INT-3: the target set is what a person could type into, nothing the server owns', () => {
  const ids = targets.map((t) => t.id);
  assert.ok(
    !ids.includes('f.number'),
    'an assigned field became a mapping target',
  );
  assert.ok(
    !ids.includes('f.total'),
    'a derived field became a mapping target',
  );
  assert.ok(
    !ids.includes('f.hidden'),
    'a field the operation does not write became a target',
  );
  assert.ok(!ids.includes('f.where'), 'an address has no converter');
  assert.ok(ids.includes('f.code') && ids.includes('r.owner'));
  const update = mappingTargets(contract, 'update', describe).map((t) => t.id);
  assert.ok(
    !update.includes('f.code'),
    'a create-only field became a target on update',
  );
  assert.equal(target('f.name').required, true);
  assert.equal(target('f.amount').money, true);
});

test('INT-3: a rule may only fill a listed target through a converter it can take', () => {
  const ok: MappingRule[] = [
    { source: 'Customer', target: 'f.name', converter: 'text' },
  ];
  assert.deepEqual(validateMappingRules(ok, targets), []);
  const outside = validateMappingRules(
    [...ok, { source: 'Number', target: 'f.number', converter: 'text' }],
    targets,
  );
  assert.ok(
    outside.some((issue) => issue.code === 'mapping.targetNotWritable'),
    'a mapping reached a field a person could not type into',
  );
  const codes = (rules: unknown) =>
    validateMappingRules(rules, targets).map((issue) => issue.code);
  assert.ok(
    codes([
      ...ok,
      { source: 'A', target: 'f.amount', converter: 'text' },
    ]).includes('mapping.converterMismatch'),
  );
  assert.ok(
    codes([
      ...ok,
      { source: 'A', target: 'f.amount', converter: 'formula' },
    ]).includes('mapping.expressionRefused'),
  );
  assert.ok(
    codes([
      ...ok,
      {
        source: 'A',
        target: 'f.amount',
        converter: 'decimal',
        expression: '1+1',
      },
    ]).includes('mapping.expressionRefused'),
  );
  assert.ok(
    codes([
      ...ok,
      { source: 'B', target: 'f.name', converter: 'text' },
    ]).includes('mapping.duplicateTarget'),
  );
  assert.ok(
    codes([{ source: 'A', target: 'f.amount', converter: 'decimal' }]).includes(
      'mapping.requiredMissing',
    ),
  );
  assert.ok(
    codes([
      ...ok,
      {
        source: 'T',
        target: 'f.tier',
        converter: 'choice',
        options: { values: { G: 'platinum' } },
      },
    ]).includes('mapping.optionsInvalid'),
  );
  assert.ok(
    codes([
      ...ok,
      { source: 'D', target: 'f.due', converter: 'date', options: {} },
    ]).includes('mapping.optionsInvalid'),
  );
});

const decimal = (text: string, id = 'f.amount') =>
  convertValue(
    { source: 'x', target: id, converter: 'decimal' },
    target(id),
    text,
  );

test('INT-3: an amount is carried exactly, as text, never through a float', () => {
  assert.deepEqual(
    decimal('90071992547409.93'),
    { value: '90071992547409.93' },
    'an amount went through a float',
  );
  assert.deepEqual(decimal('-0012.50'), { value: '-12.5' });
  assert.deepEqual(decimal('-0.00'), { value: '0' });
  assert.deepEqual(
    convertValue(
      {
        source: 'x',
        target: 'f.amount',
        converter: 'decimal',
        options: { decimalMark: ',', grouping: '.' },
      },
      target('f.amount'),
      '1.234,50',
    ),
    { value: '1234.5' },
  );
  for (const bad of ['1,234.5', '12.3.4', '1e3', '', ' ', 'NaN', '0x10'])
    assert.ok(
      bad.trim() === ''
        ? decimal(bad) === null
        : 'problem' in (decimal(bad) ?? {}),
      bad,
    );
});

test('INT-3: more decimals than the field keeps is refused, never rounded', () => {
  const result = decimal('12.345');
  assert.ok(
    result && 'problem' in result,
    `an amount with too many decimals was rounded into ${JSON.stringify(result)}`,
  );
  assert.equal(result.problem.code, 'import.amountScale');
  assert.deepEqual(decimal('12.340'), { value: '12.34' });
  assert.equal(
    (decimal('12345678901234567.1') as { problem: { code: string } }).problem
      .code,
    'mapping.valueOutOfRange',
  );
});

test('INT-3: dates, times, yes/no and choices read exactly or not at all', () => {
  const date = (format: string, text: string) =>
    convertValue(
      { source: 'd', target: 'f.due', converter: 'date', options: { format } },
      target('f.due'),
      text,
    );
  assert.deepEqual(date('iso', '2026-12-31'), { value: '2026-12-31' });
  assert.deepEqual(date('dmy', '03/04/2026'), { value: '2026-04-03' });
  assert.deepEqual(date('mdy', '03/04/2026'), { value: '2026-03-04' });
  assert.ok('problem' in date('dmy', '31/02/2026')!);
  assert.ok('problem' in date('iso', '2026-2-3')!);
  assert.deepEqual(date('serial1900', '1'), { value: '1900-01-01' });
  assert.deepEqual(date('serial1900', '59'), { value: '1900-02-28' });
  assert.ok(
    'problem' in date('serial1900', '60')!,
    'the 1900-02-29 that never was',
  );
  assert.deepEqual(date('serial1900', '61'), { value: '1900-03-01' });
  assert.deepEqual(date('serial1900', '46022'), { value: '2025-12-31' });
  assert.deepEqual(date('serial1904', '0'), { value: '1904-01-01' });
  const seen = (text: string) =>
    convertValue(
      { source: 's', target: 'f.seen', converter: 'datetime' },
      target('f.seen'),
      text,
    );
  assert.deepEqual(seen('2026-12-11T10:00:00-05:00'), {
    value: '2026-12-11T15:00:00.000Z',
  });
  assert.ok('problem' in seen('2026-12-11T10:00:00')!, 'no offset, no guess');
  const yes = (text: string) =>
    convertValue(
      {
        source: 'a',
        target: 'f.active',
        converter: 'boolean',
        options: { trueValues: ['Yes'], falseValues: ['No'] },
      },
      target('f.active'),
      text,
    );
  assert.deepEqual(yes('YES'), { value: true });
  assert.deepEqual(yes('no'), { value: false });
  assert.ok('problem' in yes('maybe')!);
  const tier = (text: string) =>
    convertValue(
      {
        source: 't',
        target: 'f.tier',
        converter: 'choice',
        options: { values: { G: 'gold' } },
      },
      target('f.tier'),
      text,
    );
  assert.deepEqual(tier('G'), { value: 'gold' });
  assert.deepEqual(tier('silver'), { value: 'silver' });
  const unknown = tier('Bronze');
  assert.ok(
    unknown && 'problem' in unknown,
    'an unknown choice was guessed as an option',
  );
  assert.equal(unknown.problem.code, 'mapping.choiceUnknown');
  const long = convertValue(
    { source: 'n', target: 'f.name', converter: 'text' },
    target('f.name'),
    'x'.repeat(21),
  );
  assert.ok(long && 'problem' in long, 'a long name was cut');
  assert.deepEqual(
    convertValue(
      {
        source: '$',
        target: 'f.tier',
        converter: 'constant',
        options: { value: 'gold' },
      },
      target('f.tier'),
      undefined,
    ),
    { value: 'gold' },
  );
});

test('INT-3: links resolve through the caller, and a miss is a problem, not a guess', async () => {
  const rules = stampMappingRules(
    [
      { source: 'Customer', target: 'f.name', converter: 'text' },
      {
        source: 'Owner',
        target: 'r.owner',
        converter: 'link',
        options: { by: 'key', keyFieldId: 'f.owner_code' },
      },
    ],
    targets,
  );
  assert.deepEqual(validateMappingRules(rules, targets), []);
  const seen: unknown[] = [];
  const resolve: ResolveLink = (request) => {
    seen.push(request);
    return Promise.resolve(
      request.value === 'O-1'
        ? { recordId: 'record-1' }
        : { outcome: 'ambiguous' },
    );
  };
  const hit = await applyMapping(
    rules,
    targets,
    { Customer: 'Ada', Owner: 'O-1' },
    resolve,
  );
  assert.deepEqual(hit.values, { 'f.name': 'Ada', 'r.owner': 'record-1' });
  assert.deepEqual(seen[0], {
    relationId: 'r.owner',
    by: 'key',
    keyFieldId: 'f.owner_code',
    value: 'O-1',
  });
  const miss = await applyMapping(
    rules,
    targets,
    { Customer: 'Ada', Owner: 'O-2' },
    resolve,
  );
  assert.equal(miss.problems[0]?.code, 'mapping.linkAmbiguous');
  assert.equal(miss.values['r.owner'], undefined);
});

test('INT-3: lines map one level deep from one array; deeper or mixed is refused', async () => {
  const lineRules: MappingRule[] = [
    { source: '/Line/*/Amount', target: 'f.amount', converter: 'decimal' },
    { source: '/Line/*/Detail/Name', target: 'f.name', converter: 'text' },
    {
      source: '$',
      target: 'f.tier',
      converter: 'constant',
      options: { value: 'gold' },
    },
  ];
  assert.deepEqual(validateMappingRules(lineRules, targets, 'lines'), []);
  const codes = (rules: MappingRule[], role: 'record' | 'lines') =>
    validateMappingRules(rules, targets, role).map((issue) => issue.code);
  assert.ok(codes(lineRules, 'record').includes('mapping.linesMixed'));
  assert.ok(
    codes(
      [{ source: '/Line/*/Sub/*/Amount', target: 'f.name', converter: 'text' }],
      'lines',
    ).includes('mapping.nestedLinesRefused'),
    'nested lines were accepted',
  );
  assert.ok(
    codes(
      [
        { source: '/Line/*/Name', target: 'f.name', converter: 'text' },
        { source: '/Other/*/Amount', target: 'f.amount', converter: 'decimal' },
      ],
      'lines',
    ).includes('mapping.linesMixed'),
    'mixed line arrays were accepted',
  );
  const order = {
    Id: '7',
    Line: [
      { Amount: '10.50', Detail: { Name: 'Bolt' } },
      { Amount: '2', Detail: { Name: 'Nut' } },
    ],
  };
  const mapped = await applyLineMapping(lineRules, targets, order, noLinks);
  assert.deepEqual(
    mapped.lines.map((line) => line.values),
    [
      { 'f.amount': '10.5', 'f.name': 'Bolt', 'f.tier': 'gold' },
      { 'f.amount': '2', 'f.name': 'Nut', 'f.tier': 'gold' },
    ],
  );
  const many = {
    Line: Array.from({ length: 501 }, () => ({
      Amount: '1',
      Detail: { Name: 'x' },
    })),
  };
  const refused = await applyLineMapping(lineRules, targets, many, noLinks);
  assert.equal(refused.lines.length, 0, 'lines were cut');
  assert.equal(refused.problems[0]?.code, 'mapping.tooManyLines');
});

test('INT-3: a confirmed mapping whose field was retired, retyped or narrowed is stale', () => {
  const rules = stampMappingRules(
    [
      { source: 'Customer', target: 'f.name', converter: 'text' },
      {
        source: 'Tier',
        target: 'f.tier',
        converter: 'choice',
        options: { values: { S: 'silver' } },
      },
      { source: 'Amount', target: 'f.amount', converter: 'decimal' },
    ],
    targets,
  );
  const revision = {
    rules,
    releaseRoot: root,
    targetFieldIds: ['f.amount', 'f.name', 'f.tier'],
  };
  assert.deepEqual(checkMappingFence(revision, { targets }), {
    status: 'current',
  });
  const without = (id: string) => targets.filter((t) => t.id !== id);
  const retired = checkMappingFence(revision, { targets: without('f.amount') });
  assert.equal(
    retired.status,
    'stale',
    'a retired field left the mapping current',
  );
  assert.deepEqual(retired.status === 'stale' && retired.targets, ['f.amount']);
  const retyped = targets.map((t) =>
    t.id === 'f.amount' ? { ...t, kind: 'integerFieldType' as const } : t,
  );
  assert.equal(
    checkMappingFence(revision, { targets: retyped }).status,
    'stale',
  );
  const narrowed = targets.map((t) =>
    t.id === 'f.tier' ? { ...t, optionIds: ['gold'] } : t,
  );
  assert.equal(
    checkMappingFence(revision, { targets: narrowed }).status,
    'stale',
  );
});

// ---------------------------------------------------------------------------
// The gate: a person confirms; only a confirmed, current revision runs.
// ---------------------------------------------------------------------------

const rows = [
  {
    column: 'Customer',
    target: 'f.name',
    converter: 'text' as const,
    reason: 'r',
    confidence: 'high' as const,
    proposedBy: 'ai' as const,
    check: false,
  },
  {
    column: 'Amount',
    target: 'f.amount',
    converter: 'decimal' as const,
    reason: 'r',
    confidence: 'high' as const,
    proposedBy: 'ai' as const,
    check: true,
  },
];

test('INT-3: an AI-proposed revision that no person confirmed runs zero writes', async () => {
  const store = new MemoryConnectionMappingStore();
  // Stored but never confirmed (a proposal saved for later).
  await store.propose(
    key,
    'mapping-1',
    stampMappingRules(
      [{ source: 'Customer', target: 'f.name', converter: 'text' }],
      targets,
    ),
    root,
    ['f.name'],
  );
  let writes = 0;
  const outcome = await runMapping(
    store,
    { key, targets, objects: [{ Customer: 'Ada' }], resolveLink: noLinks },
    () => {
      writes += 1;
      return Promise.resolve();
    },
  );
  assert.equal(outcome.status, 'held');
  assert.equal(
    outcome.status === 'held' && outcome.gate.code,
    'mapping.unconfirmed',
    'an unconfirmed head did not hold the run',
  );
  assert.equal(writes, 0, 'an unconfirmed mapping wrote records');
});

test('INT-3: Confirm mapping stores and confirms the rows as the person', async () => {
  const store = new MemoryConnectionMappingStore();
  const { mappingId, revision } = await confirmMapping(store, {
    key,
    rows,
    targets,
    releaseRoot: root,
    ...authorization(),
  });
  assert.equal(revision, 1);
  const stored = store.revisions.get(mappingId)![0]!;
  assert.deepEqual(stored.targetFieldIds, ['f.amount', 'f.name']);
  assert.equal(stored.rules[0]!.options?.targetKind, 'textFieldType');
  assert.equal(stored.rules[0]!.options?.proposedBy, 'ai');
  const written: unknown[] = [];
  const outcome = await runMapping(
    store,
    {
      key,
      targets,
      objects: [
        { Customer: 'Ada', Amount: '10.25' },
        { Customer: 'Bo', Amount: '1.005' },
      ],
      resolveLink: noLinks,
    },
    (mapped) => {
      written.push(mapped.record.values);
      return Promise.resolve();
    },
  );
  assert.deepEqual(written, [{ 'f.name': 'Ada', 'f.amount': '10.25' }]);
  assert.equal(
    outcome.status === 'ran' && outcome.problems[0]?.problems[0]?.code,
    'import.amountScale',
  );
});

test('INT-3: a person who cannot create these records cannot confirm a mapping onto them', async () => {
  const store = new MemoryConnectionMappingStore();
  await assert.rejects(
    confirmMapping(store, {
      key,
      rows,
      targets,
      releaseRoot: root,
      ...authorization(false),
    }),
    (error: unknown) =>
      error instanceof MappingRefusal &&
      error.code === 'mapping.targetNotWritable',
    'a person who cannot create these records confirmed a mapping onto them',
  );
  assert.equal(store.revisions.size, 0);
  await assert.rejects(
    confirmMapping(store, {
      key,
      rows: [...rows, { ...rows[0]!, column: 'No', target: 'f.number' }],
      targets,
      releaseRoot: root,
      ...authorization(),
    }),
    (error: unknown) =>
      error instanceof MappingRefusal &&
      error.code === 'mapping.targetNotWritable',
  );
  assert.equal(store.revisions.size, 0, 'a refused mapping was stored');
});

test('INT-3: retire a mapped field after confirmation: the run holds and writes nothing', async () => {
  const store = new MemoryConnectionMappingStore();
  await confirmMapping(store, {
    key,
    rows,
    targets,
    releaseRoot: root,
    ...authorization(),
  });
  let writes = 0;
  const later = targets.filter((t) => t.id !== 'f.amount');
  const outcome = await runMapping(
    store,
    {
      key,
      targets: later,
      objects: [{ Customer: 'Ada', Amount: '1' }],
      resolveLink: noLinks,
    },
    () => {
      writes += 1;
      return Promise.resolve();
    },
  );
  assert.equal(writes, 0, 'a stale mapping wrote records');
  assert.equal(outcome.status === 'held' && outcome.gate.code, 'mapping.stale');
  assert.deepEqual(outcome.status === 'held' && outcome.gate.targets, [
    'f.amount',
  ]);
  const gate = await runnableMapping(store, key, { targets });
  assert.equal(gate.status, 'ready');
});

test('INT-3: a confirmed record mapping with an unconfirmed line mapping writes nothing', async () => {
  const store = new MemoryConnectionMappingStore();
  await confirmMapping(store, {
    key,
    rows,
    targets,
    releaseRoot: root,
    ...authorization(),
  });
  const lineKey = {
    ...key,
    targetEntityId: 'example.office:entity.customer_line',
  };
  let writes = 0;
  const outcome = await runMapping(
    store,
    {
      key,
      targets,
      lines: { key: lineKey, targets },
      objects: [{ Customer: 'Ada', Amount: '1', Line: [{ Amount: '1' }] }],
      resolveLink: noLinks,
    },
    () => {
      writes += 1;
      return Promise.resolve();
    },
  );
  assert.equal(writes, 0);
  assert.equal(
    outcome.status === 'held' && outcome.gate.code,
    'mapping.unconfirmed',
  );
});

// ---------------------------------------------------------------------------
// The proposer.
// ---------------------------------------------------------------------------

/** A recorded model: answers with `answer(columns)` and keeps every request. */
function recordedModel(
  answer: (columns: string[]) => unknown[],
): DraftingModel & { requests: string[] } {
  const requests: string[] = [];
  return {
    modelId: 'recorded',
    requests,
    next(request) {
      requests.push(JSON.stringify(request));
      const user = request.conversation[0] as { text: string };
      const columns = (
        JSON.parse(user.text) as { columns: { column: string }[] }
      ).columns.map((c) => c.column);
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: 'c1',
            name: PROPOSE_TOOL,
            input: { mappings: answer(columns) },
          },
        ],
      });
    },
  };
}
const prices = { input: 1, output: 5 };

// Secret-shaped values are built at run time (AGENTS §8): never in source.
const canaryToken = () =>
  ['CANARY', 'not', 'a', 'real', 'key'].join('') + String(4096 * 7) + 'zQ';
const canaryPlain = () => ['canary', 'plain', 'words'].join('-');

test('INT-3: a credential-shaped column never reaches the model', async () => {
  const model = recordedModel((columns) =>
    columns.map((column) => ({
      column,
      target: 'skip',
      converter: 'text',
      reason: 'x',
      confidence: 'low',
    })),
  );
  const columns: MappingSourceColumn[] = [
    { name: 'Customer name', samples: ['Ada'] },
    { name: 'Portal password', samples: [canaryPlain()] },
    { name: 'Notes', samples: ['fine', canaryToken()] },
    { name: 'Business unit', samples: ['East'] },
    { name: 'Discard reason', samples: ['old'] },
  ];
  const outcome = await proposeMapping({ columns, targets, model, prices });
  assert.equal(model.requests.length, 1);
  const body = model.requests[0]!;
  assert.ok(
    !body.includes(canaryPlain()),
    'a column named like a password reached the model request',
  );
  assert.ok(
    !body.includes(canaryToken()),
    'a token-shaped value reached the model request',
  );
  assert.ok(!body.includes('Portal password') && !body.includes('"Notes"'));
  assert.ok(body.includes('Business unit') && body.includes('Discard reason'));
  const stripped = outcome.rows
    .filter((row) => row.stripped)
    .map((row) => row.column);
  assert.deepEqual(stripped, ['Portal password', 'Notes']);
});

test('INT-3: compound credentials are hidden while short names stay word-bound', () => {
  const shaped = (name: string) =>
    credentialShapedColumn({ name, samples: [] });
  for (const name of [
    'Cards',
    'Password2',
    'userpassword',
    'passwordhash',
    'pwd',
    'clientsecret',
    'AUTHORIZATIONid',
    'headersignature',
    'passWD',
    'Tokenizer notes',
    'Card number',
    'api_key',
    'apiKey',
    'Access token',
    'SIN',
    'IBAN',
    'clientSecret',
  ])
    assert.equal(shaped(name), true, name);
  for (const name of ['Business', 'Discard', 'Cardinality', 'Single', 'Basin'])
    assert.equal(shaped(name), false, name);
});

test('INT-3: deterministic matches first, then one batched model call for the rest', async () => {
  const model = recordedModel((columns) =>
    columns.map((column) => ({
      column,
      target:
        column === 'Amt' ? 'f.amount' : column === 'Lvl' ? 'f.tier' : 'skip',
      converter: column === 'Amt' ? 'decimal' : 'choice',
      reason: `Read ${column}`,
      confidence: 'high',
    })),
  );
  const columns: MappingSourceColumn[] = [
    { name: 'Name', samples: ['Ada'] },
    { name: 'f.count', samples: ['3'] },
    { name: 'Amt', samples: ['1.50'] },
    { name: 'Lvl', samples: ['Gold', 'Silver'] },
    ...Array.from({ length: 40 }, (_, i) => ({
      name: `Extra ${String(i)}`,
      samples: ['x'],
    })),
  ];
  const outcome = await proposeMapping({ columns, targets, model, prices });
  assert.equal(
    model.requests.length,
    1,
    'one call per proposal, never one per column',
  );
  assert.equal(outcome.model.status, 'called');
  const row = (name: string) => outcome.rows.find((r) => r.column === name)!;
  assert.equal(row('Name').target, 'f.name');
  assert.equal(row('Name').proposedBy, 'rule');
  assert.equal(row('f.count').target, 'f.count');
  assert.ok(
    !model.requests[0]!.includes('"column":"Name"'),
    'a matched column was sent',
  );
  assert.equal(row('Amt').target, 'f.amount');
  assert.equal(row('Amt').check, true, 'an amount is always "check this"');
  assert.equal(row('Lvl').target, 'f.tier');
  assert.deepEqual(row('Lvl').options, {
    values: { Gold: 'gold', Silver: 'silver' },
  });
  assert.equal(row('Extra 3').target, null);
  // The samples the model sees: three at most (D4 (a)); none when switched off.
  const sampled = await proposeMapping({
    columns: [{ name: 'Weird', samples: ['s1', 's2', 's3', 's4'] }],
    targets,
    model,
    prices,
  });
  assert.equal(sampled.model.status, 'called');
  assert.ok(
    model.requests[1]!.includes('s3') && !model.requests[1]!.includes('s4'),
  );
  await proposeMapping({
    columns: [{ name: 'Weird', samples: ['s1'] }],
    targets,
    model,
    prices,
    settings: { ...MAPPING_PROPOSAL_RECOMMENDED, aiSees: 'namesOnly' },
  });
  assert.ok(!model.requests[2]!.includes('s1'));
});

test('INT-3: code drops an AI choice outside the target set or the converter table', async () => {
  const model = recordedModel(() => [
    {
      column: 'A',
      target: 'f.number',
      converter: 'text',
      reason: 'x',
      confidence: 'high',
    },
    {
      column: 'B',
      target: 'f.amount',
      converter: 'text',
      reason: 'x',
      confidence: 'high',
    },
    {
      column: 'C',
      target: 'f.rate',
      converter: 'decimal',
      reason: 'x',
      confidence: 'high',
    },
    {
      column: 'D',
      target: 'f.rate',
      converter: 'decimal',
      reason: 'x',
      confidence: 'high',
    },
    {
      column: 'Nope',
      target: 'f.code',
      converter: 'text',
      reason: 'x',
      confidence: 'high',
    },
  ]);
  const outcome = await proposeMapping({
    columns: ['A', 'B', 'C', 'D'].map((name) => ({ name, samples: ['1'] })),
    targets,
    model,
    prices,
  });
  assert.deepEqual(
    outcome.rows.map((row) => row.target),
    [null, null, 'f.rate', null],
    'an invalid proposal survived selection',
  );
  assert.deepEqual(outcome.model, {
    status: 'called',
    worstCaseUsd: (outcome.model as { worstCaseUsd: number }).worstCaseUsd,
    dropped: 4,
  });
});

test('INT-3: a proposal whose worst case passes the spend cap makes no call', async () => {
  const model = recordedModel(() => []);
  const outcome = await proposeMapping({
    columns: [{ name: 'Weird', samples: ['x'] }],
    targets,
    model,
    prices: { input: 3_000, output: 15_000 },
  });
  assert.equal(model.requests.length, 0, 'a call over the spend cap was made');
  assert.equal(
    outcome.model.status === 'refused' && outcome.model.code,
    'mapping.proposalSpendCap',
  );
  assert.equal(outcome.rows[0]!.target, null);
  const unpriced = await proposeMapping({
    columns: [{ name: 'Weird', samples: ['x'] }],
    targets,
    model,
  });
  assert.equal(
    unpriced.model.status === 'refused' && unpriced.model.code,
    'mapping.proposalUnpriced',
  );
  assert.equal(model.requests.length, 0);
});

test('INT-3: the mapping table shows every row with its reason and confidence, and reads the person back', () => {
  const columns: MappingSourceColumn[] = [
    { name: 'Customer', samples: ['Ada <b>'] },
    { name: 'Amount', samples: ['1.50'] },
    { name: 'Due', samples: ['03/04/2026'] },
  ];
  const proposal = [
    ...rows,
    {
      column: 'Due',
      target: 'f.due',
      converter: 'date' as const,
      options: { format: 'dmy' },
      reason: 'Looks like a due date',
      confidence: 'medium' as const,
      proposedBy: 'ai' as const,
      check: true,
    },
  ];
  const html = renderMappingTable({
    formId: 'm',
    caption: 'Customers',
    rows: proposal,
    columns,
    targets,
  });
  assert.ok(html.includes('Ada &lt;b&gt;'), 'samples are escaped');
  assert.ok(
    html.includes('Looks like a due date') && html.includes('Check this'),
  );
  assert.ok(html.includes('Confirm mapping'));
  // The reason is model output: it is text on the page, never markup.
  const hostile = renderMappingTable({
    formId: 'm',
    caption: 'Customers',
    rows: [{ ...rows[0]!, reason: '<img src=x onerror=alert(1)>' }],
    columns,
    targets,
  });
  assert.ok(
    !hostile.includes('<img') && hostile.includes('&lt;img'),
    'an AI reason was rendered as markup',
  );
  assert.ok(
    !html.includes('value="f.number"'),
    'a server-owned field is offered',
  );
  const form = new URLSearchParams({
    'map-1-target': 'f.name',
    'map-1-converter': 'text',
    'map-2-target': '',
    'map-3-target': 'f.due',
    'map-3-converter': 'date',
    'map-3-format': 'mdy',
  });
  const back = readMappingTable(form, proposal, columns, targets);
  assert.equal(back[0], proposal[0], 'an unchanged row keeps its proposal');
  assert.equal(back[1]!.target, null);
  assert.equal(back[2]!.proposedBy, 'person');
  assert.deepEqual(back[2]!.options, { format: 'mdy' });
});

// Follow imports, re-exports, require and dynamic import. Reject computed
// module paths and new external dependencies until they are accounted for.
async function checkImports(entry: string, web: boolean) {
  const ts = await import('typescript');
  const seen = new Set<string>();
  const allowed = new Set([
    'node:crypto',
    'node:util',
    'node:path',
    'node:fs/promises',
    'node:v8',
    'node:buffer',
    'zod',
    ...(web
      ? [
          'node:async_hooks',
          'node:perf_hooks',
          'node:http',
          'node:zlib',
          'node:module',
          'node:fs',
        ]
      : []),
  ]);
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.startsWith('packages/postgres-provider/')) {
      assert.ok(!web, 'the mapping table imports the provider');
      assert.ok(
        [
          'connection-mapping-proposer',
          'connector-secrets',
          'record-import-mapping',
          'record-import-csv',
        ].some(
          (name) => file === 'packages/postgres-provider/src/' + name + '.ts',
        ),
        'the proposer can reach the mapping store or a new provider path through ' +
          file,
      );
    }
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
    );
    const walk = (node: Node) => {
      let spec: Expression | undefined;
      if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly)
        spec = node.moduleSpecifier;
      else if (ts.isExportDeclaration(node) && !node.isTypeOnly)
        spec = node.moduleSpecifier;
      else if (ts.isExternalModuleReference(node)) spec = node.expression;
      else if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === 'require'))
      ) {
        spec = node.arguments[0];
        assert.ok(spec, 'missing module path');
      }
      if (spec) {
        assert.ok(
          ts.isStringLiteralLike(spec),
          'computed module path in ' + file,
        );
        const name = spec.text;
        if (name.startsWith('.') && name.endsWith('.json')) return;
        if (name.startsWith('.'))
          visit(join(dirname(file), name.replace(/\.js$/u, '.ts')));
        else if (web && name.startsWith('@north-star/runtime/'))
          visit(
            'packages/runtime/src/' +
              name.slice('@north-star/runtime/'.length) +
              '.ts',
          );
        else if (
          web &&
          (name === '@north-star/runtime' ||
            name === '@north-star/customization')
        )
          visit(
            'packages/' + name.slice('@north-star/'.length) + '/src/index.ts',
          );
        else if (name === '@north-star/canonical-model')
          visit('packages/canonical-model/src/index.ts');
        else
          assert.ok(
            allowed.has(name),
            'unexpected import ' + name + ' in ' + file,
          );
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  };
  visit(entry);
  assert.ok(
    seen.has('packages/runtime/src/connection-mapping.ts'),
    'did not reach the mapping engine',
  );
}

test('INT-3: the proposer cannot store or confirm: it reaches no store and no database', () => {
  return checkImports(
    'packages/postgres-provider/src/connection-mapping-proposer.ts',
    false,
  );
});

test('INT-3: the mapping table stays outside the provider graph', () => {
  return checkImports('apps/web/src/component-registry.ts', true);
});

test('INT-3: only matching principals and record operations can authorize confirmation', async () => {
  const store = new MemoryConnectionMappingStore();
  const base = { key, rows, targets, releaseRoot: root };
  for (const [reason, overrides] of [
    ['wrong actor', authorization(true, 'other')],
    [
      'wrong entity',
      authorization(true, 'person', 'example.office:entity.item'),
    ],
    ['wrong effect', { ...authorization(), mode: 'update' }],
  ] as const) {
    await assert.rejects(
      confirmMapping(store, { ...base, ...overrides }),
      (error: unknown) =>
        error instanceof MappingRefusal &&
        error.code === 'mapping.targetNotWritable',
      'mapping accepted ' + reason,
    );
  }
  assert.equal(store.revisions.size, 0);
});

test('INT-3: a bad line holds the entire record and a partial star is a literal segment', async () => {
  const store = new MemoryConnectionMappingStore();
  const lineKey = { ...key, targetEntityId: 'example.office:entity.item' };
  const col = '/a/*b/*/Name';
  const lineRows = [{ ...rows[0]!, column: col }];
  await confirmMapping(store, {
    key,
    rows,
    targets,
    releaseRoot: root,
    ...authorization(),
  });
  await confirmMapping(store, {
    key: lineKey,
    rows: lineRows,
    role: 'lines',
    targets,
    releaseRoot: root,
    ...authorization(true, 'person', lineKey.targetEntityId),
  });
  const objects = [
    {},
    { '*b': {} },
    { '*b': [{}] },
    { '*b': [{ Name: 'one' }, {}] },
    { '*b': [{ Name: 'one' }] },
  ].map((a) => ({ Customer: 'Ada', a }));
  const written: unknown[] = [];
  const result = await runMapping(
    store,
    {
      key,
      targets,
      objects,
      resolveLink: noLinks,
      lines: { key: lineKey, targets },
    },
    (mapped) => {
      written.push([mapped.index, mapped.lines?.map((line) => line.values)]);
      return Promise.resolve();
    },
  );
  assert.equal(result.status, 'ran');
  assert.deepEqual(
    written,
    [[4, [{ 'f.name': 'one' }]]],
    'malformed or incomplete lines changed the writes',
  );
  assert.deepEqual(
    result.problems.map((p) => p.problems[0]?.code),
    Array.from({ length: 4 }, () => 'mapping.valueInvalid'),
  );
  const constants: MappingRule[] = [
    {
      source: '$',
      target: 'f.name',
      converter: 'constant',
      options: { value: 'fixed' },
    },
  ];
  assert.ok(
    validateMappingRules(constants, targets, 'lines').some(
      (i) => i.code === 'mapping.linesMixed',
    ),
    'accepted lines without an array rule',
  );
});

test('INT-3: narrowing acceptance bounds holds the run', async () => {
  const store = new MemoryConnectionMappingStore();
  await confirmMapping(store, {
    key,
    rows,
    targets,
    releaseRoot: root,
    ...authorization(),
  });
  for (const [change, id, limits] of [
    ['length', 'f.name', { maximumLength: 19 }],
    ['scale', 'f.amount', { scale: 1 }],
    ['minor unit', 'f.amount', { minorUnit: 1 }],
    ['whole digits', 'f.amount', { precision: 17 }],
  ] as const) {
    const gate = await runnableMapping(store, key, {
      targets: targets.map((t) => (t.id === id ? { ...t, ...limits } : t)),
    });
    assert.equal(
      gate.status === 'held' && gate.code,
      'mapping.stale',
      'missed narrower ' + change,
    );
    assert.deepEqual(gate.status === 'held' && gate.targets, [id]);
  }
  const wider = targets.map((t) =>
    t.id === 'f.amount'
      ? { ...t, precision: 19, scale: 3 }
      : t.id === 'f.name'
        ? { ...t, maximumLength: 25 }
        : t,
  );
  assert.equal(
    (await runnableMapping(store, key, { targets: wider })).status,
    'ready',
  );
});

test('INT-3: JSON numbers bypass text separators and unsafe values are refused', () => {
  const number = (value: unknown) =>
    convertValue(
      {
        source: 'x',
        target: 'f.rate',
        converter: 'decimal',
        options: { decimalMark: ',', grouping: '.' },
      },
      target('f.rate'),
      value,
    );
  assert.deepEqual(
    number(1.234),
    { value: '1.234' },
    'JSON number was regrouped',
  );
  assert.deepEqual(number('1.234'), { value: '1234' });
  for (const unsafe of [
    NaN,
    Infinity,
    -Infinity,
    -0,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    const result = convertValue(
      { source: 'x', target: 'f.count', converter: 'integer' },
      target('f.count'),
      unsafe,
    );
    assert.equal(
      result && 'problem' in result && result.problem.code,
      'mapping.valueOutOfRange',
      'unsafe JSON number accepted',
    );
  }
});

test('INT-3: currency minor units and whole number limits constrain exact text', () => {
  const money = { ...target('f.amount'), minorUnit: 0 };
  const amount = convertValue(
    { source: 'x', target: money.id, converter: 'decimal' },
    money,
    '1.23',
  );
  assert.equal(
    amount && 'problem' in amount && amount.problem.code,
    'import.amountScale',
    'ignored the currency minor unit',
  );
  const integer = (x: string, precision: number | null) =>
    convertValue(
      { source: 'x', target: 'f.count', converter: 'integer' },
      { ...target('f.count'), precision },
      x,
    );
  assert.deepEqual(integer('-00321', 3), { value: '-321' });
  assert.ok('problem' in integer('1000', 3)!, 'whole number overflow accepted');
  assert.ok(
    'problem' in integer('1'.repeat(MAPPING_LIMITS.textBytes + 1), null)!,
    'unbounded integer accepted',
  );
});

test('INT-3: the 1904 calendar ends at year 9999', () => {
  const date = (serial: number) =>
    convertValue(
      {
        source: 'x',
        target: 'f.due',
        converter: 'date',
        options: { format: 'serial1904' },
      },
      target('f.due'),
      serial,
    );
  assert.deepEqual(date(2_957_003), { value: '9999-12-31' });
  assert.ok('problem' in date(2_957_004)!, 'accepted a five digit year');
});

test('INT-3: flat file columns must belong to the source object', () => {
  for (const name of ['__proto__', 'toString']) {
    assert.equal(readSource(name, {}), undefined, 'read a prototype property');
    assert.equal(readSource(name, { [name]: 'yes' }), 'yes');
  }
});

test('INT-3: compound headers and embedded credentials are excluded from the request', async () => {
  const model = recordedModel(() => []);
  const columns = [
    { name: 'Ordinary', samples: ['green'] },
    { name: 'Cards', samples: [canaryPlain()] },
    { name: 'userpassword', samples: [canaryPlain()] },
    { name: 'Memo', samples: ['see [' + canaryToken() + '] in the notes'] },
  ];
  await proposeMapping({ columns, targets, model, prices });
  const body = model.requests[0]!;
  assert.ok(body.includes('Ordinary'));
  assert.ok(!body.includes('Cards'), 'short credential header exposed');
  assert.ok(
    !body.includes('userpassword'),
    'compound credential header exposed',
  );
  assert.ok(!body.includes(canaryToken()), 'embedded credential exposed');
});

test('INT-3: the proposal enforces the priced output and valid rates', async () => {
  const model = recordedModel(() => []);
  const settings = { ...MAPPING_PROPOSAL_RECOMMENDED, maxOutputTokens: 777 };
  const base = {
    model,
    settings,
    targets,
    columns: [{ name: 'Misc', samples: ['x'] }],
  };
  for (const invalid of [-1, NaN, Infinity]) {
    for (const rates of [
      { input: invalid, output: 5 },
      { input: 1, output: invalid },
    ]) {
      const outcome = await proposeMapping({ ...base, prices: rates });
      assert.equal(
        outcome.model.status === 'refused' && outcome.model.code,
        'mapping.proposalUnpriced',
        'bad price accepted',
      );
    }
  }
  assert.equal(model.requests.length, 0);
  await proposeMapping({ ...base, prices });
  assert.equal(
    (JSON.parse(model.requests[0]!) as { maxOutputTokens: number })
      .maxOutputTokens,
    777,
    'priced token limit missing',
  );
});

test('INT-3: a date format tie or no match requires a choice before confirmation', async () => {
  const store = new MemoryConnectionMappingStore();
  for (const sample of ['03/04/2026', 'bad', '46022']) {
    const columns = [
      { name: 'Name', samples: ['Ada'] },
      { name: 'Due date', samples: [sample] },
    ];
    const proposal = (await proposeMapping({ columns, targets })).rows;
    assert.equal(
      proposal[1]!.options?.format,
      undefined,
      'the proposer guessed an uncertain date',
    );
    const html = renderMappingTable({
      caption: 'Dates',
      formId: 'f',
      rows: proposal,
      targets,
      columns,
    });
    assert.ok(
      html.includes('Choose the date format'),
      'missing blank date choice',
    );
    assert.ok(!html.includes('value="dmy" selected'));
    const form = new URLSearchParams({
      'map-1-target': 'f.name',
      'map-1-converter': 'text',
      'map-2-target': 'f.due',
      'map-2-converter': 'date',
      'map-2-format': '',
    });
    const confirm = () =>
      confirmMapping(store, {
        key,
        rows: readMappingTable(form, proposal, columns, targets),
        targets,
        releaseRoot: root,
        ...authorization(),
      });
    await assert.rejects(
      confirm(),
      (e: unknown) =>
        e instanceof MappingRefusal && e.code === 'mapping.optionsInvalid',
      'confirmed an unset date format',
    );
    form.set('map-2-format', 'mdy');
    assert.equal(
      readMappingTable(form, proposal, columns, targets)[1]!.options?.format,
      'mdy',
    );
  }
  const unique = await proposeMapping({
    columns: [{ name: 'Due date', samples: ['12/31/2026'] }],
    targets,
  });
  assert.equal(unique.rows[0]?.options?.format, 'mdy');
});

test('INT-3: choose an available link key for that relation or refuse', async () => {
  for (const linkKeys of [[], ['f.code', 'f.alt']]) {
    const available = targets.map((t) =>
      t.kind === 'relation' ? { ...t, linkKeys } : t,
    );
    const columns = [
      { name: 'Name', samples: ['Ada'] },
      { name: 'Owner', samples: ['A'] },
    ];
    const proposal = (await proposeMapping({ columns, targets: available }))
      .rows;
    const html = renderMappingTable({
      caption: 'Keys',
      formId: 'f',
      rows: proposal,
      targets: available,
      columns,
    });
    assert.ok(
      html.includes('name="map-2-key"') &&
        html.includes('Choose a declared link key'),
      'missing link selector',
    );
    const form = new URLSearchParams({
      'map-1-target': 'f.name',
      'map-1-converter': 'text',
      'map-2-target': 'r.owner',
      'map-2-converter': 'link',
    });
    const store = new MemoryConnectionMappingStore();
    const confirm = () =>
      confirmMapping(store, {
        key,
        rows: readMappingTable(form, proposal, columns, available),
        targets: available,
        releaseRoot: root,
        ...authorization(),
      });
    for (const invalid of [
      '',
      JSON.stringify(['other', 'f.alt']),
      JSON.stringify(['r.owner', 'missing']),
    ]) {
      form.set('map-2-key', invalid);
      await assert.rejects(
        confirm(),
        (e: unknown) =>
          e instanceof MappingRefusal && e.code === 'mapping.optionsInvalid',
        'invalid link accepted',
      );
    }
    if (linkKeys.length) {
      assert.ok(html.includes('Owner / f.alt'));
      form.set('map-2-key', JSON.stringify(['r.owner', 'f.alt']));
      assert.equal(
        readMappingTable(form, proposal, columns, available)[1]!.options
          ?.keyFieldId,
        'f.alt',
        'selected link key lost',
      );
      await confirm();
      assert.equal(store.confirmations.length, 1);
    }
  }
});
