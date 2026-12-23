import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decimalUnits,
  lineStockArrivals,
  lineStockDeclarationProblem,
  unitsDecimal,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  heldOnArrival,
  orderedBeyond,
  stillToOrder,
  type OrderedForLine,
} from '../../packages/canonical-model/src/ordered-for.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftRecordAdditions,
  preparePatchForRecording,
  recordAdditionOffers,
  renderReleaseDiff,
  savedRecordAdditions,
  staffLineReferenceTargets,
} from '../../packages/customization/src/index.js';
import {
  plainRefusalSentence,
  STOCK_HELD,
} from '../../apps/web/src/plain-refusals.js';
import {
  ExtraAsked,
  extraKey,
  ORDERED_FOR_EXTRA,
  ORDERED_FOR_EXTRA_SENTENCE,
} from '../../packages/postgres-provider/src/ordered-for-asked.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import {
  offerNotice,
  purposeWords,
  readOrderFor,
  supplyWords,
} from '../../apps/web/src/ordered-for.js';
import {
  changed,
  entity,
  JOB,
  ns,
  ORDER,
  relation,
  withoutOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';

const base = withoutOrderingFor();
const boxes = {
  orderedOn: { recordType: entity(ORDER), expected: true },
} as const;
const change = draftRecordAdditions(base, entity(JOB), boxes)!;
const ordering = changed(base, change);
const hostOf = (authored: Json) =>
  (
    (authored.operations as Json[]).find(
      (o) => ((o.lineStock as Json)?.host as Json)?.entity === entity(JOB),
    )!.lineStock as Json
  ).host as Json;
const rows = (authored: Json, key: string) => authored[key] as Json[];
const refused = (authored: Json, patch: unknown) => {
  const result = applyCustomizationPatches(
    authored,
    [preparePatchForRecording(CustomizationPatchSchema.parse(patch))],
    undefined,
    true,
  );
  return result.status === 'applied' ? 'applied' : JSON.stringify(result);
};

test('PART-FOR-JOB-1: the box adds one optional link and one date, and nothing else changes', () => {
  assert.ok(!('orderedOn' in hostOf(base)), 'a design got it by itself');
  const state = (name: string) => `${ns}state.${JOB}_${name}`;
  const move = (name: string) => `${ns}operation.${JOB}_action_${name}`;
  assert.deepEqual(hostOf(ordering).orderedOn, {
    relation: relation(`${ORDER}_lines_for_jobs`),
    expected: `${ns}field.${ORDER}_expected_on`,
    arrivalStates: [state('draft'), state('open')],
    releaseMoves: [move('cancel'), move('close')],
  });
  const added = (key: string, id: string) =>
    rows(ordering, key)
      .map((r) => r[id])
      .filter((r) => !rows(base, key).some((b) => b[id] === r));
  assert.deepEqual(
    {
      relations: added('relations', 'relationId'),
      fields: added('fields', 'fieldId'),
      operations: added('operations', 'operationId'),
      permissions: added('permissions', 'permissionId'),
      entities: added('entities', 'entityId'),
    },
    {
      relations: [relation(`${ORDER}_lines_for_jobs`)],
      fields: [`${ns}field.${ORDER}_expected_on`],
      operations: [],
      permissions: [],
      entities: [],
    },
    'the box gives more than a link and a date',
  );
  const link = rows(ordering, 'relations').find(
    (r) => r.relationId === relation(`${ORDER}_lines_for_jobs`),
  )!;
  assert.equal(link.required, false);
  // A saved draft opens with the same choice; the offer is then "present".
  assert.deepEqual(
    savedRecordAdditions(
      base,
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    ),
    { target: entity(JOB), boxes },
  );
  assert.equal(
    recordAdditionOffers(ordering, entity(JOB))?.orderedOn?.state,
    'present',
  );
});

test('PART-FOR-JOB-1: only a listed order type is accepted, once', () => {
  const offers = recordAdditionOffers(base, entity(JOB))!;
  assert.deepEqual(
    offers.orderedOn?.choices.map((c) => c.recordType),
    [entity(ORDER)],
  );
  for (const recordType of [entity(JOB), entity('item'), entity('custom_no')])
    assert.equal(
      draftRecordAdditions(base, entity(JOB), { orderedOn: { recordType } }),
      null,
    );
  assert.match(refused(ordering, change), /can already be ordered for it/u);
  // Orders take no stock from their lines, so nothing is offered there.
  assert.equal(recordAdditionOffers(base, entity(ORDER))?.orderedOn, undefined);
});

test('PART-FOR-JOB-1: a later change of the lifecycle derives the holding steps again', () => {
  const later = changed(ordering, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Waiting for parts' }, { label: 'Lost' }],
    transitions: [
      { label: 'Wait', from: 'Open', to: 'Waiting for parts' },
      { label: 'Resume', from: 'Waiting for parts', to: 'Open' },
      { label: 'Write off', from: 'Waiting for parts', to: 'Lost' },
    ],
  });
  const on = hostOf(later).orderedOn as Json;
  assert.deepEqual(
    (on.arrivalStates as string[]).map((s) => s.split(`${JOB}_`)[1]),
    ['draft', 'open', 'waiting_for_parts'],
  );
  assert.deepEqual(
    (on.releaseMoves as string[]).map((s) => s.split('_action_')[1]),
    ['cancel', 'close', 'write_off'],
    'a move that ends the record keeps what arrived for it',
  );
  // Told that Wait cancels, it lets go, and nothing is held at its step.
  const said = changed(later, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [],
    transitions: [],
    meanings: [{ action: 'Wait', cancels: true }],
  });
  const after = hostOf(said).orderedOn as Json;
  assert.ok(
    (after.releaseMoves as string[]).some((m) => m.endsWith('_action_wait')),
  );
  assert.ok(
    !(after.arrivalStates as string[]).some((s) => s.endsWith('for_parts')),
  );
});

test('PART-FOR-JOB-1: a way back does not stop the move that ended the record from letting go', () => {
  const short = (ids: unknown) =>
    ((ids ?? []) as string[]).map((id) =>
      id.replace(/^.*(?:_action_|_jobs_)/u, ''),
    );
  const back = changed(ordering, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [],
    transitions: [{ label: 'Bring back', from: 'Cancelled', to: 'Open' }],
  });
  const on = hostOf(back).orderedOn as Json;
  assert.deepEqual(
    [short(on.releaseMoves), short(on.keptReleases), short(on.arrivalStates)],
    [['cancel', 'close'], ['cancel'], ['draft', 'open']],
    'Cancel keeps what arrived once a way back was added',
  );
  // The approver reads it, and an unrelated change later keeps it.
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: ordering as never,
    to: back as never,
    storage: [],
  }).lines.join('\n');
  assert.match(
    said,
    /A record can come back after Cancel; Cancel still lets it go, and nothing is held again until more arrives\./u,
  );
  const later = changed(back, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Checked' }],
    transitions: [
      { label: 'Check', from: 'Open', to: 'Checked' },
      { label: 'Finish', from: 'Checked', to: 'Closed' },
    ],
  });
  assert.deepEqual(short((hostOf(later).orderedOn as Json).keptReleases), [
    'cancel',
  ]);
  const machines = new Set(
    rows(back, 'stateMachines').map((m) => String(m.machineId)),
  );
  for (const forged of [
    [],
    [`${ns}operation.${JOB}_action_close`],
    undefined,
  ]) {
    const copy = structuredClone(back);
    (hostOf(copy).orderedOn as Json).keptReleases = forged;
    if (forged === undefined)
      delete (hostOf(copy).orderedOn as Json).keptReleases;
    assert.ok(
      lineStockDeclarationProblem(copy, machines),
      `a forged list is admitted: ${String(forged)}`,
    );
  }
});

test('PART-FOR-JOB-1: the derivation holds nowhere a record has ended or was let go', () => {
  const ref = (targetId: string) => ({ targetId });
  const machine = {
    initialState: ref('new'),
    transitions: [
      ['go', 'new', 'open'],
      ['ship', 'open', 'shipped'],
      ['settle', 'shipped', 'done'],
      ['undo', 'done2', 'new'],
      ['drop', 'open', 'done2'],
    ].map(([id, from, to]) => ({
      transitionId: id,
      fromState: ref(from!),
      toState: ref(to!),
    })),
  };
  const operations = machine.transitions.map((t) => ({
    operationId: 'op.' + t.transitionId!,
    effect: {
      kind: 'transitionStateEffect',
      transition: ref(t.transitionId!),
    },
  }));
  assert.deepEqual(lineStockArrivals(machine, operations), {
    arrivalStates: ['done2', 'new', 'open', 'shipped'],
    releaseMoves: ['op.settle'],
  });
  // The owner said Ship and Drop release: neither step holds any more.
  assert.deepEqual(
    lineStockArrivals(machine, operations, ['op.ship', 'op.drop']),
    {
      arrivalStates: ['new', 'open'],
      releaseMoves: ['op.drop', 'op.settle', 'op.ship'],
    },
  );
});

test('PART-FOR-JOB-1: a forged binding is refused, and older servers refuse the release', () => {
  const machines = new Set(
    rows(ordering, 'stateMachines').map((m) => String(m.machineId)),
  );
  const forged = (edit: (on: Json) => void) => {
    const copy = structuredClone(ordering);
    edit(hostOf(copy).orderedOn as Json);
    return lineStockDeclarationProblem(copy, machines)?.reason ?? null;
  };
  assert.equal(
    forged(() => undefined),
    null,
  );
  for (const [what, edit] of [
    ['a kept release', (on: Json) => (on.releaseMoves = [])],
    [
      'an ended step',
      (on: Json) =>
        (on.arrivalStates as string[]).push(`${ns}state.${JOB}_cancelled`),
    ],
    [
      'another link',
      (on: Json) => (on.relation = relation(`${ORDER}_lines_product`)),
    ],
    [
      'a date of another record',
      (on: Json) => (on.expected = `${ns}field.${JOB}_name`),
    ],
  ] as const)
    assert.equal(forged(edit as never), 'lineStock.orderedOn', what);
  const floor = (a: Json) =>
    Math.max(...postingOperationReaderFloors(a as never));
  assert.ok(floor(base) < 164, 'a design without it needs a newer server');
  assert.equal(floor(ordering), 164);
});

test('PART-FOR-JOB-1: the approver reads what the author read, once', () => {
  const offers = recordAdditionOffers(base, entity(JOB))!;
  const { sentence } = offers.orderedOn!.choices[0]!;
  assert.match(sentence, /While the Jobs record is Draft or Open/u);
  assert.match(sentence, /nobody gets a new right/u);
  const said = (from: Json, to: Json) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: from as never,
      to: to as never,
      storage: [],
    }).lines.join('\n');
  assert.ok(said(base, ordering).includes(sentence));
  const renamed = changed(ordering, {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Remark', type: 'text' },
  });
  assert.ok(!said(ordering, renamed).includes(sentence));
});

test('PART-FOR-JOB-1: the drafter proposes the form’s own change, over types its author can read', async () => {
  const definition = normalizeApplicationPackage(base) as unknown as Json;
  const targets = customizationTargets(definition as never);
  const readable = staffLineReferenceTargets(base);
  const ask = async (list = readable) => {
    let turn = 0;
    let listed = '';
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareJournalCostObject'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'changeSet',
          selection: {
            kind: 'recordAdditions',
            target: entity(JOB),
            ...boxes,
          },
        },
      },
    ];
    const result = (await draftPatchFromRequest(
      {
        modelId: 'part-for-record-scripted',
        next({ system }) {
          listed = system;
          const answer = answers[turn];
          turn += 1;
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer ? [{ id: `a${String(turn)}`, ...answer }] : [],
          });
        },
      },
      'Let us order parts for a job',
      targets,
      { definition, maximumRepairs: 0, receiptReadable: list },
    )) as { status: string; patch?: unknown };
    return { result, listed };
  };
  const { result, listed } = await ask();
  assert.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
  assert.deepEqual(result.patch, CustomizationPatchSchema.parse(change));
  assert.ok(listed.includes(`"orderedOn":[{"recordType":"${entity(ORDER)}"`));
  const unread = await ask(readable.filter((r) => r.target !== entity(ORDER)));
  assert.equal(unread.result.status, 'invalid');
  assert.ok(!unread.listed.includes('"orderedOn":['));
});

const order = (over: Partial<OrderedForLine> = {}): OrderedForLine => ({
  orderId: 'o',
  order: 'Order 1',
  status: 'open',
  ordered: '4',
  received: '1',
  misfit: null,
  expected: null,
  ...over,
});

test('PART-FOR-JOB-1: still to order never counts one thing twice', () => {
  const line = (over: object) => ({
    owed: '10',
    held: '0',
    orders: [],
    shelf: 'A',
    ...over,
  });
  const free = (quantity: string) => new Map([['A', quantity]]);
  const cases = [
    [line({}), '0', '10'],
    [line({ held: '4' }), '0', '6'],
    [line({ orders: [order()] }), '0', '7'],
    [line({ orders: [order({ status: 'draft' })] }), '0', '7'],
    [line({ orders: [order({ status: 'closed' })] }), '0', '10'],
    [line({ orders: [order({ received: '6' })] }), '0', '10'],
    [line({ held: '1', orders: [order()] }), '2.5', '3.5'],
    [line({ held: '20' }), '0', '0'],
    [line({ owed: '-3' }), '0', '0'],
    // More is held than there is: nothing is free, and never less than that.
    [line({}), '-5', '10'],
  ] as const;
  for (const [given, shelf, expected] of cases)
    assert.deepEqual(
      stillToOrder([given], free(shelf)),
      [expected],
      JSON.stringify([given, shelf]),
    );
  assert.deepEqual(
    stillToOrder([line({ owed: '3' }), line({ owed: '3' })], free('4')),
    ['0', '2'],
    'the same free stock covers two lines',
  );
});

test('PART-FOR-JOB-1: what of an order is held never depends on who comes first by more than is said', () => {
  // Every way three orders of 0 to 4 can come for a line that needs 0 to 5.
  for (let needs = 0; needs <= 5; needs += 1)
    for (let code = 0; code < 125; code += 1) {
      const orders = [
        code % 5,
        Math.floor(code / 5) % 5,
        Math.floor(code / 25),
      ];
      const [mine] = orders as [number, number, number];
      const { least, most } = heldOnArrival(
        BigInt(needs),
        BigInt(mine),
        BigInt(orders[1]! + orders[2]!),
      );
      const seen = new Set<number>();
      for (const way of [
        [0, 1, 2],
        [1, 0, 2],
        [1, 2, 0],
        [2, 1, 0],
        [2, 0, 1],
        [0, 2, 1],
      ]) {
        let left = needs;
        for (const k of way) {
          const held = Math.min(left, orders[k]!);
          if (k === 0) seen.add(held);
          left -= held;
        }
      }
      assert.deepEqual(
        [Number(least), Number(most)],
        [Math.min(...seen), Math.max(...seen)],
        JSON.stringify({ needs, orders }),
      );
    }
});

test('PART-FOR-JOB-1: a person is asked only when something covers the line, and once', () => {
  const line = (needed: string, owed: string, held: string) => ({
    needed,
    owed,
    held,
  });
  const extra = (
    given: ReturnType<typeof line>,
    quantity: string,
    others: string,
  ) => {
    const found = orderedBeyond(given, quantity, decimalUnits(others));
    return found && [unitsDecimal(found.needs), unitsDecimal(found.extra)];
  };
  assert.equal(extra(line('3', '3', '0'), '3', '0'), null);
  // Nothing covers it: ordering more is the person's own choice.
  assert.equal(extra(line('3', '3', '0'), '5', '0'), null);
  assert.deepEqual(extra(line('3', '3', '0'), '3', '3'), ['3', '3']);
  assert.deepEqual(extra(line('3', '3', '0'), '2.5', '1'), ['3', '0.5']);
  assert.deepEqual(extra(line('3', '3', '3'), '3', '0'), ['0', '3']);
  // Taken from the shelf meanwhile.
  assert.deepEqual(extra(line('3', '0', '0'), '3', '0'), ['0', '3']);
  assert.equal(extra(line('3', '1', '0'), '1', '0'), null);

  let now = 0;
  const asked = new ExtraAsked(() => now);
  const key = (quantity: string, who = 'ann') =>
    extraKey(who, 'c', 'l', decimalUnits('3'), decimalUnits('3'), quantity);
  assert.equal(asked.was(key('3')), false);
  asked.remember(key('3'));
  assert.equal(asked.was(key('3')), true);
  assert.equal(asked.was(key('2')), false, 'a yes to 3 is a yes to 2');
  assert.equal(asked.was(key('3', 'bob')), false, 'Ann said yes for Bob');
  now = 15 * 60 * 1000 + 1;
  assert.equal(asked.was(key('3')), false, 'a yes stands for ever');
});

test('PART-FOR-JOB-1: the words say what is hidden, late, free or gone', () => {
  const words = supplyWords({
    status: 'ready',
    orderEntityId: 'e',
    offered: true,
    shelfRead: false,
    drafts: [],
    lines: [
      {
        lineId: 'l',
        lineNumber: 1,
        item: 'Pump',
        unit: 'EA',
        owed: '5',
        held: null,
        toOrder: '2',
        followed: false,
        letGo: [],
        orders: [order({ status: 'draft', expected: '2031-05-06' })],
      },
    ],
  })!;
  assert.deepEqual(words.rows[0]!.cells, [
    '4 EA (draft, not sent yet)',
    '2031-05-06',
    '1 EA',
  ]);
  assert.deepEqual(words.notes, [
    'Line 1 · Pump: 2 EA still to order at most; what is free in stock is not shown to you.',
  ]);
  assert.deepEqual(
    supplyWords({ status: 'withheld', orderEntityId: 'e', offered: false }),
    { rows: [], notes: ['Not shown to you.'] },
  );
  const says = (kind: object) =>
    purposeWords({ says: kind, lineNumber: 1, item: null } as never);
  assert.match(
    says({ kind: 'over', state: 'Cancelled' }),
    /is Cancelled\. What arrives is free stock\./u,
  );
  assert.match(says({ kind: 'less', needs: '2' }), /needs 2 now/u);
  assert.match(says({ kind: 'less', needs: '0' }), /^It needs no more\./u);
  assert.equal(
    says({ kind: 'shared', needs: '3', coming: '6', least: '0', most: '3' }),
    'It still needs 3, and 6 are coming for it, on other orders too. What comes first is held: at most 3 of this line; the rest is free stock.',
  );
  assert.match(
    says({ kind: 'shared', needs: '3', coming: '4', least: '1', most: '2' }),
    /between 1 and 2 of this line/u,
  );
  assert.match(says({ kind: 'followed' }), /nothing is held by itself/u);
  assert.match(says({ kind: 'hidden' }), /cannot open/u);
  // The refusal of the write names no record and no figure.
  assert.equal(
    plainRefusalSentence(
      Object.assign(new Error(ORDERED_FOR_EXTRA_SENTENCE), {
        name: 'ModuleRuntimeInterpreterError',
        code: ORDERED_FOR_EXTRA,
      }),
    ),
    ORDERED_FOR_EXTRA_SENTENCE,
  );
  assert.match(
    offerNotice({ record: 'Job 1', lines: [], header: {} }),
    /^Nothing of Job 1 is short now/u,
  );
  assert.equal(readOrderFor('x~not-a-record'), null);
  assert.equal(readOrderFor(null), null);
  // Taking what is held is refused in words, a full shelf otherwise is not.
  const held = (message: string) =>
    plainRefusalSentence(
      new InventoryPostingError('FULFILLMENT_RESERVATION_SHORTAGE', message),
    );
  assert.equal(
    held(
      'Stock-reducing posting would consume inventory held by live reservations',
    ),
    STOCK_HELD,
  );
  assert.equal(held('Number 7 is held by a live reservation'), null);
});
