export class LogicBlockUseRefusal extends Error {
    code;
    fieldId;
    constructor(code, message, fieldId) {
        super(message);
        this.code = code;
        this.fieldId = fieldId;
        this.name = 'LogicBlockUseRefusal';
    }
}
/** The approved calculations used on `entityId`, in definition (ID) order. A
 * company rule is none of them: it never runs on a save (COMPANY-RULES-1). */
export function logicBlocksUsedOn(definition, entityId) {
    const fields = new Map((definition.fields ?? [])
        .filter((field) => field.entity.targetId === entityId && field.lifecycle !== 'retired')
        .map((field) => [field.fieldId, field]));
    const bound = [];
    for (const block of definition.logicBlocks ?? [])
        for (const use of block.uses ?? [])
            if (use.entityId === entityId && !use.proposes)
                bound.push({ block, use, fields });
    return bound;
}
const DECIMAL_KINDS = new Set([
    'exactDecimalFieldType',
    'moneyFieldType',
    'quantityFieldType',
]);
const CANONICAL_DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d*[1-9]))?$/u;
const STORED_DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/u;
/** A stored field value as the block's port reads it, or why it cannot. */
export function readPort(port, field, value, places) {
    const kind = field.fieldType.kind;
    // SANDBOXED-LOGIC-2 (owner ruling 1): an empty field gives an optional
    // input null; a required input still refuses the save while it is empty.
    if (value === null || value === undefined || value === '')
        return port.type !== 'rows' && port.optional
            ? { value: null }
            : 'needs a value';
    switch (port.type) {
        case 'integer': {
            if (typeof value !== 'string')
                return 'is not a number';
            if (kind === 'integerFieldType' &&
                places === 0 &&
                /^-?\d+$/u.test(value)) {
                const number = Number(value);
                return Number.isSafeInteger(number)
                    ? { value: number }
                    : 'is too large';
            }
            if (!DECIMAL_KINDS.has(kind))
                return 'is not a number field';
            // A stored value may carry its column's trailing zeros (100.00).
            const match = STORED_DECIMAL.exec(value);
            if (!match)
                return 'is not a number';
            const [, sign, whole] = match;
            const fraction = (match[3] ?? '').replace(/0+$/u, '');
            if (fraction.length > places)
                return `has more than ${String(places)} decimal places`;
            const scaled = Number(`${sign}${whole}${fraction.padEnd(places, '0')}`);
            return Number.isSafeInteger(scaled) ? { value: scaled } : 'is too large';
        }
        case 'text':
            return typeof value === 'string' &&
                (kind === 'textFieldType' ||
                    kind === 'enumFieldType' ||
                    kind === 'dateFieldType')
                ? { value }
                : 'is not text';
        case 'date':
            return typeof value === 'string' && kind === 'dateFieldType'
                ? { value }
                : 'is not a date field';
        case 'boolean':
            return typeof value === 'boolean' && kind === 'booleanFieldType'
                ? { value }
                : 'is not a yes-or-no field';
        case 'rows':
            return 'is a list';
    }
}
export function decimalText(units, places) {
    const negative = units < 0;
    const digits = String(Math.abs(units)).padStart(places + 1, '0');
    const whole = digits.slice(0, digits.length - places);
    const fraction = digits.slice(digits.length - places).replace(/0+$/u, '');
    const text = fraction ? `${whole}.${fraction}` : whole;
    return negative && text !== '0' ? `-${text}` : text;
}
function decimalFits(text, precision, scale) {
    const match = CANONICAL_DECIMAL.exec(text);
    if (!match)
        return false;
    const [, , whole, fraction = ''] = match;
    const wholeDigits = whole === '0' ? 0 : whole.length;
    return fraction.length <= scale && wholeDigits <= precision - scale;
}
/**
 * A returned value as its field stores it, re-validated against the field's
 * declared type, precision, scale, length and choices and the use's bounds;
 * the reason otherwise. Nothing is stored that this refuses.
 */
export function logicBlockStoredValue(set, port, field, value) {
    const type = field.fieldType;
    switch (port.type) {
        case 'integer': {
            if (typeof value !== 'number' || !Number.isSafeInteger(value))
                return 'is not a whole number';
            if (set.minimum !== undefined && value < set.minimum)
                return `is below its minimum ${String(set.minimum)}`;
            if (set.maximum !== undefined && value > set.maximum)
                return `is above its maximum ${String(set.maximum)}`;
            const places = set.decimals ?? 0;
            if (type.kind === 'integerFieldType')
                return places === 0
                    ? { value: String(value) }
                    : 'has decimal places but its field holds whole numbers';
            if (!DECIMAL_KINDS.has(type.kind))
                return 'does not fit a number field';
            const text = decimalText(value, places);
            return decimalFits(text, type.precision ?? 0, type.scale ?? 0)
                ? { value: text }
                : `does not fit its field (${String(type.precision)} digits, ${String(type.scale)} decimal places)`;
        }
        case 'text':
            if (typeof value !== 'string')
                return 'is not text';
            if (type.kind === 'textFieldType')
                return [...value].length <= (type.maximumLength ?? 0)
                    ? { value }
                    : 'is longer than its field';
            if (type.kind === 'enumFieldType')
                return type.options?.some(({ optionId }) => optionId === value)
                    ? { value }
                    : 'is not one of its field’s choices';
            return 'does not fit a text field';
        case 'date':
            return typeof value === 'string' && type.kind === 'dateFieldType'
                ? { value }
                : 'does not fit a date field';
        case 'boolean':
            return typeof value === 'boolean' && type.kind === 'booleanFieldType'
                ? { value }
                : 'does not fit a yes-or-no field';
        case 'rows':
            return 'is a list';
    }
}
/**
 * SANDBOXED-LOGIC-2 (review S3): whether `next` is what the field already
 * stores. A stored decimal carries its column's trailing zeros (400.00), so
 * decimals compare as their canonical text.
 */
function storesSame(field, stored, next) {
    if (typeof next === 'boolean' || typeof stored !== 'string')
        return stored === next;
    if (!DECIMAL_KINDS.has(field.fieldType.kind))
        return stored === next;
    const match = STORED_DECIMAL.exec(stored);
    if (!match)
        return false;
    const fraction = (match[3] ?? '').replace(/0+$/u, '');
    const text = `${match[1]}${match[2]}${fraction ? `.${fraction}` : ''}`;
    return (text === '-0' ? '0' : text) === next;
}
function empty(value) {
    return value === undefined || value === null || value === '';
}
/**
 * Run every block used on this save, in order, and return the values to add
 * to its change. `values` is the record as the save leaves it (the prior row
 * merged with the submitted change); each block reads what earlier blocks
 * set. A refusal names the field and stops the save before anything is
 * stored.
 */
export async function applyLogicBlockUses(input) {
    const values = { ...input.values };
    const added = {};
    for (const { block, use, fields } of input.bound) {
        const field = (fieldId) => {
            const found = fields.get(fieldId);
            if (!found || !input.hasColumn(fieldId))
                throw new LogicBlockUseRefusal('MODULE_LOGIC_BLOCK_REFUSED', `The calculation “${block.label}” uses a field this record does not have.`, fieldId);
            return found;
        };
        const sets = use.sets.filter((set) => set.when === 'always' ||
            (input.create && empty(input.submitted[set.fieldId])));
        if (!sets.length && !use.guards.length)
            continue;
        const readable = {};
        for (const binding of use.inputs) {
            const port = block.inputs.find(({ key }) => key === binding.port);
            const source = field(binding.fieldId);
            const read = readPort(port, source, values[binding.fieldId], binding.decimals ?? 0);
            if (typeof read === 'string')
                throw new LogicBlockUseRefusal('MODULE_LOGIC_BLOCK_REFUSED', `The calculation “${block.label}” cannot run: ${port.label} ${read}.`, binding.fieldId);
            readable[binding.port] = read.value;
        }
        const evaluation = await input.evaluate(block, readable);
        if (evaluation.status !== 'evaluated')
            throw new LogicBlockUseRefusal('MODULE_LOGIC_BLOCK_REFUSED', `The calculation “${block.label}” was refused: ${evaluation.message}`, null);
        for (const guard of use.guards)
            if (evaluation.values[guard.port] !== true)
                throw new LogicBlockUseRefusal('MODULE_LOGIC_GUARD_REFUSED', guard.message, null);
        for (const set of sets) {
            const port = block.outputs.find(({ key }) => key === set.port);
            const target = field(set.fieldId);
            const owned = input.targetProblem(set);
            if (owned)
                throw new LogicBlockUseRefusal('MODULE_LOGIC_BLOCK_REFUSED', `The calculation “${block.label}” cannot set ${target.label ? `“${target.label}”` : set.fieldId}: it ${owned}.`, set.fieldId);
            const stored = logicBlockStoredValue(set, port, target, evaluation.values[set.port]);
            if (typeof stored === 'string')
                throw new LogicBlockUseRefusal('MODULE_LOGIC_VALUE_INVALID', `The calculation “${block.label}” gave ${port.label} a value that ${stored}.`, set.fieldId);
            values[set.fieldId] = stored.value;
            // Review S3: a value the field already stores is not part of the
            // change (no audit row, and no edit of a field a state locks).
            if (input.prior &&
                !Object.hasOwn(input.submitted, set.fieldId) &&
                storesSame(target, input.prior[set.fieldId], stored.value))
                continue;
            added[set.fieldId] = stored.value;
        }
    }
    return added;
}
