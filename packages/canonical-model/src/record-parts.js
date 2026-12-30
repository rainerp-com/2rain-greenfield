import { z } from 'zod';
import { asksToday, PlainBoundConditionSchema, conditionReads, conditionTruth, operandKey, } from './condition.js';
/**
 * RECORD-PARTS-1: "What the system knows", a part of a record page that an
 * engine fills and the company names, narrows, places and takes off. It is a
 * member of the page's own layout (`layout.ts`) beside the sections of fields.
 *
 * A part names entries of the shared catalogue `engine-sources.ts`, or of what
 * the page itself offers (`page-entries.ts`), by their ID and nothing else: no
 * part knows an engine and no engine knows a part. What
 * an engine answers for one record is a `RecordPartAnswer`; the page draws any
 * of them the same way.
 */
const id = z.string().min(1).max(512);
const words = z.string().trim().min(1).max(240);
export const PART_ID = /^part\/[0-9a-f-]{36}$/u;
export const MAX_PARTS = 40;
export const PartShowSchema = z.enum(['sentence', 'table', 'figures']);
export const RecordPartEntrySchema = z.strictObject({
    /** A source of `engine-sources.ts`. One that is gone is idle, never an error. */
    source: id,
    show: PartShowSchema,
    /** A heading of its own inside the part. */
    heading: words.optional(),
    /** In this order; with the company's own word where it wants one. */
    columns: z
        .array(z.strictObject({ columnId: id, label: words.optional() }))
        .min(1)
        .max(16)
        .refine((all) => new Set(all.map(({ columnId }) => columnId)).size === all.length, 'A column stands once in an entry.'),
    /** The ways on from it, in this order and with the company's own word; all
     * of them, as its engine words them, when absent. */
    ways: z
        .array(z.strictObject({ wayId: id, label: words.optional() }))
        .max(16)
        .refine((all) => new Set(all.map(({ wayId }) => wayId)).size === all.length, 'A way stands once in an entry.')
        .optional(),
});
export const RecordPartSchema = z.strictObject({
    id: z.string().regex(PART_ID),
    label: z.strictObject({ schemaVersion: z.literal('v6'), text: words }),
    entries: z.array(RecordPartEntrySchema).min(1).max(24),
    /** Only while this holds of the record; always when absent. The one language
     * of conditions (`condition.ts`), over the record's own values. */
    when: PlainBoundConditionSchema.optional(),
});
/**
 * What a record page still draws by hand, as members a company places its
 * parts around. They have no other place in a layout, and only in one that
 * holds parts.
 */
export const HAND_MADE_MEMBERS = [
    { id: 'page/notices', label: 'Notices with a button of their own' },
    { id: 'page/files', label: 'Pictures, files and inquiries' },
];
/** Such a member as a layout holds it. A change says itself which ones the page
 * had when it was drafted: one that a later release draws no more stands there
 * idle, and no stored change is read another way. */
export const PAGE_MEMBER = /^page\/[a-z]{1,40}$/u;
export const MAX_PAGE_MEMBERS = 8;
export const pageMemberLabel = (member) => HAND_MADE_MEMBERS.find(({ id: one }) => one === member)?.label ??
    'Something this page has no more';
export const [NOTICES_MEMBER, FILES_MEMBER] = HAND_MADE_MEMBERS.map(({ id: member }) => member);
export const sourcesOf = (parts) => new Set(parts.flatMap(({ entries }) => entries.map(({ source }) => source)));
/** Whether a stored layout holds parts; only a reader that knows them serves it. */
export const holdsParts = (surfaces) => surfaces.some((surface) => surface.layouts?.some(({ body }) => body.parts));
/** The name of that box for one source: each part looks for itself. */
export const partLook = (source) => `look:${source}`;
export const PART_STATE_WORDS = {
    withheld: 'Not shown to you.',
    unread: 'This could not be read just now. Open the page again.',
};
export const CELL_NOT_SHOWN = { text: 'Not shown to you' };
/** Whether a condition cannot be answered without the company's day. */
export const needsDay = ({ where }, kindOf) => asksToday(where) ||
    conditionReads(where).some((one) => one.kind === 'field' && kindOf(one.fieldId) === 'moment');
/** An amount whose record names no currency is of the one it is compared in:
 * a design compares it in no other. */
function fixedCurrency(where, key) {
    switch (where.kind) {
        case 'required':
            return null;
        case 'not':
            return fixedCurrency(where.term, key);
        case 'comparison':
            return where.right.kind === 'literal' &&
                where.right.scalar.kind === 'decimal' &&
                operandKey(where.left) === key
                ? where.right.scalar.currency
                : null;
        default:
            return where.terms.reduce((found, term) => found ?? fixedCurrency(term, key), null);
    }
}
/**
 * Whether a part shows for this record. `withheld`: it goes by a value this
 * person may not see, which is said and never told by the part being there.
 */
export function partShows({ when }, record) {
    if (!when)
        return 'yes';
    const { where, currencies = [] } = when;
    const currencyBy = new Map(currencies.map(({ of, by }) => [of, by]));
    const read = conditionReads(where).flatMap((one) => one.kind === 'field' ? [one.fieldId] : []);
    if ([...read, ...currencyBy.values()].some((one) => record.withheld.has(one)))
        return 'withheld';
    const text = (fieldId) => {
        const value = record.values[fieldId];
        return value === null || value === undefined || value === ''
            ? null
            : typeof value === 'object'
                ? JSON.stringify(value)
                : String(value);
    };
    const scalar = (operand) => {
        if (operand.kind !== 'field')
            return null;
        const value = text(operand.fieldId);
        if (value === null)
            return null;
        switch (record.kindOf(operand.fieldId)) {
            case 'day':
                return { kind: 'date', value };
            case 'moment': {
                const day = record.dayOf(value);
                return day === null ? null : { kind: 'date', value: day };
            }
            case 'yesNo':
                return { kind: 'boolean', value: value === 'true' };
            case 'number':
            case 'money': {
                const by = currencyBy.get(operand.fieldId);
                return {
                    kind: 'decimal',
                    value,
                    precision: 38,
                    scale: 18,
                    currency: by ? text(by) : fixedCurrency(where, operand.fieldId),
                    unit: null,
                };
            }
            default:
                return { kind: 'text', value };
        }
    };
    return conditionTruth(where, scalar, record.today) === 'true' ? 'yes' : 'no';
}
