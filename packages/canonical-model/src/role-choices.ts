/**
 * ROLE-CHOICES-1: what a company ticks on a role of its own, beside the
 * permissions the role names: whole records of the lists every company
 * shares, stock taken without seeing its cost, files, and figures in reports.
 *
 * Every tick is off until the company sets it. A tick becomes ordinary grants
 * of the role's version (migration 0301, `staff_choice_grants`; the function
 * `roleChoiceGrants` below is its twin, compared by a test), so it is held in
 * one company, given by an assignment and lost at the go-live that takes it
 * away, as every permission is.
 *
 * This file is the one list of what a shared record shows. A field that is not
 * listed stays hidden: an item's standard costs, and every field the company
 * added itself, which could hold a bank account.
 */
import { compareCodeUnits } from './diagnostics.js';
import {
  documentPaperPermission,
  documentSendPermission,
} from './documents.js';
import costInputs from './stock-cost-inputs.json' with { type: 'json' };
import { isItemEntity, standardCostFieldIds } from './item-costs.js';

type Json = unknown;

export const ROLE_CHOICES = [
  'addFiles',
  'customers',
  'items',
  'locations',
  'makePapers',
  'openFiles',
  'reportFigures',
  'sendPapers',
  'takeStock',
] as const;
export type RoleChoice = (typeof ROLE_CHOICES)[number];

/** An older runtime would drop the ticks from the roles it shows and reviews. */
export const ROLE_CHOICES_OPERATION_READER = 226;
/** ROLE-PDF-1: nor would one below this rung know the tick for papers. */
export const ROLE_PAPERS_OPERATION_READER = 261;
/** ROLE-SEND-1: nor the tick for sending them to customers. */
export const ROLE_SENDS_OPERATION_READER = 262;

const MARK = 'northstar.roles:permission.';
/** Stock at cost, taken and put back by a person who is not shown the cost. */
export const STOCK_COST_UNSEEN_PERMISSION_ID = `${MARK}stock_cost_unseen`;
export const STOCK_COST_UNSEEN_RESOURCE_ID =
  'northstar.roles:scope.stock-cost' as const;

const COST_SOURCES: ReadonlySet<string> = new Set(
  Object.values(costInputs.sources).map((source) => source.family),
);
/** A type whose read is asked only to work out what taken stock cost. */
export const isStockCostSource = (entityId: string): boolean =>
  COST_SOURCES.has(entityId.split(':entity.')[1] ?? '');

/** The record types a list tick opens, each with the fields it shows. */
const SHARED_LISTS = {
  customers: {
    party: [
      'party_number',
      'party_name',
      'party_contact_summary',
      'party_default_currency',
      'party_payment_terms',
      'party_default_salesperson_party_id',
      'party_default_ship_to_address_id',
      'party_default_tax_code_id',
      'party_credit_limit',
      'party_credit_hold',
    ],
    party_address: [
      'party_address_label',
      'party_address_recipient',
      'party_address_street',
      'party_address_city',
      'party_address_region',
      'party_address_postal_code',
      'party_address_country',
    ],
    party_role: ['party_role_kind', 'party_role_status'],
  },
  items: {
    item: [
      'item_sku',
      'item_name',
      'item_description',
      'item_base_unit',
      'item_price_cad',
      'item_price_usd',
      'item_price_eur',
      'item_reorder_point',
      'item_reorder_up_to',
      'item_preferred_location_id',
      'item_lead_time_days',
      'item_preferred_supplier_id',
      'item_inventory_policy',
      'item_tracking',
      'item_reorder_rule',
    ],
    item_alias: ['item_alias_value', 'item_alias_kind'],
  },
  locations: {
    location: [
      'location_code',
      'location_name',
      'location_type',
      'location_status',
      'location_status_reason',
      'location_status_changed_at',
    ],
  },
} as const satisfies Partial<
  Record<RoleChoice, Readonly<Record<string, readonly string[]>>>
>;
type ListChoice = keyof typeof SHARED_LISTS;
const LISTS = Object.keys(SHARED_LISTS) as readonly ListChoice[];
export const isListChoice = (choice: RoleChoice): choice is ListChoice =>
  (LISTS as readonly string[]).includes(choice);

const split = (entityId: string) => {
  const at = entityId.indexOf(':entity.');
  return at < 1
    ? null
    : { namespace: entityId.slice(0, at), local: entityId.slice(at + 8) };
};

function listed(entityId: string) {
  const entity = split(entityId);
  if (!entity) return null;
  for (const choice of LISTS) {
    const types: Readonly<Record<string, readonly string[]>> =
      SHARED_LISTS[choice];
    if (Object.hasOwn(types, entity.local))
      return {
        choice,
        fieldIds: types[entity.local]!.map(
          (field) => `${entity.namespace}:field.${field}`,
        ),
      };
  }
  return null;
}

/** The mark that opens this record type; null: no tick opens it. */
export function sharedRecordPermissionId(entityId: string): string | null {
  // One for each type: a role holds a permission on one resource only.
  return listed(entityId) && `${MARK}sees_${split(entityId)!.local}`;
}

/** The tick that brought such a mark; null for any other permission. */
export function choiceOfRecordMark(permissionId: string): RoleChoice | null {
  const local = permissionId.split(`${MARK}sees_`)[1];
  return local === undefined
    ? null
    : (listed(`northstar.roles:entity.${local}`)?.choice ?? null);
}

/** The only fields such a record shows. Empty: no tick opens the type. */
export function sharedRecordFieldIds(entityId: string): ReadonlySet<string> {
  return new Set(listed(entityId)?.fieldIds ?? []);
}

/** The links the release itself put on these types, which a tick shows. */
const SHARED_LINKS: Readonly<Record<string, readonly string[]>> = {
  item_alias: ['item_alias_item'],
  location: ['location_parent'],
  party_address: ['party_address_party'],
  party_role: ['party_role_party'],
};

/** The only links such a record shows. A link the company added is not one:
 * like its own fields, it could say anything. */
export function sharedRecordRelationIds(entityId: string): ReadonlySet<string> {
  const entity = listed(entityId) && split(entityId);
  return new Set(
    entity
      ? (Object.hasOwn(SHARED_LINKS, entity.local)
          ? SHARED_LINKS[entity.local]!
          : []
        ).map((link) => `${entity.namespace}:relation.${link}`)
      : [],
  );
}

const rows = (value: Json, key: string): readonly Record<string, Json>[] => {
  const list =
    typeof value === 'object' && value !== null
      ? (value as Record<string, Json>)[key]
      : undefined;
  return Array.isArray(list)
    ? (list.filter((row) => typeof row === 'object' && row !== null) as Record<
        string,
        Json
      >[])
    : [];
};
const target = (value: Json) =>
  String((value as { targetId?: Json } | null | undefined)?.targetId ?? '');
const live = (row: Record<string, Json>) => row.lifecycle !== 'retired';

/** True when any staff role of the package has a tick. */
export function declaresRoleChoices(definition: Json): boolean {
  return rows(definition, 'staffRoles').some(
    (role) => role.choices !== undefined,
  );
}

/** ROLE-PDF-1: true when any staff role may make and open papers by a tick. */
export function declaresRolePapers(definition: Json): boolean {
  return rows(definition, 'staffRoles').some(
    (role) =>
      Array.isArray(role.choices) && role.choices.includes('makePapers'),
  );
}

/** ROLE-SEND-1: true when any staff role may send papers by a tick. */
export function declaresRoleSends(definition: Json): boolean {
  return rows(definition, 'staffRoles').some(
    (role) =>
      Array.isArray(role.choices) && role.choices.includes('sendPapers'),
  );
}

/** The record types whose own read permission is among `permissionIds`. */
function typesRead(definition: Json, permissionIds: readonly string[]) {
  const chosen = new Set(permissionIds);
  return new Set(
    rows(definition, 'permissions')
      .filter(
        (permission) =>
          permission.action === 'read' &&
          live(permission) &&
          chosen.has(String(permission.permissionId)),
      )
      .map((permission) => target(permission.resource)),
  );
}

/** Released reports and named totals: their own right, and what each reads. */
function released(definition: Json) {
  return rows(definition, 'surfaces')
    .filter(live)
    .flatMap((surface) => {
      const report = surface.report as Record<string, Json> | undefined;
      const measure = surface.measure as Record<string, Json> | undefined;
      const one = report ?? measure;
      const body = one?.body as { source?: { entityId?: Json } } | undefined;
      return one
        ? [
            {
              id: String(one.reportId ?? one.measureId),
              reads: String(body?.source?.entityId),
            },
          ]
        : [];
    });
}

type Grant = readonly [permissionId: string, resourceId: string];
const DOCUMENTS = 'northstar.documents:resource.attachments';

/**
 * The grants the ticks of one role bring, from the live design and the reads
 * the SAME role names; sorted as the role's version sorts them.
 */
export function roleChoiceGrants(
  definition: Json,
  role: {
    readonly applicationPermissions: 'all' | readonly string[];
    readonly choices?: readonly RoleChoice[] | undefined;
  },
): readonly Grant[] {
  const { applicationPermissions, choices = [] } = role;
  if (applicationPermissions === 'all' || choices.length === 0) return [];
  const active = new Set(
    rows(definition, 'entities')
      .filter(live)
      .map((entity) => String(entity.entityId)),
  );
  const reads = new Set(
    [...typesRead(definition, applicationPermissions)].filter((entityId) =>
      active.has(entityId),
    ),
  );
  const has = (choice: RoleChoice) => choices.includes(choice);
  const grants: Grant[] = [];
  const opened = [...active].filter((entityId) => {
    const found = listed(entityId);
    return found !== null && has(found.choice);
  });
  for (const entityId of opened)
    grants.push([sharedRecordPermissionId(entityId)!, entityId]);
  if (has('takeStock'))
    grants.push([
      STOCK_COST_UNSEEN_PERMISSION_ID,
      STOCK_COST_UNSEEN_RESOURCE_ID,
    ]);
  if (has('openFiles'))
    for (const action of ['view', 'download'])
      grants.push([`northstar.documents:permission.${action}`, DOCUMENTS]);
  if (has('addFiles')) {
    grants.push(['northstar.documents:permission.upload', DOCUMENTS]);
    for (const entityId of reads)
      grants.push([
        entityId.replace(':entity.', ':permission.document_attach_'),
        entityId,
      ]);
  }
  if (has('makePapers'))
    for (const entityId of reads)
      grants.push([documentPaperPermission(entityId), entityId]);
  if (has('sendPapers'))
    for (const entityId of reads)
      grants.push([documentSendPermission(entityId), entityId]);
  if (has('reportFigures')) {
    const shown = new Set(
      opened.flatMap((entityId) => [...sharedRecordFieldIds(entityId)]),
    );
    for (const field of rows(definition, 'fields').filter(live)) {
      const fieldId = String(field.fieldId);
      const entityId = target(field.entity);
      if (
        shown.has(fieldId) ||
        (reads.has(entityId) &&
          !(
            isItemEntity(entityId) &&
            standardCostFieldIds(entityId).includes(fieldId)
          ))
      )
        grants.push([
          fieldId.replace(':field.', ':permission.custom_report_field_'),
          fieldId,
        ]);
    }
    for (const report of released(definition))
      if (reads.has(report.reads) || opened.includes(report.reads))
        grants.push([
          report.id
            .replace(':report.custom_', ':query.custom_report_')
            .replace(':measure.custom_', ':query.custom_measure_'),
          report.id,
        ]);
    // A list of what is owed asks for every list it adds up as well.
    for (const surface of rows(definition, 'surfaces').filter(live))
      if (surface.openItemAccount) {
        const surfaceId = String(surface.surfaceId);
        grants.push([
          surfaceId.replace(':surface.', ':query.open_item_detail_'),
          surfaceId,
        ]);
      }
  }
  return grants.sort(
    (a, b) => compareCodeUnits(a[0], b[0]) || compareCodeUnits(a[1], b[1]),
  );
}
