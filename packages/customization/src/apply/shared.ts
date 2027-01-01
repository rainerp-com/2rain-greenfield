import {
  DOCUMENT_POSTING_BINDING_VERSION,
  LEDGER_DIMENSION_BINDING_VERSION,
} from '../../../canonical-model/src/document-posting-schema.js';
import { slug } from '../../../canonical-model/src/record-field.js';
export { slug };

/** The first name nobody has: two titles in another script give one slug. */
export function free(
  name: string,
  joint: string,
  taken: (name: string) => boolean,
): string {
  let next = name;
  for (let n = 2; taken(next); n += 1) next = `${name}${joint}${String(n)}`;
  return next;
}
import { isCustomizableRecordType } from '@north-star/canonical-model';
import type { UnsupportedCustomization } from '../patch.js';

export const version = 'v6' as const;

/** Every tenant-authored canonical id carries this prefix in its local part. */
export const TENANT_LOCAL_PREFIX = 'custom_' as const;

export type CustomizationRefusalCode =
  | 'CUSTOMIZE_BOOKING_RULE_CONFLICT'
  | 'CUSTOMIZE_BOOKING_CLASS_CONFLICT'
  | 'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT'
  | 'CUSTOMIZE_BOOKING_SLOT_CONFLICT'
  | 'CUSTOMIZE_BOOKING_STATES_CONFLICT'
  | 'CUSTOMIZE_CHOICE_PLATFORM_OWNED'
  | 'CUSTOMIZE_DUPLICATE_LABEL'
  | 'CUSTOMIZE_RECORD_TYPE_EXISTS'
  | 'CUSTOMIZE_REUSE_CHOICE_NEEDED'
  | 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET'
  | 'CUSTOMIZE_TARGET_NOT_CHOICE'
  | 'CUSTOMIZE_POSTING_CONFLICT'
  | 'CUSTOMIZE_TARGET_NOT_FOUND'
  | 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED'
  | 'CUSTOMIZE_LIST_VIEW_INVALID'
  | 'CUSTOMIZE_FIELD_NOT_ON_LIST'
  | 'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT'
  | 'CUSTOMIZE_MAP_CONFLICT'
  | 'CUSTOMIZE_BOARD_CONFLICT'
  | 'CUSTOMIZE_CALENDAR_CONFLICT'
  | 'CUSTOMIZE_RESOURCE_ROWS_CONFLICT'
  | 'CUSTOMIZE_TIMELINE_VIEW_CONFLICT'
  | 'CUSTOMIZE_BOOKING_SET_CONFLICT'
  | 'CUSTOMIZE_REPORT_CONFLICT'
  | 'CUSTOMIZE_LAYOUT_CONFLICT'
  | 'CUSTOMIZE_POPUP_CONFLICT'
  | 'CUSTOMIZE_PRESENTATION_CONFLICT'
  | 'CUSTOMIZE_OPEN_ITEM_CONFLICT'
  | 'CUSTOMIZE_SIGNATURE_CONFLICT'
  | 'CUSTOMIZE_BILLING_BINDING_INVALID'
  | 'CUSTOMIZE_LINE_STOCK_INVALID'
  | 'CUSTOMIZE_LINE_FILL_INVALID'
  | 'CUSTOMIZE_STRUCTURE_INVALID'
  | 'CUSTOMIZE_ITEM_FLOW_INVALID'
  | 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID'
  | 'CUSTOMIZE_TIME_CLOCK_INVALID'
  | 'CUSTOMIZE_WORK_LOG_INVALID'
  | 'CUSTOMIZE_GUARD_MOVE_INVALID'
  | 'CUSTOMIZE_MENU_INVALID'
  | 'CUSTOMIZE_LIVE_CHANGE_INVALID'
  | 'CUSTOMIZE_RECORD_TREE_INVALID'
  | 'CUSTOMIZE_ODD_RULE_INVALID'
  | 'CUSTOMIZE_EXPECTED_NEED_INVALID'
  | 'CUSTOMIZE_RECORD_COPY_INVALID'
  | 'CUSTOMIZE_TAKEN_LIMIT_INVALID'
  | 'CUSTOMIZE_NEW_BESIDE_INVALID'
  | 'CUSTOMIZE_MENU_COUNT_INVALID'
  | 'CUSTOMIZE_READY_SET_INVALID'
  | 'CUSTOMIZE_ENGINE_PART_INVALID'
  | 'CUSTOMIZE_READY_BEFORE_INVALID'
  | 'CUSTOMIZE_MATCHING_INVALID'
  | 'CUSTOMIZE_ROW_RULE_INVALID'
  | 'CUSTOMIZE_LOAD_LIMITS_INVALID'
  | 'CUSTOMIZE_PLACE_PLAN_INVALID'
  | 'CUSTOMIZE_FAR_DATES_INVALID'
  | 'CUSTOMIZE_COMPANY_LOOK_INVALID'
  | 'CUSTOMIZE_OWN_COMPANY_BILLS_INVALID'
  | 'CUSTOMIZE_LINK_LATER_INVALID'
  | 'CUSTOMIZE_CLOCK_START_INVALID'
  | 'CUSTOMIZE_CLOCK_ASKS_INVALID'
  | 'CUSTOMIZE_COST_LINES_INVALID'
  | 'CUSTOMIZE_DUE_TERMS_INVALID'
  | 'CUSTOMIZE_FOLLOWER_INVALID'
  | 'CUSTOMIZE_RESULT_MARK_INVALID'
  | 'CUSTOMIZE_JOURNAL_TAX_INVALID'
  | 'CUSTOMIZE_BUDGET_INVALID'
  | 'CUSTOMIZE_ORDERED_COST_INVALID'
  | 'CUSTOMIZE_FIRST_PAGE_INVALID'
  | 'CUSTOMIZE_OUTSIDE_VIEW_INVALID'
  | 'CUSTOMIZE_OUTSIDE_PAGE_INVALID'
  | 'CUSTOMIZE_OUTSIDE_FORM_INVALID'
  | 'CUSTOMIZE_ERASING_INVALID'
  | 'CUSTOMIZE_STEP_DEADLINE_INVALID'
  | 'CUSTOMIZE_HELD_MONEY_INVALID'
  | 'CUSTOMIZE_CHANGE_HISTORY_INVALID'
  | 'CUSTOMIZE_FILE_IMPORT_INVALID'
  | 'CUSTOMIZE_RECORD_CODES_INVALID'
  | 'CUSTOMIZE_PARTNER_CODES_INVALID'
  | 'CUSTOMIZE_OTHER_NAMES_INVALID'
  | 'CUSTOMIZE_BUYING_ORDERS_INVALID'
  | 'CUSTOMIZE_OPEN_BILLS_INVALID'
  | 'CUSTOMIZE_MONTHLY_BOOKS_INVALID'
  | 'CUSTOMIZE_NO_BILL_YET_INVALID'
  | 'CUSTOMIZE_MADE_PLAN_INVALID'
  | 'CUSTOMIZE_COST_PLAN_INVALID'
  | 'CUSTOMIZE_NUMBERING_INVALID'
  | 'CUSTOMIZE_CLOCK_STAGES_INVALID'
  | 'CUSTOMIZE_TIME_CORRECTIONS_INVALID'
  | 'CUSTOMIZE_DAY_CLOCK_INVALID'
  | 'CUSTOMIZE_PREPARED_BILLS_INVALID'
  | 'CUSTOMIZE_ROLE_READS_INVALID'
  | 'CUSTOMIZE_STARTING_VALUE_INVALID'
  | 'CUSTOMIZE_KEPT_WHILE_INVALID'
  | 'CUSTOMIZE_KEPT_LINKS_INVALID'
  | 'CUSTOMIZE_DOCUMENT_EMAIL_INVALID'
  | 'CUSTOMIZE_WORK_PLAN_INVALID'
  | 'CUSTOMIZE_METER_READING_INVALID'
  | 'CUSTOMIZE_DUE_INVALID'
  | 'CUSTOMIZE_STOCK_COSTS_INVALID'
  | 'CUSTOMIZE_OPENED_STAGES_CONFLICT'
  | 'CUSTOMIZE_LABOUR_COST_INVALID'
  | 'CUSTOMIZE_PERMISSION_BY_NAME_INVALID';

export interface CustomizationRefusal {
  readonly code: CustomizationRefusalCode;
  readonly message: string;
  /** REPORT-OPENS-1: the ID the sentence is about, for an upgrade. */
  readonly subject?: string;
  readonly patchIndex: number;
  /** PUBLISH-SET-1: inside a change set, the refused member and its title. */
  readonly memberIndex?: number;
  readonly memberTitle?: string;
  readonly status: 'refused';
}

export type Json = Record<string, unknown>;

export function isTenantId(id: string): boolean {
  return (id.split(':')[1] ?? '').split('.')[1]?.startsWith(TENANT_LOCAL_PREFIX)
    ? true
    : false;
}

/** A list that nobody arranged yet: its columns are not written down. */
export const isListWithoutColumns = (
  surface: Readonly<Json>,
  surfaceId: string,
): boolean =>
  surface.surfaceId === surfaceId &&
  surface.surfaceRole === 'list' &&
  !surface.list;

export type Outcome =
  | Omit<CustomizationRefusal, 'patchIndex' | 'memberIndex' | 'memberTitle'>
  | UnsupportedCustomization;

/**
 * Display limits (X10). These bound what a list or record page shows by
 * default, never what a record type stores. They stay because the canonical
 * schema bounds them (SurfaceListSchema columns, SurfaceCompositionSchema
 * fields and actions) to protect the page payload and the list statement's
 * select width; anything past them remains a stored, queryable field that
 * Arrange can bring into view.
 */
export const LIST_COLUMN_DISPLAY_LIMIT = 16;
export const RECORD_FIELD_DISPLAY_LIMIT = 48;
export const RECORD_ACTION_DISPLAY_LIMIT = 24;
export const RECORD_RELATED_DISPLAY_LIMIT = 4;
/** SurfaceCompositionSchema.children bounds the datasets on one record page. */
export const LINE_TABLE_LIMIT = 12;

export function recordTypeEntityId(
  namespace: string,
  label: string,
  key?: string,
): string {
  return `${namespace}:entity.${TENANT_LOCAL_PREFIX}${key ?? slug(label)}`;
}

/** The record type `addLineTable` creates for a header's lines: the first is
 * `<header>_lines`, a further one has its label, and a stored key wins. */
export function lineTableEntityId(
  headerEntityId: string,
  additionalLabel?: string,
  key?: string,
): string {
  return `${headerEntityId}_${key ?? (additionalLabel === undefined ? 'lines' : slug(additionalLabel))}`;
}

export function nextOrder(entries: Json[]): number {
  return Math.max(0, ...entries.map((entry) => Number(entry.orderKey))) + 10;
}

export function tierBoundary(entityId: string): Outcome | null {
  if (isCustomizableRecordType(entityId)) return null;
  return refusal(
    'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
    `${entityId} is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.`,
  );
}

export function firstDuplicate(values: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return null;
}

export function refusal(
  code: CustomizationRefusalCode,
  message: string,
): Omit<CustomizationRefusal, 'patchIndex'> {
  return Object.freeze({ code, message, status: 'refused' as const });
}

/** A journal whose lines name no record that collects costs yet. */
export function namesNoRecord(binding: Readonly<Json>): boolean {
  return (
    binding.bindingVersion === DOCUMENT_POSTING_BINDING_VERSION ||
    (binding.bindingVersion === LEDGER_DIMENSION_BINDING_VERSION &&
      !(binding.dimensions as readonly Json[]).some(
        (one) => one.dimensionId === 'costObject',
      ))
  );
}

export function namespaceOf(authored: Json): string {
  return String((authored.package as Json).namespace);
}

export function localOf(id: string): string {
  return (id.split(':')[1] ?? '').split('.').slice(1).join('.');
}

export function list(authored: Readonly<Json>, name: string): Json[] {
  const value = authored[name];
  if (!Array.isArray(value)) {
    throw new TypeError(`authored application is missing ${name}`);
  }
  return value as Json[];
}

export function push(authored: Json, name: string, ...values: Json[]): void {
  list(authored, name).push(...values);
}

/** Kept here, where nothing of `patch.ts` runs: a change kind may add a field. */
export function unsupported(
  missingCapability: string,
  message: string,
): UnsupportedCustomization {
  return Object.freeze({
    message,
    missingCapability,
    status: 'unsupported' as const,
  });
}
