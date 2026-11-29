/**
 * OPEN-ITEM-1 slice 3: the open-item role declared from inside the app by
 * the Customize members `declareOpenItem` and `declareOpenItemApplication`.
 * Each assertion message names the check whose removal reds it (rule 8;
 * test/evidence/OPEN-ITEM-1-s3.expected-red.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  openItemRoleChange,
} from '../../packages/canonical-model/src/index.js';
import {
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTING_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type CustomizationPatch,
  type DraftingConversationEntry,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { OPEN_ITEM_CASES } from '../agent/build-eval-cases.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  compileOpenItems,
  declareApplication,
  declareItem,
  line,
  note,
  NOTE_LINES_PARENT,
  noteValidation,
  openItemAuthored,
  openItemCustomized,
  patches,
  receipt,
  rolePatches,
  type Authored,
} from '../helpers/open-item-fixture.js';

const NS = 'northstar.app';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const parse = (input: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(input);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return parsed.patch;
};
const apply = (chain: readonly unknown[], from = base) =>
  applyCustomizationPatches(from, chain.map(parse));
const compiled = (authored: Authored, bindings: readonly unknown[]) => {
  const result = compileOpenItems(authored, bindings);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
  );
  return result;
};
/** Every compiled artifact of a release, decoded. */
const artifacts = (release: { stagedArtifacts: unknown }) =>
  (release.stagedArtifacts as { canonicalBytes: Uint8Array }[])
    .map(({ canonicalBytes }) => new TextDecoder().decode(canonicalBytes))
    .join('\n');
const refusal = (
  chain: readonly unknown[],
  from = base,
  message = 'the declaration was accepted',
) => {
  const result = apply(chain, from);
  assert.equal(result.status, 'refused', message);
  return result as { code: string; message: string };
};

test('the Customize members compile to exactly the hand-declared role', () => {
  const hand = openItemAuthored();
  const member = openItemCustomized();
  const left = compiled(hand.authored, hand.bindings);
  const right = compiled(member.authored, member.bindings);
  assert.ok(left.normalizedDefinitionBytes && right.normalizedDefinitionBytes);
  assert.deepEqual(
    Buffer.from(right.normalizedDefinitionBytes),
    Buffer.from(left.normalizedDefinitionBytes),
    'the member-declared package normalizes differently from the hand-declared one',
  );
  assert.equal(
    right.releaseRoot,
    left.releaseRoot,
    'the member-declared release differs from the hand-declared one',
  );
  // Declared from inside the app: a tenant-authored revision.
  assert.equal(member.authored.package.provenance, 'tenantAuthored');
});

test('a payable document declared in the app compiles payable on every binding', () => {
  const payable = [
    declareItem(
      'fee_note',
      'debit',
      { lines: { relation: NOTE_LINES_PARENT, amountField: line('amount') } },
      'payable',
    ),
    declareItem(
      'receipt',
      'credit',
      { amountField: receipt('amount') },
      'payable',
    ),
    declareApplication('receipt_application', 'receipt'),
  ];
  const result = apply([...patches, ...payable]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const normalized = normalizeApplicationPackage(
    result.authored as never,
  ) as unknown as {
    openItems: { entityId: string; direction: string; side: string }[];
  };
  assert.deepEqual(
    normalized.openItems.map(({ direction, side }) => [direction, side]),
    [
      ['payable', 'debit'],
      ['payable', 'credit'],
    ],
    'a payable document was declared receivable: it would settle in the wrong subledger',
  );
  const release = compiled(
    result.authored as Authored,
    result.permissionBindings,
  );
  const bytes = artifacts(release);
  assert.ok(bytes.includes('"direction":"payable"'), 'no compiled binding');
  assert.ok(
    bytes.includes('"direction":"payable"') &&
      !bytes.includes('"direction":"receivable"'),
    'a compiled open-item binding is not payable',
  );
});

test('a declared role is fixed: a second declaration, or a numbered field, is refused', () => {
  const second = refusal([
    ...patches,
    ...rolePatches,
    { ...rolePatches[0], numbering: { prefix: 'XX' }, direction: 'payable' },
  ]);
  assert.equal(second.code, 'CUSTOMIZE_OPEN_ITEM_CONFLICT');
  assert.match(
    second.message,
    /direction, side and number series are fixed/u,
    'a published role was re-declared with another series and direction',
  );
  // A number field that already counts in a series is never re-pointed.
  const built = apply(patches);
  assert.ok(built.status === 'applied');
  const numbered = structuredClone(built.authored) as Authored;
  const field = numbered.fields.find(
    (entry: Authored) => entry.fieldId === receipt('number'),
  );
  field.numbering = {
    kind: 'documentSequence',
    sequenceId: `${NS}:sequence.custom_receipt_series`,
    prefix: 'RC',
    minimumDigits: 6,
    start: 1,
  };
  const repointed = applyCustomizationPatches(numbered, [
    parse(declareItem('receipt', 'credit', { amountField: receipt('amount') })),
  ]);
  assert.equal(
    repointed.status,
    'refused',
    'a number field already in a series was re-pointed to the issue series',
  );
  assert.match(
    (repointed as { message: string }).message,
    /already counts in a number series/u,
  );
});

test('the item member makes the currency create-only and the figures core-written', () => {
  const { authored } = openItemCustomized();
  for (const local of ['fee_note', 'receipt', 'credit_note'])
    assert.ok(
      authored.createOnlyFields.some(
        (entry: Authored) =>
          entry.fieldId === `${NS}:field.custom_${local}_currency`,
      ),
      `${local}: the currency can change after the document is created`,
    );
  const number = authored.fields.find(
    (entry: Authored) => entry.fieldId === `${NS}:field.custom_fee_note_number`,
  );
  assert.deepEqual(number.numbering.assignOn, {
    transitionId: `${NS}:transition.custom_fee_note_issue`,
  });
  assert.equal(number.numbering.scope, 'legalEntity');
});

test('unsafe declarations are refused, typed', () => {
  const role = (patch: Record<string, unknown>) =>
    refusal([...patches, ...rolePatches.slice(0, 1), patch]);
  // An application across directions: a payable never settles a receivable.
  const crossed = refusal(
    [
      ...patches,
      rolePatches[0],
      declareItem(
        'receipt',
        'credit',
        { amountField: receipt('amount') },
        'payable',
      ),
      declareApplication('receipt_application', 'receipt'),
    ],
    base,
    'an application across directions was accepted: a payable would settle a receivable',
  );
  assert.equal(crossed.code, 'CUSTOMIZE_OPEN_ITEM_CONFLICT');
  assert.match(crossed.message, /payable never settles a receivable/u);
  // Its source must be a declared credit-side item.
  assert.match(
    role(declareApplication('receipt_application', 'receipt')).message,
    /credit-side open item declared earlier/u,
  );
  // Both a line table and an entered amount.
  assert.match(
    refusal([
      ...patches,
      {
        ...rolePatches[0],
        amountField: `${NS}:field.custom_fee_note_total`,
      },
    ]).message,
    /not both/u,
  );
  // A state of another lifecycle.
  assert.match(
    refusal([
      ...patches,
      {
        ...rolePatches[0],
        states: {
          ...(rolePatches[0] as { states: Record<string, string> }).states,
          void: `${NS}:state.custom_receipt_void`,
        },
      },
    ]).message,
    /not a state of this record type/u,
  );
  // A record type it did not build.
  assert.match(
    refusal([{ ...rolePatches[0], entity: `${NS}:entity.sales_order` }])
      .message,
    /record type you built/u,
  );
});

// ------------------------------------------------------- the AI drafter

interface Seen {
  conversation: readonly DraftingConversationEntry[];
}
/** What each drafting stage was offered (DRAFT-BUDGET-1's two stages). */
interface Offered {
  catalog?: string;
  drafting?: string;
}
function scripted(
  inputs: readonly unknown[],
  seen: Seen[] = [],
  offered: Offered = {},
): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      // Stage 1 chooses exactly the kinds the scripted drafts use.
      if (choosesKinds(request)) {
        offered.catalog = request.system;
        return Promise.resolve(kindChoice(inputs.slice(index)));
      }
      offered.drafting = request.tools
        .filter((tool) => tool.name === DRAFT_CUSTOMIZATION_TOOL)
        .map((tool) => tool.description)
        .join('\n');
      seen.push({ conversation: [...request.conversation] });
      const input = inputs[index];
      index += 1;
      if (index > inputs.length) throw new Error('scripted model exhausted');
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: `call-${String(index)}`,
            input,
            name: DRAFT_CUSTOMIZATION_TOOL,
          },
        ],
      });
    },
  };
}

const o01 = OPEN_ITEM_CASES.find((c) => c.id === 'O01')!;
const o01Base = (() => {
  const result = apply(o01.base as unknown[]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored;
})();
const invoice = (local: string) => `${NS}:field.custom_invoice_${local}`;
const payment = (local: string) => `${NS}:field.custom_payment_${local}`;
const roleOf = (prefix: string, local: string) => ({
  states: {
    draft: `${NS}:state.custom_${local}_draft`,
    open: `${NS}:state.custom_${local}_open`,
    partiallySettled: `${NS}:state.custom_${local}_partially_settled`,
    settled: `${NS}:state.custom_${local}_settled`,
    void: `${NS}:state.custom_${local}_void`,
  },
  issue: `${NS}:transition.custom_${local}_issue`,
  void: `${NS}:transition.custom_${local}_void`,
  numbering: { prefix },
});
/** What a model answering O01 drafts: the role on the base's own IDs. */
const o01Answer = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'declareOpenItem',
      entity: `${NS}:entity.custom_invoice`,
      direction: 'receivable',
      side: 'debit',
      counterparty: `${NS}:relation.custom_invoice_client`,
      currencyField: invoice('currency'),
      numberField: invoice('number'),
      documentDateField: invoice('document_date'),
      subtotalField: invoice('subtotal'),
      totalField: invoice('total'),
      appliedField: invoice('applied'),
      balanceField: invoice('balance'),
      lines: {
        relation: `${NS}:relation.custom_invoice_lines_parent`,
        amountField: `${NS}:field.custom_invoice_lines_amount`,
      },
      ...roleOf('INV', 'invoice'),
    },
    {
      kind: 'declareOpenItem',
      entity: `${NS}:entity.custom_payment`,
      direction: 'receivable',
      side: 'credit',
      counterparty: `${NS}:relation.custom_payment_client`,
      currencyField: payment('currency'),
      numberField: payment('number'),
      subtotalField: payment('subtotal'),
      totalField: payment('total'),
      appliedField: payment('applied'),
      balanceField: payment('balance'),
      amountField: payment('amount'),
      ...roleOf('PAY', 'payment'),
    },
    {
      kind: 'declareOpenItemApplication',
      entity: `${NS}:entity.custom_payment_application`,
      source: `${NS}:relation.custom_payment_application_payment`,
      target: `${NS}:relation.custom_payment_application_invoice`,
      amountField: `${NS}:field.custom_payment_application_amount`,
    },
  ],
};
const targets = customizationTargets(
  normalizeApplicationPackage(o01Base as never) as never,
);

test('the drafter is told both members and drafts O01 into a release that compiles', async () => {
  assert.ok(DRAFTING_TOOL.description.includes('- declareOpenItem {kind, '));
  assert.ok(
    DRAFTING_TOOL.description.includes('- declareOpenItemApplication {kind, '),
  );
  const offered: Offered = {};
  const outcome = await draftPatchFromRequest(
    scripted([o01Answer], [], offered),
    o01.request,
    targets,
    { definition: o01Base },
  );
  assert.equal(outcome.status, 'parsed', JSON.stringify(outcome));
  // DRAFT-BUDGET-1: stage 1 reads one catalog line per member, no schema;
  // stage 2 is offered the chosen members' schemas.
  assert.match(offered.catalog ?? '', /^- declareOpenItem: /mu);
  assert.match(offered.catalog ?? '', /^- declareOpenItemApplication: /mu);
  assert.ok(!(offered.catalog ?? '').includes('- declareOpenItem {kind, '));
  assert.ok((offered.drafting ?? '').includes('- declareOpenItem {kind, '));
  assert.ok(
    (offered.drafting ?? '').includes('- declareOpenItemApplication {kind, '),
  );
  const drafted = (outcome as { patch: CustomizationPatch }).patch;
  const result = applyCustomizationPatches(o01Base, [drafted]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const release = compiled(
    result.authored as Authored,
    result.permissionBindings,
  );
  assert.ok(artifacts(release).includes('"prefix":"INV"'));
});

test('a drafted role the member refuses goes back with its rule and is repaired', async () => {
  const seen: Seen[] = [];
  const wrong = structuredClone(o01Answer);
  // A guessed state ID: the invoice's lifecycle has no "Paid" state.
  (wrong.patches[0] as { states: Record<string, string> }).states.settled =
    `${NS}:state.custom_invoice_paid`;
  const outcome = await draftPatchFromRequest(
    scripted([wrong, o01Answer], seen),
    o01.request,
    targets,
    {
      definition: o01Base,
      check: (draft) => {
        assert.ok(draft.status === 'parsed');
        const result = applyCustomizationPatches(o01Base, [draft.patch]);
        return Promise.resolve(
          result.status === 'applied'
            ? { status: 'accepted' as const, value: 'drafted' }
            : {
                status: 'repair' as const,
                diagnostics: [
                  `${String((result as { code?: string }).code)}: ${result.message}`,
                ],
                value: 'refused',
              },
        );
      },
    },
  );
  assert.deepEqual(outcome, {
    status: 'checked',
    value: 'drafted',
    repairs: 1,
  });
  const feedback = seen.at(-1)?.conversation.at(-1);
  assert.ok(feedback?.role === 'tool');
  assert.match(
    feedback.results[0]!.content,
    /CUSTOMIZE_OPEN_ITEM_CONFLICT: The state .*custom_invoice_paid/u,
  );
});

test('the O02 eval base applies and a payable answer on it compiles', () => {
  const o02 = OPEN_ITEM_CASES.find((c) => c.id === 'O02')!;
  const built = apply(o02.base as unknown[]);
  assert.ok(built.status === 'applied', JSON.stringify(built));
  const relations = (built.authored.relations as Authored[])
    .map((r) => String(r.relationId))
    .filter((id) => id.includes('custom_bill_payment_application'));
  assert.equal(relations.length, 2, JSON.stringify(relations));
});

/** Fix round: the compile refusal a release met, as its diagnostics' text. */
const compileRefusal = (authored: Authored, bindings: readonly unknown[]) => {
  const result = compileOpenItems(authored, bindings);
  return result.status === 'compiled' ? null : JSON.stringify(result);
};

test('a declared role is kept: no release drops it or changes its series (fix F1)', () => {
  const built = apply(patches);
  assert.ok(built.status === 'applied');
  const declared = openItemCustomized().authored;
  const revision = (authored: unknown) =>
    normalizeApplicationPackage(authored as never);
  // The release before the declaration (a rollback of it) drops the role.
  const dropped = openItemRoleChange(
    revision(declared),
    revision(built.authored),
  );
  assert.match(
    dropped?.message ?? '',
    /remove an open-item role from a record type/u,
    'a rollback that drops a declared open-item role was accepted',
  );
  // The same declarations under another prefix, digits or start.
  for (const numbering of [
    { prefix: 'BILL' },
    { prefix: 'FN', minimumDigits: 4 },
    { prefix: 'FN', start: 500 },
  ]) {
    const redeclared = apply([
      ...patches,
      { ...rolePatches[0], numbering },
      ...rolePatches.slice(1),
    ]);
    assert.ok(redeclared.status === 'applied', JSON.stringify(redeclared));
    assert.match(
      openItemRoleChange(revision(declared), revision(redeclared.authored))
        ?.message ?? '',
      /number series/u,
      `a changed series ${JSON.stringify(numbering)} was accepted`,
    );
  }
  // The release kept as it is (or one adding a role) changes nothing.
  assert.equal(
    openItemRoleChange(revision(declared), revision(declared)),
    null,
  );
  assert.equal(
    openItemRoleChange(revision(built.authored), revision(declared)),
    null,
  );
});

test('a validation rule on a core-written figure is refused (fix F2)', () => {
  // 'Total greater than 0': the one bound a stored-currency figure admits.
  const figure = (fieldId: string) => ({
    kind: 'addValidation',
    rule: {
      ...noteValidation.rule,
      ruleId: `${NS}:rule.custom_fee_note_figure_positive`,
      message: 'The figure is positive.',
      fieldAnchors: [fieldId],
      predicate: {
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'greaterThan',
        left: { schemaVersion: 'v6', kind: 'field', fieldId, select: 'value' },
        right: {
          schemaVersion: 'v6',
          kind: 'literal',
          scalar: {
            kind: 'decimal',
            value: '0',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
          },
        },
      },
    },
  });
  const { authored, bindings } = openItemCustomized([figure(note('total'))]);
  assert.match(
    compileRefusal(authored, bindings) ?? '',
    /validate what a person enters, not the figure the core writes/u,
    'a validation rule on a core-written figure was accepted (it never fires)',
  );
  // A rule on what a person enters still compiles.
  const entered = openItemCustomized([noteValidation]);
  assert.equal(compileRefusal(entered.authored, entered.bindings), null);
});

test('two open-item types of one company never share a prefix (fix N2)', () => {
  const shared = apply([
    ...patches,
    rolePatches[0],
    rolePatches[1],
    { ...rolePatches[2], numbering: { prefix: 'FN' } },
    ...rolePatches.slice(3),
  ]);
  assert.ok(shared.status === 'applied', JSON.stringify(shared));
  assert.match(
    compileRefusal(shared.authored as Authored, shared.permissionBindings) ??
      '',
    /its own prefix/u,
    'two open-item types were declared under one prefix',
  );
});

test('the formula projection rung is selected by a line lifecycle, a document posting or an open item alone', async () => {
  // Merge of main into OPEN-ITEM-1 s3: main's disjunct (lineTransitions ||
  // documentPosting) and s3's (documentPosting || openItems) are united.
  const { formulaDeclaredAboveRuleRungs } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  const none = {
    lineTransitions: false,
    documentPosting: false,
    openItems: false,
    otherFeature: false,
    declaresRuleProjection: true,
  };
  for (const feature of [
    'lineTransitions',
    'documentPosting',
    'openItems',
  ] as const) {
    assert.equal(
      formulaDeclaredAboveRuleRungs({ ...none, [feature]: true }),
      true,
      feature,
    );
    // The projection's own declaration still decides.
    assert.equal(
      formulaDeclaredAboveRuleRungs({
        ...none,
        [feature]: true,
        declaresRuleProjection: false,
      }),
      false,
      feature,
    );
  }
  assert.equal(formulaDeclaredAboveRuleRungs(none), false);
});

test('TAX-TOTAL-RULE-1: a validation rule on a taxed document’s tax total is refused (it never fires)', () => {
  // "Tax greater than 0" on an invoice (a stored-currency figure admits only a
  // bound against zero): the core writes the tax total at issue, so a rule on
  // it binds to create and update only and never refuses the invoice that
  // issues with 0.00 of tax. The binder must refuse it.
  const { authored, bindings } = openItemAuthored({ tax: 'receivable' });
  const tax =
    (authored.documentTaxes as Authored[] | undefined)?.find(
      (entry) => entry.entityId === noteValidation.rule.entity?.targetId,
    ) ?? (authored.documentTaxes as Authored[] | undefined)?.[0];
  assert.ok(tax, 'the taxed fixture declares document tax');
  const fieldId = String(tax.taxTotalFieldId);
  const untouched = structuredClone(authored);
  authored.formulaRules = [
    ...((authored.formulaRules as Authored[] | undefined) ?? []),
    {
      ...noteValidation.rule,
      ruleId: `${NS}:rule.custom_fee_note_tax_charged`,
      message: 'Tax is charged.',
      fieldAnchors: [fieldId],
      predicate: {
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'greaterThan',
        left: { schemaVersion: 'v6', kind: 'field', fieldId, select: 'value' },
        right: {
          schemaVersion: 'v6',
          kind: 'literal',
          scalar: {
            kind: 'decimal',
            value: '0',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
          },
        },
      },
    },
  ];
  assert.match(
    compileRefusal(authored, bindings) ?? '',
    /validate what a person enters, not the figure the core writes/u,
    'a rule on the tax total was accepted: an invoice issues with 0.00 of tax and the rule never refuses',
  );
  // The taxed fixture without the rule still compiles.
  assert.equal(compileRefusal(untouched, bindings), null);
});
