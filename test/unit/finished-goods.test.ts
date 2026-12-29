import assert from 'node:assert/strict';
import test from 'node:test';

import {
  finishSentence,
  finishStandingWords,
  finishUndoSentence,
  normalizeApplicationPackage,
  stockFinishSentence,
  type FinishPlan,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  DOCUMENT_POSTING_ENGINES,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/document-posting-engines.js';
import { documentPostingDeclarationProblem } from '../../packages/canonical-model/src/document-posting.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  draftLinkedStep,
  draftPatchFromRequest,
  draftRecordAdditions,
  preparePatchForRecording,
  recordAdditionOffers,
  renderReleaseDiff,
  savedRecordAdditions,
  staffLineReferenceTargets,
} from '../../packages/customization/src/index.js';
import { publishedPostingRoles } from '../../packages/customization/src/published-posting-requirements.js';
import { allMigrations } from '../helpers/last-function-text.js';
import { finishBase, finishDesign, IDS } from '../helpers/finish-designs.js';
import {
  entity,
  JOB,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';

const base = finishBase();
const made = finishDesign();
const names = { label: 'Finished goods', undoLabel: 'Finish undone' };
const boxes = {
  finishedGoods: {
    ...names,
    makes: {
      item: relation(`${JOB}_makes`),
      quantity: `${ns}field.${JOB}_how_many`,
    },
  },
};
const change = draftRecordAdditions(base, entity(JOB), boxes)!;
const operation = (of: Json, id: string) =>
  (of.operations as Json[]).find((o) => o.operationId === id)!;

test('MAKE-STOCK-1: the box adds two documents and nothing the record type had changes', () => {
  assert.ok(change);
  for (const key of ['entities', 'operations', 'fields', 'relations'] as const)
    for (const row of base[key] as Json[])
      assert.ok(
        (made[key] as Json[]).some(
          (r) => JSON.stringify(r) === JSON.stringify(row),
        ),
        `${key} of the design changed: ${JSON.stringify(row).slice(0, 200)}`,
      );
  assert.equal(
    (made.entities as Json[]).length,
    // Two documents, each with its lines.
    (base.entities as Json[]).length + 4,
  );
  assert.deepEqual(
    savedRecordAdditions(
      base,
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    ),
    { target: entity(JOB), boxes },
    'a saved draft does not open with the same choice',
  );
  assert.equal(
    recordAdditionOffers(made, entity(JOB))?.finishedGoods?.state,
    'present',
  );
  // It is never drafted together with another box, or for a wrong choice.
  for (const wrong of [
    { ...boxes, recordCost: true },
    { finishedGoods: { ...names, undoLabel: names.label } },
    { finishedGoods: { ...names, label: ' ' } },
    { finishedGoods: { ...names, addCost: IDS.finish } },
    {
      finishedGoods: {
        ...names,
        makes: { ...boxes.finishedGoods.makes, quantity: IDS.finish },
      },
    },
  ])
    assert.equal(
      draftRecordAdditions(base, entity(JOB), wrong as never),
      null,
      JSON.stringify(wrong),
    );
});

test('MAKE-STOCK-1: a design without it needs no newer server, one with it does', () => {
  const floor = (a: Json) =>
    Math.max(...postingOperationReaderFloors(a as never));
  assert.ok(floor(base) < 201);
  assert.equal(floor(made), 201);
});

test('MAKE-STOCK-1: enabling a finish asks for no cost of sales account', () => {
  // The setup refuses that account for an action that does not issue stock, so
  // naming it here would leave the owner with an action nobody can enable.
  const { operations } = normalizeApplicationPackage(made);
  for (const id of [IDS.finish, IDS.undoFinish]) {
    const needed = JSON.stringify(
      publishedPostingRoles({ operations } as never, id),
    );
    assert.match(needed, /inventoryAsset/u);
    assert.ok(!needed.includes('costOfSales'), needed);
  }
});

test('MAKE-STOCK-1: a forged binding is refused', () => {
  const forged = (edit?: (gathers: Json, block: Json) => void) => {
    const copy = structuredClone(
      normalizeApplicationPackage(made),
    ) as unknown as Json;
    const finish = operation(copy, IDS.finish);
    const block = finish.documentPosting as Json;
    edit?.(block.gathers as Json, block);
    // Only this declaration is under test.
    copy.operations = (copy.operations as Json[]).filter(
      (o) => o === finish || !o.documentPosting,
    );
    return documentPostingDeclarationProblem(
      copy as unknown as VersionedNormalizedApplicationPackage,
      {
        engines: DOCUMENT_POSTING_ENGINES,
        targetFamily: (id) => id.split(':entity.')[1] ?? null,
        storedLink: () => true,
        companyOwnedEntity: () => true,
        companyScopedRelation: () => true,
      },
    )?.reason;
  };
  assert.equal(forged(), undefined);
  for (const [what, edit] of [
    ['another item link', (g: Json) => (g.item = relation(`${JOB}_customer`))],
    ['a number of another record', (g: Json) => (g.quantity = g.usedFor)],
    ['for how many, elsewhere', (g: Json) => (g.usedFor = g.quantity)],
    ['no right to add cost', (g: Json) => (g.addCost = IDS.finish)],
  ] as const)
    assert.equal(forged(edit as never), 'gathers', what);
});

test('MAKE-STOCK-1: no step list finishes goods beside another posting', () => {
  // One finish is one entry, confirmed by itself. A move that takes the parts
  // and finishes in one press would post two: it is not offered as a step, and
  // the compiler refuses it by rule M8 (linked-step-move.test.ts).
  const targets =
    customizationTargets(normalizeApplicationPackage(made) as never)
      .linkedSteps ?? [];
  const jobs = targets.find((t) => t.entityId === entity(JOB));
  assert.ok(jobs, 'jobs list no step at all');
  for (const id of [IDS.finish, IDS.undoFinish]) {
    assert.ok(!JSON.stringify(targets).includes(id), `${id} is a step`);
    assert.throws(
      () =>
        draftLinkedStep(targets, {
          kind: 'addLinkedStep',
          entity: entity(JOB),
          action: jobs.moves[0]!.action,
          operation: id,
        }),
      /Choose one of the listed steps of Jobs/u,
    );
  }
});

test('MAKE-STOCK-1: the approver reads whose cost it is and which rights it asks', () => {
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: base as never,
    to: made as never,
    storage: [],
  }).lines.join('\n');
  assert.match(
    said,
    /Nothing else counts, and hours of own staff are not in it/u,
  );
  assert.match(said, /It asks for two rights: this one, and "Add /u);
  assert.match(said, /the exact mirror of its entry/u);
});

test('MAKE-STOCK-1: the drafter proposes the form’s own change', async () => {
  const definition = normalizeApplicationPackage(base) as unknown as Json;
  let turn = 0;
  let listed = '';
  const ask = async (choice: unknown) => {
    turn = 0;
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
            ...(choice as object),
          },
        },
      },
    ];
    return (await draftPatchFromRequest(
      {
        modelId: 'finished-goods-scripted',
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
      'What a job makes goes into stock at what it cost',
      customizationTargets(definition as never),
      {
        definition,
        maximumRepairs: 0,
        receiptReadable: staffLineReferenceTargets(base),
      },
    )) as { status: string; patch?: unknown };
  };
  const result = await ask(boxes);
  assert.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
  assert.deepEqual(result.patch, CustomizationPatchSchema.parse(change));
  assert.ok(listed.includes('"finishedGoods":'));
  const other = await ask({
    finishedGoods: {
      ...names,
      makes: {
        ...boxes.finishedGoods.makes,
        item: relation(`${JOB}_customer`),
      },
    },
  });
  assert.equal(other.status, 'invalid');
});

const plan = (over: Partial<FinishPlan> = {}): FinishPlan => ({
  act: 'finish',
  digest: 'd',
  quantity: '1',
  planned: '1',
  finished: '0',
  remaining: '1',
  currency: 'CAD',
  scale: 2,
  held: '12500',
  amount: '12500',
  left: '0',
  usedFor: '1',
  short: 0,
  other: [],
  date: '2026-01-02',
  accounts: [
    { code: '5000', label: 'Cost of sales', held: '8000', share: '8000' },
    { code: '6000', label: 'Expense', held: '4500', share: '4500' },
  ],
  parts: [{ id: 'one', amount: '12500' }],
  ...over,
});
const words = { item: 'frame', place: 'Main store', record: 'Job 1' };

test('MAKE-STOCK-1: a person reads the amount, where it comes from and what is not in it', () => {
  assert.equal(
    finishSentence(plan(), words),
    '1 frame into Main store at CAD 125.00. Job 1 holds CAD 125.00 of cost. Debit inventory CAD 125.00; credit Cost of sales (5000) CAD 80.00, Expense (6000) CAD 45.00, on Job 1. Hours of your own staff are not in this cost: they are not in the books.',
  );
  const two = finishSentence(
    plan({
      quantity: '2',
      planned: '5',
      remaining: '5',
      usedFor: '5',
      amount: '5000',
      left: '7500',
      short: 1,
      other: [{ entry: 12, currency: 'CAD', scale: 2, amount: '6000' }],
    }),
    words,
  );
  assert.match(
    two,
    /counts for 5 of the 5 still to finish, and these are 2 of them; CAD 75\.00 stays on Job 1/u,
  );
  assert.match(two, /1 item of its list was taken less than the list needs/u);
  assert.match(two, /Not counted: CAD 60\.00 \(entry 12\)\./u);
  // Without the right to read journals: that there is one, and no more.
  const without = finishSentence(plan({ other: 'withheld' }), words);
  assert.match(without, /Something else is booked on this record/u);
  assert.ok(!/entry \d|60\.00/u.test(without), without);
  assert.match(
    finishUndoSentence(
      {
        ...plan(),
        act: 'undo',
        additions: [{ addition: 'a', movement: 'm', amount: '12500' }],
        whole: 'e',
      } as never,
      'Job 1',
    ),
    /^1 taken out of stock again, with the CAD 125\.00 they went in at\./u,
  );
});

test('NUMBERS-MANY-1: what each of several takes stands in the sentence', () => {
  const said = (amounts: readonly string[], lots = false) =>
    finishSentence(
      plan({
        quantity: String(amounts.length),
        planned: String(amounts.length),
        remaining: String(amounts.length),
        usedFor: String(amounts.length),
        parts: amounts.map((amount, n) => ({ id: String(n), amount })),
      }),
      { ...words, lots },
    );
  assert.match(said(['2500', '2500']), /That is CAD 25\.00 each\. Job 1/u);
  assert.match(
    said(['3334', '3333', '3333']),
    /That is 1 at CAD 33\.34 and 2 at CAD 33\.33\./u,
  );
  assert.match(said(['4000', '6000'], true), /what each lot takes of it/u);
  assert.match(
    finishUndoSentence(
      {
        ...plan(),
        act: 'undo',
        additions: [{ addition: 'a', movement: 'm', amount: '12500' }],
        whole: null,
      } as never,
      'Job 1',
    ),
    /they took of it\..* The other goods of that finish stay in stock with their own cost\.$/u,
  );
});

test('MAKE-STOCK-1: a cost after the last finish is named on the record', () => {
  const standing = (finished: string, amount?: string) =>
    finishStandingWords({
      status: 'available',
      planned: '5',
      finished,
      held: amount ? [{ currency: 'CAD', scale: 2, amount }] : [],
      other: [],
    }).join(' ');
  assert.match(
    standing('2', '7500'),
    /CAD 75\.00 of cost stands on this record/u,
  );
  assert.match(
    standing('5', '1000'),
    /CAD 10\.00 did not go into the finished goods/u,
  );
  const back = standing('5', '-1400');
  assert.match(
    back,
    /^5 of 5 finished and in stock\. CAD 14\.00 of parts came back into stock after goods they were counted in were finished\./u,
  );
  assert.ok(!/-14|No cost stands|did not go into/u.test(back), back);
  assert.match(standing('5'), /No cost stands on this record/u);
  assert.deepEqual(finishStandingWords({ status: 'withheld' }), [
    'What its finished goods cost is not shown to you.',
  ]);
});

test('MAKE-STOCK-1: every refusal of the ledger has its words', () => {
  const sql = allMigrations();
  const codes = new Set(
    [...sql.matchAll(/stockFinish\.([A-Za-z]+)/gu)].map((m) => m[1]!),
  );
  // TAX-IN-COST-1 took this refusal out: no live function raises it.
  assert.ok(codes.delete('taxed'));
  assert.equal(stockFinishSentence('stockFinish.taxed'), null);
  assert.ok(codes.size > 15, String(codes.size));
  for (const code of codes)
    assert.ok(
      stockFinishSentence(`x stockFinish.${code}: 1 2`),
      `${code} has no words`,
    );
  assert.equal(stockFinishSentence('something else'), null);
});
