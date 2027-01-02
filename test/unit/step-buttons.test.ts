/**
 * BUTTON-ACTS-1: the whole catalogue behind a button. Every entry is walked by
 * its place in `STEP_CATALOG` alone, so a new one is in these tests by itself:
 * it can be put behind a button in Customize, it is drawn by the general form
 * and review, and it is refused without its right. An invented entry with every
 * kind of ask, lines and two companies stands on a record type named nowhere in
 * the code.
 */
import {
  BANK_LINES_SOURCE,
  BANK_MATCHES_SOURCE,
  BANK_STATEMENTS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  OUTSIDE_FEEDS_SOURCE,
  OUTSIDE_ROWS_SOURCE,
} from '../../packages/canonical-model/src/outside-source-ids.js';
import {
  PAY_SOURCE,
  PAYOUTS_SOURCE,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { ROW_MAKES_SOURCE } from '../../packages/canonical-model/src/row-make-source.js';
import { RENT } from '../helpers/row-rule-designs.js';
import { ISSUED_BEFORE_SOURCE } from '../../packages/canonical-model/src/books-start-source.js';
import { readyList } from '../helpers/source-lists.js';
import { PROGRAM_SOURCES } from '../../packages/canonical-model/src/program-source-ids.js';
import assert from 'node:assert/strict';
import { madeCostDesign } from '../helpers/made-cost-designs.js';
import { MADE_UP, placed, placeTypes } from '../helpers/place-plan-fixture.js';
import {
  bookedSet,
  changeTimes,
  fittedPlan,
} from '../helpers/place-plan-bookings.js';

import { repairAuthored } from '../helpers/clocks-fixture.js';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { withPartLedger } from '../../packages/runtime/src/part-press.js';

import { besideLeft, readBesideNew } from '../../apps/web/src/new-beside.js';
import {
  CASK_RULES,
  oddList,
  withCasks,
} from '../helpers/odd-entries-design.js';
import {
  readStepSubmission,
  stepPage,
} from '../../apps/web/src/step-button.js';
import { cameBackPage } from '../../apps/web/src/surface-runtime.js';
import {
  allPopupOptions,
  buttonContract,
  compiledPopups,
  ENGINE_ACTION_SURFACE_READER,
  engineButtonReader,
  FULL_PAGE_SURFACE_READER,
  PICKED_ASK_SURFACE_READER,
  engineButtonsReader,
  OWN_RIGHT_ACTION_SURFACE_READER,
  everyPageButtons,
  popupOptions,
  sameScanStart,
  type PopupOption,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  buttonEntry,
  buttonOffers,
  STEP_CATALOG,
  stepEffects,
  type StepAsk,
  type StepButton,
  type StepButtonEntry,
  type StepCatalogEntry,
  type StepEffect,
} from '../../packages/canonical-model/src/step-catalog.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { WORKFLOW_FAILED_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { booksAct } from '../../packages/canonical-model/src/books-acts.js';
import { TAX_RETURNS_SOURCE } from '../../packages/canonical-model/src/tax-sources.js';
import { startsOfRecord } from '../../apps/web/src/scan-starts.js';
import {
  STOCK_HOLDS_SOURCE,
  STOCK_USED_SOURCE,
  STOCK_TRACE_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import { bindTickActions } from '../../packages/canonical-model/src/tick-actions.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import {
  engineButtonSentences,
  scanStartSentences,
} from '../../packages/customization/src/engine-button-words.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftTimeEntries,
  engineButtonsProblem,
  withEngineButtons,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  PopupCommandSchema,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { popupDeclarationProblem } from '../../packages/postgres-provider/src/popup-admission.js';
import {
  createStepButtonGateway,
  stepEngines,
  warnedInside,
  type StepAnswer,
  type StepEngine,
  type StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  BEFORE_OWN_BILLS,
  becomesBill,
} from '../helpers/own-company-bills-design.js';
import { preparedAuthored } from '../helpers/prepared-design.js';
import { remindersAuthored } from '../helpers/reminders-design.js';
import { SECTION_STEPS } from '../helpers/parts-by-section-steps.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { fillFixture } from '../helpers/line-fill-fixture.js';
import { levyOver250 } from '../helpers/workflow-flow-text.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';
import { correctionsAuthored } from '../helpers/time-corrections-fixture.js';
import {
  booksAuthored,
  repeats,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { mailedAuthored } from '../helpers/mailbox-lists.js';
import {
  mooringInvoice,
  mooringPayment,
  neverPaid,
} from '../helpers/write-off-designs.js';
import { finishDesign } from '../helpers/finish-designs.js';
import { withOrderingFor } from '../helpers/part-for-record-designs.js';
import { timeBillingAuthored } from '../helpers/time-billing-fixture.js';
import { askedOfCode } from '../../packages/canonical-model/src/prepared-acts.js';
import {
  natureOfAct,
  proposalProblem,
} from '../../packages/canonical-model/src/workflow-rests.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
const KILN = 'custom_kiln_firings';
/** A made-up trade: no line of the program knows of kilns. */
const firings = [
  {
    kind: 'addRecordType',
    label: 'Kiln firings',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Kiln', type: 'text' },
    ],
  },
  {
    kind: 'declareNumbering',
    entity: `${N}entity.${KILN}`,
    label: 'Firing number',
    prefix: 'KF',
    start: '0101',
    earlier: 'inOrder',
  },
];
const design = (steps: readonly unknown[]) =>
  composeSteps(
    steps.map((step, at) => ({
      name: `step ${String(at)}`,
      draft: () => step,
    })),
  ).authored as Row;
const kilns = design(firings);
/** A list over what waits for a yes: of requests on a firing. */
const answering = (): Row => {
  const type = `${N}entity.${KILN}`;
  const list = (source: string, listLabel: string) => ({
    kind: 'saveListView',
    surface: `northstar.${source}:source.waiting`,
    listLabel,
    label: 'All',
    columns: [`northstar.${source}:column.title`],
    sort: [],
    filters: [],
  });
  return design([
    ...firings,
    {
      kind: 'declareLifecycle',
      entity: type,
      initial: 'Cold',
      states: [{ label: 'Cold' }, { label: 'Hot' }],
      transitions: [{ label: 'Light', from: 'Cold', to: 'Hot' }],
    },
    { kind: 'requireApproval', entity: type, action: 'Light' },
    list('approvals', 'To answer'),
  ]);
};
/** Moulds that belong to a firing, and may go to another one. */
const moulds = design([
  firings[0],
  {
    kind: 'addRecordType',
    label: 'Moulds',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: `${N}entity.custom_moulds`,
    label: 'Firing',
    target: `${N}entity.${KILN}`,
  },
  {
    kind: 'declareLinkLater',
    entity: `${N}entity.custom_moulds`,
    links: [`${N}relation.custom_moulds_firing`],
    change: 'yes',
  },
]);
/** A record whose lines are added from another one. */
const fills = fillFixture().authored as unknown as Row;
/** What a company's design says of the customers a firing is opened to. */
const opened = {
  ...structuredClone(kilns),
  customerLinks: [
    {
      schemaVersion: 'v6',
      definitionId: `${N}link.custom_firing`,
      label: 'See your firing',
      entityId: `${N}entity.${KILN}`,
      contactRelationId: `${N}relation.custom_firing_contact`,
      maximumLifetimeHours: 24,
      purpose: {
        kind: 'view',
        templateId: `${N}template.custom_firing`,
        revisionId: `${N}template_revision.custom_firing`,
        disclosedFieldIds: [`${N}field.${KILN}_name`],
        includeCompanyName: true,
      },
    },
  ],
} as Row;
/** BOOKS-GAPS-1: invoices, and the credit note that writes one off. */
const writtenOff = () => {
  const chain = [mooringInvoice()];
  chain.push(neverPaid(chain));
  return booksAuthored(chain) as Row;
};
/** PAY-ONLINE-1: invoices that can be paid online, and the list of what was asked for. */
const paidOnline = () => {
  const chain = [mooringInvoice()];
  chain.push(mooringPayment(chain, null));
  for (const source of [PAY_SOURCE, PAYOUTS_SOURCE])
    chain.push(readyList(source)(booksAuthored(chain) as never) as never);
  return booksAuthored(chain) as Row;
};
/** CODE-FLOW-1: two made-up trades with a workflow that proposes and waits. */
const flows = (started: unknown = levyOver250().trigger) => {
  const { workflowId, grants } = levyOver250();
  return flowRelease([
    {
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId,
        trigger: started,
        bodyDigest: 'a'.repeat(64),
        grants,
      },
    },
  ]).authored as Row;
};
/** START-1: the same with one that starts by the clock, and its two lists. */
const byClock = () => {
  const authored = flows({ kind: 'clock', triggerVersion: 'v1' });
  const lists = customizationTargets(defOf(authored) as never).lists;
  return [CLOCK_SOURCE, WORKFLOW_FAILED_SOURCE].reduce(
    (design, source) =>
      applied(
        design,
        // Without its buttons: each has room.
        ...lists
          .find(({ surfaceId }) => surfaceId === source)!
          .ofSource!.ready![0]!.patches.filter(
            (one) => (one as Row).kind === 'saveListView',
          ),
      ),
    authored,
  );
};
const DESIGNS = [
  kilns,
  answering(),
  opened,
  moulds,
  fills,
  repairAuthored(),
  composeSteps(SECTION_STEPS).authored as Row,
  correctionsAuthored().authored as Row,
  composeSteps([
    ...BEFORE_OWN_BILLS,
    { name: 'Bills between own companies', draft: () => becomesBill() },
  ]).authored as Row,
  design([
    ...firings,
    {
      kind: 'addField',
      entity: `${N}entity.${KILN}`,
      field: { label: 'Glaze', type: 'text' },
    },
    // CHOICE-MEMORY-1: a field that remembers what was chosen before.
    {
      kind: 'declareStartingValue',
      entity: `${N}entity.${KILN}`,
      fieldId: `${N}field.${KILN}_glaze`,
      from: 'chosenBefore',
      same: [`${N}field.${KILN}_kiln`],
    },
    {
      kind: 'saveListView',
      surface: 'northstar.choices:source.remembered',
      listLabel: 'Chosen before',
      label: 'All',
      columns: [
        'northstar.choices:column.same',
        'northstar.choices:column.choice',
      ],
      sort: [],
      filters: [],
    },
  ]),
  preparedAuthored(),
  remindersAuthored(),
  writtenOff(),
  paidOnline(),
  flows(),
  design([
    ...firings,
    {
      kind: 'declareRecordCodes',
      entity: `${N}entity.${KILN}`,
      codes: 'addAndMake',
      camera: 'on',
    },
  ]),
  // COPY-RECORD-1: a firing is started from the one before it.
  design([
    ...firings,
    {
      kind: 'declareRecordCopy',
      entity: `${N}entity.${KILN}`,
      name: 'Fire again',
      along: [`${N}field.${KILN}_name`],
      starts: 'asTheyWere',
    },
  ]),
  // Trips of a made-up type that book, and stops that are put into them later.
  placed(kilns, [
    ...placeTypes(MADE_UP),
    ...bookedSet,
    changeTimes(true),
    ...fittedPlan,
  ]),
  mailedAuthored() as Row,
];
test('a list that comes ready brings its buttons, beside its rows and over the ticked ones', () => {
  for (const [authored, source, wanted] of [
    [
      answering(),
      'northstar.approvals:source.waiting',
      ['row', 'row', 'each', 'each'],
    ],
    [flows(), 'northstar.workflow:source.open', ['row', 'row', 'row']],
    [kilns, 'northstar.workflow:source.open', ['row']],
    // One stands above the list, the others beside its rows.
    [kilns, PROGRAM_SOURCES.apps, ['list', ...Array<string>(6).fill('row')]],
    [kilns, PROGRAM_SOURCES.did, ['row', 'each']],
    [kilns, PROGRAM_SOURCES.unusual, ['row']],
    [kilns, PROGRAM_SOURCES.yeses, ['list', 'list', 'row']],
  ] as const) {
    const ready = customizationTargets(defOf(authored) as never).lists.find(
      ({ surfaceId }) => surfaceId === source,
    )!.ofSource!.ready![0]!;
    const after = applied(authored, ...ready.patches);
    const page = (after.surfaces as Row[]).find(
      ({ label, list }) =>
        label === ready.label &&
        (list as { source?: { sourceId: string } })?.source?.sourceId ===
          source,
    )!;
    const buttons = page.popupActions as PopupRevision[];
    assert.deepEqual(
      buttons.map(({ place, target }) =>
        target.kind === 'tickedRows' ? target.together : place,
      ),
      wanted,
    );
    // Nothing under them is idle, and the design still holds.
    assert.doesNotThrow(() =>
      normalizeApplicationPackage({
        ...after,
        package: authored.package,
      } as never),
    );
    assert.equal(
      bindTickActions(after).length,
      wanted.filter((one) => one === 'each').length,
    );
  }
});
const defOf = (authored: Row) => authored as unknown as LayoutDefinition;
const surfaceOf = (authored: Row, surfaceId: string) =>
  (authored.surfaces as Row[]).find((one) => one.surfaceId === surfaceId)!;
const applied = (authored: Row, ...members: unknown[]) => {
  const outcome = applyCustomizationPatches(
    authored,
    members.map((one) => CustomizationPatchSchema.parse(one)),
  );
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 900),
  );
  return (outcome as { authored: Row }).authored;
};

/** The kilns with a clock that asks, takes a break off and is approved; its
 * buttons are not written, so each has room (TIME-RULES-1). */
const clocked = [
  ...draftTimeEntries(kilns as never, { entityId: `${N}entity.${KILN}` }),
  { kind: 'declareTimeCorrections', entity: `${N}entity.${KILN}` },
  {
    kind: 'declareClockAsks',
    entity: `${N}entity.${KILN}`,
    atEnd: [`${N}field.${KILN}_kiln`],
    breakAfter: '5.00',
    breakOff: '0.50',
    approveEvery: 'week',
    approveFrom: '2025-01-06',
  },
];
DESIGNS.push(applied(kilns, ...clocked), byClock());
/** ASK-PERSON-1: without workflows, with the list of what is asked. */
DESIGNS.push(
  applied(
    kilns,
    ...customizationTargets(defOf(kilns) as never).lists.find(
      ({ surfaceId }) => surfaceId === 'northstar.workflow:source.open',
    )!.ofSource!.ready![0]!.patches,
  ),
);
/** BOOKS-PROOF-1: with the list of what the assistant did. */
DESIGNS.push(
  applied(
    kilns,
    ...customizationTargets(defOf(kilns) as never).lists.find(
      ({ surfaceId }) => surfaceId === 'northstar.aitrail:source.acts',
    )!.ofSource!.ready![0]!.patches,
  ),
);
// ACCRUE-1: the books, with the list of what is expected and not here.
{
  const books = applied(writtenOff(), {
    kind: 'declareNoBillYet',
    label: 'Monthly bills',
  });
  DESIGNS.push(
    applied(
      books,
      ...customizationTargets(defOf(books) as never).lists.find(
        ({ surfaceId }) => surfaceId === 'northstar.nobillyet:source.not_here',
      )!.ofSource!.ready![0]!.patches,
    ),
  );
}
/** EXPLAIN-1: casks with a rule for what is worth a look, and its list. */
DESIGNS.push(
  (() => {
    const ruled = applied(withCasks(kilns as never), CASK_RULES.twice);
    return applied(ruled, oddList(ruled as never));
  })(),
);
// MADE-COST-1: jobs that gather hours and other costs for what they make.
DESIGNS.push(madeCostDesign() as Row);
/** A trade that makes numbered goods, with the lists that a trace, a hold and the
 * goods used on a record are read on; their buttons are not written, so each has room (LOT-TRACE-1). */
DESIGNS.push(
  [STOCK_TRACE_SOURCE, STOCK_HOLDS_SOURCE, STOCK_USED_SOURCE].reduce<Row>(
    (design, sourceId) =>
      applied(
        design,
        ...customizationTargets(defOf(design) as never)
          .lists.find(({ surfaceId }) => surfaceId === sourceId)!
          .ofSource!.ready![0]!.patches.filter(
            (one) => (one as Row).kind !== 'addPopupActionRevision',
          ),
      ),
    finishDesign() as Row,
  ),
);
// BANK-LINES-1 and BANK-MATCH-1: acts on a row of a list of the bank.
DESIGNS.push(
  applied(
    kilns,
    ...[
      BANK_LINES_SOURCE,
      BANK_STATEMENTS_SOURCE,
      BANK_MATCHES_SOURCE,
      OUTSIDE_FEEDS_SOURCE,
      OUTSIDE_ROWS_SOURCE,
    ].map((source) => readyList(source)(kilns as never)),
  ),
);
// ADOPT-1: the papers from before the books began, and the button on their list.
const older = booksAuthored([supplierTypes(), mooringInvoice()]);
DESIGNS.push(
  applied(older as Row, readyList(ISSUED_BEFORE_SOURCE)(older as never)),
);
// SAY-ENTRY-1: journals that repeat each month, where a company added them.
DESIGNS.push(booksAuthored([repeats()]) as Row);
DESIGNS.push(applied(kilns, ...clocked));
/** DOOR-1: the lists of a company's own apps, as one press each in Customize
 * makes them. */
for (const source of [
  PROGRAM_SOURCES.apps,
  PROGRAM_SOURCES.did,
  PROGRAM_SOURCES.unusual,
  PROGRAM_SOURCES.yeses,
])
  DESIGNS.push(
    applied(
      kilns,
      ...customizationTargets(defOf(kilns) as never).lists.find(
        ({ surfaceId }) => surfaceId === source,
      )!.ofSource!.ready![0]!.patches,
    ),
  );
// TAX-BOXES-1: books with tax, and the list of the returns that were filed.
const taxed = supplierTaxApplication().authored;
DESIGNS.push(
  applied(
    taxed,
    ...customizationTargets(taxed as never)
      .lists.find(({ surfaceId }) => surfaceId === TAX_RETURNS_SOURCE)!
      .ofSource!.ready![0]!.patches.filter(
        (one) => (one as Row).kind === 'saveListView',
      ),
  ),
);

// BANK-RULES-1: a rule for the lines of the bank, and what was made by it.
const ruled = applied(kilns, RENT);
DESIGNS.push(
  applied(
    ruled,
    ...[BANK_LINES_SOURCE, ROW_MAKES_SOURCE].map((source) =>
      readyList(source)(ruled as never),
    ),
  ),
);

const entries = (Object.values(STEP_CATALOG) as StepCatalogEntry[]).filter(
  (entry): entry is StepButtonEntry => typeof entry.button !== 'string',
);
/** Where the designs of this test have an entry; one without any fails here. */
const placeOf = (entry: StepButtonEntry) => {
  for (const authored of DESIGNS) {
    const option = allPopupOptions(defOf(authored)).find(
      ({ engine }) => engine?.kind === entry.kind,
    );
    if (option) return { authored, option };
  }
  return assert.fail(`no design of this test has ${entry.kind}: add one`);
};
const command = (option: PopupOption, more: Row = {}) => ({
  option: popupOptionId(option),
  label: 'Do it our way',
  inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
  ...more,
});

const COMPANY = randomUUID();
const RECORD = randomUUID();
const viewOf = (authored: Row, releaseId = 'r1') =>
  ({
    release: { releaseId },
    projections: {
      query: {
        payload: {
          queries: (authored.queries as Row[]).map((query) => ({
            queryId: query.queryId,
            sourceEntityId: (query.sourceEntity as Row | undefined)?.targetId,
          })),
        },
      },
      surface: {
        payload: {
          surfaces: (authored.surfaces as Row[]).map((surface) => ({
            surfaceId: surface.surfaceId,
            dataSourceQueryId: (surface.dataSource as Row | undefined)
              ?.targetId,
            ...(surface.popupActions
              ? { popupActions: compiledPopups(defOf(authored), surface) }
              : {}),
          })),
        },
      },
    },
  }) as unknown as RequestRuntimeView;
const SAID = 'What follows is said here.';
/** An engine that asks what its entry asks, then reads and runs. */
const engineOf = (
  entry: StepButtonEntry,
  did: string[] = [],
  more: Partial<StepEngine> = {},
): StepEngine => ({
  kind: entry.kind,
  may: () => Promise.resolve(true),
  read: (_view, _thing, answers, { filled }) => {
    did.push('read');
    return Promise.resolve(
      filled
        ? {
            kind: 'review' as const,
            parts: [
              {
                kind: 'changes' as const,
                rows: [{ label: 'It', now: 'old', becomes: 'new' }],
              },
              { kind: 'follows' as const, sentences: [SAID] },
            ],
            agreed: { answers: { ...answers } },
            locks: [],
            run: () => {
              did.push('run');
              return Promise.resolve({
                kind: 'done' as const,
                says: ['Done.'],
              });
            },
          }
        : {
            kind: 'ask' as const,
            parts: [
              { kind: 'facts' as const, rows: [{ label: 'It', value: 'old' }] },
            ],
            starts: {},
            choices: {
              to: [{ id: 'gate', label: 'Gate' }],
              place: [
                { id: 'yard', label: 'Yard' },
                { id: 'shed', label: 'Shed' },
              ],
            },
            problem: null,
          },
    );
  },
  ...more,
});
const gatewayOf = (
  engine: StepEngine,
  more: {
    readonly eligible?: (
      operationIds: readonly string[],
      company: string | null,
    ) => boolean;
    readonly receipts?: (key: string) => boolean;
    /** What the record has, as this person reads it. */
    readonly values?: Readonly<Record<string, string>>;
  } = {},
) =>
  createStepButtonGateway({
    engines: stepEngines([engine]),
    receipts: (_view, _operations, key) =>
      Promise.resolve(more.receipts?.(key) ?? false),
    operationGateway: {
      previewTaskEligibility: (_view, operationIds, company) =>
        Promise.resolve(
          (more.eligible?.(operationIds, company) ?? true)
            ? 'eligible'
            : 'denied',
        ) as never,
    },
    queryGateway: {
      invoke: () =>
        Promise.resolve({
          records: [
            {
              values: more.values ?? {
                [`${N}field.${KILN}_kiln`]: 'North kiln',
              },
            },
          ],
        }) as never,
    },
  });
const pressOf = (option: PopupOption, revision: PopupRevision) => {
  const { place } = revision;
  return {
    surfaceId: option.surface,
    actionId: revision.actionId,
    company: COMPANY,
    recordId: place === 'list' ? null : RECORD,
    rowId: place === 'row' ? RECORD : null,
  };
};
const page = (answer: StepAnswer, answers: Record<string, string> = {}) =>
  stepPage(
    answer,
    { rowId: null, answers, search: {} },
    { url: '/?page', link: () => null, changes: () => [], requestKey: 'k' },
  );
test('NEW-BESIDE-1: what is typed in the search box of a private question goes nowhere', () => {
  for (const isPrivate of [false, true]) {
    const { html } = stepPage(
      {
        kind: 'ask',
        button: {
          label: 'Give a word',
          does: 'It gives a word.',
          title: 'Give a word',
          effects: [],
          fixed: [],
          actionId: 'a',
        },
        parts: [],
        hints: [],
        problem: null,
        asks: [
          {
            id: 'who',
            label: 'Who knows it',
            type: 'record',
            required: true,
            value: '',
            choices: [],
            of: { entityId: 'e', linkId: null },
            ...(isPrivate && { private: true as const }),
          },
        ],
      } as unknown as StepAnswer,
      { rowId: null, answers: {}, search: {} },
      {
        url: '/?page',
        link: () => null,
        changes: () => [],
        requestKey: 'k',
        beside: () => ({
          entry: { entityId: 'e', asks: [] },
          label: 'Keepers',
          href: '/?surface=keepers&beside=',
          quiet: false,
        }),
      },
    );
    assert.equal(html.includes('data-beside-search='), !isPrivate);
    const [, opens] = /name="besideNew" value="([^"]*)"/u.exec(html)!;
    const { href, kept } = readBesideNew(
      {
        besideNew: opens!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
        'ask:who': 'an-id',
        'find:who': 'Cobalt',
      },
      '/?page',
    )!;
    assert.equal(href.includes('Cobalt'), !isPrivate);
    assert.equal(JSON.stringify(kept).includes('Cobalt'), !isPrivate);
    // Said once, also where the form is too long to be carried.
    assert.equal(
      besideLeft(kept),
      isPrivate ? ' “Who knows it” has to be typed again.' : '',
    );
  }
});

test('a change that an act calls for is asked of who may draft one, and only asked', () => {
  const done = (drafts: boolean) =>
    stepPage(
      {
        kind: 'done',
        button: { actionId: 'a', label: 'Do it', title: 'Do it', yes: 'Yes' },
        says: ['It is done.'],
        goesOn: null,
        digest: 'd',
        suggests: {
          says: 'Make this a rule? <b>',
          label: 'Make this a rule',
          change: { kind: 'declareRowRule', label: '"Rent"' },
        },
      } as unknown as StepAnswer,
      { rowId: null, answers: {}, search: {} },
      {
        url: '/?page',
        link: () => null,
        changes: () => [],
        requestKey: 'k',
        drafts,
      },
    ).html;
  assert.doesNotMatch(done(false), /Make this a rule/u);
  const asked = done(true);
  assert.match(asked, /data-step-suggests action="\/\?customize"/u);
  assert.match(asked, /name="action" value="draft"/u);
  assert.match(asked, /&quot;declareRowRule&quot;/u);
  assert.doesNotMatch(asked, /<b>/u);
});

const GOOD: Readonly<Record<string, string>> = {
  text: 'Because',
  quantity: '3.5',
  amount: '12.50',
  day: '2026-05-04',
  minute: '2026-05-04T08:00',
  yesNo: 'yes',
  choice: 'gate',
  several: 'gate',
  record: RECORD,
  company: COMPANY,
  file: `${randomUUID()} may.csv`,
  secret: 'sealed.made-up',
};
const goodAnswers = ({ button }: StepButtonEntry) => {
  // As many letters as it takes, for a currency or a short name.
  const good = (ask: { type: string; maximumLength?: number }) =>
    ask.type === 'text' && ask.maximumLength
      ? GOOD.text!.slice(0, ask.maximumLength)
      : GOOD[ask.type]!;
  return Object.fromEntries(
    button.asks.flatMap((ask) =>
      ask.type === 'lines'
        ? ask.asks.map((one) => [`${ask.id}.0.${one.id}`, good(one)])
        : [[ask.id, good(ask)]],
    ),
  );
};

test('every entry says all a button needs, or in words why it stands behind none', () => {
  for (const [kind, entry] of Object.entries(STEP_CATALOG) as [
    string,
    StepCatalogEntry,
  ][]) {
    if (typeof entry.button === 'string') {
      assert.match(entry.button, /\.$/u, kind);
      assert.equal(buttonEntry(kind), null);
      continue;
    }
    const { button } = entry;
    // What pays, posts or sends may run in an import under that same yes.
    assert.ok(
      entry.notAStep || entry.onlyByYes,
      `${kind} says why it is no step of another act`,
    );
    assert.ok(!entry.proposable, `${kind}: no company rule starts it`);
    for (const words of [button.does, button.again])
      assert.match(words, /\.$/u, kind);
    assert.ok(button.reads.length && button.label, kind);
    for (const reason of ['notAllowed', 'notFound', 'changed'])
      assert.ok(button.refusals[reason], `${kind} has no words for ${reason}`);
    assert.ok(
      typeof button.undo === 'string' || buttonEntry(button.undo.entry),
      kind,
    );
    // Money, stock and bookings are compared again under the engine's locks.
    if (entry.posts || entry.onlyByYes)
      assert.equal(button.compared, 'underLocks', kind);
    assert.ok(!(entry.onlyByYes && entry.proposable), kind);
  }
});

test('CODE-FLOW-1: what a workflow may prepare is a closed list, and no answer to a workflow is ever a step, a rule or prepared', () => {
  const all = Object.values(STEP_CATALOG) as StepCatalogEntry[];
  assert.deepEqual(
    all.filter((one) => one.workflowMayPrepare).map(({ kind }) => kind),
    [
      // STANDING-YES-1: also what posts, moves stock and sends, for a person’s yes.
      'move',
      'setField',
      'makeSlip',
      'makeRecord',
      'billLines',
      'billTime',
      'moveGoods',
      'takeStock',
      'issueBill',
      'changeLink',
      'fillLines',
      'markSent',
      'takeBackSent',
      'emailPaper',
      'sendReminder',
      'turnBack',
      'moveMoney',
      'writeOff',
      'payWhole',
      'costsWait',
      'costsBack',
      'becomeEquipment',
      'backToStock',
      'postBankLine',
      'disposeOfAsset',
      'recognizeOverTime',
      'reverseRecognized',
    ],
  );
  for (const one of all) {
    const answers =
      typeof one.button !== 'string' && one.button.rightsByRow === true;
    assert.equal(
      answers,
      [
        'sayYes',
        'sayNo',
        'stopRun',
        'tryAgain',
        // START-1: what a person does with a clock and with a run that failed.
        'setClock',
        // MAIL-2: at which mailbox an email starts it.
        'startAtMailbox',
        'startNow',
        'holdClock',
        'giveWorkflow',
        'answerFailed',
        // BOOKS-PROOF-1.
        'takeActBack',
      ].includes(one.kind),
      one.kind,
    );
    if (answers)
      assert.ok(
        one.onlyByYes &&
          one.notAStep &&
          !one.proposable &&
          !one.workflowMayPrepare,
        one.kind,
      );
  }
});

test('STANDING-YES-1: what no program ever does by itself is a closed list, and each says why', () => {
  assert.deepEqual(
    (Object.values(STEP_CATALOG) as StepCatalogEntry[]).flatMap(
      ({ kind, neverAlone }) => (neverAlone ? [kind] : []),
    ),
    [
      'markSent',
      'takeBackSent',
      'allowExpiredLot',
      'bringOlderPapersIn',
      'disposeOfAsset',
    ],
  );
});

test('STANDING-YES-1: what may be prepared says what it is, is whole, gives no right and compares again under its locks', () => {
  for (const one of Object.values(STEP_CATALOG) as StepCatalogEntry[]) {
    const { nature } = one;
    if (!one.workflowMayPrepare) {
      assert.equal(nature, undefined, `${one.kind}: nobody asks it yet`);
      continue;
    }
    assert.ok(nature, `${one.kind} says nothing, so it counts as everything`);
    assert.equal(nature.whole, true, one.kind);
    assert.notEqual(nature.givesRight, true, one.kind);
    // What the platform's own words say of it already is said here as well.
    if (one.posts || ['pays', 'posts'].includes(one.onlyByYes ?? ''))
      assert.ok(nature.money, one.kind);
    if (one.also?.includes('movesStock')) assert.ok(nature.stock, one.kind);
    assert.ok(!one.also?.includes('givesAccess'), one.kind);
    if (nature.money === true || nature.stock === true)
      assert.notEqual(nature.amount, 'none', one.kind);
    if (typeof one.button === 'string') {
      assert.ok(nature.takenBack, `${one.kind} says how it is taken back`);
      continue;
    }
    const {
      asks,
      company,
      compared,
      inParts,
      on,
      onward,
      opens,
      ownerOnly,
      readsOnly,
    } = one.button;
    assert.equal(compared, 'underLocks', one.kind);
    assert.equal(on, 'record', one.kind);
    assert.ok(
      !inParts && !onward && !opens && !ownerOnly && !readsOnly,
      one.kind,
    );
    for (const ask of asks) {
      // A box that a plan cannot fill in words, or a person cannot fill here.
      assert.ok(
        !['lines', 'file', 'secret', 'several'].includes(ask.type),
        `${one.kind}: ${ask.id}`,
      );
      // A reason is the person's own; what a program states is marked so.
      assert.ok(ask.type !== 'lines' && ask.said, `${one.kind}: ${ask.id}`);
      if (ask.id === 'reason') assert.equal(ask.said, 'person', one.kind);
    }
    // Of these a program may state its own, never the person's nor the company.
    assert.deepEqual(
      askedOfCode(one as StepButtonEntry).map(({ id }) => id),
      asks.flatMap((ask) =>
        ask.type !== 'lines' && ask.said === 'states' && ask.id !== company?.ask
          ? [ask.id]
          : [],
      ),
      one.kind,
    );
  }
});

test('STANDING-YES-1: whatever a workflow may propose has a line that says what it is', () => {
  const seen = new Set<string>();
  for (const design of [
    timeBillingAuthored().authored,
    withOrderingFor(true),
  ] as const)
    for (const { operationId } of design.operations as readonly {
      readonly operationId: string;
    }[]) {
      if (proposalProblem(design, operationId) !== null) continue;
      const nature = natureOfAct(design, operationId);
      assert.ok(nature?.whole === true, operationId);
      seen.add(String(nature.takenBack));
    }
  // Not an empty look: moves, edits, archives, slips, stock and bills.
  assert.ok(seen.size > 6, [...seen].join(' '));
});

for (const entry of entries)
  test(`${entry.kind}: behind a button in Customize, drawn by the one form and review, refused without its right`, async () => {
    const { authored, option } = placeOf(entry);
    const made = popupCommand([option], command(option));
    const after = applied(authored, made);
    assert.doesNotThrow(() =>
      normalizeApplicationPackage({
        ...after,
        package: authored.package,
      } as never),
    );
    const { kind: _kind, ...revision } = made;
    void _kind;
    const said = engineButtonSentences(defOf(after), revision).join(' ');
    assert.ok(said.includes(entry.button.does));
    // However the company words it: what it really is, and that it posts.
    assert.ok(said.includes(`Behind it is “${entry.button.label}”.`));
    for (const effect of stepEffects(entry)) assert.ok(said.includes(effect));
    // The exact right of what was chosen, the engine's own word on who may, or a
    // permission by its name.
    const own =
      option.target.kind === 'engineAction' &&
      option.target.operationIds.length === 0;
    // One that only opens a window reads nothing here, so no right is named.
    if (entry.button.window)
      assert.match(
        said,
        /The button gives nobody a right\. Whoever may open a page it stands on sees it/u,
      );
    else if (entry.button.ownerOnly)
      assert.match(
        said,
        /The button gives nobody a right\. Only an owner of the business/u,
      );
    else if (entry.button.rightsByRow)
      assert.match(
        said,
        /The button gives nobody a right\. For each row it asks the right of what that row names/u,
      );
    else if (own && entry.button.whoMay)
      assert.ok(
        said.includes(
          `The button gives nobody a right. Only ${entry.button.whoMay}`,
        ),
      );
    else
      assert.match(
        said,
        /The button gives nobody a right\. (?:Only who holds “[^”:]+”|Who may do it is asked)/u,
      );
    const press = pressOf(option, revision);
    const view = viewOf(after);
    const did: string[] = [];
    // Keys that are not the form's own: its engine says what a form did.
    const engine = engineOf(entry, did, {
      ...(entry.button.keys === 'derived' &&
        !entry.button.inParts && {
          did: () => Promise.resolve(null),
        }),
      ...(entry.button.company && {
        companies: () => Promise.resolve([COMPANY]),
      }),
    });

    const denied = gatewayOf(engine, { eligible: () => false });
    const elsewhere = gatewayOf({
      ...engine,
      may: () => Promise.resolve(false),
    });
    // Where the offer says `any`, the engine's own answer is the whole right.
    const { needs } = option.target as { readonly needs?: 'any' };
    if (needs && !entry.button.rightsByRow)
      assert.match(said, /the exact right of what was chosen is asked again/u);
    // No operation carries the right of an act that only reads, nor of one whose
    // right each row names, or an owner's own: its engine alone says no (`may`;
    // `ledger-file-button` and `ai-limits-button` take that right away in the
    // database).
    for (const gateway of own ||
    needs ||
    entry.button.readsOnly ||
    entry.button.ownerOnly
      ? [elsewhere]
      : [denied, elsewhere]) {
      const at = {
        surfaceId: option.surface,
        company: COMPANY,
        recordId: press.recordId,
      };
      assert.deepEqual(await gateway.offered(view, at), []);
      const answers = goodAnswers(entry);
      for (const answer of [
        await gateway.read(view, press, null),
        await gateway.read(view, press, { answers, search: {} }),
        await gateway.confirm(view, press, answers, {
          digest: 'a'.repeat(64),
          proof: null,
          requestKey: randomUUID(),
          carry: null,
        }),
      ]) {
        assert.ok(answer?.kind === 'refused', JSON.stringify(answer));
        assert.equal(answer.sentence, entry.button.refusals.notAllowed);
        assert.ok(page(answer).status >= 403);
      }
    }
    assert.deepEqual(did, [], 'something was read without the right');

    const gateway = gatewayOf(engine);
    const mine = (
      await gateway.offered(view, {
        surfaceId: option.surface,
        company: COMPANY,
        recordId: press.recordId,
      })
    ).find(({ actionId }) => actionId === revision.actionId);
    assert.equal(mine?.label, 'Do it our way');
    const answers = goodAnswers(entry);
    const opened = (await gateway.read(view, press, null))!;
    assert.equal(opened.kind, entry.button.asks.length ? 'ask' : 'review');
    const form = page(opened).html;
    assert.match(form, /<h1>Do it our way<\/h1>/u);
    for (const ask of entry.button.asks)
      assert.ok(form.includes(ask.label), `${ask.label} is not asked`);
    const review = await gateway.read(view, press, { answers, search: {} });
    assert.ok(review?.kind === 'review', JSON.stringify(review));
    const shown = page(review, answers).html;
    assert.match(shown, /<td>old<\/td><td>new<\/td>/u);
    assert.ok(shown.includes(SAID));
    const act = shown.slice(shown.indexOf('data-step-act'));
    assert.ok(act.includes(`This is “${entry.button.label}”.`));
    assert.ok(act.includes(entry.button.does));
    for (const effect of stepEffects(entry)) assert.ok(act.includes(effect));
    assert.ok(act.includes('data-step-review'), 'it stands under the yes');
    const yes = {
      digest: review.digest,
      proof: null,
      requestKey: randomUUID(),
      carry: null,
    };
    const done = await gateway.confirm(view, press, answers, yes);
    assert.ok(done?.kind === 'done', JSON.stringify(done));
    assert.equal(did.filter((one) => one === 'run').length, 1);
    // Another release is another reading.
    const later = await gateway.confirm(
      viewOf(after, 'r2'),
      press,
      answers,
      yes,
    );
    assert.ok(later?.kind === 'refused' && later.reason === 'changed');
    assert.equal(did.filter((one) => one === 'run').length, 1);
  });

test('a secret is sealed before anything is done with it, and no page draws it', async () => {
  // From MAIL-1's text, on an act of this tree.
  const entry = buttonEntry('connectRows')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const { kind: _kind, ...revision } = made;
  void _kind;
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, revision);
  const typed = { ...goodAnswers(entry), key: 'made up words' };
  for (const [seal, kept] of [
    [
      (_view: unknown, _thing: unknown, ask: string) =>
        Promise.resolve(`sealed.${ask}`),
      'sealed.key',
    ],
    // An engine without a seal gets nothing of it.
    [undefined, 'x'],
  ] as const) {
    const gateway = gatewayOf(
      engineOf(entry, [], {
        did: () => Promise.resolve(null),
        ...(seal && { seal }),
      }),
    );
    const answers = await gateway.sealed(view, press, typed);
    assert.deepEqual(answers, { ...typed, key: kept });
    const wrong = await gateway.read(view, press, {
      answers: { ...answers, there: '' },
      search: {},
    });
    assert.equal(wrong?.kind, 'ask');
    assert.doesNotMatch(page(wrong!, answers).html, /made up|sealed\./u);
  }
});

test('MAIL-1: a secret is sealed before anything is done with it, and no page draws it', async () => {
  const entry = buttonEntry('connectMailbox')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const { kind: _kind, ...revision } = made;
  void _kind;
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, revision);
  const typed = { ...goodAnswers(entry), password: 'made up words' };
  for (const [seal, kept] of [
    [
      (_view: unknown, _thing: unknown, ask: string) =>
        Promise.resolve(`sealed.${ask}`),
      'sealed.password',
    ],
    // An engine without a seal gets nothing of it.
    [undefined, 'x'],
  ] as const) {
    const gateway = gatewayOf(
      engineOf(entry, [], {
        did: () => Promise.resolve(null),
        ...(seal && { seal }),
      }),
    );
    const answers = await gateway.sealed(view, press, typed);
    assert.deepEqual(answers, { ...typed, password: kept });
    const wrong = await gateway.read(view, press, {
      answers: { ...answers, address: '' },
      search: {},
    });
    assert.equal(wrong?.kind, 'ask');
    assert.doesNotMatch(page(wrong!, answers).html, /made up|sealed\./u);
  }
});

test('MAIL-1: what an act came to at an outside service stands on the page of any act', () => {
  const told = { title: 'Fetch a <kiln>', ok: true, says: 'The kiln is here.' };
  const done = cameBackPage(told);
  assert.equal(done.statusCode, 200);
  assert.match(done.html!, /<h1>Fetch a &lt;kiln&gt;<\/h1>/u);
  assert.match(done.html!, /data-step-done>The kiln is here\./u);
  const not = cameBackPage({ ...told, ok: false, says: 'Not yours.' });
  assert.equal(not.statusCode, 403);
  assert.match(not.html!, /data-step-refused="notAllowed">Not yours\./u);
  // Nothing to press again, and nobody is told more than that it was not done.
  assert.doesNotMatch(not.html!, /<form/u);
  assert.match(cameBackPage(null).html!, /Nothing was changed/u);
  // Only what is not known yet is asked again, and by a link too.
  assert.doesNotMatch(done.html!, /http-equiv/u);
  const asks = cameBackPage({ ...told, lookAgain: '?state=a&b' }).html!;
  assert.match(asks, /http-equiv="refresh" content="5;url=\?state=a&amp;b"/u);
  assert.match(asks, /data-step-look-again href="\?state=a&amp;b"/u);
});

/** Every kind of ask, lines, and a right in a second company. */
const SOUTH = randomUUID();
const invented: StepButton = {
  version: 1,
  on: 'record',
  label: 'Send a firing',
  does: 'It sends a firing to another company.',
  asks: [
    {
      id: 'toCompany',
      label: 'Company',
      type: 'company',
      required: true,
      starts: 'empty',
    },
    {
      id: 'place',
      label: 'Place',
      type: 'choice',
      required: true,
      starts: 'empty',
      after: 'toCompany',
    },
    {
      id: 'lines',
      label: 'What goes',
      type: 'lines',
      most: 3,
      asks: [
        {
          id: 'item',
          label: 'Item',
          type: 'record',
          required: true,
          starts: 'empty',
        },
        {
          id: 'count',
          label: 'How many',
          type: 'quantity',
          required: true,
          starts: 'empty',
        },
        {
          id: 'lot',
          label: 'Lot',
          type: 'text',
          required: false,
          starts: 'empty',
        },
      ],
    },
    {
      id: 'price',
      label: 'Price',
      type: 'amount',
      required: false,
      starts: 'empty',
    },
    {
      id: 'leaves',
      label: 'Leaves on',
      type: 'day',
      required: true,
      starts: 'empty',
    },
    {
      id: 'insured',
      label: 'Insured',
      type: 'yesNo',
      required: true,
      starts: 'empty',
    },
    {
      id: 'note',
      label: 'Note',
      type: 'text',
      required: false,
      starts: 'empty',
      maximumLength: 40,
    },
  ],
  offered: {
    byOperation: ({ operationId }) =>
      operationId === `${N}operation.${KILN}_update`
        ? {
            entityId: `${N}entity.${KILN}`,
            operationIds: [
              `${N}operation.${KILN}_update`,
              `${N}operation.${KILN}_create`,
            ],
          }
        : null,
  },
  reads: ['what goes and where'],
  refusals: {
    notAllowed: 'Not yours to send.',
    notFound: 'That firing is not here.',
    changed: 'Something changed.',
    short: 'There is not enough.',
  },
  again: 'A second press finds it sent.',
  undo: 'Send it back.',
  compared: 'underLocks',
  keys: 'derived',
  company: { ask: 'toCompany' },
};
const inventedEntry = (button: StepButton = invented): StepButtonEntry => ({
  ...STEP_CATALOG.moveLine,
  kind: 'sendFiring' as never,
  posts: true,
  onlyByYes: 'posts',
  button,
});
/** The catalogue with one entry more, as an engine of tomorrow adds it. */
async function withEntry<T>(
  entry: StepButtonEntry,
  run: () => Promise<T> | T,
): Promise<T> {
  const catalog = STEP_CATALOG as unknown as Record<string, StepCatalogEntry>;
  catalog.sendFiring = entry;
  try {
    return await run();
  } finally {
    delete catalog.sendFiring;
  }
}

test('an invented act of two companies: every kind of ask, lines, a choice that hangs on another, and a company filled in by its name', () =>
  withEntry(inventedEntry(), async () => {
    const option = allPopupOptions(defOf(kilns)).find(
      ({ engine }) => (engine?.kind as string) === 'sendFiring',
    )!;
    const ask = (path: string) => `${N}ask.${path}`;
    // The company says what goes first, names things its own way, and fills in
    // where it goes and from which kiln.
    const made = popupCommand([option], {
      ...command(option),
      label: 'Send to South',
      title: 'Send a firing to South',
      yes: 'Yes, send it',
      inputs: [
        { binding: ask('lines'), source: 'entry', label: 'Pots' },
        { binding: ask('lines.count'), source: 'entry' },
        { binding: ask('lines.item'), source: 'entry', label: 'Pot' },
        { binding: ask('lines.lot'), source: 'entry' },
        { binding: ask('to_company'), source: 'constant', value: 'South' },
        { binding: ask('place'), source: 'entry' },
        { binding: ask('price'), source: 'entry' },
        { binding: ask('leaves'), source: 'entry' },
        {
          binding: ask('insured'),
          source: 'constant',
          value: 'yes',
          asked: true,
        },
        {
          binding: ask('note'),
          source: 'record',
          fieldId: `${N}field.${KILN}_kiln`,
        },
      ],
    });
    const after = applied(kilns, made);
    const { kind: _kind, ...revision } = made;
    void _kind;
    const words = engineButtonSentences(defOf(after), revision).join(' ');
    assert.match(words, /“Company” is always “South”/u);
    assert.match(words, /“Insured”, starting with “yes”/u);
    assert.match(words, /“Note” is always “Kiln” of the record/u);
    const press = pressOf(option, revision);
    const view = viewOf(after);
    const did: string[] = [];
    const seen: Record<string, string>[] = [];
    const asked: StepThing[] = [];
    const engine = engineOf(inventedEntry(), did, {
      companies: () => Promise.resolve([COMPANY]),
      did: () => Promise.resolve(null),
      may: (_view, thing, answers) => {
        asked.push(thing);
        return Promise.resolve(answers.toCompany !== COMPANY);
      },
      read: (_view, _thing, answers, { filled }) => {
        seen.push({ ...answers });
        const places =
          answers.toCompany === SOUTH ? [{ id: 'yard', label: 'Yard' }] : [];
        if (!filled || answers.place !== 'yard')
          return Promise.resolve({
            kind: 'ask' as const,
            parts: [],
            starts: {},
            choices: {
              toCompany: [
                { id: SOUTH, label: 'South' },
                { id: COMPANY, label: 'North' },
              ],
              place: places,
              'lines.item': [{ id: RECORD, label: 'Bowl' }],
            },
            problem: filled ? 'That place is not theirs.' : null,
          });
        return Promise.resolve({
          kind: 'review' as const,
          parts: [
            {
              kind: 'table' as const,
              title: 'What goes',
              columns: [
                { label: 'Item' },
                { label: 'How many', figures: true as const },
              ],
              rows: [
                [{ entityId: 'e', recordId: RECORD, label: 'Bowl' }, '3.5'],
              ],
            },
            {
              kind: 'totals' as const,
              rows: [
                { label: 'Value', amount: '12.50', currency: 'CAD' },
                { label: 'Value', amount: '4.00', currency: 'USD' },
              ],
            },
            {
              kind: 'withheld' as const,
              says: 'Their cost is not shown to you.',
            },
          ],
          agreed: { ...answers },
          locks: [],
          run: () =>
            Promise.resolve({
              kind: 'done' as const,
              says: ['Sent.'],
              made: [{ entityId: 'e', recordId: RECORD, label: 'Transfer 7' }],
            }),
        });
      },
    });
    const gateway = gatewayOf(engine);
    const opened = (await gateway.read(view, press, null))!;
    assert.ok(opened.kind === 'ask', JSON.stringify(opened));
    assert.deepEqual(
      opened.asks.map(({ label }) => label),
      ['Pots', 'Place', 'Price', 'Leaves on', 'Insured'],
    );
    const [pots, place] = opened.asks;
    assert.ok(pots?.type === 'lines' && place?.type === 'choice');
    assert.deepEqual(
      pots.lines[0]!.map(({ id, label }) => [id, label]),
      [
        ['lines.0.count', 'How many'],
        ['lines.0.item', 'Pot'],
        ['lines.0.lot', 'Lot'],
      ],
    );
    assert.equal(pots.lines.length, 3, 'more lines than there may be');
    // South was found by its name, and so its places are offered.
    assert.deepEqual(place.choices, [{ id: 'yard', label: 'Yard' }]);
    assert.equal(
      opened.asks.find(({ label }) => label === 'Insured')?.type,
      'yesNo',
    );
    assert.equal((opened.asks.at(-1) as { value: string }).value, 'yes');
    const html = page(opened).html;
    assert.match(html, /<h1>Send a firing to South<\/h1>/u);
    assert.match(html, /3 lines at most\./u);

    const good = {
      'lines.0.item': RECORD,
      'lines.0.count': '3.5',
      place: 'yard',
      leaves: '2026-05-04',
      insured: 'no',
      // What nobody asked for, or the company fixed, is not taken from a form.
      toCompany: COMPANY,
      other: 'x',
    };
    const read = (more: Record<string, string>) =>
      gateway.read(view, press, {
        answers: { ...good, ...more, toCompany: '' },
        search: {},
      });
    for (const [more, problem] of [
      [{ 'lines.0.count': '0' }, /“How many, line 1” is a number above 0/u],
      [{ 'lines.0.count': '1e3' }, /is a number above 0/u],
      [{ 'lines.1.count': '2' }, /Fill in “Pot, line 2”/u],
      [
        Object.fromEntries(
          [1, 2, 3].flatMap((at) => [
            [`lines.${String(at)}.item`, RECORD],
            [`lines.${String(at)}.count`, '1'],
          ]),
        ),
        /“Pots” takes 3 lines at most; these are 4\./u,
      ],
      [{ leaves: '2026-02-30' }, /“Leaves on” is a day that exists/u],
      [{ price: '1,50' }, /“Price” is a number above 0/u],
      [{ insured: 'maybe' }, /Say yes or no to “Insured”/u],
      [{ place: 'cellar' }, /That place is not theirs/u],
    ] as const) {
      const answer = await read(more);
      assert.ok(answer?.kind === 'ask', JSON.stringify(answer));
      assert.match(answer.problem!, problem);
      assert.equal(page(answer).status, 422);
    }
    const review = await read({});
    assert.ok(review?.kind === 'review', JSON.stringify(review));
    const last = seen.at(-1)!;
    assert.equal(last.toCompany, SOUTH);
    assert.equal(last.note, 'North kiln');
    assert.equal(last.other, undefined);
    const shown = page(review).html;
    assert.match(shown, /<td>Bowl<\/td><td class="numeric">3\.5<\/td>/u);
    assert.match(shown, /CAD 12\.50.*USD 4\.00/su);
    assert.match(shown, /Their cost is not shown to you/u);
    // The act by our name, that it posts, and what the company fixed, also what
    // the form never showed.
    assert.match(
      shown,
      /This is “Send a firing”\. It sends a firing to another company\. <strong data-step-effects>It posts to the books\.<\/strong>/u,
    );
    assert.match(shown, /<dt>Company<\/dt><dd>South<\/dd>/u);
    assert.match(shown, /<dt>Insured<\/dt><dd>No<\/dd>/u);
    assert.match(shown, /<dt>Note[^<]*<\/dt><dd>North kiln<\/dd>/u);
    assert.match(shown, />Yes, send it<\/button>/u);
    const done = await gateway.confirm(
      view,
      press,
      { ...good, toCompany: '' },
      {
        digest: review.digest,
        proof: null,
        requestKey: randomUUID(),
        carry: null,
      },
    );
    assert.ok(done?.kind === 'done', JSON.stringify(done));
    assert.match(page(done).html, /Transfer 7/u);
    // The right in the other company is asked with the answers, on this record.
    assert.ok(asked.every(({ recordId }) => recordId === RECORD));
    const theirs = await gatewayOf({
      ...engine,
      may: (_view, _thing, answers) =>
        Promise.resolve(answers.toCompany !== SOUTH),
    }).read(view, press, { answers: good, search: {} });
    assert.ok(theirs?.kind === 'refused' && theirs.reason === 'notAllowed');
  }));

test('a yes: the right, then what this form did already, then what was shown, then the engine', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  const answers = { reason: 'Because' };
  let stock = 5;
  let told: string[] = [];
  const sent = new Set<string>();
  const engine = engineOf(entry, [], {
    read: () =>
      Promise.resolve({
        kind: 'review' as const,
        parts: [],
        agreed: { stock },
        locks: [],
        run: ({ requestKey, stillAgreed }) => {
          assert.ok(
            stillAgreed({ stock }) && !stillAgreed({ stock: stock + 1 }),
          );
          stock -= 1;
          sent.add(requestKey);
          return Promise.resolve({ kind: 'done' as const, says: ['Sent.'] });
        },
      }),
    did: (_view, _thing, key) =>
      Promise.resolve(sent.has(key) ? { kind: 'done', says: told } : null),
  });
  let right = true;
  const gateway = gatewayOf(engine, {
    eligible: () => right,
    receipts: (key) => sent.has(key),
  });
  const review = await gateway.read(view, press, { answers, search: {} });
  assert.ok(review?.kind === 'review');
  const yes = {
    digest: review.digest,
    proof: null,
    requestKey: randomUUID(),
    carry: null,
  };
  assert.equal(
    (await gateway.confirm(view, press, answers, yes))?.kind,
    'done',
  );
  assert.equal(stock, 4);
  // The answer was lost; the browser sends the same form. Less is there now, and
  // still it is told what it did, not asked for another yes.
  told = ['4 are left.'];
  const again = await gateway.confirm(view, press, answers, yes);
  assert.ok(again?.kind === 'done', JSON.stringify(again));
  assert.match(
    again.says.join(' '),
    /done already by this very form.*4 are left/u,
  );
  assert.equal(stock, 4, 'it was sent twice');
  // Another form with the old yes is not.
  const other = { ...yes, requestKey: randomUUID() };
  const late = await gateway.confirm(view, press, answers, other);
  assert.ok(late?.kind === 'refused' && late.reason === 'changed');
  assert.equal(stock, 4);
  // A lost answer is given again also when the right went away since; whoever
  // did nothing is told nothing.
  right = false;
  const since = await gateway.confirm(view, press, answers, yes);
  assert.ok(since?.kind === 'done', JSON.stringify(since));
  const denied = await gateway.confirm(view, press, answers, other);
  assert.ok(denied?.kind === 'refused' && denied.reason === 'notFound');
  assert.doesNotMatch(denied.sentence, /done/u);
  assert.equal(stock, 4);
  // And when the company took the button off, or the act went.
  right = true;
  const gone = viewOf(
    applied(
      authored,
      made,
      popupCommand(
        [
          allPopupOptions(defOf(applied(authored, made))).find(({ existing }) =>
            existing.some(({ actionId }) => actionId === made.actionId),
          )!,
        ],
        {
          ...command(option),
          actionId: made.actionId,
          predecessor: made.revisionId,
          retire: true,
        },
      ),
    ),
  );
  assert.equal(
    (await gateway.confirm(gone, press, answers, yes))?.kind,
    'done',
  );
  assert.equal(await gateway.confirm(gone, press, answers, other), null);
});

test('a form sent again is not done again, also where nothing it showed has changed', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  const answers = { reason: 'Because' };
  const did: string[] = [];
  const gateway = gatewayOf(engineOf(entry, did), {
    receipts: () => did.includes('run'),
  });
  const review = await gateway.read(view, press, { answers, search: {} });
  assert.ok(review?.kind === 'review');
  const yes = {
    digest: review.digest,
    proof: null,
    requestKey: randomUUID(),
    carry: null,
  };
  for (const again of [false, true]) {
    const said = await gateway.confirm(view, press, answers, yes);
    assert.ok(said?.kind === 'done');
    assert.equal(/already by this very form/u.test(said.says.join(' ')), again);
  }
  assert.equal(
    did.filter((one) => one === 'run').length,
    1,
    'the same form did it twice',
  );
});

test('one form pressed twice at the same moment: the later one says it was done, not that something changed', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  const answers = { reason: 'Because' };
  for (const seenBy of ['the digest', 'the run', 'the reading'] as const) {
    let stock = 5;
    let twin: string | null = null;
    const sent = new Set<string>();
    // The other press of the same form finishes after this one has asked.
    const finishes = () => {
      if (twin === null || sent.has(twin)) return;
      stock -= 1;
      sent.add(twin);
    };
    const engine = engineOf(entry, [], {
      read: () => {
        if (seenBy !== 'the run') finishes();
        return Promise.resolve(
          seenBy === 'the reading' && twin
            ? { kind: 'refused' as const, reason: 'notFound' }
            : {
                kind: 'review' as const,
                parts: [],
                agreed: { stock },
                locks: [],
                run: () => {
                  finishes();
                  return Promise.resolve({
                    kind: 'refused' as const,
                    reason: 'changed',
                  });
                },
              },
        );
      },
      did: (_view, _thing, key) =>
        Promise.resolve(
          sent.has(key) ? { kind: 'done', says: ['4 are left.'] } : null,
        ),
    });
    const gateway = gatewayOf(engine, { receipts: (key) => sent.has(key) });
    const review = await gateway.read(view, press, { answers, search: {} });
    assert.ok(review?.kind === 'review');
    twin = randomUUID();
    const later = await gateway.confirm(view, press, answers, {
      digest: review.digest,
      proof: null,
      requestKey: twin,
      carry: null,
    });
    assert.ok(later?.kind === 'done', `${seenBy}: ${JSON.stringify(later)}`);
    assert.match(later.says.join(' '), /already by this very form.*4 are/u);
    assert.equal(stock, 4);
  }
});

test('a wait that ran out or a broken connection is “not known yet”, with the same yes under the same key; then it is done once', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  const answers = { reason: 'Because' };
  const faults: readonly (() => Promise<never>)[] = [
    () =>
      Promise.reject(
        Object.assign(new Error('x', { cause: { code: '55P03' } }), {}),
      ),
    () =>
      Promise.reject(
        Object.assign(new Error('x'), {
          code: 'INVENTORY_POSTING_LOCK_TIMEOUT',
        }),
      ),
    () => Promise.reject(new Error('Connection terminated unexpectedly')),
  ];
  for (const fault of faults)
    for (const at of ['reading', 'run', 'said'] as const) {
      let stock = 5;
      let busy = false;
      const sent = new Set<string>();
      const engine = engineOf(entry, [], {
        read: () => {
          if (busy && at === 'reading') return fault();
          return Promise.resolve({
            kind: 'review' as const,
            parts: [],
            agreed: { stock },
            locks: [],
            run: ({ requestKey }) => {
              if (busy && at === 'run') return fault();
              // An engine that catches the errors of the database itself.
              if (busy)
                return Promise.resolve({
                  kind: 'refused' as const,
                  reason: 'notKnown',
                });
              if (!sent.has(requestKey)) stock -= 1;
              sent.add(requestKey);
              return Promise.resolve({
                kind: 'done' as const,
                says: ['Sent.'],
              });
            },
          });
        },
        did: (_view, _thing, key) =>
          Promise.resolve(sent.has(key) ? { kind: 'done', says: [] } : null),
      });
      const gateway = gatewayOf(engine, { receipts: (key) => sent.has(key) });
      const review = await gateway.read(view, press, { answers, search: {} });
      assert.ok(review?.kind === 'review');
      const yes = {
        digest: review.digest,
        proof: 'p',
        requestKey: randomUUID(),
        carry: null,
      };
      busy = true;
      const unknown = await gateway.confirm(view, press, answers, yes);
      assert.ok(unknown?.kind === 'unknown', JSON.stringify(unknown));
      assert.doesNotMatch(unknown.sentence, /nothing/iu);
      assert.deepEqual(unknown.yes, yes);
      const shown = stepPage(
        unknown,
        { rowId: null, answers, search: {}, yes },
        {
          url: '/',
          link: () => null,
          changes: () => [],
          requestKey: randomUUID(),
        },
      );
      assert.equal(shown.status, 409);
      for (const [name, value] of [
        ['stepDigest', yes.digest],
        ['stepProof', 'p'],
        ['stepKey', yes.requestKey],
        ['ask:reason', 'Because'],
      ])
        assert.ok(
          shown.html.includes(`name="${name!}" value="${value!}"`),
          `${name!} is not the same`,
        );
      // To look only comes first; the yes stands under what it really does.
      assert.match(
        shown.html,
        /value="edit".*Look again.*This is “Remove time”.*data-step-same-yes/su,
      );
      // Looking again while nobody knows is no other answer.
      if (at === 'reading') {
        const looked = await gateway.read(
          view,
          press,
          { answers, search: {} },
          true,
          yes,
        );
        assert.equal(looked?.kind, 'unknown');
        // And where no yes was given yet, nothing is said of one.
        const first = await gateway.read(view, press, { answers, search: {} });
        assert.ok(first?.kind === 'refused' && first.reason === 'busy');
        assert.doesNotMatch(first.sentence, /done/u);
      }
      // The first press ends meanwhile, or never came: the same yes, once.
      busy = false;
      assert.equal(
        (await gateway.confirm(view, press, answers, yes))?.kind,
        'done',
      );
      assert.equal(
        (await gateway.confirm(view, press, answers, yes))?.kind,
        'done',
      );
      assert.equal(stock, 4);
      const looked = await gateway.read(view, press, null, true, yes);
      assert.ok(looked?.kind === 'done', 'looking again tells it was done');
    }
  // A fault of ours is no such answer.
  const broken = gatewayOf(
    engineOf(entry, [], { read: () => Promise.reject(new Error('ours')) }),
  );
  await assert.rejects(
    broken.confirm(view, press, answers, {
      digest: 'd',
      proof: null,
      requestKey: randomUUID(),
      carry: null,
    }),
    /ours/u,
  );
});

test('a right that went away between the comparison and the write is told as that', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  const answers = { reason: 'Because' };
  const gateway = gatewayOf(
    engineOf(entry, [], {
      read: () =>
        Promise.resolve({
          kind: 'review' as const,
          parts: [],
          agreed: {},
          locks: [],
          run: () =>
            Promise.reject(
              Object.assign(new Error('current policy denied operation x'), {
                code: 'SEMANTIC_OPERATION_POLICY_DENIED',
              }),
            ),
        }),
    }),
  );
  const seen = await gateway.read(view, press, { answers, search: {} });
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  const late = await gateway.confirm(view, press, answers, {
    digest: seen.digest,
    proof: null,
    requestKey: randomUUID(),
    carry: null,
  });
  assert.ok(late?.kind === 'refused', JSON.stringify(late));
  // This entry says the same of what is not theirs and of what is not there.
  assert.equal(late.reason, 'notFound');
  assert.equal(late.sentence, entry.button.refusals.notAllowed);
});

test('a fault while asking whether it was done is never a “no”', async () => {
  const { company: _company, ...rest } = invented;
  void _company;
  for (const keys of ['derived', 'form'] as const) {
    const entry = inventedEntry({ ...rest, keys, asks: [invented.asks[6]!] });
    await withEntry(entry, async () => {
      const option = allPopupOptions(defOf(kilns)).find(
        ({ engine }) => (engine?.kind as string) === 'sendFiring',
      )!;
      const made = popupCommand([option], command(option));
      const view = viewOf(applied(kilns, made));
      const press = pressOf(option, { ...made } as unknown as PopupRevision);
      const answers = { note: 'x' };
      const did: string[] = [];
      let broken = false;
      const gateway = gatewayOf(
        engineOf(entry, did, {
          // It was made, and its name in the other company cannot be read.
          did: () =>
            broken
              ? Promise.reject(new Error('no name for you'))
              : Promise.resolve(null),
        }),
        { receipts: () => keys === 'form' && did.includes('run') },
      );
      const review = await gateway.read(view, press, { answers, search: {} });
      assert.ok(review?.kind === 'review');
      const yes = {
        digest: review.digest,
        proof: null,
        requestKey: randomUUID(),
        carry: null,
      };
      const first = await gateway.confirm(view, press, answers, yes);
      assert.equal(first?.kind, 'done');
      broken = true;
      const again = await gateway.confirm(view, press, answers, yes);
      // The receipt of the form's own key says it; keys made from it do not.
      assert.equal(again?.kind, keys === 'form' ? 'done' : 'unknown');
      assert.doesNotMatch(JSON.stringify(again), /Something changed/u);
      assert.equal(did.filter((one) => one === 'run').length, 1);
    });
  }
});

test('a list that is open stands on the form of a button, with no yes beside it', () => {
  // BATCH-295: CLOSE-LIST-1 on a button of BOOKS-PARTS-1.
  const button = {
    actionId: 'a',
    label: 'x',
    title: 'x',
    yes: 'x',
    place: 'record',
  };
  const seen = 'a'.repeat(64);
  const drawn = (mayGoOn: boolean, asked = false) =>
    stepPage(
      {
        kind: 'waits',
        button,
        operationId: 'made.up:operation.shut',
        company: randomUUID(),
        ready: {
          label: 'Shut the kiln',
          day: '2031-05-01',
          checks: [
            {
              key: 'pots',
              label: 'Pots',
              surfaceId: 'made.up:surface.pots',
              standing: {
                state: 'open',
                count: 1,
                rows: [{ name: 'Blue <bowl>', who: null, due: null }],
                seen,
              },
              mayPass: mayGoOn,
            },
          ],
        },
        answers: { day: '2031-05-01' },
        past: [],
        mayGoOn,
      },
      { rowId: null, answers: {}, search: {}, asked },
      {
        url: '/',
        link: () => null,
        changes: () => [],
        requestKey: randomUUID(),
        readyList: () => (surfaceId) => `/?surface=${surfaceId}`,
      },
    ).html;
  const never = drawn(false);
  assert.match(never, /Pots: 1 open \(Blue &lt;bowl&gt;\)/u);
  assert.match(never, /This has to be empty first/u);
  assert.match(never, /href="\/\?surface=made\.up:surface\.pots"/u);
  assert.doesNotMatch(never, /readyReason|value="confirm"|Go on with/u);
  // What was filled in goes along, whatever is still open.
  assert.match(never, /name="ask:day" value="2031-05-01"/u);
  const passes = drawn(true, true);
  assert.match(passes, /name="readyReason:pots"/u);
  assert.match(
    passes,
    new RegExp(`name="readySeen:pots" value="${seen}"`, 'u'),
  );
  assert.match(passes, /Say why you go past it/u);
  assert.doesNotMatch(passes, /value="confirm"/u);
});

test('a form keeps its key until it has done its work', () => {
  const requestKey = randomUUID();
  const button = {
    actionId: 'a',
    label: 'x',
    title: 'x',
    yes: 'x',
    place: 'row',
  };
  const yes = { digest: 'd', proof: 'p', requestKey, carry: null };
  const html = (answer: StepAnswer) =>
    stepPage(
      answer,
      { rowId: null, answers: { a: 'b' }, search: {}, yes },
      { url: '/', link: () => null, changes: () => [], requestKey },
    ).html;
  const forms = (page: string) =>
    page
      .split('<form')
      .slice(1)
      .map((one) => one.includes(`name="stepKey" value="${requestKey}"`));
  assert.deepEqual(
    forms(
      html({
        kind: 'review',
        button,
        act: { label: 'x', does: 'x', effects: [], fixed: [] },
        parts: [],
        answers: { a: 'b' },
        digest: 'd',
        proof: null,
      }),
    ),
    [true, true],
  );
  assert.deepEqual(
    forms(
      html({
        kind: 'ask',
        button,
        parts: [],
        asks: [],
        hints: [],
        problem: null,
      }),
    ),
    [true],
  );
  const refused = html({
    kind: 'refused',
    button,
    reason: 'changed',
    sentence: 'x',
  });
  assert.deepEqual(forms(refused), [true]);
  assert.match(refused, /name="stepDigest" value="d"/u);
  // Done: the button on that page starts another form.
  assert.deepEqual(
    forms(
      html({
        kind: 'done',
        button,
        says: [],
        more: 'x',
        goesOn: null,
        digest: 'd',
      }),
    ),
    [false],
  );
});

test('EXCEL-OUT-1: asked again, a file is of the kind that was asked for', () => {
  const button = { actionId: 'a', label: 'x', title: 'x', yes: 'x' };
  const yes = { digest: 'd', proof: 'p', requestKey: 'k', carry: null };
  const kinds = (answer: StepAnswer, fileFormat: 'xlsx' | null) =>
    stepPage(
      answer,
      { rowId: null, answers: {}, search: {}, yes },
      {
        url: '/',
        link: () => null,
        changes: () => [],
        requestKey: 'k',
        fileFormat,
      },
    )
      .html.split('<form')
      .slice(1)
      .map((one) => one.includes('name="fileFormat" value="xlsx"'));
  const refused = {
    kind: 'refused',
    button,
    reason: 'changed',
    sentence: 'x',
  } as unknown as StepAnswer;
  // "Look again", and the same yes once more.
  const unknown = {
    kind: 'unknown',
    button,
    sentence: 'x',
    yes,
  } as unknown as StepAnswer;
  assert.deepEqual(kinds(refused, 'xlsx'), [true]);
  assert.deepEqual(kinds(unknown, 'xlsx'), [true, true]);
  assert.deepEqual(kinds(refused, null), [false]);
  assert.deepEqual(kinds(unknown, null), [false, false]);
});

test('an act in parts that ends early says what the parts before did, whatever ended it', async () => {
  const entry = buttonEntry('giveNumbers')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  const view = viewOf(applied(authored, made));
  const press = pressOf(option, { ...made } as unknown as PopupRevision);
  let right = true;
  let none = false;
  const engine = engineOf(entry, [], {
    soFar: ({ given }) => [`${given!} got a number.`],
    read: () =>
      Promise.resolve(
        none
          ? { kind: 'nothing' as const, says: 'None is left.' }
          : {
              kind: 'review' as const,
              parts: [],
              agreed: {},
              locks: null,
              run: () =>
                Promise.resolve({ kind: 'done' as const, says: ['Done.'] }),
            },
      ),
  });
  const gateway = gatewayOf(engine, { eligible: () => right });
  const review = await gateway.read(view, press, { answers: {}, search: {} });
  assert.ok(review?.kind === 'review');
  const go = () =>
    gateway.confirm(
      view,
      press,
      {},
      {
        digest: review.digest,
        proof: null,
        requestKey: randomUUID(),
        carry: JSON.stringify({ given: '25' }),
      },
    );
  assert.equal((await go())?.kind, 'done');
  none = true;
  const ended = await go();
  assert.ok(ended?.kind === 'nothing');
  assert.deepEqual(ended.before, ['25 got a number.']);
  right = false;
  const denied = await go();
  assert.ok(denied?.kind === 'refused' && denied.reason === 'notAllowed');
  assert.deepEqual(denied.before, ['25 got a number.']);
});

test('a button that changed since it was shown is read again; one whose act went or changed is idle and stops nothing', async () => {
  const { company: _company, ...rest } = invented;
  void _company;
  const plain = { ...rest, keys: 'form' } as const;
  const entry = inventedEntry({ ...plain, asks: [invented.asks[6]!] });
  await withEntry(entry, async () => {
    const [option] = allPopupOptions(defOf(kilns)).filter(
      ({ engine }) => (engine?.kind as string) === 'sendFiring',
    );
    const made = popupCommand([option!], command(option!));
    const after = applied(kilns, made);
    const press = pressOf(option!, { ...made } as unknown as PopupRevision);
    const gateway = gatewayOf(engineOf(entry));
    const answers = { note: 'x' };
    const at = {
      surfaceId: press.surfaceId,
      company: COMPANY,
      recordId: RECORD,
    };
    const review = await gateway.read(viewOf(after), press, {
      answers,
      search: {},
    });
    assert.ok(review?.kind === 'review');
    // Retitled between showing and pressing, in a release that says the same.
    const [now] = allPopupOptions(defOf(after)).filter(
      ({ engine }) => (engine?.kind as string) === 'sendFiring',
    );
    const renamed = applied(
      after,
      popupCommand([now!], {
        ...command(now!),
        label: 'Send all of it',
        actionId: made.actionId,
        predecessor: made.revisionId,
      }),
    );
    const late = await gateway.confirm(viewOf(renamed), press, answers, {
      digest: review.digest,
      proof: null,
      requestKey: randomUUID(),
      carry: null,
    });
    assert.ok(late?.kind === 'refused' && late.reason === 'changed');

    // An ask more in the entry: the stored button is no yes to that.
    const more = inventedEntry({ ...plain, asks: invented.asks.slice(5) });
    assert.notEqual(buttonContract(more), buttonContract(entry));
    const idleIn = async (authored: Row) => {
      assert.deepEqual(await gateway.offered(viewOf(authored), at), []);
      assert.equal(await gateway.read(viewOf(authored), press, null), null);
      // The company's next change, about something else, goes through.
      const next = applied(authored, {
        kind: 'addField',
        entity: `${N}entity.${KILN}`,
        field: { label: 'Glaze', type: 'text' },
      });
      assert.doesNotThrow(() =>
        normalizeApplicationPackage({
          ...next,
          package: kilns.package,
        } as never),
      );
      // Its old changes are played again on the next version of the platform.
      applied(kilns, made);
      return allPopupOptions(defOf(authored)).filter(({ existing }) =>
        existing.some(({ actionId }) => actionId === made.actionId),
      );
    };
    const [changed] = await withEntry(more, () => idleIn(after));
    assert.ok(changed && !changed.idle);
    const catalog = STEP_CATALOG as unknown as Record<string, unknown>;
    delete catalog.sendFiring;
    const [gone] = await idleIn(after);
    assert.match(gone!.idle!, /not there for these records any more/u);
    assert.throws(() => popupCommand([gone!], command(gone!)), /not there/u);
    const retired = applied(
      after,
      popupCommand([gone!], {
        ...command(gone!),
        actionId: made.actionId,
        predecessor: made.revisionId,
        retire: true,
      }),
    );
    assert.equal(
      allPopupOptions(defOf(retired)).filter(({ idle }) => idle).length,
      0,
    );
  });
});

test('an engine turned on for a page that has three buttons of its own, now and at an upgrade', () => {
  const steps = [
    ...firings.slice(0, 1),
    ...['One', 'Two', 'Three'].map((label) => ({ label })),
  ];
  const [base] = [design(steps.slice(0, 1))];
  const surface = `${N}surface.${KILN}_detail`;
  let authored = base!;
  const chain: unknown[] = [];
  for (const { label } of steps.slice(1) as { label: string }[]) {
    const option = popupOptions(
      defOf(authored),
      surfaceOf(authored, surface),
    ).find(({ target }) => target.kind === 'update')!;
    const made = popupCommand([option], {
      ...command(option),
      label,
      inputs: [{ binding: option.fields[0]!.id, source: 'entry' }],
    });
    chain.push(made);
    authored = applied(authored, made);
  }
  // The numbers of its list, and a fourth button of the page, as Save writes them.
  const turnedOn = CustomizationPatchSchema.parse(firings[1]);
  const numbers = withEngineButtons(
    turnedOn,
    authored,
    applied(authored, turnedOn),
  );
  const numbered = applied(authored, numbers);
  const button = surfaceOf(numbered, `${N}surface.${KILN}_list`)
    .popupActions as PopupRevision[];
  assert.deepEqual(
    button.map(({ label, status }) => [label.text, status]),
    [['Give numbers', 'active']],
  );
  // Played again, the same bytes: a later rename still finds what it changed.
  const again = applied(base!, ...chain, numbers);
  assert.deepEqual(
    surfaceOf(again, `${N}surface.${KILN}_list`).popupActions,
    button,
  );
  const [option] = popupOptions(
    defOf(numbered),
    surfaceOf(numbered, `${N}surface.${KILN}_list`),
  );
  const renamed = popupCommand([option!], {
    ...command(option!),
    label: 'Number the old firings',
    actionId: button[0]!.actionId,
    predecessor: button[0]!.revisionId,
  });
  const after = applied(base!, ...chain, numbers, renamed);
  assert.equal(
    (
      surfaceOf(after, `${N}surface.${KILN}_list`)
        .popupActions as PopupRevision[]
    )[0]!.label.text,
    'Number the old firings',
  );
  // Changed or taken off by the company, it stays so when the engine changes.
  const more = applied(after, {
    kind: 'declareNumbering',
    entity: `${N}entity.${KILN}`,
    prefix: 'KF',
    start: '0201',
    earlier: 'inOrder',
  });
  assert.equal(
    (
      surfaceOf(more, `${N}surface.${KILN}_list`)
        .popupActions as PopupRevision[]
    ).length,
    1,
  );
});

test('what stops a program is read by whoever is asked, also where an engine left it out of its parts', () => {
  const told = { kind: 'follows', sentences: ['It is the “last” one.'] };
  const facts = { kind: 'facts', rows: [] };
  const look = (parts: readonly unknown[], warnings?: readonly string[]) =>
    warnedInside({ parts, ...(warnings && { warnings }) } as never) as {
      parts: readonly unknown[];
    };
  assert.deepEqual(look([facts]).parts, [facts]);
  assert.deepEqual(look([facts, told], told.sentences).parts, [facts, told]);
  assert.deepEqual(look([facts], told.sentences).parts, [told, facts]);
});

test('an act whose keys are derived says itself what a form did, and one that asks for a company says which there are', () =>
  withEntry(inventedEntry(), () => {
    const engine = engineOf(inventedEntry());
    assert.throws(
      () => stepEngines([engine]),
      /does not say what a form did already/u,
    );
    const did = () => Promise.resolve(null);
    assert.throws(
      () => stepEngines([{ ...engine, did }]),
      /does not say which companies/u,
    );
    const whole = { ...engine, did, companies: () => Promise.resolve([]) };
    assert.equal(stepEngines([whole]).of('sendFiring'), whole);
    assert.throws(() => stepEngines([whole, whole]), /two engines/u);
  }));

test('the rights of an act that asks for a company are asked in the one answered, on a record no company owns too', () =>
  withEntry(inventedEntry(), async () => {
    const option = allPopupOptions(defOf(kilns)).find(
      ({ engine }) => (engine?.kind as string) === 'sendFiring',
    )!;
    const made = popupCommand([option], command(option));
    const view = viewOf(applied(kilns, made));
    const press = {
      ...pressOf(option, { ...made } as unknown as PopupRevision),
      company: null,
    };
    const engine = engineOf(inventedEntry(), [], {
      companies: () => Promise.resolve([COMPANY, SOUTH]),
      did: () => Promise.resolve(null),
    });
    const gateway = gatewayOf(engine, {
      eligible: (_operations, company) => company === SOUTH,
    });
    const at = { ...press, actionId: undefined } as never;
    assert.equal((await gateway.offered(view, at)).length, 1);
    assert.equal((await gateway.read(view, press, null))?.kind, 'ask');
    const answers = goodAnswers(inventedEntry());
    const there = await gateway.read(view, press, {
      answers: { ...answers, toCompany: SOUTH },
      search: {},
    });
    assert.equal(there?.kind, 'review');
    const here = await gateway.read(view, press, { answers, search: {} });
    assert.ok(here?.kind === 'refused' && here.reason === 'notAllowed');
  }));

test('a row is named by its source, and may stand for no record', async () => {
  const entry = buttonEntry('removeTime')!;
  const { authored, option } = placeOf(entry);
  const made = popupCommand([option], command(option));
  assert.equal(made.place, 'row');
  const view = viewOf(applied(authored, made));
  const seen: StepThing[] = [];
  const gateway = gatewayOf(
    engineOf(entry, [], {
      may: (_view, thing) => {
        seen.push(thing);
        return Promise.resolve(true);
      },
    }),
  );
  const press = {
    ...pressOf(option, { ...made } as unknown as PopupRevision),
    recordId: null,
  };
  const at = (rowId: string | null) =>
    gateway.read(view, { ...press, rowId }, null);
  assert.equal((await at('2026-05:line/7'))?.kind, 'ask');
  assert.equal(seen[0]!.rowId, '2026-05:line/7');
  for (const rowId of [null, '', 'a b', 'x'.repeat(201)])
    assert.equal(await at(rowId), null, String(rowId));
  // RECORD-PARTS-1: the same act on the same row where it stands in a part.
  const inPart = {
    ...made,
    place: 'part' as const,
    part: 'part/11111111-1111-4111-8111-111111111111',
  };
  const partView = viewOf(applied(authored, inPart));
  const pressed = (rowId: string | null) =>
    gateway.read(partView, { ...press, rowId }, null);
  assert.equal((await pressed('2026-05:line/7'))?.kind, 'ask');
  assert.equal(await pressed(null), null);
});

test('what a scan starts is said on the button, reads in words and is one button only', () => {
  const { authored, option } = placeOf(
    entries.find(({ kind }) => kind === 'addCode')!,
  );
  const when = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: `${N}field.${KILN}_kiln`,
      select: 'value',
    },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: 'North' },
    },
  };
  const scan = { on: 'record', at: ['anyPage'], when };
  const make = (more: Row) =>
    popupCommand([option], PopupCommandSchema.parse(command(option, more)));
  const made = make({ scan });
  const after = applied(authored, made);
  const { kind: _kind, ...revision } = made;
  void _kind;
  const said = scanStartSentences(defOf(after), revision).join(' ');
  assert.match(said, /It starts when a record of this page is scanned/u);
  assert.match(said, /only where/u);
  assert.match(said, /still waits for one press/u);
  assert.equal(sameScanStart([made, make({ scan })])?.[0], made);
  // Another condition, or a tag alone, is another start.
  for (const other of [
    { on: 'record', at: ['link'], when },
    { on: 'record', at: ['anyPage'] },
  ])
    assert.equal(sameScanStart([made, make({ scan: other })]), null);
  // What it asks is no record: nothing scanned can answer it.
  assert.throws(
    () => make({ scan: { on: 'page', fills: option.fields[0]!.id } }),
    /cannot be answered by a scan/u,
  );
  assert.ok(!('scan' in make({})));
});

test('a scan starts every act of a record page, and one that goes on at the sign-in only where there is one', async () => {
  const ofRecord = entries.filter(({ button }) => button.on === 'record');
  for (const kind of ['changeLink', 'markSent', 'dateLot', 'customerAccess'])
    assert.ok(
      ofRecord.some((entry) => entry.kind === kind),
      kind,
    );
  for (const entry of ofRecord) {
    const { authored, option } = placeOf(entry);
    const made = popupCommand(
      [option],
      PopupCommandSchema.parse(
        command(option, { scan: { on: 'record', at: ['anyPage'] } }),
      ),
    );
    const { kind: _kind, ...revision } = made;
    void _kind;
    const after = applied(authored, made);
    const started = (signIn: boolean, may = true) =>
      startsOfRecord(
        viewOf(after),
        {
          stepButtons: gatewayOf({
            ...engineOf(entry),
            may: () => Promise.resolve(may),
            ...(entry.button.keys === 'derived' &&
              !entry.button.inParts && { did: () => Promise.resolve(null) }),
            ...(entry.button.company && {
              companies: () => Promise.resolve([COMPANY]),
            }),
          }),
          signIn,
          read: () => Promise.resolve({ archived: false } as never),
          tasks: () => Promise.resolve(new Set()),
          holds: () => Promise.resolve(false),
        },
        { surfaceId: option.surface, popupActions: [{ revision }] },
        COMPANY,
        {
          entityId: '',
          recordId: RECORD,
          href: `/?record=${RECORD}`,
          label: 'It',
        },
        'anyPage',
      );
    const [one, ...more] = await started(true);
    assert.deepEqual(more, [], entry.kind);
    // An address that opens what the button opens: the press waits there.
    assert.equal(
      new URL(one!.href, 'http://x').searchParams.get('start'),
      revision.actionId,
      entry.kind,
    );
    assert.equal(
      (await started(false)).length,
      entry.button.onward ? 0 : 1,
      entry.kind,
    );
    assert.deepEqual(await started(true, false), [], entry.kind);
  }
});

test('a button of a window stands on a page, on a list or on every page, and once', () => {
  const entry = buttonEntry('openCamera')!;
  // The design as it was before its change brought the button.
  const { authored: brought } = placeOf(entry);
  const authored = {
    ...brought,
    surfaces: (brought.surfaces as Row[]).map(
      ({ popupActions, ...surface }) => {
        const rest = ((popupActions ?? []) as PopupRevision[]).filter(
          ({ target }) =>
            target.kind !== 'engineAction' || target.action !== entry.kind,
        );
        return { ...surface, ...(rest.length && { popupActions: rest }) };
      },
    ),
  };
  const optionOf = (design: Row, page: string) =>
    allPopupOptions(defOf(design)).find(
      ({ surface, engine }) => surface === page && engine?.kind === entry.kind,
    )!;
  const [detail, list] = [
    `${N}surface.${KILN}_detail`,
    `${N}surface.${KILN}_list`,
  ];
  /** The pages with their buttons, as a release holds them. */
  const everywhere = (design: Row, camera = true) =>
    everyPageButtons({
      recordCodes: [{ entityId: 'any', camera }],
      surfaces: (design.surfaces as Row[]).map((surface) => ({
        ...surface,
        popupActions: ((surface.popupActions ?? []) as PopupRevision[]).map(
          (revision) => ({ revision }),
        ),
      })),
    }).map(({ revision, address }) => [revision.label.text, address]);
  const make = (design: Row, page: string, more: Row = {}) => {
    const option = optionOf(design, page);
    return popupCommand(
      [option],
      PopupCommandSchema.parse(command(option, more)),
    ) as PopupRevision;
  };
  assert.equal(make(authored, detail).place, undefined);
  assert.equal(make(authored, list).place, 'list');
  const all = make(authored, detail, { everyPage: true, label: 'Read a tag' });
  assert.equal(all.place, 'everyPage');
  // Not put there it stands on its own page alone.
  assert.deepEqual(everywhere(applied(authored, make(authored, list))), []);
  const on = applied(authored, all);
  assert.deepEqual(everywhere(on), [['Read a tag', '/scan-camera']]);
  assert.deepEqual(everywhere(on, false), []);
  // A second one, kept on another page, is the same window: it shows once.
  // Customize says so and drafts none.
  const second = make(on, list, { everyPage: true });
  const twice = applied(on, second);
  assert.equal(everywhere(twice).length, 1);
  assert.match(
    engineButtonsProblem(second as never, twice)!,
    /“Read a tag” does the same and stands on every page already/u,
  );
  assert.equal(engineButtonsProblem(all as never, on), null);
  // Moved to its page, or taken off, it leaves every page.
  const moving = {
    actionId: all.actionId,
    predecessor: all.revisionId,
  };
  assert.deepEqual(everywhere(applied(on, make(on, detail, moving))), []);
  assert.deepEqual(
    everywhere(applied(on, make(on, detail, { ...moving, retire: true }))),
    [],
  );
  // What acts on a record stands on no other page.
  const { authored: other, option } = placeOf(buttonEntry('removeTime')!);
  assert.throws(
    () => popupCommand([option], command(option, { everyPage: true })),
    /does not stand on every page/u,
  );
  const forged = CustomizationPatchSchema.parse({
    ...popupCommand([option], command(option)),
    place: 'everyPage',
  });
  assert.match(
    engineButtonsProblem(forged, applied(other, forged))!,
    /does not stand in that place/u,
  );
});

test('the camera brings its button to every page once, and never again', () => {
  const eye = CustomizationPatchSchema.parse({
    kind: 'declareRecordCodes',
    entity: `${N}entity.${KILN}`,
    codes: 'add',
    camera: 'on',
  });
  const brought = (design: Row, change = eye) =>
    (
      (
        withEngineButtons(change, design, applied(design, change)) as {
          buttons?: readonly PopupRevision[];
        }
      ).buttons ?? []
    ).filter(
      ({ target }) =>
        target.kind === 'engineAction' && target.action === 'openCamera',
    );
  const [button, ...more] = brought(kilns);
  assert.deepEqual(more, []);
  assert.equal(button!.place, 'everyPage');
  assert.equal(button!.surface, `${N}surface.${KILN}_detail`);
  // Turned on for another type too, there is one still.
  const on = applied(kilns, withEngineButtons(eye, kilns, applied(kilns, eye)));
  const item = CustomizationPatchSchema.parse({
    kind: 'declareRecordCodes',
    entity: `${N}entity.item`,
    codes: 'add',
    camera: 'on',
  });
  assert.deepEqual(brought(on, item), []);
  // Nor when it was moved to its own page, or taken off.
  const { place: _place, ...stands } = button!;
  void _place;
  for (const changed of [
    { ...stands, revisionId: randomUUID(), predecessor: button!.revisionId },
    {
      ...button!,
      revisionId: randomUUID(),
      predecessor: button!.revisionId,
      status: 'retired',
    },
  ])
    assert.deepEqual(
      brought(
        applied(on, { kind: 'addPopupActionRevision', ...changed }),
        item,
      ),
      [],
    );
});

test('a button stands where its act can, and nowhere else', () => {
  const { authored, option } = placeOf(buttonEntry('removeTime')!);
  const made = popupCommand([option], command(option));
  for (const place of ['record', 'line', 'list', 'tickedRows']) {
    const change = CustomizationPatchSchema.parse({ ...made, place });
    assert.match(
      engineButtonsProblem(change, applied(authored, change))!,
      /does not stand in that place/u,
    );
  }
  // RECORD-PARTS-1: a part is a place, once it stands on this page and shows
  // what the button acts on; a button cannot be drafted into any other.
  const inPart = CustomizationPatchSchema.parse({
    ...made,
    place: 'part',
    part: 'part/11111111-1111-4111-8111-111111111111',
  });
  assert.match(
    engineButtonsProblem(inPart, applied(authored, inPart)) ?? '',
    /The part this button stands in is not on the page/u,
  );
});

test('100 record types and 100 buttons: the design is walked once for all entries', () => {
  let walks = 0;
  const types = Array.from(
    { length: 100 },
    (_, at) => `custom_type_${String(at)}`,
  );
  const operations = types.map((type) => ({
    operationId: `${N}operation.${type}_correct`,
    timeClock: { operation: 'correct', entityId: `${N}entity.${type}` },
  }));
  const digest = 'a'.repeat(64);
  const def = {
    fields: [],
    queries: types.map((type) => ({
      queryId: `${N}query.${type}_get`,
      sourceEntity: { targetId: `${N}entity.${type}` },
    })),
    surfaces: types.map((type) => ({
      surfaceId: `${N}surface.${type}_detail`,
      surfaceRole: 'record',
      label: type,
      dataSource: { targetId: `${N}query.${type}_get` },
      slots: [{ slot: 'commandBar', slotId: `${N}slot.${type}` }],
      popupActions: [
        {
          actionId: `${N}action.custom_${type}`,
          status: 'active',
          surface: `${N}surface.${type}_detail`,
          place: 'row',
          target: {
            kind: 'engineAction',
            action: 'correctTime',
            operationIds: [`${N}operation.${type}_correct`],
            contractVersion: digest,
          },
          inputs: [],
        },
      ],
    })),
    get operations() {
      walks += 1;
      return operations;
    },
  };
  // What acts on the rows of an engine is there for every design.
  const always = buttonOffers({}).size;
  assert.equal(buttonOffers(def).size, always + 100);
  assert.equal(walks, 1);
  // An act that offers itself by the whole design walks nothing more: it looks
  // things up in what the one walk found, and may stand on two types.
  walks = 0;
  void withEntry(
    inventedEntry({
      ...invented,
      offered: {
        byDesign: ({ operationsOf, fieldsOf, part }) => {
          assert.equal(operationsOf('x', 'createRecordEffect').length, 0);
          assert.equal(fieldsOf('x').length, 0);
          assert.equal(part('surfaces').length, 100);
          return [
            { entityId: `${N}entity.${types[0]!}`, operationIds: ['a'] },
            { entityId: `${N}entity.${types[1]!}`, operationIds: ['a', 'b'] },
            { sourceId: 'made.up:source.rows', operationIds: ['a'] },
          ];
        },
      },
    }),
    () => {
      const offers = buttonOffers(def);
      assert.equal(offers.size, always + 101);
      // With what stands on every page of its own: a message (AI-SEND-1).
      assert.equal(offers.get(`${N}entity.${types[1]!}`)!.length, 4);
      assert.equal(offers.get('made.up:source.rows')!.length, 1);
    },
  );
  assert.equal(walks, 1);
  walks = 0;
  for (const surface of def.surfaces)
    compiledPopups(def as unknown as LayoutDefinition, surface as never);
  assert.equal(walks, 0, 'a change walks the design for each button');
});

test('an act says in the platform’s words that it pays, posts, sends, books or moves stock', () => {
  assert.deepEqual(stepEffects({}), []);
  assert.deepEqual(
    stepEffects({ posts: true, onlyByYes: 'posts', also: ['movesStock'] }),
    ['It posts to the books.', 'It moves stock.'],
  );
  assert.deepEqual(stepEffects({ onlyByYes: 'pays', also: ['books'] }), [
    'It pays money.',
    'It books, or changes what is booked.',
  ]);
  assert.deepEqual(stepEffects({ onlyByYes: 'sends' }), [
    'It sends something out of the company.',
  ]);
});

/** What an engine's own file reaches for, as far as its text tells. */
const REACHES: readonly (readonly [StepEffect, RegExp])[] = [
  ['posts', /planJournalEntries|ledger_plan|postingGateway|journal_entr/u],
  [
    'movesStock',
    /inventory[-_]posting|InventoryPosting|stock_transfer|transferStock|stockMovement/u,
  ],
  ['pays', /payment-run|runPayments|card-?charge/iu],
  ['sends', /document-email|outbound-mail|sendMail/iu],
  ['books', /resource_assignments|booking-commitments/u],
  ['givesAccess', /customer_access|staff-identity|role_assignments/u],
];
test('an act whose engine asks the whole right, and a fourth button in a place, need a reader of their own', () => {
  const withOne = (entry: StepButtonEntry) => {
    const { authored, option } = placeOf(entry);
    const { needs } = option.target as { readonly needs?: 'any' };
    const after = applied(authored, popupCommand([option], command(option)));
    return { after, needs, option };
  };
  for (const kind of ['removeTime', 'dateLot'] as const) {
    const { after, needs } = withOne(buttonEntry(kind)!);
    assert.equal(needs, kind === 'dateLot' ? 'any' : undefined);
    const reader = engineButtonsReader(defOf(after).surfaces);
    assert.equal(
      reader,
      needs ? OWN_RIGHT_ACTION_SURFACE_READER : ENGINE_ACTION_SURFACE_READER,
    );
    // An older program is told so; it never shows a button it cannot judge.
    assert.match(
      popupDeclarationProblem(
        defOf(after),
        {
          surfaces: defOf(after).surfaces.filter(
            (surface) => 'popupActions' in surface,
          ),
        },
        reader - 1,
      )!,
      /needs a newer reader/u,
    );
  }
  const { after } = withOne(buttonEntry('removeTime')!);
  const [one] = defOf(after).surfaces.flatMap(
    (surface) =>
      (surface as { popupActions?: readonly PopupRevision[] }).popupActions ??
      [],
  );
  const many = (count: number) =>
    engineButtonReader(Array.from({ length: count }, () => one!));
  assert.deepEqual(
    [many(0), many(3), many(4)],
    [0, ENGINE_ACTION_SURFACE_READER, OWN_RIGHT_ACTION_SURFACE_READER],
  );
  // BATCH-295: a question picked from a list needs the newer reader, also on a
  // page that is as full as only the reader before it takes.
  const picked = {
    ...one!,
    inputs: [
      { ...one!.inputs[0], from: { source: 'x:source.a', value: 'x:b' } },
    ],
  } as unknown as PopupRevision;
  const full = Array.from({ length: 17 }, () => one!);
  assert.deepEqual(
    [full, [...full, picked], [picked]].map(engineButtonReader),
    [
      FULL_PAGE_SURFACE_READER,
      PICKED_ASK_SURFACE_READER,
      PICKED_ASK_SURFACE_READER,
    ],
  );
  assert.ok(PICKED_ASK_SURFACE_READER > FULL_PAGE_SURFACE_READER);
});

/** An answer of type `record` is read for its shape only; that this person could
 * have been offered it is the engine's to ask. Where each one is proved: an ask
 * that is not here has no proof yet. */
const FORGED = 'a record answer that could not have been offered is refused';
const FORGED_IN: Readonly<Record<string, string>> = {
  'addStock.item': 'stock-add',
  'addStock.place': 'stock-add',
  'takeOffStock.item': 'stock-add',
  'takeOffStock.place': 'stock-add',
  'changeLink.to': 'change-link-button',
  'holdStock.item': 'stock-trace-hold',
  'holdStock.place': 'stock-trace-hold',
  'mergeDuplicate.other': 'change-link-button',
  'moveToCompany.fromPlace': 'company-moves-step',
  'moveToCompany.toPlace': 'company-moves-step',
  'moveToCompany.goods.item': 'company-moves-step',
  'countLine.what': 'scan-units-clicks',
  'copyRecord.to': 'record-copy',
  'moveCode.to': 'record-codes',
  'send.to': 'person-tell-clicks',
  'bookPayment.customer': 'online-payment-book',
  'makeFromRow.parts.beside': 'row-make-beside',
};
test('every ask for a record has a test that forges its answer', () => {
  const asked = Object.keys(STEP_CATALOG).flatMap((kind) =>
    (buttonEntry(kind)?.button.asks ?? []).flatMap((ask) =>
      'asks' in ask
        ? ask.asks
            .filter(({ type }) => type === 'record')
            .map(({ id }) => `${kind}.${ask.id}.${id}`)
        : ask.type === 'record'
          ? [`${kind}.${ask.id}`]
          : [],
    ),
  );
  assert.deepEqual(asked.sort(), Object.keys(FORGED_IN).sort());
  for (const file of new Set(Object.values(FORGED_IN)))
    assert.ok(
      readFileSync(`test/postgres/${file}.test.ts`, 'utf8').includes(FORGED),
      file,
    );
});

test('every entry says truly what it does, compared with what its operations and its engine reach for', () => {
  const folder = 'packages/postgres-provider/src/';
  const sources = readdirSync(folder)
    .filter(
      (name) => !['step-engines.ts', 'serving-gateways.ts'].includes(name),
    )
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(folder + name, 'utf8'))
    .filter((text) => /\bStepEngine\b/u.test(text));
  const all = Object.values(STEP_CATALOG) as StepCatalogEntry[];
  for (const entry of all) {
    const said = new Set(stepEffects(entry));
    const says = (effect: StepEffect) =>
      said.has(stepEffects({ also: [effect] })[0]!);
    if (entry.posts) assert.ok(says('posts'), entry.kind);
    if (entry.family === 'booking') assert.ok(says('books'), entry.kind);
    const button = buttonEntry(entry.kind);
    if (!button) continue;
    // The acts on a company as a whole share one half, which names none.
    const act = booksAct(entry.kind);
    const engines = sources.filter((text) =>
      act
        ? text.includes('function companyActEngines')
        : text.includes(`'${entry.kind}'`),
    );
    assert.equal(engines.length, 1, `${entry.kind} has one engine file`);
    for (const [effect, reaches] of REACHES)
      if (reaches.test(engines[0]!))
        assert.ok(says(effect), `${entry.kind} does not say: ${effect}`);
    const { authored, option } = placeOf(button);
    const rests = (authored.operations as Row[]).filter(({ operationId }) =>
      (option.target as { operationIds: string[] }).operationIds.includes(
        String(operationId),
      ),
    );
    if (button.button.ownerOnly) {
      // By an owner's own hand and no other way; its page is a live query.
      assert.deepEqual(
        [entry.proposable, entry.ticked, entry.onRow, entry.family],
        [undefined, undefined, undefined, 'engine'],
        entry.kind,
      );
      assert.match(engines[0]!, /mayChange\(\)/u, entry.kind);
      assert.equal(rests.length, 0, entry.kind);
      continue;
    }
    if (button.button.readsOnly) {
      // It writes nothing: it rests on a live query, whose right it takes, and
      // its engine reaches for nothing that writes.
      const { operationIds } = option.target as { operationIds: string[] };
      assert.deepEqual(
        operationIds.map((id) =>
          (authored.queries as Row[]).some(
            ({ queryId, lifecycle }) =>
              queryId === id && lifecycle !== 'retired',
          ),
        ),
        [true],
        entry.kind,
      );
      assert.deepEqual(stepEffects(entry), [], entry.kind);
      assert.doesNotMatch(
        engines[0]!,
        /operationGateway|mediation|INSERT|UPDATE|DELETE/u,
        `${entry.kind} writes`,
      );
      continue;
    }
    // Its receipts are found by those operations. One that rests on none has
    // to say itself what a form did already, or a lost answer is done twice.
    if (!rests.length && !button.button.onward)
      assert.match(engines[0]!, /\bdid\b/u, `${entry.kind} says what it did`);
    if (button.button.rightsByRow) {
      // Each row names the act and with it the right: the button rests on no
      // operation, and says the most that any of those acts may do.
      assert.deepEqual(rests, [], entry.kind);
      assert.ok(says('posts'), entry.kind);
      continue;
    }
    // One without any says so: its own right is asked, and `any` or `whoMay`
    // marks it.
    assert.ok(
      rests.length ||
        button.button.whoMay ||
        (option.target as { needs?: string }).needs === 'any',
      entry.kind,
    );
    for (const operation of rests) {
      if (operation.documentPosting || operation.openItem)
        assert.ok(says('posts'), entry.kind);
      if (operation.lineStock) assert.ok(says('movesStock'), entry.kind);
    }
  }
});

test('a value of the record that is not there is asked where the act needs it; a reworded question keeps its own name for whoever approves', async () => {
  const { company: _company, ...rest } = invented;
  void _company;
  const note = { ...(invented.asks[6] as StepAsk), required: true };
  const entry = inventedEntry({ ...rest, keys: 'form', asks: [note] });
  await withEntry(entry, async () => {
    const option = allPopupOptions(defOf(kilns)).find(
      ({ engine }) => (engine?.kind as string) === 'sendFiring',
    )!;
    const from = option.sources.find(({ label }) => label === 'Kiln')!;
    const made = popupCommand([option], {
      ...command(option),
      label: 'Cancel',
      yes: 'Back',
      inputs: [
        {
          binding: option.fields[0]!.id,
          source: 'record',
          fieldId: from.id,
          label: 'Customer name',
        },
      ],
    });
    const after = applied(kilns, made);
    const { kind: _kind, ...revision } = made;
    void _kind;
    const said = engineButtonSentences(defOf(after), revision).join(' ');
    assert.match(
      said,
      /“Customer name” \(Note\) is always “Kiln” of the record/u,
    );
    assert.match(
      said,
      /Behind it is “Send a firing”.*It posts to the books\./u,
    );
    const press = pressOf(option, revision);
    const view = viewOf(after);
    // There: nothing is asked, and the review names it.
    const there = await gatewayOf(engineOf(entry)).read(view, press, null);
    assert.ok(there?.kind === 'review', JSON.stringify(there));
    assert.deepEqual(there.act.fixed, [
      { label: 'Note (“Customer name”)', value: 'North kiln' },
    ]);
    assert.match(
      page(there).html,
      /It posts to the books\..*>Back<\/button>/su,
    );
    // Empty, or not for this person to read: asked, and then it goes on.
    const gateway = gatewayOf(engineOf(entry), { values: {} });
    const asked = await gateway.read(view, press, null);
    assert.ok(asked?.kind === 'ask', JSON.stringify(asked));
    assert.deepEqual(
      asked.asks.map(({ label }) => label),
      ['Customer name'],
    );
    const answers = { note: 'South kiln' };
    const review = await gateway.read(view, press, { answers, search: {} });
    assert.ok(review?.kind === 'review', JSON.stringify(review));
    const done = await gateway.confirm(view, press, answers, {
      digest: review.digest,
      proof: null,
      requestKey: randomUUID(),
      carry: null,
    });
    assert.equal(done?.kind, 'done');
  });
});

test('a name a browser sent never comes back as part of the page', () => {
  const entry = buttonEntry('removeTime')!;
  const button = {
    actionId: 'a',
    label: 'x',
    title: 'x',
    yes: 'x',
    place: 'row',
  };
  const { html } = stepPage(
    {
      kind: 'review',
      button,
      act: { label: entry.button.label, does: 'x', effects: [], fixed: [] },
      parts: [],
      answers: { '"><b id="own">': 'v' },
      digest: 'd',
      proof: null,
    },
    { rowId: null, answers: { '"><b id="own">': 'v' }, search: {} },
    { url: '/', link: () => null, changes: () => [], requestKey: 'k' },
  );
  assert.doesNotMatch(html, /<b id=/u);
  assert.match(html, /name="ask:&quot;&gt;&lt;b/u);
});

test('a form is read by its own names, and nothing else is one', () => {
  assert.equal(readStepSubmission({}), null);
  assert.equal(
    readStepSubmission({ stepButton: 'a', stepStage: 'confirm' }),
    null,
  );
  assert.deepEqual(
    readStepSubmission({
      stepButton: 'a',
      stepStage: 'review',
      'ask:lines.0.item': 'x',
      'find:lines.0.item': 'bow',
      'linked:lines.0.item': 'x',
    }),
    {
      actionId: 'a',
      rowId: null,
      step: 'review',
      answers: { 'lines.0.item': 'x' },
      search: { 'lines.0.item': 'bow' },
      linked: { 'lines.0.item': 'x' },
      past: [],
      asked: false,
      yes: { digest: '', proof: null, requestKey: '', carry: null },
    },
  );
});

test('a reviewed list asks for its part in this company before reading and in every batch', async () => {
  const entry = buttonEntry('bringOlderPapersIn')!;
  const kind = entry.kind;
  registerEnginePart({
    partId: 'made.up:part.old_papers',
    label: 'Old papers',
    about: 'Papers that came before the first day.',
    acts: [kind],
    width: 'company',
    takenOff: ['The papers stay on file.'],
    clock: 'none',
  });
  const view = viewOf(kilns);
  const other = randomUUID();
  let reads = 0;
  const engine = engineOf(entry, [], {
    reviewedList: {
      may: (_view, _company, types) =>
        Promise.resolve(!types.includes('hidden')),
      read: (_view, _company, _answers, key) => {
        reads++;
        return Promise.resolve({
          kind: 'review' as const,
          digest: 'read',
          review: { types: [], checks: [] },
          parts: [],
          coming: [],
          ...(key && {
            run: () =>
              Promise.resolve(
                key === 'first' ? ('more' as const) : ('done' as const),
              ),
          }),
        });
      },
    },
  });
  const list = stepEngines([engine], (asked, act, company) =>
    Promise.resolve(asked === view && act === kind && company === COMPANY),
  ).of(kind)!.reviewedList!;
  assert.equal(await list.may(view, other, []), false);
  assert.equal(
    (await list.read(view, other, {}, 'first')).kind,
    'refused',
    'an absent part let the list be read',
  );
  assert.equal(reads, 0);
  assert.equal(await list.may(view, COMPANY, ['hidden']), false);
  assert.equal(await list.may(view, COMPANY, []), true);
  const look = await list.read(view, COMPANY, {});
  assert.ok(look.kind === 'review' && !look.run);
  for (const key of ['first', 'last']) {
    await withPartLedger(async (ledger) => {
      const seen = await list.read(view, COMPANY, {}, key);
      assert.ok(seen.kind === 'review' && seen.run);
      assert.equal(await seen.run(), key === 'first' ? 'more' : 'done');
      assert.equal(
        ledger?.presses.size,
        1,
        'a list batch escaped the part check at commit',
      );
      const [press] = [...ledger!.presses];
      assert.equal(press!.view, view);
      assert.deepEqual(press!.acts, [kind]);
      assert.deepEqual(press!.companies, [COMPANY]);
    });
  }
});
