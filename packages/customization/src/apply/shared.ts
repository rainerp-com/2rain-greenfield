/**
 * Customize patch application, shared (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS } from '@north-star/canonical-model';
import type { UnsupportedCustomization } from '../patch.js';

export const version = 'v6' as const;

/** Every tenant-authored canonical id carries this prefix in its local part. */
export const TENANT_LOCAL_PREFIX = 'custom_' as const;

export type CustomizationRefusalCode =
  | 'CUSTOMIZE_BOOKING_RULE_CONFLICT'
  | 'CUSTOMIZE_BOOKING_CLASS_CONFLICT'
  | 'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT'
  | 'CUSTOMIZE_BOOKING_SLOT_CONFLICT'
  | 'CUSTOMIZE_CHOICE_PLATFORM_OWNED'
  | 'CUSTOMIZE_DUPLICATE_LABEL'
  | 'CUSTOMIZE_RECORD_TYPE_EXISTS'
  | 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET'
  | 'CUSTOMIZE_TARGET_NOT_CHOICE'
  | 'CUSTOMIZE_POSTING_CONFLICT'
  | 'CUSTOMIZE_TARGET_NOT_FOUND'
  | 'CUSTOMIZE_LIST_VIEW_INVALID'
  | 'CUSTOMIZE_FIELD_NOT_ON_LIST'
  | 'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT'
  | 'CUSTOMIZE_MAP_CONFLICT'
  | 'CUSTOMIZE_BOARD_CONFLICT'
  | 'CUSTOMIZE_CALENDAR_CONFLICT'
  | 'CUSTOMIZE_RESOURCE_ROWS_CONFLICT'
  | 'CUSTOMIZE_BOOKING_SET_CONFLICT'
  | 'CUSTOMIZE_REPORT_CONFLICT'
  | 'CUSTOMIZE_LAYOUT_CONFLICT'
  | 'CUSTOMIZE_POPUP_CONFLICT'
  | 'CUSTOMIZE_PRESENTATION_CONFLICT'
  | 'CUSTOMIZE_OPEN_ITEM_CONFLICT'
  | 'CUSTOMIZE_SIGNATURE_CONFLICT'
  | 'CUSTOMIZE_BILLING_BINDING_INVALID'
  | 'CUSTOMIZE_LINE_STOCK_INVALID'
  | 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID'
  | 'CUSTOMIZE_TIME_CLOCK_INVALID'
  | 'CUSTOMIZE_WORK_LOG_INVALID';

export interface CustomizationRefusal {
  readonly code: CustomizationRefusalCode;
  readonly message: string;
  readonly patchIndex: number;
  readonly status: 'refused';
}

export type Json = Record<string, unknown>;

export function isTenantId(id: string): boolean {
  return (id.split(':')[1] ?? '').split('.')[1]?.startsWith(TENANT_LOCAL_PREFIX)
    ? true
    : false;
}

export type Outcome =
  Omit<CustomizationRefusal, 'patchIndex'> | UnsupportedCustomization;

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

export function recordTypeEntityId(namespace: string, label: string): string {
  return `${namespace}:entity.${TENANT_LOCAL_PREFIX}${slug(label)}`;
}

/** The record type `addLineTable` creates for a header's lines. */
export function lineTableEntityId(
  headerEntityId: string,
  additionalLabel?: string,
): string {
  return `${headerEntityId}_${additionalLabel === undefined ? 'lines' : slug(additionalLabel)}`;
}

export function nextOrder(entries: Json[]): number {
  return Math.max(0, ...entries.map((entry) => Number(entry.orderKey))) + 10;
}

export function tierBoundary(entityId: string): Outcome | null {
  if (isTenantId(entityId)) return null;
  if (
    (CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS as readonly string[]).includes(
      localOf(entityId),
    )
  ) {
    return null;
  }
  return refusal(
    'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
    `${entityId} is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.`,
  );
}

/** A label's canonical-id local: lower case words joined by underscores. */
export function slug(label: string): string {
  const words = label
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const joined = words.join('_').slice(0, 40).replace(/_+$/u, '');
  if (joined === '') return 'field';
  return /^[a-z]/u.test(joined) ? joined : `n${joined}`;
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

/**
 * SDG-S3a: the owner's name for a link, wherever it is shown. A link has no
 * label of its own: it is named by the column or record field that shows it,
 * and a link shown nowhere (past the display limits, or hidden) is named from
 * its id after the record type ("custom_job_technician" -> "Technician").
 */
export function linkLabel(
  definition: { readonly surfaces?: unknown; readonly relations?: unknown },
  relationId: string,
): string {
  const found: string[] = [];
  const visit = (value: unknown): void => {
    if (found.length > 0 || typeof value !== 'object' || value === null) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const record = value as Json;
    if (record.field === relationId && typeof record.label === 'string') {
      found.push(record.label);
      return;
    }
    for (const item of Object.values(record)) visit(item);
  };
  visit(definition.surfaces);
  if (found[0]) return found[0];
  const relation = (
    Array.isArray(definition.relations) ? (definition.relations as Json[]) : []
  ).find((candidate) => candidate.relationId === relationId);
  const source = String(
    ((relation?.sourceEntity as Json | undefined)?.targetId as string) ?? '',
  ).split(':entity.')[1];
  const local = relationId.split(':relation.')[1] ?? relationId;
  const name =
    source && local.startsWith(`${source}_`)
      ? local.slice(source.length + 1)
      : local;
  const words = name.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function push(authored: Json, name: string, ...values: Json[]): void {
  list(authored, name).push(...values);
}
