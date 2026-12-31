/**
 * BATCH-284: what the join of a company's own queries with parts of a page,
 * reports and the engines' newer sources adds. The rows of a program keep their
 * mark wherever they stand, and a query reads only what stands in one snapshot.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readsWhole } from '../../packages/canonical-model/src/engine-sources.js';

import { drawnRows } from '../../apps/web/src/drawings.js';
import { pagePartAnswers } from '../../apps/web/src/page-part-answers.js';
import {
  companyQuerySourceId,
  companyQuerySourceOffers,
  engineCatalogue,
  engineRestsOf,
  keptWithTheirUnits,
  listsTold,
  readName,
  restsTogether,
  workedOutWords,
  type EngineRests,
  type WorkedOutMark,
} from '../../packages/canonical-model/src/index.js';
import {
  fieldsThere,
  roleReadsProblem,
} from '../../packages/canonical-model/src/role-reads.js';
import { flowTypes } from '../../packages/canonical-model/src/workflow-sources.js';
import { workflowRestsBecause } from '../../packages/canonical-model/src/workflow-rests.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import '../../packages/postgres-provider/src/serving-gateways.js';
import { SourceListRefusal } from '../../packages/postgres-provider/src/engine-read-common.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  saidWith,
  type SourceReportPage,
} from '../../packages/runtime/src/source-report.js';
import {
  hideWorth,
  ownSkiffs,
  ownWorth,
  QUERIES,
  REQUEST,
  seesKeepers,
  SKIFF,
  trades,
} from '../helpers/company-query-fixture.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { applied } from '../helpers/line-host-fixture.js';
import { supplierTypes } from '../helpers/monthly-books-designs.js';
import { WHO_OWES_SOURCE, whoOwes } from '../helpers/who-owes-fixture.js';
import {
  entity,
  field,
  flowRelease,
  state,
} from '../helpers/workflow-flow-world.js';

const OWN: WorkedOutMark = {
  by: 'Cold kilns',
  asAt: '2026-06-30T10:42:00.000Z',
  onlyOwn: true,
};
const SOURCE = 'company.query:source.cold-kilns';
/** What it says of itself: each row is about a kiln. */
const DECLARED = {
  sourceId: SOURCE,
  speaksOf: 'now',
  columns: [{ columnId: 'of', value: { kind: 'record', typeIds: ['kiln'] } }],
  narrowedBy: ['of'],
};

test('a part of a record page says why an engine gives no rows, and that a right is missing only where one is', async () => {
  const part = async (rowsOfRecord: () => Promise<never>) =>
    pagePartAnswers(
      {
        view: { engines: { sources: [DECLARED] } },
        company: 'a',
        record: { entityId: 'kiln', recordId: 'one' },
        children: [],
      } as never,
      { rowsOfRecord },
      [
        {
          entries: [{ source: SOURCE, columns: [{ columnId: 'name' }] }],
        } as never,
      ],
    );
  const why = 'A kiln has no size. Give it one first.';
  const [said] = await part(() =>
    Promise.reject(new SourceListRefusal('SOURCE_LIST_REFUSED', why)),
  );
  assert.deepEqual([said?.state, said?.say], [undefined, [why]]);
  const [none] = await part(() => Promise.resolve(null as never));
  assert.deepEqual([none?.state, none?.say], ['withheld', []]);
});

test('a part of a record page says whose program gave its rows, also when the reader has none of their own', async () => {
  const part = async (workedOut: WorkedOutMark | undefined, names: string[]) =>
    pagePartAnswers(
      {
        view: { engines: { sources: [DECLARED] } },
        company: 'a',
        record: { entityId: 'kiln', recordId: 'one' },
        children: [],
      } as never,
      {
        rowsOfRecord: () =>
          Promise.resolve({
            columns: [
              { columnId: 'name', label: 'Name', value: { kind: 'text' } },
            ],
            withheld: [],
            rows: names.map((name) => ({ rowId: name, values: { name } })),
            more: false,
            leftOut: false,
            ...(workedOut && { workedOut }),
          }),
      },
      [
        {
          entries: [{ source: SOURCE, columns: [{ columnId: 'name' }] }],
        } as never,
      ],
    );
  assert.deepEqual((await part(OWN, ['Tall']))[0]?.say, [workedOutWords(OWN)]);
  assert.deepEqual((await part(OWN, []))[0]?.say, [workedOutWords(OWN)]);
  // An engine's own rows say nothing of a program, and none is no part.
  assert.deepEqual((await part(undefined, ['Tall']))[0]?.say, []);
  assert.deepEqual(await part(undefined, []), []);
});

test('a report says whose program gave its rows, before what else it says', () => {
  const page = { said: ['Two have no day.'], chosen: false, workedOut: OWN };
  assert.deepEqual(saidWith(page as unknown as SourceReportPage), [
    workedOutWords(OWN),
    'Two have no day.',
  ]);
});

test('a query is offered no source whose engine works its rows out in a step of its own', () => {
  const { sources } = engineCatalogue(trades(...QUERIES()).authored);
  const offered = new Set(
    companyQuerySourceOffers({ sources, figures: new Map() } as never).map(
      ({ source }) => source,
    ),
  );
  assert.ok([...sources.values()].some(({ ownStep }) => ownStep));
  for (const source of sources.values()) {
    if (source.ofOneRecord) continue;
    const { prepare, source: read } = engineSourceReader(source.provider);
    // Whoever reads nothing on the snapshot of others has to say so.
    if (prepare && !read) assert.equal(source.ownStep, true, source.sourceId);
    if (source.ownStep) assert.ok(prepare, source.sourceId);
    if (source.ownStep || source.judged || source.reaches)
      assert.ok(!offered.has(source.sourceId), source.sourceId);
  }
});

test('rows that go back only so far are no whole answer for a company’s program', () => {
  const whole = {
    sourceId: 'a:source.hours',
    speaksOf: 'now',
    companies: 'one',
    parts: [],
    columns: [],
  } as never as Parameters<typeof readsWhole>[0];
  assert.equal(readsWhole(whole), true);
  assert.equal(
    readsWhole({
      ...whole,
      reaches: { column: { columnId: 'a:column.day' }, days: 60, most: 400 },
    }),
    false,
  );
});

test('a hidden currency or unit hides its amount for a query, a drawing, a list and a report alike', () => {
  const kept = { queryIds: ['q'], fieldIds: ['f:kept'] };
  const columns = [
    {
      columnId: 'amount',
      label: 'Amount',
      value: { kind: 'money', currency: { columnId: 'currency' } },
    },
    {
      columnId: 'currency',
      label: 'Currency',
      value: { kind: 'text' },
      rests: kept,
    },
    {
      columnId: 'much',
      label: 'How much',
      value: { kind: 'quantity', unit: { columnId: 'unit' } },
    },
    { columnId: 'unit', label: 'Unit', value: { kind: 'text' }, rests: kept },
    { columnId: 'name', label: 'Name', value: { kind: 'text' } },
  ] as const;
  // A list, a drawing over that list and a report ask this one function.
  const hidden = keptWithTheirUnits(columns, new Set(['currency', 'unit']));
  assert.deepEqual([...hidden].sort(), ['amount', 'currency', 'much', 'unit']);
  // A query rests on the currency of an amount it reads, and is not run.
  const restsOf = (valueId: string) =>
    engineRestsOf({
      source: { parts: [], columns },
      figures: [],
      columns: [{ said: 'value', of: { kind: 'engine', valueId } }],
    } as never);
  assert.deepEqual(restsOf('amount'), [kept]);
  assert.deepEqual(restsOf('much'), [kept]);
  assert.deepEqual(restsOf('name'), []);
  // A drawing over the company's own records, whose list names the currency
  // field apart from the amount.
  const list = {
    columns: ['name', 'amount'].map((field) => ({
      columnId: field,
      field,
      label: field,
      role: field === 'name' ? 'title' : 'value',
    })),
  } as never;
  const drawn = (currencyKept: boolean) =>
    drawnRows({
      drawing: {
        columns: [{ columnId: 'amount', label: 'Amount', canBeHidden: true }],
      } as never,
      whole: list,
      shown: list,
      records: [
        { recordId: 'a', values: { name: 'Tern', amount: '120.00' } },
      ] as never,
      withoutLabels: new Set(),
      present: (_record, _field, value) => String(value),
      currencyKept: (_record, field) => currencyKept && field === 'amount',
    });
  assert.deepEqual(
    (drawn(true) as readonly { readonly cells: unknown }[]).map(
      ({ cells }) => cells,
    ),
    [{ amount: { hidden: true } }],
  );
  assert.match(JSON.stringify(drawn(false)), /120\.00/u);
});

const step = (
  reads: string,
  recordTypeId = `northstar.app:entity.${REQUEST}`,
) => ({
  schemaVersion: 'v6',
  workflowId: 'tell-somebody',
  trigger: {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId,
  },
  bodyDigest: 'a'.repeat(64),
  grants: { operations: [], queries: [], reads: [reads] },
});
const saved = (reads: string, recordTypeId?: string) => ({
  kind: 'saveWorkflow',
  workflow: step(reads, recordTypeId),
});
const WORTH_SOURCE = companyQuerySourceId('my-worth');
/** The last of these is saved by a person; those before it are live. */
const saving = (
  { authored }: { readonly authored: unknown },
  ...chain: readonly unknown[]
) =>
  applyCustomizationPatches(
    authored as never,
    chain as never,
    undefined,
    true,
  ) as { status: string; message?: string; authored?: unknown };

test('a workflow that reads a list through a query is refused beside a role that is kept from it, where one of the two is saved', () => {
  const save = { kind: 'saveLogicBlock', block: ownWorth() };
  for (const [kept, told, words] of [
    [
      hideWorth,
      /What this workflow reads may tell “Worth” of Skiffs, which “Technician” does not see/u,
      /“Worth” cannot be hidden from “Technician”: an automatic step/u,
    ],
    [
      ownSkiffs,
      /What this workflow reads may tell the records of others of Skiffs, and “Technician” is kept to its own/u,
      /“Technician” cannot be kept to its own records of Skiffs/u,
    ],
  ] as const) {
    const beside = trades(seesKeepers, save, kept);
    assert.match(
      String(saving(beside, saved(WORTH_SOURCE)).message),
      told,
      'the workflow is saved last',
    );
    assert.match(
      String(
        saving(trades(seesKeepers, save), saved(WORTH_SOURCE), kept).message,
      ),
      words,
      'the entry of the role is saved last',
    );
    // One that reads something else stands beside it.
    const other = saving(beside, saved('northstar.stock:source.free_now'));
    assert.equal(other.status, 'applied', other.message);
    // Another change is never refused for it: the workflow rests, and says so.
    const live = {
      ...(beside.authored as Record<string, unknown>),
      workflows: [step(WORTH_SOURCE)],
    };
    assert.equal(roleReadsProblem(live, 'recorded'), null);
    assert.match(
      String(workflowRestsBecause(live, step(WORTH_SOURCE))),
      /^What it reads may tell .*Skiff.*It goes on by itself/u,
    );
    const later = saving(
      { authored: live },
      {
        kind: 'addField',
        entity: `northstar.app:entity.${SKIFF}`,
        field: { label: 'Colour', type: 'text' },
      },
    );
    assert.equal(later.status, 'applied', later.message);
    // Given back, it goes on by itself.
    const back = saving(
      { authored: live },
      {
        ...kept,
        hiddenFields: [],
        ownBy: undefined,
      },
    );
    assert.equal(back.status, 'applied', back.message);
    assert.equal(workflowRestsBecause(back.authored, step(WORTH_SOURCE)), null);
  }
});

const DUE = 'northstar.steps:source.due';
const hideHours = {
  kind: 'declareRoleReads',
  roleKey: 'desk',
  entity: entity('outing'),
  hiddenFields: [field('outing_hours_used')],
};
const deskRole = {
  kind: 'saveStaffRole',
  role: {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: [
      'northstar.app:permission.custom_outing_read',
      'northstar.app:permission.custom_quillon_read',
    ],
  },
};
/** Another type gets a day to be done by, and stands in the same source. */
const outingsDue = {
  kind: 'declareStepDeadline',
  entity: entity('outing'),
  state: state('outing_out'),
  dayField: field('outing_back_on'),
};

test('a source that grows by itself refuses no other change: what reads it rests, in the release too', () => {
  const live = flowRelease([deskRole, hideHours, saved(DUE, entity('zibbet'))]);
  assert.equal(workflowRestsBecause(live.authored, step(DUE)), null);
  assert.deepEqual(restingIn(live.compiled), [[], ['tell-somebody']]);
  const grown = saving(live, outingsDue);
  assert.equal(grown.status, 'applied', grown.message);
  assert.match(
    String(workflowRestsBecause(grown.authored, step(DUE))),
    /may tell “Hours used” of Outings?, which “Desk” does not see/u,
  );
  // It compiles, names the one that rests, and has nothing of it to run.
  assert.deepEqual(
    restingIn(hireRelease(grown.authored as Record<string, unknown>)),
    [['tell-somebody'], []],
  );
  // The role's own entry is not refused again for what rests already.
  const more = saving(
    grown as never,
    {
      kind: 'addField',
      entity: entity('outing'),
      field: { label: 'Note', type: 'text' },
    },
    {
      ...hideHours,
      hiddenFields: [...hideHours.hiddenFields, field('outing_note')],
    },
  );
  assert.equal(more.status, 'applied', more.message);
});

test('an upgrade whose source rests on one list more goes on, and what reads it rests', () => {
  const ours = flowRelease().authored;
  const next = flowRelease([outingsDue]).authored;
  const chain = [
    deskRole,
    hideHours,
    saved(DUE, entity('zibbet')),
  ] as never as Parameters<typeof replayCustomizationPatches>[1];
  const result = replayCustomizationPatches(
    next,
    chain,
    chain.map((_, at) => ({
      parent: applied(ours, chain.slice(0, at)),
      differentBase: true,
      patchId: `change-${String(at)}`,
    })),
  ) as unknown as { status: string; authored: Record<string, unknown> };
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  assert.deepEqual(restingIn(hireRelease(result.authored)), [
    ['tell-somebody'],
    [],
  ]);
});

/** The workflows a release names as resting, and those it can run. */
function restingIn(release: ReturnType<typeof hireRelease>) {
  const { bundle } = parseCompiledApplication(release).application.compiled;
  const payload = bundle.artifacts
    .map(
      ({ canonicalBytes }) =>
        JSON.parse(new TextDecoder().decode(canonicalBytes)) as Record<
          string,
          unknown
        >,
    )
    .find(({ kind }) => kind === 'workflowPayload') as unknown as {
    resting?: string[];
    workflows: { workflowId: string }[];
  };
  return [
    payload.resting ?? [],
    payload.workflows.map(({ workflowId }) => workflowId),
  ];
}

test('a query hands on every member of what stands under it', () => {
  const every: Required<EngineRests> = {
    queryIds: ['q:list'],
    wholeQueryIds: ['q:list'],
    readQueryIds: ['q:read'],
    sharedQueryIds: ['q:shared'],
    fieldIds: ['f:one'],
    links: [{ queryId: 'q:link', relationId: 'r:one' }],
    nameFieldIds: ['f:name'],
    names: [{ queryId: 'q:name', fieldIds: ['f:called'] }],
    operationIds: ['o:do'],
    readBy: ['p:read'],
    permissionIds: ['p:send'],
  };
  const other = { queryIds: ['q:other', 'q:list'], fieldIds: [] };
  assert.deepEqual(restsTogether([every, other, every]), {
    ...every,
    queryIds: ['q:list', 'q:other'],
  });
  assert.deepEqual(listsTold(every), [
    'q:list',
    'q:read',
    'q:shared',
    'q:name',
    'q:link',
  ]);
  // Customers that every company shares are read through, not listed.
  const { authored } = flowRelease([
    supplierTypes(),
    { kind: 'saveLogicBlock', block: whoOwes() },
  ]);
  const source = engineCatalogue(authored).sources.get(WHO_OWES_SOURCE)!;
  assert.deepEqual(source.parts[0]!.rests.readQueryIds, [
    'northstar.app:query.party_list',
  ]);
  assert.match(
    readName(authored, WHO_OWES_SOURCE, 'Who owes us'),
    /through it “Open documents”.*“Customers and suppliers”|“Part/u,
  );
});

test('a field, a total, a link or a stage that is gone counts as not there, so what rested on it is told to nobody', () => {
  const { authored } = flowRelease();
  const outing = entity('outing');
  const [hours, link, stage] = [
    field('outing_hours_used'),
    'northstar.app:relation.custom_outing_zibbet',
    'northstar.app:derived_state_field.machine.custom_outing',
  ];
  const there = fieldsThere(authored, outing);
  for (const id of [hours, link, stage]) assert.ok(there.has(id), id);
  assert.ok(!there.has(field('quillon_weight')));
  assert.ok(fieldsThere(authored).has(field('quillon_weight')));
  const retired = (section: string, key: string, id: string) => ({
    ...authored,
    [section]: (authored[section] as Record<string, unknown>[]).map((row) =>
      row[key] === id ? { ...row, lifecycle: 'retired' } : row,
    ),
  });
  assert.ok(!fieldsThere(retired('fields', 'fieldId', hours)).has(hours));
  assert.ok(!fieldsThere(retired('relations', 'relationId', link)).has(link));
});

test('a workflow that starts by the one bare word of old still stands on the page of its own type', () => {
  const design = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const receipt = ['northstar.app:entity.goods_receipt'];
  assert.deepEqual(
    flowTypes({
      ...design,
      workflows: [
        {
          trigger: 'goodsReceiptPosted',
          grants: { operations: ['northstar.app:operation.any'] },
        },
      ],
    }),
    { acted: receipt, started: receipt },
  );
});
