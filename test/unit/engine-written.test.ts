/**
 * SMART-LIST-1: what a change writes is settled when it is drafted. Applying a
 * stored change copies it and asks the design alone, so every recorded change
 * gives the same design and the same release for good: after an engine changed a
 * label, gained an entry or lost one, and for changes stored before engines were
 * read through the catalogue.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  canonicalize,
  chargeFigureId,
  engineCatalogue,
  enginesInUse,
  lateCard,
  normalizeApplicationPackage,
  type EngineSourceProvider,
} from '../../packages/canonical-model/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import {
  compileCustomizationCandidate,
  customizationTargets,
  parseCustomizationPatch,
  recordedChange,
  withoutWritten,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  billingDraftsAuthored,
  chargeSoFarView,
} from '../helpers/billing-drafts-fixture.js';
import {
  byPromise,
  lateList,
  officePage,
  officeRole,
  TRADES,
} from '../helpers/first-page-fixture.js';
import { repairAuthored } from '../helpers/clocks-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  BILL_LATE,
  BILL_SAID,
  BILL_TWICE,
  BILL_TWICE_IN,
  MONEY_OUT,
  moneyOutEngine,
  OUT,
} from '../helpers/money-out-engine.js';
import { shop } from '../helpers/role-reads-fixture.js';
import {
  all,
  at,
  authoredWith,
  BILL,
  compare,
  listOf,
  number,
  today,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const plain = authoredWith(false);
const LIST = at('surface.custom_money_out_list');
const BILLS = listOf(BILL);
const value = (valueId: string) =>
  ({ kind: 'engine', schemaVersion: 'v6', valueId }) as never;
const definition = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const parsed = (input: Json): CustomizationPatch => {
  const result = parseCustomizationPatch(JSON.parse(JSON.stringify(input)));
  assert.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 400));
  return result.patch;
};
const design = (
  chain: readonly CustomizationPatch[],
  base: Json = plain,
  recorded = true,
): Json => {
  const result = applyCustomizationPatches(
    base,
    chain,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    recorded,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 500));
  return result.authored as Json;
};
/** Each change as it is recorded, on the design of those before it. */
const drafted = (...changes: readonly Json[]): CustomizationPatch[] =>
  changes.reduce<CustomizationPatch[]>(
    (chain, change) => [
      ...chain,
      recordedChange(parsed(change), definition(design(chain))),
    ],
    [],
  );
const rootOf = (authored: Json): string =>
  /"releaseRoot":"([^"]+)"/u.exec(
    JSON.stringify(
      rentalApplication(
        structuredClone(authored) as never,
        customPermissionBindings(authored),
      ),
    ),
  )![1]!;

const madeList = {
  kind: 'saveListView',
  surface: MONEY_OUT,
  listLabel: 'Money out',
  label: 'Late',
  columns: [OUT.name, OUT.due, OUT.late, OUT.left, OUT.currency],
  sort: [{ column: OUT.due, direction: 'ascending' }],
  filters: [],
  conditions: all(
    compare(value(OUT.due), 'lessThan', today()),
    compare(value(OUT.left), 'greaterThan', number('0', 'CAD')),
  ),
  totals: [OUT.left],
};
const beside = {
  kind: 'saveListView',
  surface: BILLS,
  label: 'Twenty or more',
  columns: [at(`list_column.${BILL}_list_name`), BILL_LATE, BILL_TWICE],
  sort: [{ column: BILL_LATE, direction: 'descending' }],
  filters: [],
  conditions: compare(value(BILL_TWICE), 'greaterThan', number('20', 'CAD')),
  totals: [BILL_TWICE],
};
const asked = {
  kind: 'arrangeLayout',
  surface: LIST,
  order: [OUT.name, OUT.asked, OUT.due, OUT.late, OUT.left, OUT.currency],
};
const inWords = {
  kind: 'arrangeLayout',
  surface: BILLS,
  order: [at(`field.${BILL}_name`), BILL_SAID],
};
const chain = drafted(madeList, beside, asked, inWords);

/** The engine as a later version of the platform may have it. */
const { figures, sources } = moneyOutEngine;
const later: Record<string, Partial<EngineSourceProvider>> = {
  'other labels, another order and smaller pages': {
    figures: (revision) =>
      figures!(revision)
        .map((one) => ({
          ...one,
          label: `${one.label} (new)`,
          limits: { ...one.limits, page: 5 },
        }))
        .reverse(),
    sources: (revision) =>
      sources!(revision).map((one) => ({
        ...one,
        label: 'Called something else',
        columns: one.columns
          .map((column) => ({ ...column, label: `${column.label} (new)` }))
          .reverse(),
      })),
  },
  'an entry more': {
    figures: (revision) =>
      figures!(revision).flatMap((one) => [
        one,
        { ...one, figureId: `${one.figureId}_more`, label: 'One more' },
      ]),
    sources: (revision) =>
      sources!(revision).flatMap((one) => [
        {
          ...one,
          columns: [
            {
              columnId: 'acme.moneyout:column.added',
              label: 'Added',
              value: { kind: 'text' as const },
            },
            ...one.columns,
          ],
        },
        { ...one, sourceId: `${one.sourceId}_more` },
      ]),
  },
  'every entry gone': { figures: () => [], sources: () => [] },
};
const under = <T>(other: Partial<EngineSourceProvider>, act: () => T): T => {
  Object.assign(moneyOutEngine, other);
  try {
    return act();
  } finally {
    Object.assign(moneyOutEngine, { figures, sources });
  }
};

test('a drafted change holds what it takes over of an engine, and nothing sent in does', () => {
  const written = chain.map(
    (change) => (change as { written?: Json }).written as Json,
  );
  assert.equal(written[0]!.query, at(`query.${BILL}_list`));
  assert.deepEqual(
    (written[0]!.columns as Json[]).map(({ label }) => label),
    [
      ...['Name', 'Due', 'Days late', 'Left', 'Currency'],
      ...['What it is', 'Asked for', 'In words'],
    ],
  );
  assert.deepEqual(written[0]!.currencies, [
    { of: OUT.left, by: OUT.currency },
  ]);
  assert.deepEqual(written[1]!.currencies, [
    { of: BILL_TWICE, by: BILL_TWICE_IN },
  ]);
  assert.deepEqual(
    (written[1]!.columns as Json[]).map(({ columnId }) => columnId),
    [BILL_LATE, BILL_TWICE],
  );
  // The list has all its columns already, so arranging them takes over nothing.
  assert.equal(written[2], undefined);
  assert.deepEqual(written[3], {
    columns: [{ columnId: BILL_SAID, label: 'In words', sortable: false }],
  });
  // Recording it again changes nothing; what somebody sent in is taken off.
  const parent = definition(plain);
  assert.equal(
    canonicalize(recordedChange(chain[0]!, parent)),
    canonicalize(chain[0]!),
  );
  assert.equal('written' in withoutWritten(chain[0]!), false);
  assert.equal(
    canonicalize(recordedChange(withoutWritten(chain[0]!), parent)),
    canonicalize(chain[0]!),
  );
  // Members of one set stand on each other.
  const set = recordedChange(
    parsed({ kind: 'changeSet', patches: [madeList, beside] }),
    parent,
  );
  assert.deepEqual(
    set.kind === 'changeSet' &&
      set.patches.map((member) => (member as { written?: Json }).written),
    [written[0], written[1]],
  );
  // A plain view takes over nothing, so it is recorded as ever.
  const own = parsed({
    ...beside,
    label: 'Plain',
    columns: [beside.columns[0]!],
    sort: [],
    conditions: undefined,
    totals: undefined,
  });
  assert.equal(recordedChange(own, parent), own);
});

test('how far back a list goes is written into the change that says it', () => {
  // The time engine's rows grow for good; a type with a clock declares them.
  const clocked = {
    ...repairAuthored(),
  } as unknown as Json;
  const parent = definition(clocked);
  const made = recordedChange(
    parsed({
      kind: 'saveListView',
      surface: 'northstar.time:source.clocked',
      listLabel: 'Hours',
      label: 'All',
      columns: ['northstar.time:column.title'],
      sort: [],
      filters: [],
    }),
    parent as never,
  );
  assert.equal((made as { written?: { days?: number } }).written?.days, 92);
  const change = parsed({
    kind: 'saveListView',
    surface: `${NS}:surface.custom_hours_list`,
    listLabel: 'Hours',
    days: 30,
    label: 'More',
    columns: ['northstar.time:column.title'],
    sort: [],
    filters: [],
  });
  const applied = applyCustomizationPatches(clocked, [made]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const second = recordedChange(
    change,
    definition((applied as { authored: Json }).authored) as never,
  );
  assert.ok(
    (second as { written?: unknown }).written,
    'a change of the days alone is not settled when it is drafted',
  );
  const both = applyCustomizationPatches(clocked, [made, second]);
  assert.equal(both.status, 'applied', JSON.stringify(both));
  const list = (
    both as unknown as { authored: { surfaces: Json[] } }
  ).authored.surfaces.find(
    ({ surfaceId }) => surfaceId === `${NS}:surface.custom_hours_list`,
  )!.list as { source: { days?: number } };
  assert.equal(list.source.days, 30);
  const far = applyCustomizationPatches(clocked, [
    made,
    { ...change, days: 3_000 } as never,
  ]);
  assert.equal(far.status, 'refused');
});

test('a recorded change that lost what it took over is refused, never filled in from today', () => {
  const result = applyCustomizationPatches(
    plain,
    [withoutWritten(chain[0]!)],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    true,
  );
  assert.equal(result.status, 'refused');
});

test('a change is not compiled for keeping without what it took over', () => {
  const compile = (change: CustomizationPatch) =>
    compileCustomizationCandidate({
      acknowledgement: readUnboundPermissionAcknowledgementFor(
        'apps/web/release/app.authored.json',
        'northstar.app:package.application',
      ),
      base: plain,
      chain: [change],
      parent: parseCompiledApplication(
        readCompiledRelease('apps/web/release/app.compiled'),
      ).application,
    });
  const lost = compile(withoutWritten(chain[0]!));
  assert.equal(lost.status, 'refused');
  assert.match(
    (lost as { message: string }).message,
    /could not be written down with it\. Nothing was saved/u,
  );
  // With it the compiler is asked, which wants its own process for this.
  assert.notEqual(compile(chain[0]!).status, 'refused');
});

test('a label, an entry more and an entry gone change no stored design and no release', () => {
  const now = design(chain);
  const root = rootOf(now);
  for (const [what, other] of Object.entries(later))
    under(other, () => {
      assert.equal(canonicalize(design(chain)), canonicalize(now), what);
      assert.equal(rootOf(now), root, what);
      // Nor is the next change of the company stopped by it.
      const next = parsed({
        kind: 'addField',
        entity: at(`entity.${BILL}`),
        field: { label: 'Shelf', required: false, type: 'text' },
      });
      assert.ok(design([...chain, next], plain, false));
      // Customize still opens.
      assert.ok(customizationTargets(definition(now)).lists.length);
    });
});

test('an upgrade goes on where the company renamed or took off what was written', () => {
  const view = (authored: Json, surfaceId: string, label: string) =>
    (
      (authored.surfaces as Json[]).find((one) => one.surfaceId === surfaceId)!
        .list as { views: { viewId: string; label: string }[] }
    ).views.find((one) => one.label === label)!.viewId;
  const renamed = drafted(madeList, beside, asked, inWords, {
    ...madeList,
    surface: LIST,
    listLabel: 'Still to come in',
    view: view(design(chain), LIST, 'Late'),
    label: 'Too late',
  });
  const off = [
    ...renamed,
    ...[
      [LIST, 'Too late', madeList.columns],
      [BILLS, 'Twenty or more', beside.columns],
    ].map(([surface, label, columns]) =>
      parsed({
        kind: 'saveListView',
        surface,
        label,
        columns,
        sort: [],
        filters: [],
        off: true,
        view: view(design(renamed), surface as string, label as string),
      }),
    ),
    parsed({
      kind: 'arrangeLayout',
      surface: BILLS,
      hide: [BILL_LATE, BILL_TWICE, BILL_SAID],
    }),
  ];
  for (const recorded of [chain, renamed, off]) {
    const now = canonicalize(design(recorded));
    for (const [what, other] of Object.entries(later))
      under(other, () => {
        const result = replayCustomizationPatches(plain as never, recorded);
        assert.equal(
          result.status,
          'applied',
          `${what}: ${JSON.stringify(result).slice(0, 400)}`,
        );
        assert.equal(
          canonicalize((result as { authored: Json }).authored),
          now,
          what,
        );
      });
  }
});

test('what a page is told of an engine comes from today, beside the design', () => {
  const now = definition(design(chain));
  /** Without what a field of a record's form is picked from. */
  const listed = (
    sources: NonNullable<ReturnType<typeof enginesInUse>>['sources'],
  ) => sources.filter(({ fills }) => !fills?.length);
  const said = (surface: string) =>
    Object.values(enginesInUse(now)!.conditionWords[surface]!);
  assert.deepEqual(said(LIST), [
    'Due is before today and Left is more than CAD 0',
  ]);
  under(later['other labels, another order and smaller pages']!, () => {
    assert.deepEqual(said(LIST), [
      'Due (new) is before today and Left (new) is more than CAD 0',
    ]);
    assert.equal(enginesInUse(now)!.sources[0]!.label, 'Called something else');
  });
  under(later['every entry gone']!, () => {
    const { sources: none, figures: neither } = enginesInUse(now)!;
    assert.deepEqual([listed(none), neither], [[], []]);
  });
  // Books alone: what the fields of their records are picked from, no more.
  const bare = enginesInUse(definition(plain))!;
  assert.deepEqual(
    [listed(bare.sources), bare.figures, bare.conditionWords],
    [[], [], {}],
  );
});

test('RUNNING-CHARGE-2: a stored “charge so far” still writes the column it wrote', () => {
  const { authored } = billingDraftsAuthored({ member: true });
  const surfaceId = `${NS}:surface.custom_agreement_list`;
  const list = (of: Json) =>
    (of.surfaces as Json[]).find((one) => one.surfaceId === surfaceId)!
      .list as {
      pageSize: number;
      columns: Json[];
      views: { label: string; layout?: { columns: string[] } }[];
    };
  const stored = parsed(chargeSoFarView(authored as never));
  assert.equal(recordedChange(stored, definition(authored as never)), stored);
  const made = design([stored], authored as never);
  const quote = `${NS}:query.custom_agreement_billing_quote`;
  const column = list(made).columns.at(-1)!;
  assert.deepEqual(column, {
    columnId: `${NS}:list_column.custom_agreement_list_custom_agreement_billing_quote`,
    label: 'Charge so far (before tax)',
    orderKey: column.orderKey,
    field: `${NS}:metric.custom_agreement_billing_explanation`,
    role: 'value',
    priority: list(made).columns.length - 1,
    sortable: false,
    format: 'money',
    charge: {
      query: {
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId: quote,
      },
    },
  });
  assert.equal(list(made).pageSize, 25);
  assert.equal(
    list(made).views.at(-1)!.layout!.columns.at(-1),
    column.columnId,
  );
  // Whoever reads it meets the one figure of the catalogue.
  const figure = chargeFigureId(`${NS}:entity.custom_agreement`);
  assert.deepEqual(
    enginesInUse(definition(made))!.figures.map(({ figureId }) => figureId),
    [figure],
  );
  assert.ok(engineCatalogue(made).figures.has(figure));
});

test('FIRST-PAGE-1: a stored page that shows Late still applies as it did, and is offered to nobody new', () => {
  const { authored, said } = shop(...TRADES, byPromise, officeRole, {
    kind: 'declareFirstPage',
    roleKey: officePage.roleKey,
    parts: ['late', `create ${NS}:surface.custom_jobs_form`],
  });
  assert.equal(said, null);
  assert.deepEqual((authored as Json).firstPages, [
    {
      schemaVersion: 'v6',
      roleKey: officePage.roleKey,
      parts: [
        { kind: 'late' },
        { kind: 'create', surface: `${NS}:surface.custom_jobs_form` },
      ],
    },
  ]);
  const offers = customizationTargets(definition(authored as Json))
    .firstPageOffers as readonly {
    roleKey: string;
    parts: readonly { value: string }[];
  }[];
  for (const { roleKey, parts } of offers)
    assert.equal(
      parts.some(({ value: part }) => part === 'late'),
      roleKey === officePage.roleKey,
      roleKey,
    );
  // It shows the company's own list of what is due, once there is one.
  assert.equal(lateCard((authored as { surfaces: never }).surfaces), null);
  const made = shop(...TRADES, byPromise, lateList).authored as unknown as {
    surfaces: Parameters<typeof lateCard>[0];
  };
  const card = lateCard(made.surfaces)!;
  assert.equal(
    made.surfaces
      .find(({ surfaceId }) => surfaceId === card.surface)!
      .list!.views.findIndex(({ viewId }) => viewId === card.view),
    0,
  );
});
