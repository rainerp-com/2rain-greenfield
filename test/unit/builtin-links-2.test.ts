/**
 * BUILTIN-LINKS-2: a built-in company document is the SOURCE of a Raise, and
 * a link on it can carry a same-party rule.
 *
 * - Drop ship: "Order from supplier" on the built-in sales order raises one
 *   draft purchase order through the purchase order's own create, its lines
 *   copied (item and quantity). The shared catalog lists the pair; the screen
 *   form and the scripted AI drafter draft the same bytes; it applies and
 *   compiles. A built-in source never bills; a first-party type Customize
 *   does not extend (the payment) is still refused.
 * - The party rule: the existing validation kind compares the order's
 *   customer with its linked agreement's customer. The catalog offers the
 *   linked field on the built-in sales order; the form and the drafter draft
 *   the same rule; it compiles bound to create AND update (the witness model
 *   may give each example its own linked record, or none).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  documentGenerationProblem,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftDocumentGeneration,
  draftPatchFromRequest,
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
import {
  DROP,
  LINKS,
  PARTY_RULE_INPUT,
  dropShipChoice,
  dropShipField,
  linkTypes,
  salesOrderAgreementLink,
} from '../helpers/builtin-links-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Row = Record<string, unknown>;
const bytes = (value: unknown) => JSON.stringify(value);
const appBase = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const prepared = (member: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(member));
const apply = (on: Row, ...members: unknown[]) =>
  applyCustomizationPatches(on as never, members.map(prepared));
function applied(on: Row, ...members: unknown[]) {
  const outcome = apply(on, ...members);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return outcome as Extract<typeof outcome, { status: 'applied' }>;
}
function compiled(outcome: ReturnType<typeof applied>) {
  return compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as { status: string; diagnostics?: { rule: string }[] };
}
const compiles = (outcome: ReturnType<typeof applied>) => {
  const result = compiled(outcome);
  assert.equal(result.status, 'compiled', JSON.stringify(result.diagnostics));
};
const types = applied(appBase, linkTypes()).authored as Row;
const withField = applied(types, dropShipField()).authored as Row;
const linked = applied(types, salesOrderAgreementLink()).authored as Row;
const catalog = (on: Row) =>
  customizationTargets(normalizeApplicationPackage(on as never) as never);

function screen(targets: CustomizationTargets, drafted: unknown[]) {
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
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
    targets: () => Promise.resolve(targets),
  } as unknown as CustomizeScreenService;
  return (form: Record<string, string>) =>
    renderCustomizeScreen(service, 'http://local/?customize', {
      action: 'draft',
      ...form,
    });
}

function scripted(kind: string, input: unknown): DraftingModel {
  const answers = [
    { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'builtin-links-2-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: `c${String(index)}`,
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
}

test('the catalog lists the built-in sales order raising a purchase order, its lines copied, and no price', () => {
  const offered = catalog(withField).documentGenerations!.find(
    (t) => t.source === LINKS.salesOrder && t.entity === LINKS.purchaseOrder,
  );
  assert.ok(offered, 'the sales order is a listed source');
  assert.equal(offered.builtIn, true);
  const lines = offered.lineTables.find(
    (l) => l.from === DROP.salesLines && l.to === DROP.purchaseLines,
  )!;
  assert.deepEqual(
    lines.copies.map((c) => c.to).sort(),
    [
      LINKS.app('purchase_order_line_item_id'),
      LINKS.app('purchase_order_line_ordered_quantity'),
    ],
    'only the purchase order admission is offered: no unit price (cost) is ever filled',
  );
  assert.ok(
    offered.header
      .find((c) => c.to === LINKS.app('purchase_order_supplier_party_id'))
      ?.from.some((f) => f.id === DROP.supplierField),
    'the owner-added supplier field is a listed copy',
  );
  // Only company-scoped documents Customize extends are sources.
  const sources = new Set(
    catalog(withField)
      .documentGenerations!.filter((t) => !/:entity\.custom_/u.test(t.source))
      .map((t) => t.source),
  );
  for (const source of sources)
    assert.ok(
      [LINKS.salesOrder, LINKS.purchaseOrder].includes(source as never),
      `${source} is not a built-in source`,
    );
});

test('drop ship: the screen form and the scripted AI drafter draft the same button; it applies and compiles', async () => {
  const targets = catalog(withField);
  const drafted: unknown[] = [];
  const submit = screen(targets, drafted);
  const choice = dropShipChoice();
  const form: Record<string, string> = {
    kind: 'declareDocumentGeneration',
    raiseFrom: LINKS.salesOrder,
    creates: LINKS.purchaseOrder,
    label: String(choice.label),
    backLink: '',
    repeat: 'once',
    lines: `${DROP.salesLines} ${DROP.purchaseLines}`,
  };
  for (const pair of choice.copy as Row[])
    form[`copy ${String(pair.to)}`] = String(pair.from);
  for (const pair of (choice.copyLines as { copy: Row[] }).copy)
    form[`line ${DROP.salesLines} ${DROP.purchaseLines} ${String(pair.to)}`] =
      String(pair.from);
  const response = await submit(form);
  assert.equal(response.statusCode, 200, response.html);
  const proposal = await draftPatchFromRequest(
    scripted('declareDocumentGeneration', choice),
    'When a sales order is drop shipped, raise the purchase order to the supplier',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.equal(
    bytes(parseCustomizationPatch(drafted[0])),
    bytes(parseCustomizationPatch((proposal as { patch: unknown }).patch)),
  );
  const member = draftDocumentGeneration(targets.documentGenerations!, choice);
  const outcome = applied(withField, member);
  compiles(outcome);
  const generation = (outcome.authored.documentGenerations as Row[]).find(
    (g) => g.operationId === DROP.operation,
  )!;
  assert.equal(generation.sourceEntityId, LINKS.salesOrder);
  // Raised into a built-in document: a person confirms every press.
  assert.equal(
    (outcome.authored.operations as Row[]).find(
      (o) => o.operationId === DROP.operation,
    )!.confirmation,
    'humanRequired',
  );
  // The built-in sales order definition is untouched.
  assert.deepEqual(
    (outcome.authored.entities as Row[]).find(
      (e) => e.entityId === LINKS.salesOrder,
    ),
    (withField.entities as Row[]).find((e) => e.entityId === LINKS.salesOrder),
  );
});

test('a built-in source never bills, and a first-party type Customize does not extend is no source', () => {
  const member = draftDocumentGeneration(
    catalog(withField).documentGenerations!,
    dropShipChoice(),
  );
  // The shared binder (Customize apply and the compiler both call it).
  const problem = documentGenerationProblem(
    normalizeApplicationPackage(withField as never) as never,
    {
      schemaVersion: 'v6',
      operationId: DROP.operation,
      label: 'Bill sales order',
      sourceEntityId: LINKS.salesOrder,
      target: {
        kind: 'bill',
        documentEntityId: 'northstar.app:entity.customer_invoice',
        counterpartyRelationId: LINKS.salesOrderAgreement,
        currency: { code: 'CAD' },
        lines: {
          kind: 'relation',
          relationId: DROP.salesLines,
          amountFieldId: LINKS.app('sales_order_line_ordered_quantity'),
        },
        earned: { kind: 'pressDay' },
      },
    } as never,
  );
  assert.equal(
    problem,
    'Sales order cannot bill onto an invoice from a button; choose a record to create.',
  );
  const payment = apply(withField, {
    ...member,
    source: 'northstar.app:entity.customer_payment',
  });
  assert.equal(payment.status, 'refused');
  assert.match(
    (payment as { message: string }).message,
    /Choose a company-owned record type you built as the record to raise from\./u,
  );
});

test('the party rule: the catalog offers the agreement customer through the link on the built-in sales order; form and drafter agree; it compiles on create and update', async () => {
  const targets = catalog(linked);
  const target = targets.validationTargets!.find(
    (t) => t.entityId === LINKS.salesOrder,
  )!;
  assert.ok(
    target.relatedFields?.some(
      (f) =>
        f.relationId === LINKS.salesOrderAgreement &&
        f.fieldId === LINKS.custom('agreement_customer_id'),
    ),
    'the linked customer is offered',
  );
  const drafted: unknown[] = [];
  const response = await screen(
    targets,
    drafted,
  )({
    kind: 'addValidation',
    entity: LINKS.salesOrder,
    check: 'compareFields',
    fieldId: PARTY_RULE_INPUT.fieldId,
    operator: PARTY_RULE_INPUT.operator,
    otherField: `${PARTY_RULE_INPUT.relationId}/${PARTY_RULE_INPUT.otherFieldId}`,
    message: PARTY_RULE_INPUT.message,
  });
  assert.equal(response.statusCode, 200, response.html);
  const proposal = await draftPatchFromRequest(
    scripted('addValidation', {
      kind: 'addValidation',
      entity: LINKS.salesOrder,
      validation: { check: 'compareFields', ...PARTY_RULE_INPUT },
    }),
    "Refuse a sales order linked to another customer's agreement",
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  const rule = fieldComparisonValidationDraft(target, PARTY_RULE_INPUT);
  assert.equal(bytes(drafted[0]), bytes(rule));
  assert.equal(
    bytes(parseCustomizationPatch((proposal as { patch: unknown }).patch)),
    bytes(parseCustomizationPatch(rule)),
  );
  assert.equal(rule.rule.ruleId, DROP.partyRule);
  assert.deepEqual(
    [...rule.rule.boundOperationIds].sort(),
    [
      'northstar.app:operation.sales_order_create',
      'northstar.app:operation.sales_order_update',
    ],
    'checked on create and on every edit of the customer',
  );
  compiles(applied(linked, rule));
});

test('an equality with a linked field on an owner record compiles bound to update (it did not before: one linked record cannot witness both)', () => {
  const release = 'northstar.app:entity.custom_release';
  const on = applied(types, {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Release',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Customer', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: release,
        label: 'Agreement',
        target: LINKS.agreement,
        required: false,
      },
    ],
  }).authored as Row;
  const target = catalog(on).validationTargets!.find(
    (t) => t.entityId === release,
  )!;
  const rule = fieldComparisonValidationDraft(target, {
    fieldId: 'northstar.app:field.custom_release_customer',
    operator: 'equal',
    otherFieldId: LINKS.custom('agreement_customer_id'),
    relationId: 'northstar.app:relation.custom_release_agreement',
    message: 'Another customer.',
  });
  assert.equal(rule.rule.boundOperationIds.length, 2);
  compiles(applied(on, rule));
});

test('the payment link: a record type you built links to the built-in customer payment (optional), and the payment itself stays closed to links', () => {
  const payment = 'northstar.app:entity.customer_payment';
  const targets = catalog(types);
  assert.ok(
    targets.linkTargets?.some((t) => t.entityId === payment),
    'the payment is a listed link target',
  );
  const outcome = applied(types, {
    kind: 'addLink',
    entity: LINKS.agreement,
    label: 'Deposit',
    target: payment,
    required: false,
  });
  compiles(outcome);
  // A link ON the payment (K04's direction) would add a column to a record
  // the receivables capability writes as a whole (plan §10.6): refused.
  const on = apply(types, {
    kind: 'addLink',
    entity: payment,
    label: 'Agreement',
    target: LINKS.agreement,
    required: false,
  });
  assert.notEqual(on.status, 'applied');
});

/**
 * Review S1 (owner ruling 1): a button never copies a line quantity without
 * its unit. The purchase order line counts in the item's own unit, so the
 * drop-ship button carries the unit check its press runs (`lines.unit`,
 * derived from both modules, never chosen by hand); a target line that holds
 * a unit takes the unit with the quantity.
 */
test('a raised line keeps its unit: the drop-ship press checks each line against its item; a quantity never travels without its item or unit', () => {
  const targets = catalog(withField);
  const outcome = applied(
    withField,
    draftDocumentGeneration(targets.documentGenerations!, dropShipChoice()),
  );
  compiles(outcome);
  const generation = (outcome.authored.documentGenerations as Row[]).find(
    (g) => g.operationId === DROP.operation,
  )!;
  const target = generation.target as {
    lines: { map: Row[]; unit?: unknown } & Row;
  } & Row;
  assert.deepEqual(target.lines.unit, {
    fromFieldId: LINKS.app('sales_order_line_unit_id'),
    itemFieldId: LINKS.app('sales_order_line_item_id'),
    baseUnitFieldId: LINKS.app('item_base_unit'),
  });
  const def = normalizeApplicationPackage(outcome.authored as never) as never;
  const problem = (decl: unknown) =>
    documentGenerationProblem(def, decl as never);
  const bare = Object.fromEntries(
    Object.entries(target.lines).filter(([key]) => key !== 'unit'),
  );
  assert.equal(
    problem({ ...generation, target: { ...target, lines: bare } }),
    "Order from supplier must check each line's unit as Purchase order declares.",
    'a hand-made declaration that copies the bare number is refused',
  );
  assert.match(
    problem({
      ...generation,
      target: {
        ...target,
        lines: {
          ...target.lines,
          map: target.lines.map.filter(
            (p) => p.from !== LINKS.app('sales_order_line_item_id'),
          ),
        },
      },
    }) ?? '',
    // The purchase line requires its item, so the required-field rule names
    // it first; either way the quantity never travels without its item.
    /Item id/u,
    'a quantity copied without its item is refused',
  );
  // A target line that holds a unit takes it with the quantity (a sales
  // order raising a sales order: 2 CS stays 2 CS).
  const line = (local: string) => LINKS.app(`sales_order_line_${local}`);
  const repeat = (map: { from: string; to: string }[]) => ({
    schemaVersion: 'v6',
    operationId: DROP.operation,
    label: 'Repeat order',
    sourceEntityId: LINKS.salesOrder,
    gateStateIds: ['northstar.app:state.sales_order_released'],
    target: {
      kind: 'create',
      entityId: LINKS.salesOrder,
      stampFieldIds: [LINKS.app('sales_order_order_date')],
      header: [
        {
          from: LINKS.app('sales_order_customer_party_id'),
          to: LINKS.app('sales_order_customer_party_id'),
        },
        {
          from: LINKS.app('sales_order_currency'),
          to: LINKS.app('sales_order_currency'),
        },
      ],
      lines: {
        fromRelationId: DROP.salesLines,
        toRelationId: DROP.salesLines,
        map,
      },
      repeat: 'once',
    },
  });
  const copy = (...locals: string[]) =>
    locals.map((l) => ({ from: line(l), to: line(l) }));
  assert.match(
    problem(repeat(copy('item_id', 'ordered_quantity', 'unit_price'))) ?? '',
    // The sales line requires its unit, so the required-field rule names it.
    /\bUnit\b/u,
    'a quantity copied into a line that holds a unit takes its unit',
  );
  assert.equal(
    problem(
      repeat(copy('item_id', 'unit_id', 'ordered_quantity', 'unit_price')),
    ),
    null,
    'with its unit the quantity is copied as it is: no press-time conversion',
  );
});

/** Owner ruling 4: the supplier is picked by name, never a pasted ID. */
test('the drop-ship supplier is chosen with the ordinary record picker; the form and the drafter draft the same field', async () => {
  const editorField = (authored: Row) =>
    (authored.surfaces as Row[])
      .flatMap(
        (s) =>
          ((s.documentEditor as Row | undefined)?.headerFields as
            Row[] | undefined) ?? [],
      )
      .find((f) => f.fieldId === DROP.supplierField);
  assert.deepEqual(editorField(withField)?.reference, {
    queryId: 'northstar.app:query.party_list',
    getQueryId: 'northstar.app:query.party_get',
    labelFieldIds: ['northstar.app:field.party_name'],
  });
  compiles(applied(types, dropShipField()));
  const targets = catalog(types);
  const drafted: unknown[] = [];
  const response = await screen(
    targets,
    drafted,
  )({
    kind: 'addField',
    entity: LINKS.salesOrder,
    field_1_label: 'Drop ship supplier',
    field_1_type: 'text',
    field_1_pickFrom: 'northstar.app:entity.party',
  });
  assert.equal(response.statusCode, 200, response.html);
  const proposal = await draftPatchFromRequest(
    scripted('addField', dropShipField()),
    'Add a drop ship supplier to sales orders, chosen from my parties',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.equal(
    bytes(parseCustomizationPatch(drafted[0])),
    bytes(parseCustomizationPatch((proposal as { patch: unknown }).patch)),
  );
  assert.equal(
    bytes(parseCustomizationPatch(drafted[0])),
    bytes(parseCustomizationPatch(dropShipField())),
  );
  for (const [member, why] of [
    [
      {
        ...dropShipField(),
        field: { label: 'Supplier count', type: 'number' },
      },
      'a number',
    ],
    [
      { ...dropShipField(), entity: LINKS.agreement },
      'a record with no document editor',
    ],
  ] as const) {
    const refused = apply(types, member);
    assert.equal(refused.status, 'refused', why);
    assert.match(
      (refused as { message: string }).message,
      /A record picker fills a text field on the header of a record entered in a document editor/u,
      why,
    );
  }
});
