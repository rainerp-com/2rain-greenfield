/**
 * GREEN-TAG-1 (review B1): what was approved, posted, or signed or decided by
 * a customer is never edited afterwards, whichever the owner designed first:
 * the further stages of a record, or what settles it. Refused while the change
 * is composed, and by the compiler for a release composed in any other way.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { openedStagesProblem } from '../../packages/canonical-model/src/opened-stages.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
  customizationTargets,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  editStageTargets,
} from '../../packages/customization/src/index.js';
import {
  compileOpenItems,
  declareItem,
  line,
  NOTE,
  NOTE_LINES_PARENT,
  patches as itemPatches,
} from '../helpers/open-item-fixture.js';
import {
  postingRuleCustomized,
  transferMember,
} from '../helpers/posting-rule-fixture.js';
import { signedDesign } from '../helpers/signed-design.js';
import { normalized } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const app = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const apply = (over: Row, ...changes: readonly unknown[]) =>
  applyCustomizationPatches(
    over,
    changes.map((change) => CustomizationPatchSchema.parse(change)),
  );
function applied(over: Row, ...changes: readonly unknown[]): Row {
  const result = apply(over, ...changes);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Row;
}
const said = (over: Row, change: unknown): string => {
  const result = apply(over, change);
  return result.status === 'applied'
    ? 'accepted'
    : 'message' in result
      ? result.message
      : JSON.stringify(result);
};
const at = (local: string) => `northstar.app:${local}`;
const open = (entity: string, stage: string) => ({
  kind: 'extendLifecycle',
  entity,
  states: [],
  transitions: [],
  editableIn: [stage],
});

const quotes = at('entity.custom_quotes');
const design = signedDesign('custom_quotes', 'Quotes', true);
const of = (kind: string) => design.patches.find((p) => p.kind === kind)!;
/** Quotes with lines and a document: Quote > Offered > Accepted > Closed. */
const quote = applied(
  app,
  ...design.patches.filter(
    (p) => !['addDocumentField', 'guardMove'].includes(p.kind),
  ),
);
const approval = { kind: 'requireApproval', entity: quotes, action: 'Offer' };
const link = (over: Row, more: Row) =>
  draftCustomerLink(
    customizationTargets(normalized(over) as never).customerLinkTargets ?? [],
    {
      kind: 'declareCustomerLink',
      revisionId: design.revisionId,
      label: 'Send to the customer',
      contactRelationId: design.customer,
      maximumLifetimeHours: 2,
      ...more,
    } as never,
  );
const slotted = applied(quote, of('addDocumentField'));
const move = (local: string) => at(`operation.custom_quotes_action_${local}`);

const ends = (type: string, stage: string, settled: string) =>
  `What was approved, posted, signed or decided is never edited afterwards, so ${type} cannot have both editing while it is “${stage}” and ${settled}: take one of the two away.`;
/** Round 2: a line is edited wherever its record is, so what is approved of
 * a line settles it as much. Quotes whose lines have stages of their own. */
const quoteLines = at('entity.custom_quotes_lines');
const lineApproval = {
  kind: 'requireApproval',
  entity: quoteLines,
  action: 'Agree',
};
const staged = applied(quote, {
  kind: 'declareLifecycle',
  entity: quoteLines,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Agreed' }],
  transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
});
const cases: readonly {
  readonly name: string;
  readonly over: Row;
  readonly type: string;
  readonly label: string;
  readonly stage: string;
  readonly settles: unknown;
  readonly settled: string;
}[] = [
  {
    name: 'a move that needs an approval',
    over: quote,
    type: quotes,
    label: 'Quotes',
    stage: 'Offered',
    settles: approval,
    settled: 'the approval of “Offer”',
  },
  {
    name: 'edits that need an approval',
    over: quote,
    type: quotes,
    label: 'Quotes',
    stage: 'Offered',
    settles: {
      kind: 'requireApproval',
      entity: quotes,
      changes: true,
      whileIn: ['Accepted'],
    },
    settled: 'the approval of its edits',
  },
  {
    name: 'a posting rule',
    over: postingRuleCustomized().authored,
    type: transferMember.entity,
    label: 'Cost transfer',
    stage: 'Approved',
    settles: transferMember,
    settled: 'its posting to the books or to stock',
  },
  {
    name: 'an open item',
    over: applied(app, ...itemPatches),
    type: NOTE,
    label: 'Fee note',
    stage: 'Open',
    settles: declareItem('fee_note', 'debit', {
      lines: { relation: NOTE_LINES_PARENT, amountField: line('amount') },
    }),
    settled: 'its open amount',
  },
  {
    name: 'a customer’s signature',
    over: quote,
    type: quotes,
    label: 'Quotes',
    stage: 'Offered',
    settles: of('addDocumentField'),
    settled: 'the customer signature “Customer signature”',
  },
  {
    name: 'a customer’s decision',
    over: quote,
    type: quotes,
    label: 'Quotes',
    stage: 'Accepted',
    settles: link(quote, {
      approveOperationId: move('offer'),
      declineOperationId: move('accept_at_once'),
    }),
    settled: 'the customer link “Send to the customer”',
  },
  {
    name: 'a move of a line that needs an approval',
    over: staged,
    type: quotes,
    label: 'Quotes',
    stage: 'Offered',
    settles: lineApproval,
    settled: 'the approval of “Agree” on its Lines',
  },
  {
    name: 'edits of a line that need an approval',
    over: staged,
    type: quotes,
    label: 'Quotes',
    stage: 'Offered',
    settles: {
      kind: 'requireApproval',
      entity: quoteLines,
      changes: true,
      whileIn: ['Agreed'],
    },
    settled: 'the approval of edits of its Lines',
  },
];
for (const c of cases)
  test(`${c.name} and further stages for editing refuse each other in both orders`, () => {
    const sentence = ends(c.label, c.stage, c.settled);
    const opened = applied(c.over, open(c.type, c.stage));
    assert.equal(openedStagesProblem(opened), null);
    assert.equal(said(opened, c.settles), sentence, 'the stage came first');
    const settled = applied(c.over, c.settles);
    assert.ok(
      said(settled, open(c.type, c.stage)).includes(sentence),
      `the stage came last: ${said(settled, open(c.type, c.stage))}`,
    );
    // Both in one change are judged whole.
    assert.equal(
      said(c.over, {
        kind: 'changeSet',
        patches: [open(c.type, c.stage), c.settles],
      }),
      sentence,
    );
  });

test('a stage the owner locked is not opened for editing, whichever is said first, and the compiler says why', () => {
  const type = at('entity.custom_contracts');
  const lines = {
    kind: 'addLineTable',
    entity: type,
    label: 'Lines',
    fields: [{ label: 'Work', type: 'text', required: true }],
  };
  const record = {
    kind: 'addRecordType',
    label: 'Contracts',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  };
  const stages = (locked: boolean) => ({
    kind: 'declareLifecycle',
    entity: type,
    initial: 'Draft',
    states: [
      { label: 'Draft' },
      { label: 'Agreed', ...(locked && { locked }) },
      { label: 'Closed', role: 'success' },
    ],
    transitions: [
      { label: 'Agree', from: 'Draft', to: 'Agreed' },
      { label: 'Revise', from: 'Agreed', to: 'Draft' },
      { label: 'Close', from: 'Agreed', to: 'Closed' },
    ],
  });
  const sentence =
    'Contracts is set to be never edited while it is “Agreed”, so it cannot also be opened for editing there: take one of the two away.';
  const locked = applied(app, record, lines, stages(true));
  assert.equal(openedStagesProblem(locked), null);
  assert.ok(said(locked, open(type, 'Agreed')).includes(sentence));
  assert.ok(
    !editStageTargets(normalized(locked)).some((t) =>
      t.stages.includes('Agreed'),
    ),
    'the form offers a stage it then refuses',
  );
  // Opened first, then locked in the definition: no form locks a stage later.
  const opened = structuredClone(
    applied(app, record, lines, stages(false), open(type, 'Agreed')),
  );
  assert.equal(openedStagesProblem(opened), null);
  const machine = (opened.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === type,
  )!;
  (machine.states as Row[]).find((s) => s.label === 'Agreed')!.editing =
    'locked';
  assert.equal(
    said(opened, {
      kind: 'addField',
      entity: type,
      field: { label: 'Remark', type: 'text' },
    }),
    sentence,
  );
  const compiled = compileOpenItems(
    opened,
    customPermissionBindings(opened),
  ) as unknown as { diagnostics?: readonly { rule?: string }[] };
  assert.equal(
    compiled.diagnostics?.[0]?.rule,
    sentence,
    'the compiler names another cause',
  );
});

test('only the change being saved is asked: a recorded one is applied as it was accepted', () => {
  const both = [open(quotes, 'Offered'), approval].map((change) =>
    CustomizationPatchSchema.parse(change),
  );
  const asked = (recorded: boolean) =>
    applyCustomizationPatches(
      quote,
      both,
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      recorded,
    ).status;
  assert.deepEqual(
    [asked(false), asked(true)],
    ['refused', 'applied'],
    'a recorded change locks its company out of Customize',
  );
});

test('taking the one away lets the other in; a document the customer only reads settles nothing', () => {
  const off = applied(quote, approval, { ...approval, required: false });
  assert.equal(said(off, open(quotes, 'Offered')), 'accepted');
  const opened = applied(quote, open(quotes, 'Offered'));
  assert.equal(said(opened, link(opened, {})), 'accepted');
});

test('the assistant’s draft of an approval on a line is judged the same, alone and in a change set', async () => {
  const opened = applied(staged, open(quotes, 'Offered'));
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['requireApproval'] },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input: lineApproval },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'opened-stages-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Agreeing a line needs an approval',
    customizationTargets(normalized(opened) as never),
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  const sentence = ends(
    'Quotes',
    'Offered',
    'the approval of “Agree” on its Lines',
  );
  assert.equal(said(opened, drafted.patch), sentence);
  assert.equal(
    said(staged, {
      kind: 'changeSet',
      patches: [drafted.patch, open(quotes, 'Offered')],
    }).includes(sentence),
    true,
  );
});

test('the compiler refuses a release with both, however it was composed', () => {
  const [update, first, later] = [
    at('operation.custom_quotes_update'),
    at('state.custom_quotes_quote'),
    at('state.custom_quotes_offered'),
  ];
  const compiled = (authored: Row) =>
    compileOpenItems(
      authored,
      customPermissionBindings(authored),
    ) as unknown as {
      status: string;
      diagnostics?: readonly { rule?: string }[];
    };
  const rules = (authored: Row) =>
    (compiled(authored).diagnostics ?? []).map(({ rule }) => rule);
  /** The update's own guard, widened in the definition itself. */
  const widened = (over: Row) => {
    const authored = structuredClone(over);
    const edit = (authored.operations as Row[]).find(
      (o) => o.operationId === update,
    )!;
    const term = edit.precondition as Row & { value: Row };
    assert.equal(term.value.value, first);
    edit.precondition = {
      kind: 'anyPredicate',
      schemaVersion: 'v6',
      terms: [term, { ...term, value: { ...term.value, value: later } }],
    };
    return authored;
  };
  const approved = applied(quote, approval);
  const sentence = (settled: string) => ends('Quotes', 'Offered', settled);
  assert.ok(
    rules(widened(approved)).includes(sentence('the approval of “Offer”')),
    'a release in which an approved quote can be edited was accepted',
  );
  assert.ok(
    rules(widened(slotted)).includes(
      sentence('the customer signature “Customer signature”'),
    ),
  );
  // The approval of a line, and of a line under a line: no form makes the
  // second, so the definition says it.
  const agreed = applied(staged, lineApproval);
  const onLines = 'the approval of “Agree” on its Lines';
  assert.ok(
    rules(widened(agreed)).includes(sentence(onLines)),
    'a release in which an approved line can be edited was accepted',
  );
  const nested = widened(agreed);
  const parent = (nested.relations as Row[]).find(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      (r.sourceEntity as Row).targetId === quoteLines,
  )!;
  const between = at('entity.custom_quotes_groups');
  (nested.relations as Row[]).push({
    ...structuredClone(parent),
    relationId: at('relation.custom_quotes_groups_parent'),
    sourceEntity: { ...(parent.sourceEntity as Row), targetId: between },
  });
  parent.targetEntity = { ...(parent.targetEntity as Row), targetId: between };
  assert.equal(openedStagesProblem(nested)?.rule, sentence(onLines));
  // Neither alone is refused by this rule.
  for (const fine of [approved, agreed, widened(quote), widened(staged)])
    assert.deepEqual(rules(fine), []);
});
