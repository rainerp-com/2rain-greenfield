import { isOpenItemIssue } from '../../packages/canonical-model/src/open-item.js';
/**
 * BILLING-SUPPLY-SEAM: a drafted line carries every classification its
 * document type declares, its posting role and its tax code, declared per
 * component in `bindings.drafts.lines` and written through the document
 * core's supply API. Compile refusals (billingDraftProblem), the supply
 * API's own refusals (suppliedLineCells, before any write) and the reader
 * rung. Each assertion message names the silent harm its removal would let
 * through (rule 8; test/evidence/BILLING-SUPPLY-SEAM.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_DRAFT_LINES_READER,
  BILLING_DRAFT_READER,
  billingReleaseMismatch,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindOpenItems } from '../../packages/canonical-model/src/open-item.js';
import { billingBindingProblem } from '../../packages/compiler/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { billingPlanDigest } from '../../packages/postgres-provider/src/billing-quote.js';
import {
  suppliedLineCells,
  type OpenItemIssueBinding,
} from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import {
  billingDraftsAuthored,
  WAIVER,
  WEEKLY_PLAN,
  type BillingDraftsOptions,
} from '../helpers/billing-drafts-fixture.js';
import {
  compileOpenItems,
  line,
  NOTE,
  type Authored,
} from '../helpers/open-item-fixture.js';
import { field } from '../helpers/role-binding-fixture.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
const CODE_FIELD = field('agreement_customer_code');
const taxed = {
  tax: 'receivable',
  waiver: true,
  lines: [
    { componentId: 'time', taxCode: { code: 'TEST-GST' } },
    { componentId: WAIVER, taxCode: { fieldId: CODE_FIELD } },
  ],
} as const satisfies BillingDraftsOptions;
const posted = {
  posting: true,
  waiver: true,
  lines: [
    { componentId: 'time', roleId: role('revenue') },
    { componentId: WAIVER, roleId: role('other_income') },
  ],
} as const satisfies BillingDraftsOptions;

const definitionOf = (authored: Authored) =>
  normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  } as never);
/** The plan's binding problem, after an edit of the authored package. */
function problem(
  options: BillingDraftsOptions,
  edit: (authored: Authored) => void = () => undefined,
) {
  const { authored } = billingDraftsAuthored(options);
  edit(authored);
  return billingBindingProblem(definitionOf(authored) as never);
}
const refusal = (message: string) => `BILLING_DRAFT_TARGET_INVALID: ${message}`;

test('BILLING-SUPPLY-SEAM: a plan declaring every classification compiles, and claims the draft-lines reader', () => {
  for (const options of [taxed, posted]) {
    const { authored, bindings } = billingDraftsAuthored(options);
    const compiled = compileOpenItems(authored, bindings);
    assert.ok(
      compiled.status === 'compiled',
      JSON.stringify(
        compiled.status === 'compiled' ? [] : compiled.diagnostics,
      ),
    );
    const plans = definitionOf(authored).billingPlans;
    assert.equal(
      billingReleaseTerms(plans).floor,
      BILLING_DRAFT_LINES_READER,
      'an older reader would serve drafts.lines unnamed (rule 13)',
    );
  }
  assert.equal(
    billingReleaseTerms(
      definitionOf(billingDraftsAuthored().authored).billingPlans,
    ).floor,
    BILLING_DRAFT_READER,
    'a plan without drafts.lines keeps its earlier reader',
  );
  assert.equal(
    billingReleaseMismatch(undefined, {}, BILLING_DRAFT_LINES_READER),
    true,
    'a release without plans never claims the draft-lines reader',
  );
});

test('SALES-TAX-T3A: a charge without a tax code compiles; Issue asks for it', () => {
  for (const options of [
    { tax: 'receivable' } as const,
    { ...taxed, lines: [taxed.lines[0]] },
  ]) {
    const { authored, bindings } = billingDraftsAuthored(options);
    assert.equal(compileOpenItems(authored, bindings).status, 'compiled');
  }
});

test('BILLING-SUPPLY-SEAM: the compiler refuses a drafted line that would leave a classification blank, foreign or unstorable', () => {
  const cases: readonly [
    string,
    BillingDraftsOptions,
    ((authored: Authored) => void) | undefined,
    string,
    string,
  ][] = [
    [
      'a literal outside the catalog grammar',
      {
        ...taxed,
        lines: [
          { componentId: 'time', taxCode: { code: 'gst' } },
          taxed.lines[1],
        ],
      },
      undefined,
      'a literal tax code is a catalog code',
      'a lower-case code would be written and refused by every Generate',
    ],
    [
      'a code field of the document instead of the billed record',
      {
        ...taxed,
        lines: [
          taxed.lines[0],
          { componentId: WAIVER, taxCode: { fieldId: line('item') } },
        ],
      },
      undefined,
      'a tax code field is an active text field of the billed record',
      'the tax code would be read from outside the billed record (wrong source)',
    ],
    [
      'a stored code the evidence query does not select',
      {
        ...taxed,
        lines: [
          taxed.lines[0],
          {
            componentId: WAIVER,
            taxCode: { fieldId: field('agreement_private_code') },
          },
        ],
      },
      (authored) => {
        const stored = authored.fields.find(
          (f: Authored) => f.fieldId === CODE_FIELD,
        )!;
        authored.fields.push({
          ...stored,
          fieldId: field('agreement_private_code'),
          presence: 'optional',
          orderKey: stored.orderKey + 1,
        });
      },
      'a tax code field is selected by the billing evidence query',
      'the draft would disclose a stored field outside the authorized query',
    ],
    [
      'a code on an untaxed type',
      {
        lines: [{ componentId: 'time', taxCode: { code: 'TEST-GST' } }],
      },
      undefined,
      'a tax code needs a taxed document type',
      'a declared code would be silently dropped on an untaxed document',
    ],
    [
      'a posting type with no declared roles',
      { posting: true, waiver: true },
      undefined,
      'every component names a posting role the document type allows',
      'every component would be booked to one role (damage booked as rent)',
    ],
    [
      'a control role',
      {
        ...posted,
        lines: [
          posted.lines[0],
          { componentId: WAIVER, roleId: role('receivable') },
        ],
      },
      undefined,
      'every component names a posting role the document type allows',
      'a control role would be supplied to a revenue line',
    ],
    [
      'a role on a type with no line role field',
      { lines: [{ componentId: 'time', roleId: role('revenue') }] },
      undefined,
      'a posting role needs a line role field on the document type',
      'a declared role would be silently dropped and booked to the default',
    ],
    [
      'an unknown component',
      {
        ...posted,
        lines: [
          ...posted.lines,
          { componentId: 'fuel', roleId: role('revenue') },
        ],
      },
      undefined,
      'each drafted line names one distinct plan component',
      'a declaration for no component would be silently ignored',
    ],
    [
      'a repeated component',
      { ...posted, lines: [...posted.lines, posted.lines[1]] },
      undefined,
      'each drafted line names one distinct plan component',
      'two roles for one component would be resolved by order',
    ],
    [
      'a default on the line role field',
      posted,
      (authored) => {
        const entry = (authored.fields as Authored[]).find(
          (f) => f.fieldId === line('item'),
        )!;
        entry.defaultSemantics = 'declaredDefault';
        entry.defaultValue = {
          kind: 'textValue',
          schemaVersion: 'v6',
          value: role('revenue'),
        };
      },
      'a supplied line classification has no default',
      'the activation backfill would fill a blank role without a revision bump, past the issue fence',
    ],
    [
      'a default on the line tax code field',
      taxed,
      (authored) => {
        const entry = (authored.fields as Authored[]).find(
          (f) => f.fieldId === line('tax_code'),
        )!;
        entry.defaultSemantics = 'declaredDefault';
        entry.defaultValue = {
          kind: 'textValue',
          schemaVersion: 'v6',
          value: 'TEST-GST',
        };
      },
      'a supplied line classification has no default',
      'the activation backfill would tax a blank line without a revision bump, past the issue fence',
    ],
  ];
  for (const [name, options, edit, message, harm] of cases)
    assert.equal(problem(options, edit), refusal(message), `${name}: ${harm}`);
  assert.equal(problem(taxed), undefined, 'the taxed plan must compile');
  assert.equal(problem(posted), undefined, 'the posting plan must compile');
});

test('BILLING-SUPPLY-SEAM: supplied lines refuse each exemption default', () => {
  for (const [name, value] of [
    ['exemption_reason', 'Resale'],
    ['exempt_components', 'ca.gst'],
  ] as const) {
    assert.equal(
      problem(taxed, (authored) => {
        const field = authored.fields.find(
          (f: Authored) => f.fieldId === line(name),
        )!;
        field.defaultSemantics = 'declaredDefault';
        field.defaultValue = { kind: 'textValue', schemaVersion: 'v6', value };
      }),
      refusal('a supplied line classification has no default'),
      `a default on ${name} could exempt a supplied line at revision 1`,
    );
  }
});

test('BILLING-SUPPLY-SEAM: pricing identity survives a change to draft classifications', () => {
  const { authored } = billingDraftsAuthored({ waiver: true });
  const plan = authored.billingPlans.find(
    (p: Authored) => p.id === WEEKLY_PLAN,
  )!;
  const withLines = (lines: BillingDraftsOptions['lines']) => ({
    ...plan,
    bindings: { ...plan.bindings, drafts: { ...plan.bindings.drafts, lines } },
  });
  // The digest this plan produced before drafts.lines entered pricing.
  const original =
    '71abb22b711ed9969ee8248b00f5c4981b9da472dd677e7437c5b4e0eb213175';
  assert.equal(compileRatePlan(plan).digest, original);
  for (const lines of [posted.lines, taxed.lines]) {
    const classified = compileRatePlan(withLines(lines));
    assert.equal(
      classified.digest,
      original,
      'draft roles and codes must reuse the published prices',
    );
    assert.notEqual(
      billingPlanDigest(classified.plan),
      original,
      'the charge set records the full plan that supplied its lines',
    );
  }
  assert.notEqual(
    compileRatePlan({ ...plan, schedule: { kind: 'fixedDays', days: 14 } })
      .digest,
    original,
  );
});

/** The fee note's compiled issue binding in one fixture. */
function issueOf(options: BillingDraftsOptions): OpenItemIssueBinding {
  const { authored } = billingDraftsAuthored(options);
  const bound = bindOpenItems(definitionOf(authored) as never);
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const found = [...bound.binding.operations.values()].find(
    (b) => isOpenItemIssue(b) && b.item.entityId === NOTE,
  );
  assert.ok(isOpenItemIssue(found));
  return found;
}

test('BILLING-SUPPLY-SEAM: the supply API refuses a role or code the type cannot take, before any write', () => {
  const posting = issueOf({ posting: true });
  const tax = issueOf({ tax: 'receivable' });
  const plain = issueOf({});
  const reason = (fn: () => unknown) => {
    try {
      fn();
      return 'written';
    } catch (error) {
      return (error as Error).message;
    }
  };
  assert.deepEqual(
    suppliedLineCells(posting, { roleId: role('other_income') }),
    [{ fieldId: line('item'), value: role('other_income') }],
    'the role must be written to the line role field (damage booked as rent)',
  );
  assert.equal(
    reason(() => suppliedLineCells(posting, { roleId: role('receivable') })),
    'openItem.supplyRoleInvalid',
    'a control role must never be supplied to a line',
  );
  assert.equal(
    reason(() => suppliedLineCells(posting, {})),
    'openItem.supplyRoleInvalid',
    'an absent role must refuse at supply, never be written blank',
  );
  assert.equal(
    reason(() => suppliedLineCells(plain, { roleId: role('revenue') })),
    'openItem.supplyRoleUnbound',
    'a role the type cannot store must refuse, never be dropped to the default',
  );
  assert.deepEqual(
    suppliedLineCells(tax, { taxCode: 'TEST-GST' }),
    [{ fieldId: line('tax_code'), value: 'TEST-GST' }],
    'the code must be written exactly to the line tax code field',
  );
  // SALES-TAX-T3A: a charge that names none leaves the cell blank, and Issue
  // stops at that line by name (test/postgres/sales-tax-live.test.ts).
  assert.deepEqual(suppliedLineCells(tax, {}), [
    { fieldId: line('tax_code'), value: null },
  ]);
  for (const code of ['', 'GST ', 'gst'])
    assert.equal(
      reason(() => suppliedLineCells(tax, { taxCode: code })),
      'openItem.supplyTaxCodeMissing',
      `a taxed line with code ${JSON.stringify(code)} must refuse (a mangled code)`,
    );
  assert.equal(
    reason(() => suppliedLineCells(plain, { taxCode: 'TEST-GST' })),
    'openItem.supplyTaxCodeUnbound',
    'a code the type cannot store must refuse, never be dropped',
  );
  assert.deepEqual(suppliedLineCells(plain, {}), []);
});
