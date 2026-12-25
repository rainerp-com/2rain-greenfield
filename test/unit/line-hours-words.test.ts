/**
 * LINE-HOST-1, review round 1: what an owner and an approver read about the
 * hours of lines is true, and what it promises works when it is done. Asked of
 * every type of lines of the configured company that sells, repairs and rents.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindProgress,
  progressTypes,
  countingTypes,
  PROGRESS_HOST_SENTENCES,
} from '../../packages/canonical-model/src/progress.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftingSystemPrompt,
  draftLineHours,
  draftTimeEntries,
  draftWorkLog,
  LINE_HOURS_SENTENCES,
  lineHours,
  lineHoursOffered,
  recordAdditionOffers,
  renderReleaseDiff,
  SHOW_TOTAL_FORM,
  timeClockChangeSentences,
  timeEntriesTargets,
  workLogTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  applied,
  JOB_ID,
  JOB_LINES,
  lineTotals,
  lineTypes,
  patch,
  TASK_ID,
  TASK_PARENT,
  total,
  withClocks,
} from '../helpers/line-host-fixture.js';
import { composeThreeInOne } from '../helpers/three-in-one-setup.js';
import { readApp } from '../helpers/time-totals-fixture.js';

type Row = Record<string, unknown>;
const normalized = (definition: Row) =>
  normalizeApplicationPackage(structuredClone(definition) as never);
const bound = (definition: Row) => bindLineTotals(normalized(definition));
/** A definition with these changes, without replaying what it already holds. */
const after = (definition: Row, ...changes: unknown[]) => {
  const result = applyCustomizationPatches(
    definition,
    changes as CustomizationPatch[],
  );
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
};
const refusedBy = (definition: Row, change: unknown) => {
  const result = applyCustomizationPatches(definition, [
    change as CustomizationPatch,
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result));
  return (result as { message: string }).message;
};
const approverReads = (from: Row, to: Row) =>
  JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: from as never,
      storage: [],
      to: to as never,
    }),
  );
const quoted = (sentence: string) => JSON.stringify(sentence).slice(1, -1);

/** Customize over one definition; what it drafts is kept, never recorded. */
function customize(definition: Row) {
  const drafted: unknown[] = [];
  const service = {
    targets: () => Promise.resolve(customizationTargets(definition as never)),
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        status: 'refused',
        code: 'STOPPED',
        message: 'stopped here',
      });
    },
    status: () =>
      Promise.resolve({
        activeChain: [],
        patches: [],
        upgrades: [],
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        activeFence: 1,
        rollbackAvailable: false,
        upgradeRefusal: null,
      }),
  } as unknown as CustomizeScreenService;
  const press = async (form: Record<string, string> | null) =>
    (await renderCustomizeScreen(service, '/?customize', form)).html;
  return { drafted, press };
}

const base = readApp();
const company = composeThreeInOne().authored;
const lineOffers = timeEntriesTargets(company as never).filter(
  (offer) => offer.lineOf !== undefined,
);

test('for every type of lines, the sentence about their hours is true and what it promises works', async () => {
  const said = { added: 0, never: 0 };
  for (const { entityId, label, lineOf, counted } of lineOffers) {
    if (counted) continue;
    const on = `${label} of ${lineOf!}`;
    const clocked = after(
      company,
      ...draftTimeEntries(company as never, { entityId }),
    );
    const lines = lineHours(clocked as never, entityId)!;
    const sentences = timeClockChangeSentences(
      company as never,
      clocked as never,
    );
    const notShown = LINE_HOURS_SENTENCES.notShown(label, lineOf!);
    const never = LINE_HOURS_SENTENCES.notAddable(lineOf!);
    // The two totals an owner would add by hand, whatever was offered.
    const byHand = draftLineHours({ ...lines, addable: true }, 'Hours zz', {
      showOn: ['page', 'list'],
    });
    const result = bound(after(clocked, byHand));
    if (sentences.includes(notShown)) {
      said.added += 1;
      assert.equal(result.status, 'bound', `${on}: a promise not kept`);
      assert.deepEqual(
        draftLineHours(lines, 'Hours zz', { showOn: ['page', 'list'] }),
        byHand,
      );
      const now = after(clocked, byHand);
      assert.ok(
        timeClockChangeSentences(company as never, now as never).includes(
          LINE_HOURS_SENTENCES.shown(lineOf!),
        ),
      );
    } else {
      said.never += 1;
      assert.ok(sentences.includes(never), `${on}: ${sentences.join(' ')}`);
      assert.equal(
        result.status === 'refused' && result.message.split(':')[0],
        'A total cannot count records the server writes itself (postings, receipts, settlements, open items)',
        `${on}: a total that works was called impossible`,
      );
      assert.equal(lineHoursOffered(lines), false);
      assert.equal(draftLineHours(lines, 'Hours zz'), null);
    }
  }
  assert.ok(said.added >= 2, 'no lines whose hours can be added up');
  assert.ok(said.never >= 5, 'no lines the server writes');
});

test('hours that can never be added up are not promised to the owner, the approver or the assistant', async () => {
  const { entityId, label, lineOf } = lineOffers.find(
    (offer) => offer.lineOf === 'Customer invoices',
  )!;
  const never = LINE_HOURS_SENTENCES.notAddable(lineOf!);
  // Before the clock: the preview beside the draft.
  const before = customize(company);
  const page = await before.press(null);
  // Several types are called "Lines": each names the record it belongs to.
  for (const form of ['addTimeEntries', 'addWorkLog'])
    assert.match(
      page.slice(page.indexOf(`value="${form}"`)),
      new RegExp(
        `^[^]*?<option value="${entityId.replaceAll('.', '\\.')}">Lines \\(lines of Customer invoices\\)</option>`,
        'u',
      ),
    );
  // After it: no offer of a total, by the form or by a request.
  const clocked = after(
    company,
    ...draftTimeEntries(company as never, { entityId }),
  );
  const live = customize(clocked);
  const html = await live.press(null);
  assert.doesNotMatch(
    html,
    /Hours of its lines, Customer invoices/u,
    'a total that is always refused was offered',
  );
  assert.match(
    html,
    /Time clocked on this Lines \(lines of Customer invoices\)</u,
  );
  assert.ok(
    (
      await live.press({
        action: 'draft',
        kind: 'addLineHours',
        entityId,
        label: 'Hours',
      })
    ).includes(never),
  );
  assert.deepEqual(live.drafted, []);
  const reads = approverReads(company, clocked);
  assert.ok(
    reads.includes(quoted(never)),
    'the approver was promised a total that is always refused',
  );
  assert.ok(
    !reads.includes(quoted(LINE_HOURS_SENTENCES.notShown(label, lineOf!))),
  );
  assert.match(
    draftingSystemPrompt(customizationTargets(clocked as never)),
    new RegExp(`"lines":"${entityId}"[^\\n]*"canAdd":false`, 'u'),
  );
});

test('lines and records that count others’ quantities are not offered a clock or a log, and refuse both in plain words', () => {
  // PAIRS-FIX-1: the delivery side only; the counted order takes both.
  const counts = countingTypes(company as never);
  assert.ok(counts.size >= 2);
  const ordered = [...progressTypes(company as never)].filter(
    (entityId) => !counts.has(entityId),
  );
  assert.ok(ordered.length >= 2);
  const labels = new Map(
    (company.entities as Row[]).map((e) => [e.entityId, String(e.label)]),
  );
  for (const [targets, form] of [
    [timeEntriesTargets(company as never), 'clock'],
    [workLogTargets(company as never), 'log'],
  ] as const)
    assert.deepEqual(
      targets
        .filter((one) => one.counted)
        .map((one) => one.entityId)
        .sort(),
      [...counts].sort(),
      form,
    );
  // The same types without the quantities, to make the block's own patch.
  const uncounted = structuredClone(company);
  delete uncounted.progressMeasures;
  delete uncounted.progressLinks;
  for (const entityId of counts) {
    const name = labels.get(entityId)!;
    const clock = draftTimeEntries(uncounted as never, { entityId });
    const log = draftWorkLog(uncounted as never, {
      entityId,
      categories: null,
      writers: 'permitted',
    });
    for (const [change, words] of [
      [clock[0], PROGRESS_HOST_SENTENCES.clock(name)],
      [log, PROGRESS_HOST_SENTENCES.log(name)],
    ] as const) {
      assert.equal(refusedBy(company, change), words);
      // The compiler refuses it too, now as before, whichever came first: so
      // no recorded change can be one this refuses.
      const reversed = {
        ...after(uncounted, change),
        progressMeasures: company.progressMeasures,
        progressLinks: company.progressLinks,
      };
      const compiled = bindProgress(normalized(reversed) as never);
      assert.equal(compiled.status === 'refused' && compiled.message, words);
    }
    // "Add to this record type" goes on with its other boxes and says why.
    if (!lineOffers.some((offer) => offer.entityId === entityId))
      assert.deepEqual(
        recordAdditionOffers(company as never, entityId)?.timeEntries,
        { state: 'unavailable', why: PROGRESS_HOST_SENTENCES.clock(name) },
      );
  }
  for (const entityId of ordered)
    for (const change of [
      draftTimeEntries(company as never, { entityId })[0],
      draftWorkLog(company as never, {
        entityId,
        categories: null,
        writers: 'permitted',
      }),
    ])
      assert.equal(
        bindProgress(normalized(after(company, change)) as never).status,
        'bound',
        labels.get(entityId),
      );
});

const clocks = applied(base, withClocks(base, lineTypes, [TASK_ID]));

test('a total that stands nowhere is not said to show the hours, and the form that places it does', async () => {
  // Drafted with no place ticked, live together with the clock.
  const change = draftLineHours(
    lineHours(clocks as never, TASK_ID)!,
    'Hours on tasks',
    { showOn: [] },
  );
  const both = after(clocks, change);
  const plain = applied(base, lineTypes);
  const reads = approverReads(plain, both);
  assert.ok(
    !reads.includes(quoted(LINE_HOURS_SENTENCES.shown('Job'))),
    'hours that stand on no page were said to be shown',
  );
  const nowhere = LINE_HOURS_SENTENCES.unplaced('Job', 'Hours on tasks');
  assert.ok(reads.includes(quoted(nowhere)));
  assert.ok(nowhere.includes(`“${SHOW_TOTAL_FORM}”, Job: Hours on tasks`));
  // No second total: the offer is gone, a request for it reads why.
  const live = customize(both);
  const html = await live.press(null);
  assert.doesNotMatch(html, /Hours of its lines, Job: Tasks/u);
  const refused = await live.press({
    action: 'draft',
    kind: 'addLineHours',
    entityId: TASK_ID,
    label: 'Again',
  });
  assert.ok(refused.includes('no page and no list shows it yet'));
  assert.deepEqual(live.drafted, []);
  assert.match(
    draftingSystemPrompt(customizationTargets(both as never)),
    /"shownOnRecord":false,"madeNotPlaced":"Hours on tasks"/u,
  );
  // Followed to its end: the form it names lists it, and places it.
  assert.match(
    html,
    new RegExp(
      `<legend>${SHOW_TOTAL_FORM}</legend>[^]*?<option value="${JOB_LINES}">Job: Hours on tasks `,
      'u',
    ),
  );
  await live.press({
    action: 'draft',
    kind: 'showTotal',
    total: JOB_LINES,
    showAsked: '1',
    'show:page': 'on',
  });
  const placed = after(both, live.drafted[0]);
  assert.equal(lineHours(placed as never, TASK_ID)!.shown, true);
  assert.ok(
    approverReads(plain, placed).includes(
      quoted(LINE_HOURS_SENTENCES.shown('Job')),
    ),
  );
  // In the list alone it is shown as well.
  const listed = after(clocks, lineTotals[0], {
    ...lineTotals[2]!,
    value: {
      ...(lineTotals[2] as Row & { value: Row }).value,
      showOn: ['list'],
    },
  });
  assert.equal(lineHours(listed as never, TASK_ID)!.shown, true);
});

test('the offer works beside a typed field and beside another total of the same lines', () => {
  const place = { showOn: ['page'] };
  const offered = (definition: Row) => {
    const change = draftLineHours(
      lineHours(definition as never, TASK_ID)!,
      'Hours on tasks',
      place,
    );
    const made = after(definition, change);
    const result = bound(made);
    assert.equal(result.status, 'bound', JSON.stringify(result));
    assert.equal(lineHours(made as never, TASK_ID)!.shown, true);
    return change as { patches: Row[] };
  };
  const typed = (label: string) =>
    patch({
      kind: 'addField',
      entity: TASK_ID,
      field: { label, type: 'text' },
    });
  // The words a crew would type first, and then every other name too.
  const one = after(clocks, typed('Actual hours'));
  assert.equal(
    (offered(one).patches[0]!.value as Row).label,
    'Clocked hours',
    'a stored field already has that name',
  );
  const all = after(one, typed('Clocked hours'), typed('Hours clocked'));
  assert.equal((offered(all).patches[0]!.value as Row).label, 'Actual hours 2');
  // "How many tasks", over at most 200 of them.
  const counted = after(
    clocks,
    total(JOB_ID, {
      label: 'How many tasks',
      operator: 'count',
      relationId: TASK_PARENT,
      maximumLines: 200,
    }),
  );
  assert.equal(
    (offered(counted).patches[1]!.value as Row).maximumLines,
    200,
    'the totals over one relation state two maximums',
  );
});

test('a change that takes one bill of the time off and adds another says that the time of lines is not in it', () => {
  const bill = (operationId: string) => ({
    ...clocks,
    documentGenerations: [
      {
        operationId,
        sourceEntityId: JOB_ID,
        target: { kind: 'bill', lines: { kind: 'time' } },
      },
    ],
  });
  const words = LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job');
  const says = (from: string, to: string) =>
    timeClockChangeSentences(bill(from) as never, bill(to) as never).includes(
      words,
    );
  assert.equal(
    says('a:operation.one', 'a:operation.two'),
    true,
    'the time of lines was left out of a new bill without a word',
  );
  assert.equal(says('a:operation.one', 'a:operation.one'), false);
});
