import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { UNIT, UNIT_LINK } from './ledger-cost-object-fixture.js';
import {
  CREDIT,
  CREDIT_LINES,
  NOTE,
  NOTE_LINES,
  openItemAuthored,
} from './open-item-fixture.js';

/**
 * SHOP-RESULT-1A: the papers of job-months-world, with a list of shops and the
 * owner's “Result by...” over them. A shop is only an example: the same kind
 * serves a department of an office or the depot of a hire firm. No database: a
 * unit test may use it (`result-marks-world.ts` starts one).
 */
export const NS = 'northstar.app:';
export const SHOP = `${NS}entity.custom_shop`;
export const JOURNAL = `${NS}entity.bookkeeping_draft`;
export const POST_JOURNAL = `${NS}operation.bookkeeping_draft_post`;
const link = (name: string) => `${NS}relation.custom_${name}`;
export const DEPARTMENT = `${NS}entity.custom_department`;
export const BILL_DEPARTMENT = link('fee_note_department');
/** The links a paper gives its shop by. */
export const BILL_SHOP = link('fee_note_shop');
export const LINE_SHOP = link('fee_note_lines_shop');
export const CREDIT_SHOP = link('credit_note_shop');
export const CREDITED = link('credit_note_invoice');
export const CREDITED_LINE = link('credit_note_lines_invoice_line');
export const JOURNAL_SHOP = link('bookkeeping_draft_shop');
export const JOURNAL_LINE_SHOP = link('bookkeeping_draft_line_shop');

/**
 * `bill`: bills that can run over months; `months`: invoices that can, with a
 * credit note that names one; `lines`: plain invoices with a credit note that
 * takes back their lines. `plain` leaves the kind out: nothing else differs.
 */
export type Papers = 'bill' | 'months' | 'lines';

/** “Result by: Shop”, as its form drafts it. */
export const resultByShop = (papers: Papers) => ({
  kind: 'declareResultMark',
  entity: SHOP,
  name: 'Shop',
  sources: [
    BILL_SHOP,
    LINE_SHOP,
    // A credit of invoice lines follows its invoice and has no link.
    ...(papers === 'lines' ? [] : [CREDIT_SHOP]),
    JOURNAL,
  ],
});

export function markedDesign(
  papers: Papers,
  plain = false,
  /** ONE-SHOP-ROLE-1: whom the papers are made out to, when no account. */
  counterparty?: string,
) {
  const made = openItemAuthored({
    ...(counterparty !== undefined && { counterparty }),
    posting: true,
    ...(papers === 'bill'
      ? { payable: true, spreadCosts: 'prepaid_expense' as const }
      : papers === 'months'
        ? { recognition: 'periods' as const }
        : {}),
    extraPatches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: POST_JOURNAL,
      },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Unit', target: UNIT },
      {
        kind: 'addRecordType',
        label: 'Shop',
        companyOwnership: 'entityOwned',
        fields: [
          { type: 'text', label: 'Name' },
          { type: 'text', label: 'Address' },
        ],
      },
      { kind: 'addLink', entity: NOTE, label: 'Shop', target: SHOP },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Shop', target: SHOP },
      { kind: 'addLink', entity: CREDIT, label: 'Shop', target: SHOP },
      // A list every company shares, for a second kind on the bills.
      ...(papers === 'bill'
        ? [
            {
              kind: 'addRecordType',
              label: 'Department',
              companyOwnership: 'tenantShared',
              fields: [{ type: 'text', label: 'Name' }],
            },
            {
              kind: 'addLink',
              entity: NOTE,
              label: 'Department',
              target: DEPARTMENT,
            },
          ]
        : []),
      ...(papers === 'lines'
        ? [
            {
              kind: 'addLink',
              entity: CREDIT,
              label: 'Invoice',
              target: NOTE,
              required: true,
            },
            {
              kind: 'addLink',
              entity: CREDIT_LINES,
              label: 'Invoice line',
              target: NOTE_LINES,
              required: true,
            },
          ]
        : []),
    ],
  });
  const { authored } = made;
  for (const rule of authored.openItemPostings as {
    openItemEntityId: string;
    counterRole: { allowedRoleIds: string[]; costObjectLink?: string };
  }[]) {
    if (rule.openItemEntityId !== NOTE) continue;
    if (papers === 'lines')
      // A credit takes back lines of the one account they went to.
      Object.assign(rule, {
        counterRole: {
          defaultRoleId: 'northstar.ledger:role.revenue',
          allowedRoleIds: ['northstar.ledger:role.revenue'],
        },
      });
    else rule.counterRole.costObjectLink = link('fee_note_lines_unit');
    if (papers === 'bill')
      rule.counterRole.allowedRoleIds = [
        ...rule.counterRole.allowedRoleIds,
        'northstar.ledger:role.fixed_asset',
      ];
  }
  if (papers === 'lines')
    (authored.openItems as { entityId: string }[]).find(
      (item) => item.entityId === CREDIT,
    )!['credits' as never] = {
      invoiceRelationId: CREDITED,
      lineRelationId: CREDITED_LINE,
    } as never;
  if (plain) return made;
  const applied = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(resultByShop(papers)),
    ...(papers === 'bill'
      ? [
          CustomizationPatchSchema.parse({
            kind: 'declareResultMark',
            entity: DEPARTMENT,
            name: 'Department',
            sources: [BILL_DEPARTMENT],
          }),
        ]
      : []),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { authored: applied.authored, bindings: made.bindings };
}
