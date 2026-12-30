/**
 * ROLE-SHARED-2: what a company made in Customize, all of it unknown to the
 * code: shared lists of its own (insurers; underwriters with their branches;
 * adjusters, who need a region), a claim of one company that names them, and
 * on its contacts a field and a link of its own.
 */
import type { SharedPressList } from '../../packages/canonical-model/src/index.js';
import { CONTACT_PRESS_LIST } from '../../packages/canonical-model/src/index.js';

const NS = 'northstar.app:';
const entity = (local: string) => `${NS}entity.${local}`;
const field = (local: string) => `${NS}field.${local}`;
const text = (label: string, required = false) => ({
  label,
  type: 'text',
  ...(required && { required }),
});
const type = (
  label: string,
  companyOwnership: string,
  fields: readonly object[],
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [text('Name', true), ...fields],
});
const link = (of: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(to),
});

/** A role this company keeps from three actions, whatever it ticks. */
export const HELD_BACK = 'held-back';
const heldBackFrom = (operation: string) => ({
  kind: 'narrowPermission',
  roleKey: HELD_BACK,
  target: { kind: 'operation', id: `${NS}operation.${operation}` },
});

export const sharedDesign: readonly object[] = [
  type('Insurer', 'tenantShared', [text('Phone'), text('Region')]),
  link('custom_insurer', 'Price list', 'custom_account'),
  type('Underwriter', 'tenantShared', [text('Region')]),
  {
    kind: 'addLineTable',
    entity: entity('custom_underwriter'),
    label: 'Branches',
    fields: [text('City'), text('Area')],
  },
  {
    kind: 'declareStartingValue',
    entity: entity('custom_underwriter_lines'),
    fieldId: field('custom_underwriter_lines_area'),
    from: `${NS}relation.custom_underwriter_lines_parent ${field('custom_underwriter_region')}`,
  },
  type('Adjuster', 'tenantShared', [text('Region', true)]),
  type('Claim', 'entityOwned', []),
  link('custom_claim', 'Insurer', 'custom_insurer'),
  link('custom_claim', 'Underwriter', 'custom_underwriter'),
  // Work of one company for a contact: it makes that company use the contact.
  type('Order', 'entityOwned', []),
  {
    ...link('custom_order', 'Customer', 'party'),
    recipientScope: 'tenantShared',
  },
  {
    kind: 'addField',
    entity: entity('party'),
    field: text('Region'),
  },
  link('party', 'Price list', 'custom_account'),
  heldBackFrom('party_update'),
  heldBackFrom('party_role_create'),
  heldBackFrom('bookkeeping_bank_match'),
  // Asks for a field the role does not fill in, and only in some cases.
  {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId:
        'northstar.app:rule.custom_custom_insurer_region_when_156aa846883d',
      targetId: 'northstar.app:entity.custom_insurer',
      boundOperationIds: [
        'northstar.app:operation.custom_insurer_create',
        'northstar.app:operation.custom_insurer_update',
      ],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'An insurer without a phone needs a region.',
      fieldAnchors: ['northstar.app:field.custom_insurer_region'],
      predicate: {
        schemaVersion: 'v6',
        kind: 'any',
        terms: [
          {
            schemaVersion: 'v6',
            kind: 'not',
            term: {
              schemaVersion: 'v6',
              kind: 'not',
              term: {
                schemaVersion: 'v6',
                kind: 'required',
                operand: {
                  schemaVersion: 'v6',
                  kind: 'field',
                  fieldId: 'northstar.app:field.custom_insurer_phone',
                  select: 'value',
                },
              },
            },
          },
          {
            schemaVersion: 'v6',
            kind: 'required',
            operand: {
              schemaVersion: 'v6',
              kind: 'field',
              fieldId: 'northstar.app:field.custom_insurer_region',
              select: 'value',
            },
          },
        ],
      },
    },
    whenThen: true,
  },
];

/** What the tick may write in this company: contacts, and its own lists. */
export const sharedDesignList: SharedPressList = {
  ...CONTACT_PRESS_LIST,
  custom_insurer: {
    create: { custom_insurer_name: true, custom_insurer_phone: true },
    update: { custom_insurer_name: true },
  },
  custom_underwriter: { update: { custom_underwriter_name: true } },
  custom_underwriter_lines: {
    within: 'custom_underwriter_lines_parent',
    create: {
      custom_underwriter_lines_city: true,
      custom_underwriter_lines_line_number: true,
    },
  },
  custom_adjuster: { create: { custom_adjuster_name: true } },
};
