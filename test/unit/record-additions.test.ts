/**
 * BUILDER-EXISTING-1: the boxes of "New record with lines", added to a record
 * type that already exists. The form offers only what is missing and says why
 * a choice is not possible; the reviewer's replay rebuilds the whole change
 * from the choices; nothing the type already stores is touched. A job is an
 * example only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  readableAdditionOffers,
  staffLineReferenceTargets,
  compileCustomizationCandidate,
  draftLinkedDocument,
  draftRecordAdditions,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  recordAdditionOffers,
  savedRecordAdditions,
  storageElements,
  type CustomizationPatch,
  type LinkedDocumentChoice,
  type RecordAdditions,
} from '../../packages/customization/src/index.js';
import {
  canonicalAuthoredProjection,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Row = Record<string, unknown>;
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const parsed = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
/** A type with lines made without any box. */
const plain = (name: string, over: Partial<LinkedDocumentChoice> = {}) =>
  draftLinkedDocument(base, ns + 'entity.location', name, 'exactDecimal', {
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { target: ns + 'entity.party', label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    ...over,
  });
const grown = (...changes: unknown[]) => {
  const result = applyCustomizationPatches(
    base,
    changes.map((c) => preparePatchForRecording(parsed(c))),
    undefined,
    true,
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as unknown as { authored: Row }).authored;
};
const existing = grown(plain('Jobs'));
const INVOICE = {
  label: 'Customer bill',
  prefix: 'CB',
  amount: ns + 'field.custom_jobs_lines_charge',
  customer: ns + 'relation.custom_jobs_customer',
} as const;
const PAID = {
  ...INVOICE,
  receipt: {
    label: 'Customer receipt',
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
  },
} as const;
const ALL: RecordAdditions = {
  timeEntries: true,
  recordCost: true,
  invoice: PAID,
};
const draft = (choice: unknown, on = existing, entity = JOBS) =>
  draftRecordAdditions(on, entity, choice as RecordAdditions) as {
    kind: string;
    patches: Row[];
  } | null;

let release: ReturnType<typeof compiledParent> | undefined;
/** The live release that has Jobs without boxes, compiled once. */
const live = () => (release ??= compiledParent());
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const sandbox = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;
function compiledParent() {
  const tip = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application;
  const made = preparePatchForRecording(parsed(plain('Jobs')));
  const result = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [made],
    parent: tip,
    sandbox,
  });
  assert.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 600));
  const parent = result as Extract<typeof result, { status: 'compiled' }>;
  return {
    made,
    parent,
    authored: canonicalAuthoredProjection(
      parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
    ) as unknown as Row,
  };
}
/** What the drafting service stores for a choice, and its candidate. */
function stored(choice: RecordAdditions) {
  const { made, parent, authored } = live();
  const change = draft(choice, authored);
  assert.ok(change, 'not drafted: ' + JSON.stringify(choice));
  const candidate = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [made, preparePatchForRecording(parsed(change))],
    parent,
    sandbox,
  });
  assert.equal(
    candidate.status,
    'compiled',
    JSON.stringify(candidate).slice(0, 600),
  );
  const { normalizedDefinitionBytes, compiled } = candidate as Extract<
    typeof candidate,
    { status: 'compiled' }
  >;
  const definition = parseNormalizedApplicationPackageJson(
    normalizedDefinitionBytes,
  );
  return {
    authored,
    definition,
    storage: storageElements(compiled),
    saved: JSON.parse(
      JSON.stringify(
        pinCompiledPostings(
          preparePatchForRecording(parsed(change)),
          definition,
        ),
      ),
    ) as { kind: string; patches: Row[] },
  };
}

const KINDS = (change: { patches: Row[] } | null) =>
  change?.patches.map((m) => m.kind);

test('only what the type does not have is offered; anything else says why', () => {
  const offers = recordAdditionOffers(existing, JOBS)!;
  assert.deepEqual(
    [offers.timeEntries.state, offers.recordCost, offers.invoice.state],
    ['offered', { state: 'offered' }, 'offered'],
  );
  assert.deepEqual(offers.invoice.choices, [
    {
      amount: INVOICE.amount,
      customer: INVOICE.customer,
      amountLabel: 'Charge',
      customerLabel: 'Customer',
      party: ns + 'entity.party',
    },
  ]);
  // A customer type the author cannot read is not offered to bill.
  const unread = readableAdditionOffers(offers, [])!;
  assert.deepEqual(
    [unread.invoice.state, unread.invoice.choices],
    ['unavailable', []],
  );
  // A built-in type, a line table, and the slips the take step makes are
  // not where an owner adds these.
  for (const id of [
    ns + 'entity.location',
    ns + 'entity.custom_jobs_lines',
    ns + 'entity.custom_jobs_lines_slip',
  ])
    assert.equal(recordAdditionOffers(existing, id), null, id);

  const bare = recordAdditionOffers(
    grown(
      plain('Notes', {
        stock: undefined,
        columns: [],
        headerReference: undefined,
      } as never),
    ),
    ns + 'entity.custom_notes',
  )!;
  assert.deepEqual(
    [bare.recordCost.state, bare.recordCost.why],
    [
      'unavailable',
      'Its lines do not take stock, so there is no cost to record.',
    ],
  );
  assert.match(bare.invoice.why ?? '', /no money field/u);
  // Clocked time stores nothing new, and nothing here could carry it.
  assert.equal(bare.timeEntries.state, 'unavailable');
  assert.match(bare.timeEntries.why ?? '', /changes no storage/u);

  const counted = recordAdditionOffers(
    grown(plain('Tallies', { stock: 'demandAndTake' })),
    ns + 'entity.custom_tallies',
  )!;
  assert.match(counted.recordCost.why ?? '', /by quantity only/u);
});

test('costs go to one record type, and the second is told which', () => {
  const two = grown(plain('Jobs'), plain('Visits'));
  const visits = ns + 'entity.custom_visits';
  assert.equal(recordAdditionOffers(two, visits)!.recordCost.state, 'offered');
  const taken = applyCustomizationPatches(
    two,
    [parsed(draft({ recordCost: true }, two))],
    undefined,
    true,
  );
  assert.equal(taken.status, 'applied');
  const { authored } = taken as unknown as { authored: Row };
  const offer = recordAdditionOffers(authored, visits)!;
  assert.deepEqual(offer.recordCost, {
    state: 'unavailable',
    why: 'Jobs already collects costs. Only one record type can.',
  });
  assert.equal(draft({ recordCost: true }, authored, visits), null);
});

test('a box that is already there cannot be added twice', () => {
  const once = applyCustomizationPatches(
    existing,
    [preparePatchForRecording(parsed(draft(ALL)))],
    undefined,
    true,
  );
  assert.equal(once.status, 'applied');
  const { authored } = once as unknown as { authored: Row };
  const other = {
    invoice: { ...INVOICE, label: 'Second bill', prefix: 'SB' },
  };
  for (const again of [
    { timeEntries: true, ...other },
    { recordCost: true },
    other,
    ALL,
  ])
    assert.equal(
      draft(again, authored),
      null,
      'added twice: ' + JSON.stringify(again),
    );
  // The invoice, the payment and its application are not offered either.
  for (const id of ['bill', 'receipt'])
    assert.equal(
      recordAdditionOffers(authored, ns + 'entity.custom_customer_' + id),
      null,
    );
  const offers = recordAdditionOffers(authored, JOBS)!;
  assert.deepEqual(
    [offers.timeEntries.state, offers.recordCost.state, offers.invoice.state],
    ['present', 'present', 'present'],
  );
});

test('a choice that does not fit is refused, never dropped', () => {
  for (const [what, choice] of Object.entries({
    'nothing ticked': {},
    'a box sent as false': { ...ALL, recordCost: false },
    'an unknown box': { ...ALL, openApproval: true },
    // A review without a storage change is admitted for a role only.
    'time alone': { timeEntries: true },
    'an amount of no line': {
      invoice: { ...INVOICE, amount: ns + 'field.custom_jobs_lines_quantity' },
    },
    'a link that is not a customer': {
      invoice: {
        ...INVOICE,
        customer: ns + 'relation.custom_jobs_location',
      },
    },
    'no prefix': { invoice: { ...INVOICE, prefix: 'cb' } },
    'one prefix twice': {
      invoice: { ...PAID, receipt: { ...PAID.receipt, prefix: 'CB' } },
    },
    'an extra word': { invoice: { ...INVOICE, account: '4000' } },
  }))
    assert.equal(draft(choice), null, what + ' was drafted');
});

test('the boxes add the very members a new record type gets', () => {
  const kinds = (boxes: Partial<LinkedDocumentChoice>) =>
    KINDS(plain('Jobs', boxes) as { patches: Row[] })!;
  const left = kinds({});
  const added = kinds({
    timeEntries: true,
    recordCost: true,
    invoice: {
      label: PAID.label,
      prefix: PAID.prefix,
      amountLabel: 'Charge',
      receipt: PAID.receipt,
    },
  }).filter((kind) => {
    const at = left.indexOf(kind);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
  // On an existing type the take is repeated once, with the cost link.
  assert.deepEqual(
    KINDS(draft(ALL))!.sort(),
    [...added, 'declareLineStock'].sort(),
  );
});

test('the replay rebuilds every choice, and a design of its boxes only', () => {
  const { authored } = live();
  for (const choice of [
    { recordCost: true },
    { invoice: INVOICE },
    ALL,
  ] as RecordAdditions[]) {
    const { saved, storage } = stored(choice);
    assert.ok(storage.length > 0, 'nothing for a review to prepare');
    assert.deepEqual(savedRecordAdditions(authored, saved), {
      target: JOBS,
      boxes: choice,
    });
    assert.equal(matchesLinkedDocument(authored, saved), false);
  }
  const { saved } = stored(ALL);
  const edit = (change: (patches: Row[]) => Row[]) =>
    savedRecordAdditions(authored, {
      ...saved,
      patches: change(structuredClone(saved.patches)),
    });
  const swap = (kind: string, over: Row) =>
    edit((all) => all.map((m) => (m.kind === kind ? { ...m, ...over } : m)));
  for (const [what, tampered] of Object.entries({
    'a member more': edit((all) => [
      ...all,
      {
        kind: 'addField',
        entity: JOBS,
        field: { type: 'text', label: 'Extra' },
        screens: 'record',
      },
    ]),
    'time rules left out': edit((all) =>
      all.filter((m) => m.kind !== 'setTimeClockRules'),
    ),
    'cost collected elsewhere': swap('declareJournalCostObject', {
      entityId: ns + 'entity.location',
    }),
    'no cost link': swap('declareLineStock', { costObjectLink: undefined }),
    'another revenue account': swap('declareOpenItemPosting', {
      defaultRoleId: 'northstar.ledger:role.cash',
    }),
    'time on another type': edit((all) =>
      all.map((m) =>
        m.kind === 'addTimeEntries'
          ? { ...m, entityId: ns + 'entity.custom_customer_bill' }
          : m,
      ),
    ),
  }))
    assert.equal(tampered, undefined, what + ' was rebuilt as reviewed');
});

test('what an existing record stores is left exactly as it was', () => {
  const { parent } = live();
  const before = parseNormalizedApplicationPackageJson(
    parent.normalizedDefinitionBytes,
  ) as unknown as Record<string, Row[]>;
  const { definition, storage } = stored(ALL);
  const after = definition as unknown as Record<string, Row[]>;
  const own = (source: Record<string, Row[]>, key: string) =>
    (source[key] ?? []).filter((row) => {
      const at = JSON.stringify([row.entity, row.sourceEntity, row.entityId]);
      return at.includes('custom_jobs');
    });
  for (const key of ['entities', 'fields', 'relations', 'stateMachines']) {
    assert.ok(own(before, key).length > 0, key);
    assert.deepEqual(
      own(after, key),
      own(before, key),
      'the additions changed the stored ' + key + ' of an existing type',
    );
  }
  // Only new tables, a new empty column, and their links and indexes.
  assert.deepEqual([...new Set(storage.map((e) => e.kind))].sort(), [
    'addColumn',
    'addForeignKey',
    'createIndex',
    'createTable',
  ]);
});

test('the drafter proposes the form’s own bytes, over readable types only', async () => {
  const definition = normalizeApplicationPackage(existing) as unknown as Row;
  const targets = customizationTargets(
    definition as unknown as Parameters<typeof customizationTargets>[0],
  );
  const readable = staffLineReferenceTargets(existing);
  const ask = async (extra: Row, list = readable) => {
    const systems: string[] = [];
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareJournalCostObject', 'declareOpenItem'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'changeSet',
          selection: { kind: 'recordAdditions', target: JOBS, ...extra },
        },
      },
    ];
    const result = await draftPatchFromRequest(
      {
        modelId: 'record-additions-scripted',
        next({ system }) {
          systems.push(system);
          const answer = answers[systems.length - 1];
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer
              ? [{ id: `a${String(systems.length)}`, ...answer }]
              : [],
          });
        },
      },
      'Let people clock in on jobs and bill them',
      targets,
      { definition, maximumRepairs: 0, receiptReadable: list },
    );
    return { result: result as { status: string; patch?: unknown }, systems };
  };
  const { result, systems } = await ask({ ...ALL });
  assert.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
  assert.equal(
    JSON.stringify(result.patch),
    JSON.stringify(parsed(draft(ALL))),
    'the drafter built another change than the form',
  );
  assert.match(
    systems[1]!,
    /Existing record types that can gain clocked time/u,
  );
  for (const [what, extra, list] of [
    ['time alone', { timeEntries: true }, readable],
    ['an unread type', { ...ALL }, readable.filter((r) => r.target !== JOBS)],
    [
      'an unread customer',
      { ...ALL },
      readable.filter((r) => r.target !== ns + 'entity.party'),
    ],
  ] as const)
    assert.equal(
      (await ask(extra, [...list])).result.status,
      'invalid',
      what + ' was drafted',
    );
});
