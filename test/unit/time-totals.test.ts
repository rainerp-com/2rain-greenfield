/**
 * TIME-TOTALS-1 (docs/design-notes/TIME-TOTALS-1-DESIGN.md; FAB-GAPS-3 §5 F4
 * with the design read's amendments): a total over the time clocked on a
 * record, and a total that adds those totals. The binder admits the shape and
 * refuses the rest by name; the compiled shape is pinned and raises the query
 * floor to its rung; the screen, the approval text and the drafter offer it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindLineTotals,
  lineTotalsReaderFloors,
  parseCompiledRollups,
  type CompiledRollup,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  normalizeApplicationPackage,
  runningBeside,
  TIME_TOTAL_OPEN_NOTE,
  withRunningClocks,
  TIME_TOTAL_QUERY_READER,
} from '../../packages/canonical-model/src/index.js';
import { QUERY_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { bindValidationAggregate } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  DERIVED_VALUE_DRAFTER_GUIDANCE,
  draftingSystemPrompt,
  renderReleaseDiff,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  renderCustomizeScreen,
  timeTotalSentence,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { clockedTotalCells } from '../../apps/web/src/surface-composition.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  SUPPORTED_RUNTIME_CAPABILITIES,
  unsupportedRuntimeCapability,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  repairOrderId,
  timeClockRelease,
} from '../helpers/time-clock-fixture.js';
import {
  JOB_HOURS,
  JOB_LINK,
  jobId,
  ORDER_ENTRIES,
  ORDER_HOURS,
  readApp,
  timeTotalsAuthored,
  timeTotalsChain,
  timeTotalsRelease,
} from '../helpers/time-totals-fixture.js';

type Authored = Record<string, unknown>;
const base = readApp();
const authored = timeTotalsAuthored(base);
const bound = (definition: Authored) =>
  bindLineTotals(normalizeApplicationPackage(definition as never));
const refusal = (definition: Authored) => {
  const result = bound(definition);
  assert.equal(result.status, 'refused', 'the binder admitted it');
  return (result as { message: string }).message;
};
const apply = (definition: Authored, patches: readonly unknown[]) =>
  applyCustomizationPatches(
    definition,
    patches.map((patch) =>
      CustomizationPatchSchema.parse(patch),
    ) as CustomizationPatch[],
  );
const applied = (definition: Authored, patches: readonly unknown[]) => {
  const result = apply(definition, patches);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
};
const total = (entity: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value: { kind: 'total', ...value },
});
const rollups = (definition: Authored) =>
  definition.rollups as Record<string, unknown>[];
/** The definition with one declared total replaced (a hand-typed shape). */
const withTotal = (fieldId: string, change: Record<string, unknown>) => {
  const copy = structuredClone(authored);
  copy.rollups = rollups(copy).map((entry) =>
    entry.fieldId === fieldId ? { ...entry, ...change } : entry,
  );
  return copy;
};

test('TIME-TOTALS-1: hours and entries over a record’s clocked time compile to the pinned time source and raise the query floor to its rung', () => {
  const result = bound(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const order = result.binding.rollups.get(repairOrderId)!;
  const hours = order.find((entry) => entry.fieldId === ORDER_HOURS)!;
  assert.deepEqual(hours, {
    fieldId: ORDER_HOURS,
    lineEntityId: repairOrderId,
    relationId: 'northstar.app:time.custom_repair_order',
    precision: 11,
    scale: 1,
    lineQueryId: 'northstar.app:query.custom_repair_order_time_entries',
    source: 'timeEntries',
    // The Time list's own permission, from the release; never a request's.
    timePermissionId:
      'northstar.app:permission.custom_repair_order_time_entries',
  });
  const entries = order.find((entry) => entry.fieldId === ORDER_ENTRIES)!;
  assert.equal(entries.operator, 'count');
  assert.equal(entries.scale, 0);
  const job = result.binding.rollups
    .get(jobId)!
    .find((entry) => entry.fieldId === JOB_HOURS)!;
  assert.equal(job.source, 'link');
  assert.equal(job.aggregandTotal?.fieldId, ORDER_HOURS);
  assert.equal(job.maximumLines, 100);
  assert.equal(job.scale, 1);
  assert.equal(result.binding.timeAggregates, true);
  const floors = lineTotalsReaderFloors(
    normalizeApplicationPackage(authored as never),
  )!;
  assert.equal(floors.timeAggregates, true);
  assert.equal(TIME_TOTAL_QUERY_READER, 21);
  assert.ok(QUERY_READER_MAXIMUM >= TIME_TOTAL_QUERY_READER);
  // The pinned shapes round-trip exactly.
  const pinned = JSON.parse(JSON.stringify([hours, entries, job])) as unknown;
  assert.deepEqual(parseCompiledRollups(pinned), [hours, entries, job]);
});

test('TIME-TOTALS-1: a pinned time total that reads a field, a condition or a scale on a count, or a roll-up that compares, is refused', () => {
  const result = bound(authored);
  assert.ok(result.status === 'bound');
  const order = result.binding.rollups.get(repairOrderId)!;
  const hours = order.find((entry) => entry.fieldId === ORDER_HOURS)!;
  const entries = order.find((entry) => entry.fieldId === ORDER_ENTRIES)!;
  const job = result.binding.rollups.get(jobId)![0]!;
  const malformed: unknown[] = [
    { ...hours, aggregandFieldId: ORDER_HOURS },
    { ...hours, timePermissionId: undefined },
    { ...hours, operator: 'max' },
    { ...entries, scale: 1 },
    { ...hours, scale: 5, precision: 15 },
    { ...hours, source: 'link' },
    { ...job, operator: 'max' },
    { ...job, maximumLines: undefined },
    { ...hours, maximumLines: 5 },
  ];
  for (const entry of malformed)
    assert.equal(
      parseCompiledRollups([
        JSON.parse(JSON.stringify(entry)) as CompiledRollup,
      ]),
      null,
      JSON.stringify(entry),
    );
});

test('TIME-TOTALS-1 compiler refusal: a type with no clock-in has no time to total', () => {
  const definition = applied(authored, [
    total(jobId, { label: 'Job clocked', source: { kind: 'timeEntries' } }),
  ]);
  assert.equal(refusal(definition), 'Job has no clock-in to total.');
});

test('TIME-TOTALS-1 compiler refusal: a rule cannot read a total of clocked time (a clock-out does not lock the record)', () => {
  const normalized = normalizeApplicationPackage(authored as never);
  assert.equal(
    bindValidationAggregate(normalized as never, repairOrderId, ORDER_HOURS),
    'A rule cannot read “Actual hours”: a clock-out does not lock the record. Show it on the page instead.',
  );
});

test('TIME-TOTALS-1: hand-typed shapes are refused by name', () => {
  assert.equal(
    refusal(withTotal(ORDER_HOURS, { relationId: JOB_LINK })),
    'A total reads either a relation or the time clocked on its record.',
  );
  assert.equal(
    refusal(
      withTotal(ORDER_HOURS, {
        aggregandFieldId: 'northstar.app:field.custom_repair_order_name',
      }),
    ),
    'A total of clocked time names no relation, field, condition or window: it reads the time clocked on its own record.',
  );
  assert.equal(
    refusal(withTotal(ORDER_HOURS, { operator: 'max' })),
    'A total of clocked time adds hours (sum) or counts entries (count).',
  );
  assert.equal(
    refusal(withTotal(JOB_HOURS, { operator: 'max' })),
    'A total of clocked-time totals adds them up: it cannot take the smallest or largest.',
  );
  assert.equal(
    refusal(withTotal(ORDER_ENTRIES, { scale: 2 })),
    'A total of clocked time names no relation, field, condition or window: it reads the time clocked on its own record.',
  );
});

test('TIME-TOTALS-1 Customize member: a time total names no records; a relation total names no places; neither is refused', () => {
  const before = applyCustomizationPatches(
    base,
    timeTotalsChain(base).slice(0, -6),
  );
  assert.ok(before.status === 'applied');
  const start = before.authored as Authored;
  const refused = (value: Record<string, unknown>) => {
    const result = apply(start, [total(repairOrderId, value)]);
    assert.equal(result.status, 'refused', JSON.stringify(result));
    return (result as { message: string }).message;
  };
  assert.match(
    refused({
      label: 'X',
      source: { kind: 'timeEntries' },
      relationId: JOB_LINK,
    }),
    /it names no records, field, condition, stage or window/u,
  );
  assert.match(
    refused({ label: 'X', source: { kind: 'timeEntries' }, stages: ['A'] }),
    /it names no records, field, condition, stage or window/u,
  );
  assert.equal(
    refused({ label: 'X' }),
    'Choose the records to total, or the time clocked on this record.',
  );
  assert.equal(
    refused({ label: 'X', relationId: JOB_LINK, scale: 2 }),
    'Only a total of clocked time names its decimal places.',
  );
  // Placed as the canonical declaration, default places 2.
  const placed = applied(start, [
    total(repairOrderId, { label: 'Hours', source: { kind: 'timeEntries' } }),
  ]);
  assert.deepEqual(
    rollups(placed).find((entry) => entry.label === 'Hours'),
    {
      schemaVersion: 'v6',
      fieldId: 'northstar.app:field.custom_repair_order_hours',
      entityId: repairOrderId,
      label: 'Hours',
      source: { kind: 'timeEntries' },
      operator: 'sum',
      scale: 2,
      maximumLines: 1000,
      materialize: 'onRead',
    },
  );
});

test('TIME-TOTALS-1: the approval text says what is counted, that open clocks are not, and Hidden', () => {
  const before = applyCustomizationPatches(
    base,
    timeTotalsChain(base).slice(0, -6),
  );
  assert.ok(before.status === 'applied');
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: before.authored as never,
    storage: [],
    to: authored as never,
  });
  const text = JSON.stringify(diff);
  assert.match(
    text,
    /Shows “Actual hours” on Repair order as the hours clocked on it, their seconds added and rounded once, half away from zero, to 1 decimal places; a clock that still runs counts up to now, and what is billed, paid or booked counts it once it has stopped; “Hidden” to anyone who cannot see its time/u,
  );
  assert.match(
    text,
    /Shows “Actual hours” on Job as the sum of “Actual hours” over the live Repair order records that link to it, adding their clocked seconds and rounding once/u,
  );
  assert.match(
    text,
    /computed when it is read\. It adds the time of up to 100,000 records; past that it says “Too large to show here”, and saving a record is never refused for it\./u,
  );
});

test('TIME-TOTALS-1 drafter (A9): the existing time-entries catalog offers the clocked types; the member guidance names the source', () => {
  const prompt = draftingSystemPrompt(customizationTargets(authored as never));
  assert.match(
    prompt,
    /Record types with clock-in time a total may add up \(addDerivedValue total source \{ kind: "timeEntries" \}[^\n]*\n- northstar\.app:entity\.custom_repair_order — Repair order/u,
  );
  assert.match(
    DERIVED_VALUE_DRAFTER_GUIDANCE,
    /source \{ kind: "timeEntries" \} in place of relationId/u,
  );
});

test('TIME-TOTALS-1 form: "Add a total" offers "Time clocked on this {Type}" for a type with Time entries and drafts the member', async () => {
  const targets = customizationTargets(authored as never);
  const drafts: unknown[] = [];
  const service = {
    targets: () => Promise.resolve(targets),
    draft: (input: unknown) => {
      drafts.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: 'p',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'Shows “Actual hours”',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
  } as unknown as CustomizeScreenService;
  const screen = await renderCustomizeScreen(service, '/?customize', null);
  const form = screen.html.match(
    /<form method="post" data-customize-form="addTimeTotal">.*?<\/form>/su,
  )?.[0];
  assert.ok(form, 'no Add a total form');
  assert.match(
    form,
    /<option value="northstar\.app:entity\.custom_repair_order">Time clocked on this Repair order<\/option>/u,
  );
  assert.match(form, new RegExp(TIME_TOTAL_OPEN_NOTE, 'u'));
  // Job has no clock-in: it is not offered.
  assert.doesNotMatch(form, /Time clocked on this Job/u);
  const response = await renderCustomizeScreen(service, '/?customize', {
    action: 'draft',
    kind: 'addTimeTotal',
    entityId: repairOrderId,
    label: 'Actual hours',
    measure: 'hours',
    scale: '2',
  });
  assert.deepEqual(drafts, [
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: repairOrderId,
      value: {
        kind: 'total',
        label: 'Actual hours',
        source: { kind: 'timeEntries' },
        scale: 2,
      },
    },
  ]);
  assert.match(
    response.html,
    /“Actual hours” on Repair order adds the hours clocked on it, rounded once to 2 decimal places\. A clock that is still running counts up to now, and the page says so\./u,
  );
  assert.equal(
    timeTotalSentence('Phase', 'Entries', true, 0),
    '“Entries” on Phase counts the time entries clocked on it that have ended.',
  );
  const unknownType = await renderCustomizeScreen(service, '/?customize', {
    action: 'draft',
    kind: 'addTimeTotal',
    entityId: jobId,
    label: 'Actual hours',
    measure: 'hours',
    scale: '2',
  });
  assert.match(
    unknownType.html,
    /A total of clocked time needs a record type with Time entries\./u,
  );
  assert.equal(drafts.length, 1);
});

test('TIME-TOTALS-1: a compiled release with a clocked total takes query reader 21, an older reader refuses it, and the same release without one stays below it', () => {
  const floor = (release: unknown) =>
    parseCompiledApplication(
      release,
    ).application.compiled.bundle.releaseManifest.projections.find(
      (entry) => entry.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(
    floor(timeTotalsRelease()),
    TIME_TOTAL_QUERY_READER,
    'a clocked total did not raise the query floor',
  );
  assert.ok(floor(timeClockRelease()) < TIME_TOTAL_QUERY_READER);
  // An older reader refuses the release by name; the current one serves it.
  const family = PROJECTION_FAMILY_IDS.queryCatalog;
  const requirement = parseCompiledApplication(
    timeTotalsRelease(),
  ).application.compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === family,
  )!.requiredRuntimeCapability;
  assert.equal(unsupportedRuntimeCapability(family, requirement), null);
  assert.match(
    unsupportedRuntimeCapability(family, requirement, {
      [family]: {
        capabilityId: requirement.capabilityId,
        maximumSupportedVersion: TIME_TOTAL_QUERY_READER - 1,
      },
    }) ?? '',
    new RegExp(`requires version ${String(TIME_TOTAL_QUERY_READER)}`, 'u'),
    'a reader below the time-total rung served the release',
  );
  assert.ok(
    SUPPORTED_RUNTIME_CAPABILITIES[family]!.maximumSupportedVersion >=
      TIME_TOTAL_QUERY_READER,
  );
});

test('TIME-TOTALS-1 record page: a clocked total reads its value, says when a clock still runs, or reads Hidden when withheld; other totals are untouched', () => {
  const rollups = [
    { fieldId: 'own', source: 'timeEntries' },
    {
      fieldId: 'rolled',
      source: 'link',
      aggregandTotal: { source: 'timeEntries' },
    },
    { fieldId: 'plain', source: 'link' },
  ];
  const columns = [
    { columnId: 'c1', field: 'own' },
    { columnId: 'c2', field: 'rolled' },
    { columnId: 'c3', field: 'plain' },
  ];
  const cells = { c1: '1.0', c2: '2.5', c3: '7' };
  assert.deepEqual(clockedTotalCells(rollups, columns, cells, []), {
    c1: '1.0',
    c2: '2.5',
    c3: '7',
  });
  assert.deepEqual(
    clockedTotalCells(
      rollups,
      columns,
      { c1: 'Unavailable', c2: 'Unavailable', c3: 'Unavailable' },
      ['own', 'rolled', 'plain'],
    ),
    { c1: 'Hidden', c2: 'Hidden', c3: 'Unavailable' },
  );
  // CLOCKS-1: while clocks run the figure counts them and says what is billed,
  // paid or booked, also what is worked out from it; what is hidden says
  // nothing of a clock.
  const running = {
    own: { clocks: 1, hours: '0.5', with: '1.0' },
    rolled: { clocks: 2, hours: '1.3', with: '2.5' },
    plain: { clocks: 1, hours: null, with: '7' },
  };
  const ended = { own: '0.5', rolled: '1.2', plain: '9' };
  assert.deepEqual(
    clockedTotalCells(rollups, columns, cells, [], running, ended),
    {
      c1: '1.0 · With a clock still running (0.5 so far). What is billed, paid or booked counts 0.5.',
      c2: '2.5 · With 2 clocks still running (1.3 so far). What is billed, paid or booked counts 1.2.',
      c3: '7 · With a clock still running. What is billed, paid or booked does not count it yet.',
    },
  );
  const left = { clocks: 0, hours: '0.0', with: '1.0', forgotten: 1 };
  assert.deepEqual(
    clockedTotalCells(rollups, columns, cells, [], {
      own: { ...left, afterHours: 12 },
      plain: { clocks: 1, hours: null, with: null },
    }),
    {
      c1: '1.0 · A clock has run for more than 12 hours and is not counted. Forgotten? Its person stops it, and somebody who may correct time puts it right.',
      c2: '2.5',
      c3: '7 · A clock is still running; its time is not in this yet.',
    },
  );
  assert.deepEqual(
    [
      runningBeside(undefined),
      runningBeside(running.own),
      runningBeside(running.rolled),
      runningBeside(left),
    ],
    [
      '',
      ' (a clock is running)',
      ' (2 clocks are running)',
      ' (a clock was left running?)',
    ],
  );
  // A number of entries is no number of hours: it says that one still runs.
  assert.equal(
    clockedTotalCells(
      [{ fieldId: 'own', source: 'timeEntries', operator: 'count' }],
      columns,
      { c1: '3' },
      [],
      { own: { clocks: 1, hours: '0.50', with: '3' } },
      { own: '3' },
    ).c1,
    '3 · A clock is still running; its time is not in this yet.',
  );
  // The record itself keeps what has ended: only a page asks for the other.
  const record = { values: ended, runningTime: running };
  assert.deepEqual(withRunningClocks(record).values, {
    own: '1.0',
    rolled: '2.5',
    plain: '7',
  });
  assert.equal(record.values.own, '0.5');
  assert.equal(
    clockedTotalCells(rollups, columns, cells, ['own'], running).c1,
    'Hidden',
  );
});
