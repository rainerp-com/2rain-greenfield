/**
 * STEPS-2, review round 1: what the owner, the approver and the person read of
 * a list that issues: for whom and dated when, which date is missing, what the
 * books cannot do in one confirmation, which fields no step may set, and what
 * each refusal asks them to do.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  compiledLinkedSteps,
  settableFields,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  linkedStepTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftIssueDate,
  draftLinkedStep,
  isChoice,
  linkedStepRemovals,
  linkedStepRemovalSentence,
  linkedStepSentence,
  listedSteps,
} from '../../packages/customization/src/linked-step.js';
import { stepListSentences } from '../../packages/customization/src/step-list-words.js';
import { approvalStepSentence } from '../../packages/runtime/src/approval-linked-step.js';
import {
  figuresDigest,
  issuedParts,
  issuedPartsMoved,
  issuedWords,
  StepOutcomeChanged,
  type StepFigures,
} from '../../packages/runtime/src/step-actions.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { stepActionRefusal } from '../../apps/web/src/step-actions.js';
import { undoAnswer } from '../../apps/web/src/engine-answers/presses.js';
import { drawnByDefault } from '../helpers/record-part-pages.js';
import { docgenBillPosting } from '../helpers/docgen-fixture.js';
import {
  billOp,
  dateInvoice,
  DOCUMENT_DATE,
  EDIT_INVOICE,
  EDIT_ORDER,
  ISSUE,
  MAKE_SLIP,
  ORDER,
  orderStep,
  postingBefore,
  postingSteps,
} from '../helpers/step-posting-fixture.js';

type Row = Record<string, unknown>;
const [posting, tax] = docgenBillPosting();
const before = postingBefore([tax!, posting!], { due: true });
const BILL = billOp(before);
const field = (local: string) => `northstar.app:field.custom_${local}`;
const design = (steps: readonly CustomizationPatch[], from = before): Row => {
  const result = applyCustomizationPatches(from, steps);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as { authored: Row }).authored;
};
const targetOf = (authored: Row) =>
  linkedStepTargets(authored).find(({ entityId }) => entityId === ORDER)!;
const UNDATED =
  /No step of “Finish” dates the Invoice it issues, and the books need its Document date/u;
const TWO =
  /The books take such a document only by itself, so in a company that books both, “Finish” is refused each time/u;

test('a list that issues without a date step: the owner reads which step is missing, is offered it, and the approver reads the same', () => {
  const made = design([orderStep('Finish', { operation: BILL })]);
  const target = targetOf(made);
  const move = target.moves.find(({ action }) => action === 'Finish')!;
  const step = draftLinkedStep([target], {
    kind: 'addLinkedStep',
    entity: ORDER,
    action: 'Finish',
    operation: ISSUE,
    madeBy: BILL,
  });
  const choice = listedSteps(target).find((one) => isChoice(one, step))!;
  const said = linkedStepSentence(target, move, choice);
  assert.match(said, UNDATED, 'nobody told the owner that no step dates it');
  assert.match(
    said,
    /Also add the step “Set Document date to the day the person confirms” on the Invoice that “Bill work order” makes/u,
  );
  assert.match(said, /a due date nobody gave stays blank/u);
  // The step that is offered, drafted with it: applied, dated, no warning.
  const date = draftIssueDate([target], step)!;
  assert.deepEqual(date, {
    kind: 'addLinkedStep',
    entity: ORDER,
    action: 'Finish',
    operation: EDIT_INVOICE,
    madeBy: BILL,
    setField: { fieldId: DOCUMENT_DATE, value: { kind: 'today' } },
  });
  assert.doesNotMatch(
    linkedStepSentence(target, move, choice, false, undefined, undefined, true),
    UNDATED,
  );
  const both = design(
    [step, date] as unknown as readonly CustomizationPatch[],
    made,
  );
  assert.equal(compiledLinkedSteps(both as never).problem, null);
  assert.doesNotMatch(
    stepListSentences(made as never, both as never).join(' '),
    UNDATED,
  );
  // A warning, no refusal: an owner who dates drafts by hand may save it.
  const alone = design([step as unknown as CustomizationPatch], made);
  assert.match(
    stepListSentences(made as never, alone as never).join(' '),
    UNDATED,
    'the approver of the change is not told',
  );
  assert.equal(draftIssueDate([targetOf(both)], step), null);
  const off = linkedStepRemovals(both).find(
    ({ fieldId }) => fieldId === DOCUMENT_DATE,
  )!;
  assert.match(
    linkedStepRemovalSentence(off),
    /Finish still issues the Invoice, and the books need its date/u,
  );
  // An invoice type that does not post needs no date.
  const plain = postingBefore();
  assert.doesNotMatch(
    stepListSentences(
      plain as never,
      design(postingSteps(plain), plain) as never,
    ).join(' '),
    UNDATED,
  );
});

test('parts at their cost and a customer’s invoice go into the books in one list, and nobody is warned; with a credit or a supplier’s bill the owner and the approver read that it cannot be done', () => {
  const costed = postingBefore([tax!, posting!], { costed: true });
  const steps = [...postingSteps(costed), dateInvoice(costed)];
  const all = design(steps, costed);
  const without = design(
    steps.filter((one) => (one as unknown as Row).operation !== ISSUE),
    costed,
  );
  /** What both of them read when Issue is of an open item that is `other`. */
  const said = (other: Row) => {
    const as = (authored: Row): Row => ({
      ...authored,
      openItems: (authored.openItems as Row[]).map((item) => ({
        ...item,
        ...other,
      })),
    });
    const target = targetOf(as(without));
    return [
      stepListSentences(costed as never, as(all) as never).join(' '),
      linkedStepSentence(
        target,
        target.moves.find(({ action }) => action === 'Finish')!,
        target.posts!.find(({ operation }) => operation === ISSUE)!,
      ),
    ];
  };
  for (const words of said({})) assert.doesNotMatch(words, TWO);
  for (const other of [
    { direction: 'payable', side: 'credit' },
    { side: 'credit' },
    { credits: {} },
  ])
    for (const words of said(other))
      assert.match(words, TWO, JSON.stringify(other));
  // The action's own posting rule posts the record too: one more entry.
  const finish = (all.stateMachines as Row[])
    .flatMap(({ transitions }) => transitions as Row[])
    .find(({ label }) => label === 'Finish')!;
  const ruled = (authored: Row): Row => ({
    ...authored,
    postingRules: [{ postStepId: finish.transitionId }],
  });
  const target = targetOf(ruled(without));
  for (const words of [
    stepListSentences(costed as never, ruled(all) as never).join(' '),
    linkedStepSentence(
      target,
      target.moves.find(({ action }) => action === 'Finish')!,
      target.posts!.find(({ operation }) => operation === ISSUE)!,
    ),
  ])
    assert.match(
      words,
      /“Finish” also posts the record itself into the books, by its posting rule\..*“Finish” is refused each time/u,
    );
  // Quantities only: one entry, nothing to warn of.
  assert.doesNotMatch(
    stepListSentences(
      before as never,
      design([...postingSteps(before), dateInvoice(before)]) as never,
    ).join(' '),
    TWO,
  );
});

test('no step sets a currency, a tax code or another field that says what a figure means, not even in a design that did not come from the form', () => {
  const offered = settableFields(
    design(postingSteps(before)),
    'northstar.app:entity.custom_invoice',
  ).map(({ fieldId }) => fieldId);
  assert.ok(offered.includes(DOCUMENT_DATE));
  for (const local of ['invoice_currency', 'invoice_number'])
    assert.ok(
      !offered.includes(field(local)),
      `a step may set ${local}: the same digits become other money`,
    );
  assert.deepEqual(
    settableFields(before, 'northstar.app:entity.custom_invoice_lines')
      .map(({ fieldId }) => fieldId)
      .filter((id) => /tax_code|posting_role/u.test(id)),
    [],
  );
  const wrong = applyCustomizationPatches(before, [
    orderStep('Finish', {
      operation: EDIT_ORDER,
      setField: {
        fieldId: field('work_order_currency'),
        value: { kind: 'fixed', value: 'USD' },
      },
    }),
  ]);
  const said =
    wrong.status === 'applied'
      ? compiledLinkedSteps((wrong as { authored: Row }).authored as never)
          .problem?.rule
      : JSON.stringify(wrong);
  assert.match(said ?? 'saved', /never .* a currency, a tax code/u);
});

test('the Customize form offers the date with the step that issues, ticked, and drafts both in one change', async () => {
  const made = design([orderStep('Finish', { operation: BILL })]);
  let drafted: Row = {};
  const service = {
    draft: (member: Row) => {
      drafted = member;
      return Promise.resolve({
        patchId: '11111111-1111-4111-8111-111111111111',
        renderedDiff: 'drafted',
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(customizationTargets(made as never)),
  } as unknown as CustomizeScreenService;
  const url = 'http://local/?customize';
  const { html } = await renderCustomizeScreen(service, url, null);
  assert.match(html, /name="dateIt" value="yes" checked/u);
  const submit = async (more: Record<string, string>) =>
    (
      await renderCustomizeScreen(service, url, {
        action: 'draft',
        kind: 'addLinkedStep',
        entity: ORDER,
        move: 'Finish',
        step: ` ${ISSUE} ${BILL}`,
        ...more,
      })
    ).html;
  assert.match(
    await submit({ dateIt: 'yes' }),
    /This change also sets Document date of the Invoice/u,
  );
  assert.deepEqual(
    (drafted.patches as Row[]).map(({ operation }) => operation),
    [ISSUE, EDIT_INVOICE],
  );
  assert.match(await submit({}), UNDATED);
  assert.equal(drafted.kind, 'addLinkedStep');
});

const figures: StepFigures = {
  summary: 'Total CAD 150.00.',
  columns: ['Account'],
  rows: [['1100']],
  day: '2026-12-23',
  issued: {
    customer: 'Acme',
    customerRecord: { entityId: 'c', recordId: 'r' },
    documentDate: '2026-11-28',
    dueDate: '2026-12-12',
  },
};

test('the customer and both dates are told, an earlier month and a passed due date in words, and what moved is named', () => {
  assert.equal(
    issuedWords(figures),
    'Customer: Acme. Document date: 2026-11-28. Due date: 2026-12-12. Its document date is before 2026-12-23, the day this was worked out, and in another month: it counts in 2026-11, not in 2026-12. It is already overdue: that due date has passed.',
  );
  const now = {
    ...figures,
    issued: { ...figures.issued!, documentDate: '2026-12-23', dueDate: null },
  };
  assert.equal(
    issuedWords(now),
    'Customer: Acme. Document date: 2026-12-23. No due date.',
  );
  const read = issuedParts(figures);
  assert.deepEqual(issuedPartsMoved(read, figures), []);
  assert.deepEqual(issuedPartsMoved(read, now), ['documentDate', 'dueDate']);
  assert.match(
    new StepOutcomeChanged('Issue', now, issuedPartsMoved(read, now)).message,
    /nothing was done\. What changed: the document date, the due date\. Now: Total CAD 150\.00\. Customer: Acme\. .*No due date\./u,
  );
  // Each of them is bound: another name, date or day is another digest.
  const digest = (one: StepFigures) =>
    figuresDigest(one, one.day ?? null, 'posted');
  for (const other of [
    now,
    { ...figures, day: '2026-12-24' },
    { ...figures, issued: { ...figures.issued!, customer: 'Other' } },
  ])
    assert.notEqual(digest(other), digest(figures));
  const said = approvalStepSentence(
    {
      operationId: ISSUE,
      targetEntityId: 'i',
      posts: true,
      access: 'read',
      figures,
    },
    [{ operationId: ISSUE, label: 'Issue' }] as never,
    { target: 'Invoice', state: String },
  );
  assert.match(said, /Total CAD 150\.00\. Customer: Acme\. Document date/u);
  assert.match(said, /Its lines could not be shown here/u);
  assert.match(
    said,
    /It holds only for 2026-12-23, the day it was asked in the company: an action confirmed on a later day needs a new approval\./u,
  );
});

test('each refusal of Issue inside a list says what to do, and none opens a record that the list gave back', () => {
  const names = {
    kind: 'issueBill',
    step: 'Issue',
    typeLabel: 'Invoice',
    press: { action: 'Finish', record: 'work order', instead: [] },
    inList: { maker: 'Bill work order', dated: false },
  } as const;
  const engine = (message: string) =>
    Object.assign(new Error(message), { code: 'P0001' });
  for (const [message, said] of [
    ['openItemPost.documentDateMissing', /no document date.*in Customize/u],
    ['openItemPost.forwardDate', /after today.*Correct the date/u],
    [
      'ledger.closedBooks: 2026-11-30',
      /closed through 2026-11-30.*open the period/u,
    ],
    ['ledger.beforeBooksStart', /before the day the books start/u],
    ['ledger.accountInactive', /needs an active account/u],
    [
      'ledger.unmappedRole: northstar.ledger:role.tax_payable ca.gst',
      /account is set up for the tax ca\.gst/u,
    ],
    [
      'ledger.unmappedRole: northstar.ledger:role.revenue ',
      /No account is set up for this posting/u,
    ],
    ['ledger.oneEntryPerTransaction', /these two only one at a time/u],
    ['openItem.lineTaxCodeMissing', /has no tax code/u],
    ['openItem.somethingElse', /do the steps one by one: “Bill work order”/u],
  ] as const) {
    const words = stepActionRefusal(engine(message), names);
    assert.match(words, said, message);
    assert.match(words, /^Nothing was done\. /u);
    assert.doesNotMatch(
      words,
      /Open the record and choose|openItem|ledger\./u,
      'the person is sent to a record that is not there',
    );
  }
});

test('nothing to take, or nothing to bill: the form says it when the step is added, and the refusal names the button that leads on', () => {
  const target = targetOf(before);
  const move = target.moves.find(({ action }) => action === 'Finish')!;
  const told = (operation: string) =>
    linkedStepSentence(
      target,
      move,
      target.steps.find((one) => one.operation === operation)!,
    );
  assert.match(
    told(MAKE_SLIP),
    /a Work order without parts, or whose parts were all taken by hand, cannot be moved by it, and needs another action/u,
  );
  assert.match(
    told(BILL),
    /a Work order that was already billed by hand cannot be moved by it, and needs another action/u,
  );
  const refused = (
    kind: 'makeSlip' | 'billLines',
    error: Error,
    instead: readonly { label: string; leaves?: 'bill' | 'take' }[],
  ) =>
    stepActionRefusal(error, {
      kind,
      step: 'Take',
      typeLabel: 'Work order',
      press: { action: 'Finish', record: 'work order', instead },
    });
  const take = Object.assign(
    new Error('Nothing on this record is left to take from stock.'),
    { name: 'LineStockDraftRefusal' },
  );
  assert.match(
    refused('makeSlip', take, [{ label: 'Write off', leaves: 'bill' }]),
    /“Finish” also takes parts, so nothing of it was done: .* put that slip back and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it does not bill either\./u,
  );
  const bill = Object.assign(new Error('Nothing new to bill on J-1.'), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
  assert.match(
    refused('billLines', bill, []),
    /“Finish” also bills, .* No other action that you may press leads to the stage of “Finish”: ask whoever may change the application/u,
  );
});

test('a job whose lines are all free has a way on, and an approver who sees no lines is told why', () => {
  const free = Object.assign(
    new Error('Every line on J-1 is 0.00 or blank; nothing was billed.'),
    { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
  );
  assert.match(
    stepActionRefusal(free, {
      kind: 'billLines',
      step: 'Bill work order',
      typeLabel: 'Work order',
      press: {
        action: 'Finish',
        record: 'work order',
        instead: [{ label: 'Write off', leaves: 'take' }],
      },
    }),
    /give its line an amount and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it takes no parts either\./u,
  );
  const said = (lines: StepFigures['lines']) =>
    approvalStepSentence(
      {
        operationId: ISSUE,
        targetEntityId: 'i',
        posts: true,
        access: 'read',
        figures: { ...figures, ...(lines ? { lines } : {}) },
      },
      [{ operationId: ISSUE, label: 'Issue' }] as never,
      { target: 'Invoice', state: String },
    );
  assert.match(
    said({ tables: [], queryIds: [] }),
    /Its lines are not shown here: the page of that record has no table of them/u,
  );
  assert.doesNotMatch(
    said({
      tables: [{ title: 'Lines', columns: ['Item'], rows: [['A']] }],
      queryIds: [],
    }),
    /Its lines/u,
  );
});

const undoHtml = (postings: Parameters<typeof undoAnswer>[0]) =>
  drawnByDefault([undoAnswer(postings)!]);
test('how to undo it names what was posted, the last one first, and is silent when nothing of it stands', () => {
  assert.equal(undoAnswer([]), null);
  assert.match(
    undoHtml([
      {
        action: 'Finish',
        posted: [
          { kind: 'taken', type: 'Slip', name: 'S-1' },
          { kind: 'issued', type: 'Invoice', name: null },
        ],
      },
    ]),
    /<h2>How to undo it<\/h2>.*<p>1\. Void the invoice you cannot see, on its own page, or credit it\.<\/p><p>2\. Put the parts back that are still out, from the Slip S-1\.<\/p>/u,
  );
  // LOST-UNIT-1B: where the owner made an action that takes it all back.
  assert.match(
    undoHtml([
      {
        action: 'Finish',
        takenBackBy: 'Reopen',
        posted: [{ kind: 'taken', type: 'Slip', name: 'S-1' }],
      },
    ]),
    /“Reopen” takes all of it back at once\./u,
  );
});
