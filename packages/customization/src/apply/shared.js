import { DOCUMENT_POSTING_BINDING_VERSION, LEDGER_DIMENSION_BINDING_VERSION, } from '../../../canonical-model/src/document-posting-schema.js';
import { slug } from '../../../canonical-model/src/record-field.js';
export { slug };
import { isCustomizableRecordType } from '@north-star/canonical-model';
export const version = 'v6';
/** Every tenant-authored canonical id carries this prefix in its local part. */
export const TENANT_LOCAL_PREFIX = 'custom_';
export function isTenantId(id) {
    return (id.split(':')[1] ?? '').split('.')[1]?.startsWith(TENANT_LOCAL_PREFIX)
        ? true
        : false;
}
/** A list that nobody arranged yet: its columns are not written down. */
export const isListWithoutColumns = (surface, surfaceId) => surface.surfaceId === surfaceId &&
    surface.surfaceRole === 'list' &&
    !surface.list;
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
export function recordTypeEntityId(namespace, label, key) {
    return `${namespace}:entity.${TENANT_LOCAL_PREFIX}${key ?? slug(label)}`;
}
/** The record type `addLineTable` creates for a header's lines: the first is
 * `<header>_lines`, a further one has its label, and a stored key wins. */
export function lineTableEntityId(headerEntityId, additionalLabel, key) {
    return `${headerEntityId}_${key ?? (additionalLabel === undefined ? 'lines' : slug(additionalLabel))}`;
}
export function nextOrder(entries) {
    return Math.max(0, ...entries.map((entry) => Number(entry.orderKey))) + 10;
}
export function tierBoundary(entityId) {
    if (isCustomizableRecordType(entityId))
        return null;
    return refusal('CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET', `${entityId} is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.`);
}
export function firstDuplicate(values) {
    const seen = new Set();
    for (const value of values) {
        if (seen.has(value))
            return value;
        seen.add(value);
    }
    return null;
}
export function refusal(code, message) {
    return Object.freeze({ code, message, status: 'refused' });
}
/** A journal whose lines name no record that collects costs yet. */
export function namesNoRecord(binding) {
    return (binding.bindingVersion === DOCUMENT_POSTING_BINDING_VERSION ||
        (binding.bindingVersion === LEDGER_DIMENSION_BINDING_VERSION &&
            !binding.dimensions.some((one) => one.dimensionId === 'costObject')));
}
export function namespaceOf(authored) {
    return String(authored.package.namespace);
}
export function localOf(id) {
    return (id.split(':')[1] ?? '').split('.').slice(1).join('.');
}
export function list(authored, name) {
    const value = authored[name];
    if (!Array.isArray(value)) {
        throw new TypeError(`authored application is missing ${name}`);
    }
    return value;
}
export function push(authored, name, ...values) {
    list(authored, name).push(...values);
}
