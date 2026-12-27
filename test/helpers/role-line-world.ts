/**
 * ROLE-LINE-1: a shop whose records link to the shared lists, each with a rule
 * that compares what is typed with a field of the linked record. Ana may do
 * everything; Ben holds roles of single companies, which see a shared list by
 * a tick only. Test words: no runtime code knows them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import {
  fieldComparisonValidationDraft,
  literalValidationDraft,
} from '../../packages/customization/src/validation-draft.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  entity,
  field,
  installed,
  JOB,
  MACHINE,
  relation,
  VISIT,
} from './role-reads-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';

type Row = Record<string, unknown>;
export const ARRIVAL = 'custom_arrivals';
export const GOODS = `${ARRIVAL}_lines`;
export const CALL = 'custom_calls';
export const PLACING = 'custom_placings';
export const SHIPMENT = 'custom_shipments';
export const PARCEL = `${SHIPMENT}_lines`;
export const PACKING = 'custom_packings';
export const PACKED = `${PACKING}_lines`;
export const OFFER = 'custom_offers';
/** A field the company added to items itself. */
export const GRADE = 'custom_item_grade';
export const BOOK = 'custom_price_books';
export const GRADING = 'custom_gradings';
export const QUOTE = 'custom_quotes';
export const PLAN = 'custom_plans';
/** The words of F1's rule, for a wrong unit or quantity. */
export const BASE_UNIT =
  "Enter a positive quantity in the selected item's base unit.";

const text = (label: string) => ({ label, type: 'text' });
const type = (
  label: string,
  fields: readonly unknown[] = [],
  companyOwnership = 'entityOwned',
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from: string, label: string, to: string, required = false) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required,
});
const lines = (local: string, label: string) => ({
  kind: 'addLineTable',
  entity: entity(local),
  label,
  fields: [text('Item said')],
});
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});

const targetOf = (authored: Row, local: string) => {
  const target = customizationTargets(
    catalogDefinition(authored as never) as never,
  ).validationTargets?.find((one) => one.entityId === entity(local));
  assert.ok(target, local);
  return target;
};
/** Never a unique field of the linked record: the go-live check cannot make its
 * examples of such a rule. What is typed in `from` stands against a field of the linked record. */
const against =
  (
    local: string,
    from: string,
    operator: string,
    through: string,
    other: string,
    message: string,
  ) =>
  (authored: Row) =>
    fieldComparisonValidationDraft(targetOf(authored, local), {
      fieldId: field(`${local}_${from}`),
      operator,
      relationId: relation(`${local}_${through}`),
      otherFieldId: field(other),
      message,
    });
/** F1's rule: the unit is the item's, and the quantity is above nothing. */
const baseUnit = (authored: Row) => {
  const unit = against(
    GOODS,
    'unit',
    'equal',
    'product',
    'item_base_unit',
    BASE_UNIT,
  )(authored);
  const above = literalValidationDraft(targetOf(authored, GOODS), {
    fieldId: field(`${GOODS}_received`),
    check: 'minimum',
    limit: '0',
    message: BASE_UNIT,
  }).rule.predicate;
  return {
    ...unit,
    rule: {
      ...unit.rule,
      fieldAnchors: [field(`${GOODS}_unit`), field(`${GOODS}_received`)],
      predicate: {
        kind: 'all' as const,
        schemaVersion: unit.rule.schemaVersion,
        terms: [
          unit.rule.predicate,
          { ...above, operator: 'greaterThan' } as never,
        ],
      },
    },
  };
};

export const lineChanges: readonly unknown[] = [
  {
    kind: 'changeSet',
    patches: [
      type('Arrivals'),
      {
        kind: 'addLineTable',
        entity: entity(ARRIVAL),
        label: 'Goods',
        fields: [
          { label: 'Received', type: 'decimal', scale: 2, required: true },
          { label: 'Unit', type: 'text', required: true },
        ],
      },
      link(GOODS, 'Product', 'item', true),
      type('Calls', [text('Name said')]),
      link(CALL, 'Customer', 'party'),
      type('Placings', [text('Name said')]),
      link(PLACING, 'Place', 'location'),
      type('Offers', [text('Item said'), cad('Price')]),
      link(OFFER, 'Product', 'item'),
      type('Gradings', [text('Grade said')]),
      link(GRADING, 'Product', 'item'),
      type('Quotes', [cad('At least')]),
      link(QUOTE, 'Offer', OFFER),
      // A button on a shipment packs its parcels: the lines are made by it.
      type('Shipments'),
      lines(SHIPMENT, 'Parcels'),
      link(PARCEL, 'Product', 'item'),
      type('Packings'),
      link(PACKING, 'Shipment', SHIPMENT),
      lines(PACKING, 'Packed'),
      link(PACKED, 'Product', 'item'),
      // A field the company added to items itself: no tick shows it.
      { kind: 'addField', entity: entity('item'), field: text('Grade') },
      type('Price books', [text('Code')], 'tenantShared'),
      type('Plans', [text('Code said')]),
      link(PLAN, 'Price book', BOOK),
      {
        kind: 'addField',
        entity: entity(VISIT),
        field: { label: 'Worth', type: 'decimal', scale: 2 },
      },
    ],
  },
  baseUnit,
  against(
    CALL,
    'name_said',
    'equal',
    'customer',
    'party_name',
    'That is not the name of this customer.',
  ),
  against(
    PLACING,
    'name_said',
    'equal',
    'place',
    'location_name',
    'That is not the name of this place.',
  ),
  against(
    OFFER,
    'item_said',
    'equal',
    'product',
    'item_name',
    'That is not the name of this product.',
  ),
  against(
    GRADING,
    'grade_said',
    'equal',
    'product',
    GRADE,
    'That is not the grade of this product.',
  ),
  against(
    PLAN,
    'code_said',
    'equal',
    'price_book',
    `${BOOK}_code`,
    'That is not the code of this price book.',
  ),
  against(
    PACKED,
    'item_said',
    'equal',
    'product',
    'item_name',
    'That is not the name of this product.',
  ),
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Pack',
    source: entity(SHIPMENT),
    target: {
      kind: 'create',
      entity: entity(PACKING),
      backLink: relation(`${PACKING}_shipment`),
      header: [
        { from: field(`${SHIPMENT}_name`), to: field(`${PACKING}_name`) },
      ],
      lines: {
        from: relation(`${PARCEL}_parent`),
        to: relation(`${PACKED}_parent`),
        map: [
          {
            from: field(`${PARCEL}_item_said`),
            to: field(`${PACKED}_item_said`),
          },
          {
            from: relation(`${PARCEL}_product`),
            to: relation(`${PACKED}_product`),
          },
        ],
      },
      repeat: 'eachPress',
    },
  },
  // The price of an offer starts from what the product costs, so who may not
  // read costs is not shown it (LOOKUP-KEEP-1).
  {
    kind: 'declareStartingValue',
    entity: entity(OFFER),
    fieldId: field(`${OFFER}_price`),
    from: `${relation(`${OFFER}_product`)} ${field('item_standard_cost_cad')}`,
  },
  against(
    QUOTE,
    'at_least',
    'lessThanOrEqual',
    'offer',
    `${OFFER}_price`,
    'The offer is lower than that.',
  ),
];

/** Rules that read what READ-SCOPE-1 can keep from a role. */
export const ownJobRule = against(
  VISIT,
  'worth',
  'lessThanOrEqual',
  'job',
  `${JOB}_value`,
  'A visit is worth no more than its job.',
);
export const hiddenPriceRule = against(
  JOB,
  'value',
  'lessThanOrEqual',
  'machine',
  `${MACHINE}_purchase_price`,
  'A job is worth no more than its machine.',
);

/** Everything a person of the shop is not shown by the reads of a role. */
const SHARED = [
  'item',
  'item_alias',
  'party',
  'party_address',
  'party_role',
  'location',
  BOOK,
];

/** 'succeeded', or the code and the words of the refusal. */
export async function saidOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return 'succeeded';
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return `${String(code)} ${message}`;
  }
}

export async function lineWorld(name: string, more: readonly unknown[] = []) {
  const w = await roleReadsWorldOf(
    name,
    installed((authored) => authored, [...lineChanges, ...more]),
  );
  const at = [w.tenant, w.environment];
  const grantsOfAna = (
    await w.admin.query<{ permission: string; resource: string }>(
      `SELECT DISTINCT g.permission_id AS permission, g.resource_id AS resource
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
      [...at, w.ana.principal],
    )
  ).rows;
  const definition = {
    entities: SHARED.map((one) => ({ entityId: entity(one) })),
  };
  /** Ben holds these roles and no other: all that Ana may do but read the
   * shared lists, each in one company, with its ticks. */
  const benHolds = async (
    ...roles: readonly {
      readonly company: string | null;
      readonly ticks?: readonly RoleChoice[];
      /** Shared types whose own read the role names. */
      readonly names?: readonly string[];
      /** False: not the reads that tell what things cost. */
      readonly costs?: boolean;
    }[]
  ) => {
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
      [...at, w.ben.principal],
    );
    for (const { company, ticks = [], names = [], costs = true } of roles) {
      const kept = [
        ...SHARED.filter((one) => !names.includes(one)),
        ...(costs ? [] : ['vendor_bill']),
      ].map((one) => `${NS}:permission.${one}_read`);
      const grants = [
        ...grantsOfAna
          .filter(({ permission }) => !kept.includes(permission))
          .map(({ permission, resource }) => [permission, resource] as const),
        ...roleChoiceGrants(definition, {
          applicationPermissions: [],
          choices: ticks,
        }),
      ];
      const role = randomUUID();
      await w.admin.query(
        `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, $3::uuid, 'staff-business:desk:' || $3::text)`,
        [...at, role],
      );
      await w.admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`,
        [
          ...at,
          role,
          grants.map(([permission]) => permission),
          grants.map(([, resource]) => resource),
        ],
      );
      await w.admin.query(
        `INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
        [...at, w.ben.principal, role, company],
      );
    }
  };
  /** The save of a new record by Ben, said: 'succeeded' or CODE sentence. */
  const benSaves = async (
    local: string,
    values: Row,
    links: Record<string, string> = {},
    company: string = COMPANY,
  ): Promise<string> => saidOf(w.made(local, values, links, w.ben, company));
  /** A record every company shares, made by Ana. */
  const sharedOne = async (local: string, values: Row) => {
    const recordId = randomUUID();
    const result = await w.invokeAs(w.ana, `${local}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [field(key), value]),
      ),
      relations: {},
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const pump = await sharedOne('item', {
    item_sku: 'PUMP-7',
    item_name: 'Fuel pump',
    item_base_unit: 'EA',
    item_standard_cost_cad: '52',
  });
  await w.invokeAs(w.ana, 'item_update', {
    recordId: pump,
    expectedRevision: 1,
    patch: { [field(GRADE)]: 'A2' },
  });
  return { ...w, benHolds, benSaves, sharedOne, pump };
}

export { COMPANY };
