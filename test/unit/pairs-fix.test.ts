/**
 * PAIRS-FIX-1: two parts of Customize go together whichever an owner adds
 * first. Each case is an order that was refused while the other one worked.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { lineBillingAccount } from '../../apps/web/src/customize-screen.js';
import { approvalForm } from '../../apps/web/src/component-registry.js';
import {
  previewApproval,
  type StaffApprovalScreen,
} from '../../apps/web/src/staff-approval-screen.js';
import {
  bindProgress,
  PROGRESS_HOST_SENTENCES,
} from '../../packages/canonical-model/src/index.js';
import {
  draftDocumentGenerationFromInput,
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
  takenBillingTargets,
} from '../../packages/customization/src/document-generation-draft.js';
import {
  compileCustomizationCandidate,
  composeMoveApproval,
  matchesMoveApproval,
  moveApprovalStockQuestion,
  moveApprovalTargets,
  plainWords,
  savedMoveApproval,
  type MoveApprovalChoice,
} from '../../packages/customization/src/index.js';
import { companyAuthored, recorded } from '../helpers/part-pairs-company.js';
import {
  applyOn,
  differences,
  normalized,
  orderOf,
  partOf,
  tryParts,
} from '../helpers/part-pairs-run.js';
import { pairSays } from '../helpers/part-pairs-sets.js';
import { acknowledgement, tip } from '../helpers/rental-discovery-steps.js';

const made = (first: string, second: string) => {
  const order = orderOf(partOf(first), partOf(second));
  assert.ok(typeof order !== 'string');
  const { authored, said } = tryParts(order);
  assert.ok(authored, said);
  return authored;
};
type Row = Record<string, unknown>;
const operations = (first: string, second: string) =>
  normalized(made(first, second)).operations as unknown as Row[];

test('lines take stock first, stages afterwards: the same design as the other way round', () => {
  assert.equal(pairSays('stock.lines', 'stage.plain'), null);
  assert.deepEqual(
    differences(
      normalized(made('stock.lines', 'stage.plain')),
      normalized(made('stage.plain', 'stock.lines')),
    ),
    [],
  );
  // The way back to the first stage waits for a slip that is not issued.
  const [take] = operations('stock.lines', 'stage.plain').filter(
    (o) => o.lineStock,
  );
  assert.deepEqual(((take!.lineStock as Row).host as Row).reopenMoves, [
    'northstar.app:operation.custom_orders_action_reopen',
  ]);
});

test('edits need approval first, a button afterwards: the same design as the other way round', () => {
  assert.equal(pairSays('approval.edits', 'raise.bill'), null);
  assert.deepEqual(
    differences(
      normalized(made('approval.edits', 'raise.bill')),
      normalized(made('raise.bill', 'approval.edits')),
    ),
    [],
  );
});

test('edits need approval first, a price afterwards: Edit alone keeps it, and prices keep the stages Edit has', () => {
  assert.equal(pairSays('approval.edits', 'price.day'), null);
  const all = operations('approval.edits', 'price.day');
  const edit = 'northstar.app:operation.custom_orders_update';
  assert.deepEqual(
    all.filter((o) => o.changeApproval).map((o) => o.operationId),
    [edit],
  );
  const { precondition } = all.find((o) => o.operationId === edit)!;
  const priced = all.filter(
    (o) =>
      (((o.effect as Row).capability as Row | undefined)?.targetId ?? '') ===
      'northstar.billing:capability.terms',
  );
  assert.equal(priced.length, 3);
  for (const action of priced)
    assert.deepEqual(action.precondition, precondition);
});

// ---- an approval on an order that takes stock: the one missing question ----
const approvalOn = (first: string, second: string) => {
  const authored = made(first, second);
  const definition = normalized(authored);
  const choice: MoveApprovalChoice = {
    entity: 'northstar.app:entity.custom_orders',
    action: 'Agree',
    required: true,
    requesterMayDecide: false,
  };
  return { authored, definition, choice };
};
const compose = (
  { authored, definition, choice }: ReturnType<typeof approvalOn>,
  more: Partial<MoveApprovalChoice> = {},
) => composeMoveApproval(definition as never, authored, { ...choice, ...more });

test('an approval on an order that takes stock asks in which stages Take works, and answers it in one change', () => {
  const at = approvalOn('stock.lines', 'stage.plain');
  const refused = compose(at);
  assert.equal(refused.status, 'refused');
  const stockQuestion = moveApprovalStockQuestion(at.authored, at.choice);
  assert.deepEqual(stockQuestion, {
    label: 'Orders',
    stages: [
      { label: 'Draft', approved: false },
      { label: 'Agreed', approved: true },
      { label: 'Done', approved: true },
      { label: 'Cancelled', approved: false },
    ],
  });

  // The page asks with nothing chosen, and posts what is chosen.
  const screen: StaffApprovalScreen = {
    types: moveApprovalTargets(at.definition as never),
    roles: [],
    request: at.choice,
    refusal: refused as never,
    ...(stockQuestion && { stockQuestion }),
  };
  const html = approvalForm('base', screen);
  const asked = [
    ...html.matchAll(
      /<select name="(previewApprovalTake\d+)" required>(.*?)<\/select>/gu,
    ),
  ];
  assert.equal(asked.length, 4);
  for (const [, , options] of asked) assert.doesNotMatch(options!, /selected/u);
  const posted = previewApproval({
    previewBase: 'base',
    previewLabel: 'Approval of a move',
    previewApprovalMove: `${at.choice.entity}|Agree`,
    previewApprovalNeed: 'yes',
    previewApprovalRole: '',
    previewApprovalTake1: 'no|Draft',
    previewApprovalTake2: 'yes|Agreed',
    previewApprovalTake3: 'no|Done',
    previewApprovalTake4: 'no|Cancelled',
  });
  assert.deepEqual(posted, {
    ...at.choice,
    stock: { takeIn: ['Agreed'], early: [] },
  });

  const both = compose(at, posted as MoveApprovalChoice);
  assert.ok(both.status === 'proposed', JSON.stringify(both));
  assert.ok(both.change.kind === 'changeSet');
  assert.deepEqual(
    both.change.patches.map(({ kind }) => kind),
    ['requireApproval', 'extendLifecycle'],
  );
  assert.deepEqual(savedMoveApproval(both.change), posted);
  assert.ok(
    matchesMoveApproval(at.definition as never, at.authored, both.change),
  );
  const read = both.sentences.join(' ');
  assert.match(read, /Agree.* now needs an approval/u);
  assert.match(read, /Take works at: every step → Agreed\./u);
});

test('Take before the approval is never allowed without being said', () => {
  const at = approvalOn('stock.lines', 'stage.plain');
  const early = compose(at, { stock: { takeIn: ['Draft'], early: [] } });
  assert.ok(early.status === 'refused');
  assert.match(early.message, /Take at Draft could run before the approval/u);
  const said = compose(at, { stock: { takeIn: ['Draft'], early: ['Draft'] } });
  assert.ok(said.status === 'proposed', JSON.stringify(said));
  assert.match(
    said.sentences.join(' '),
    /Take before the approval at: no step → Draft\./u,
  );
  const none = compose(at, { stock: { takeIn: [], early: [] } });
  assert.ok(none.status === 'refused');
  assert.match(none.message, /Choose at least one stage of Orders/u);
});

test('an order whose stock setting already fits the approval is not asked', () => {
  const at = approvalOn('stage.plain', 'stock.stage');
  assert.equal(moveApprovalStockQuestion(at.authored, at.choice), undefined);
  const alone = compose(at);
  assert.ok(alone.status === 'proposed');
  assert.equal(alone.change.kind, 'requireApproval');
  // An answer nobody asked for is not taken along.
  const more = compose(at, { stock: { takeIn: ['Draft'], early: ['Draft'] } });
  assert.ok(more.status === 'refused');
  assert.match(more.message, /already says in which stages Take works/u);
});

// ---- bill lines that choose their account ----
const ORDERS = 'northstar.app:entity.custom_orders';
for (const [second, of] of [
  ['raise.bill', lineBillingTargets],
  ['raise.billTaken', takenBillingTargets],
] as const)
  test(`bill lines that choose their account, then ${second}: the form asks which, and the approver reads it`, () => {
    assert.equal(pairSays('books.lineAccount', second), null);
    const withStock = tryParts([
      ...(orderOf(partOf('books.lineAccount'), partOf('stock.lines')) as []),
    ]);
    const before = withStock.authored!;
    const [offer] = of(before).filter(
      (t) =>
        t.source === ORDERS &&
        t.amount === 'northstar.app:field.custom_orders_lines_amount',
    );
    assert.ok(offer ?? second === 'raise.billTaken');
    const target = offer ?? of(before).find((t) => t.source === ORDERS)!;
    assert.deepEqual(
      target.roles?.map(({ id }) => id.split('.').at(-1)),
      ['other_income', 'revenue'].sort(),
    );
    const total = target.taken?.totals[0]?.id;
    const draft = (roleId?: string) =>
      draftLineBilling(
        [target],
        lineBillingKey(target),
        'Bill lines',
        {},
        total,
        undefined,
        undefined,
        roleId,
      );
    // Nothing is chosen for the person.
    assert.throws(
      () => draft(),
      /The lines of this bill choose their account/u,
    );
    assert.throws(() => draft('northstar.app:role.elsewhere'), /choose/iu);
    const chosen = target.roles!.find(({ id }) => id.endsWith('other_income'))!;
    const { member, account } = draft(chosen.id);
    assert.deepEqual((member.target as unknown as { lines: Row }).lines.role, {
      roleId: chosen.id,
    });
    assert.equal(account, `Each line is posted to ${chosen.label}.`);
    const live = applyOn(withStock.chain, recorded(member));
    assert.ok('chain' in live, JSON.stringify(live));
    const compiled = compileCustomizationCandidate({
      acknowledgement,
      base: companyAuthored(),
      chain: live.chain,
      parent: tip,
      sandbox: {
        kind: 'processIsolatedCompile',
        heapLimitBytes: 2 * 1024 * 1024 * 1024,
        wallClockLimitMilliseconds: 120_000,
      },
    });
    assert.ok(compiled.status === 'compiled');
    assert.ok(
      JSON.stringify(compiled.rendered).includes(`posting to ${chosen.label}`),
      'the approver does not read the account',
    );
    const html = lineBillingAccount(target, {
      billMapping: 'kept',
      label: 'Bill lines',
      action: 'draft',
    });
    assert.match(html, /<option value="">Choose an account role<\/option>/u);
    assert.match(html, /name="billMapping" value="kept"/u);
    assert.doesNotMatch(html, /selected/u);
  });

test('a bill with one account for every line is asked nothing and stores nothing new', () => {
  const before = tryParts(orderOf(partOf('books.bill')) as never).authored!;
  const target = lineBillingTargets(before).find((t) => t.source === ORDERS)!;
  assert.ok(!('roles' in target));
  const { member, account } = draftLineBilling(
    [target],
    lineBillingKey(target),
    'Bill lines',
  );
  assert.equal(account, null);
  assert.ok(!('role' in (member.target as unknown as { lines: Row }).lines));
});

// ---- deliveries counted per line, beside everything else ----
test('counting stands beside the named writers on the order side only', () => {
  for (const second of [
    'booking.tracked',
    'price.day',
    'raise.bill',
    'time.order',
    'time.log',
  ])
    assert.equal(pairSays('count.delivered', second), null, second);
  const design = normalized(made('count.delivered', 'time.log')) as never;
  assert.equal(bindProgress(design).status, 'bound');
  const log = (revision: unknown) =>
    ((revision as Row).operations as Row[]).find((o) => o.workLog)!;

  // A capability nobody named stays refused on the order.
  const invented = structuredClone(design) as Row;
  const op = log(invented);
  (op.effect as { capability: Row }).capability.targetId =
    'northstar.invented:capability.writer';
  delete op.workLog;
  const refused = bindProgress(invented as never);
  assert.ok(refused.status === 'refused');
  assert.match(refused.message, /cannot stand on Orders, because quantities/u);

  // On the delivery every one of them is refused, as before.
  const moved = structuredClone(design) as Row;
  const delivery = 'northstar.app:entity.custom_deliveries';
  const read = (moved.queries as Row[]).find(
    (q) =>
      (q.sourceEntity as Row).targetId === delivery && q.queryType === 'get',
  )!;
  (log(moved).readBack as Row).targetId = read.queryId;
  const there = bindProgress(moved as never);
  assert.ok(there.status === 'refused');
  assert.equal(there.message, PROGRESS_HOST_SENTENCES.log('Deliveries'));
});

// ---- the assistant drafts the same change, and asks the same question ----
test('the assistant bills onto a listed account and never picks one', () => {
  const before = tryParts(
    orderOf(partOf('books.lineAccount')) as never,
  ).authored!;
  const lineBilling = lineBillingTargets(before);
  const target = lineBilling.find((t) => t.source === ORDERS)!;
  const [account] = target.roles!;
  const ask = (more: Row) =>
    draftDocumentGenerationFromInput(
      { lineBilling },
      {
        kind: 'declareDocumentGeneration',
        label: 'Bill lines',
        billMapping: lineBillingKey(target),
        ...more,
      },
    );
  assert.throws(() => ask({}), /The lines of this bill choose their account/u);
  assert.deepEqual(
    ask({ billRole: account!.id }),
    draftLineBilling(
      [target],
      lineBillingKey(target),
      'Bill lines',
      {},
      undefined,
      undefined,
      undefined,
      account!.id,
    ).member,
  );
});

test('a change typed without the answer is refused in the words of the form', () => {
  // `pairSays` is what Save says to the approval alone.
  const typed = pairSays('stock.lines', 'approval.order');
  const at = approvalOn('stock.lines', 'stage.plain');
  const form = compose(at);
  assert.ok(form.status === 'refused');
  assert.equal(typed?.says, form.message);
});

// ---- a refusal names the cause that is there ----
test('a customer decision is refused for the rule, the automation or the contact that stands in its way', () => {
  const said = (rule: string, change: (design: Row) => void) => {
    const definition = structuredClone(
      normalized(tryParts(orderOf(partOf('paper.decide')) as never).authored!),
    ) as unknown as Row;
    change(definition);
    const [link] = definition.customerLinks as Row[];
    return plainWords(rule, {
      definition,
      subject: String(link!.definitionId),
    });
  };
  const decision =
    'A customer decision needs two different ordinary moves of this record type.';
  const orders = `${ORDERS.replace(':entity.', ':state.')}_`;
  const rule = (id: string) => (design: Row) => {
    design.formulaRules = [
      {
        label: 'Paid first',
        boundOperationIds: [
          `${ORDERS.replace(':entity.', ':operation.')}_action_${id}`,
        ],
      },
    ];
  };
  assert.match(said(decision, rule('agree')), /your rule “Paid first” checks/u);
  assert.doesNotMatch(said(decision, rule('finish')), /Paid first/u);
  const starts = (stage: string) => (design: Row) => {
    design.workflows = [
      {
        trigger: {
          kind: 'recordTransitioned',
          recordTypeId: ORDERS,
          toStateId: orders + stage,
        },
      },
    ];
  };
  assert.match(said(decision, starts('agreed')), /an automation starts/u);
  // An automation of another stage has nothing to do with it.
  assert.doesNotMatch(said(decision, starts('done')), /automation/u);

  const link = 'A customer link needs a unique ID, and more.';
  assert.match(
    said(link, () => undefined),
    /sends a paper to the customer/u,
  );
  assert.match(
    said(link, (design) => {
      for (const one of design.relations as Row[]) delete one.recipientScope;
    }),
    /goes to a contact, and Orders has no link that names one/u,
  );
});
