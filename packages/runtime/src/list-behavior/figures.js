import { assertExactKeys, isRecord, malformed } from './contract.js';
/** Every figure's kind by id, in the order the statement computes them. */
export function sharedListFigureKinds(figures) {
    return new Map([
        ...figures.sums.map((sum) => [sum.figureId, 'number']),
        ...(figures.choices ?? []).map((choice) => [choice.figureId, 'number']),
        ...(figures.totals ?? []).map((total) => [total.figureId, 'number']),
        ...(figures.bands ?? []).map((band) => [band.figureId, 'band']),
        ...(figures.latest ?? []).map((latest) => [latest.figureId, 'latest']),
    ]);
}
/**
 * The listed row's own fields the figures compare or add: every one must be a
 * field the listed query selects, which the caller checks.
 */
export function sharedListFigureRowFields(figures) {
    const field = (value) => 'fieldId' in value ? [value.fieldId] : [];
    const taken = (value) => value === undefined
        ? []
        : 'percent' in value
            ? field(value.percent.of)
            : field(value);
    return [
        ...(figures.choices ?? []).flatMap((choice) => [
            choice.byFieldId,
            ...choice.cases.flatMap((entry) => taken(entry.value)),
            ...taken(choice.otherwise),
        ]),
        ...(figures.totals ?? []).flatMap((total) => [...total.plus, ...total.minus].flatMap(field)),
        ...(figures.bands ?? []).flatMap((band) => band.cases.flatMap((entry) => entry.when
            ? [entry.when.fieldId]
            : field((entry.below ?? entry.atMost)))),
    ];
}
const canonicalIdPattern = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;
const signedDecimalPattern = /^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u;
function canonicalId(value, name) {
    if (typeof value !== 'string' ||
        value.length < 5 ||
        value.length > 180 ||
        !canonicalIdPattern.test(value))
        throw malformed(`list figures ${name} must be a canonical ID`);
    return value;
}
function record(value, name, required, optional = []) {
    if (!isRecord(value))
        throw malformed(`list figures ${name} must be an object`);
    assertExactKeys(value, [...required, ...optional], true);
    if (required.some((key) => !Object.hasOwn(value, key)))
        throw malformed(`list figures ${name} is missing a required member`);
    return value;
}
function list(value, name, minimum, maximum) {
    if (!Array.isArray(value) || value.length < minimum || value.length > maximum)
        throw malformed(`list figures ${name} holds ${String(minimum)} to ${String(maximum)} entries`);
    return value;
}
function strings(value, name, maximum, canonical) {
    const entries = list(value, name, 1, maximum).map((entry) => {
        if (canonical)
            return canonicalId(entry, name);
        if (typeof entry !== 'string' || entry.length === 0 || entry.length > 240)
            throw malformed(`list figures ${name} are 1 to 240 characters`);
        return entry;
    });
    if (new Set(entries).size !== entries.length)
        throw malformed(`list figures ${name} must be unique`);
    return Object.freeze(entries);
}
function parseWithin(value) {
    // A parent through a relation, or through a reference field: exactly one.
    const reference = isRecord(value) && Object.hasOwn(value, 'referenceFieldId');
    const within = record(value, 'within', [
        'fieldId',
        'queryId',
        reference ? 'referenceFieldId' : 'relationId',
        'values',
    ]);
    const common = {
        fieldId: canonicalId(within.fieldId, 'within fieldId'),
        queryId: canonicalId(within.queryId, 'within queryId'),
        values: strings(within.values, 'within values', 8, false),
    };
    return Object.freeze(reference
        ? {
            ...common,
            referenceFieldId: canonicalId(within.referenceFieldId, 'within referenceFieldId'),
        }
        : {
            ...common,
            relationId: canonicalId(within.relationId, 'within relationId'),
        });
}
function parseOperand(value) {
    if (!isRecord(value))
        throw malformed('list figures operand is an object');
    if (Object.hasOwn(value, 'figureId')) {
        assertExactKeys(value, ['figureId']);
        return Object.freeze({
            figureId: canonicalId(value.figureId, 'operand figureId'),
        });
    }
    assertExactKeys(value, ['fieldId']);
    return Object.freeze({
        fieldId: canonicalId(value.fieldId, 'operand fieldId'),
    });
}
function parseThreshold(value, numbers) {
    if (!isRecord(value))
        throw malformed('list figures threshold is an object');
    if (Object.hasOwn(value, 'figureId')) {
        assertExactKeys(value, ['figureId']);
        const figureId = canonicalId(value.figureId, 'threshold figureId');
        if (!numbers.has(figureId))
            throw malformed('list figures threshold names a figure before it');
        return Object.freeze({ figureId });
    }
    if (Object.hasOwn(value, 'value')) {
        assertExactKeys(value, ['value']);
        if (typeof value.value !== 'string' ||
            !signedDecimalPattern.test(value.value))
            throw malformed('list figures threshold value is a canonical decimal');
        return Object.freeze({ value: value.value });
    }
    assertExactKeys(value, ['fieldId']);
    return Object.freeze({
        fieldId: canonicalId(value.fieldId, 'threshold fieldId'),
    });
}
function parseWhen(value) {
    const when = record(value, 'when', ['fieldId', 'values']);
    return Object.freeze({
        fieldId: canonicalId(when.fieldId, 'when fieldId'),
        values: strings(when.values, 'when values', 8, false),
    });
}
/** A choice's value: an operand, or a percentage of one by the company's. */
function parseChoiceValue(value, numbers) {
    const operand = (entry) => {
        const parsed = parseOperand(entry);
        if ('figureId' in parsed && !numbers.has(parsed.figureId))
            throw malformed('list figures choice takes figures declared before it');
        return parsed;
    };
    if (isRecord(value) && Object.hasOwn(value, 'percent')) {
        assertExactKeys(value, ['percent']);
        const percent = record(value.percent, 'choice percent', ['company', 'of']);
        const company = record(percent.company, 'choice company', [
            'fieldId',
            'queryId',
        ]);
        return Object.freeze({
            percent: Object.freeze({
                company: Object.freeze({
                    fieldId: canonicalId(company.fieldId, 'company fieldId'),
                    queryId: canonicalId(company.queryId, 'company queryId'),
                }),
                of: operand(percent.of),
            }),
        });
    }
    if (value === undefined)
        throw malformed('list figures choice value is an object');
    return operand(value);
}
/**
 * What one sum adds up -- its rows, their parent and related rows, and which
 * of them it adds -- from a member whose keys the caller has closed. `rows`
 * adds a quantity, `related` related rows, `remaining` both: exactly those.
 */
function parseSumParts(sum) {
    const rows = record(sum.rows, 'rows', ['matchFieldId', 'queryId'], ['matchThrough', 'quantityFieldId']);
    if (sum.sum !== 'rows' && sum.sum !== 'related' && sum.sum !== 'remaining')
        throw malformed('list figures sum is rows, related or remaining');
    if (rows.matchThrough !== undefined && rows.matchThrough !== 'relation')
        throw malformed('list figures rows match through a relation or a field');
    // A settled number of the row's own takes the place of related rows: what
    // remains is the quantity less it (BOM-5).
    const stock = sum.settledStockOperationId !== undefined;
    const settled = sum.settledFieldId !== undefined;
    if ((rows.quantityFieldId !== undefined) !== (sum.sum !== 'related') ||
        (sum.related !== undefined) !==
            (sum.sum !== 'rows' && !settled && !stock) ||
        (stock &&
            (settled ||
                sum.sum !== 'remaining' ||
                rows.matchThrough !== 'relation' ||
                !isRecord(sum.within) ||
                typeof sum.within.relationId !== 'string')) ||
        (settled && sum.sum !== 'remaining'))
        throw malformed('list figures sum names exactly the parts it adds');
    return {
        ...(sum.related === undefined
            ? {}
            : { related: parseSharedListFigureRelated(sum.related) }),
        ...(stock
            ? {
                settledStockOperationId: canonicalId(sum.settledStockOperationId, 'settledStockOperationId'),
            }
            : {}),
        ...(settled
            ? {
                settledFieldId: canonicalId(sum.settledFieldId, 'sum settledFieldId'),
            }
            : {}),
        rows: Object.freeze({
            matchFieldId: canonicalId(rows.matchFieldId, 'rows matchFieldId'),
            ...(rows.matchThrough === undefined
                ? {}
                : { matchThrough: 'relation' }),
            queryId: canonicalId(rows.queryId, 'rows queryId'),
            ...(rows.quantityFieldId === undefined
                ? {}
                : {
                    quantityFieldId: canonicalId(rows.quantityFieldId, 'rows quantityFieldId'),
                }),
        }),
        sum: sum.sum,
        ...(sum.within === undefined ? {} : { within: parseWithin(sum.within) }),
    };
}
/** Rows pointing at other rows through a relation, and the quantity added. */
export function parseSharedListFigureRelated(value) {
    const related = record(value, 'related', [
        'fieldId',
        'queryId',
        'relationId',
    ]);
    return Object.freeze({
        fieldId: canonicalId(related.fieldId, 'related fieldId'),
        queryId: canonicalId(related.queryId, 'related queryId'),
        relationId: canonicalId(related.relationId, 'related relationId'),
    });
}
/**
 * One part of an item's free stock in a List's supply (SUPPLY-WARNINGS): a
 * sum's parts without an id of its own, with the same closed contract.
 */
export function parseSharedListSupplySum(value) {
    const sum = record(value, 'supply sum', ['rows', 'sum'], ['related', 'within']);
    const parts = parseSumParts(sum);
    if (parts.rows.matchThrough !== undefined)
        throw malformed('a supply sum matches its rows by a text field');
    return Object.freeze(parts);
}
/**
 * The closed request contract. Beyond each member's shape it proves what the
 * statement relies on: unique figure ids, a sum naming exactly the parts it
 * adds, choices, totals and bands over figures declared before them, and a
 * `keep` of values its band declares -- so the executor never meets a
 * dangling id.
 */
export function parseSharedListFigures(value) {
    const figures = record(value, 'argument', ['sums'], ['bands', 'choices', 'keep', 'latest', 'totals']);
    const ids = new Set();
    const declare = (figureId) => {
        const id = canonicalId(figureId, 'figureId');
        if (ids.has(id))
            throw malformed('list figures ids must be unique');
        ids.add(id);
        return id;
    };
    const numbers = new Set();
    const sums = list(figures.sums, 'sums', 1, 12).map((entry) => {
        const sum = record(entry, 'sum', ['figureId', 'rows', 'sum'], ['related', 'settledFieldId', 'settledStockOperationId', 'within']);
        const figureId = declare(sum.figureId);
        const parts = parseSumParts(sum);
        numbers.add(figureId);
        return Object.freeze({ figureId, ...parts });
    });
    // CATALOG-EXTRAS: computed after the sums and before the totals, so a
    // total may add a choice and a choice may take a sum.
    const choices = figures.choices === undefined
        ? undefined
        : list(figures.choices, 'choices', 1, 2).map((entry) => {
            const choice = record(entry, 'choice', ['byFieldId', 'cases', 'figureId'], ['otherwise']);
            const figureId = declare(choice.figureId);
            const taken = new Set();
            const cases = list(choice.cases, 'choice cases', 1, 4).map((candidate) => {
                const entry = record(candidate, 'choice case', ['values'], ['value']);
                const values = strings(entry.values, 'choice case values', 8, false);
                for (const option of values) {
                    if (taken.has(option))
                        throw malformed('list figures choice values must be unique');
                    taken.add(option);
                }
                return Object.freeze({
                    ...(entry.value === undefined
                        ? {}
                        : { value: parseChoiceValue(entry.value, numbers) }),
                    values,
                });
            });
            const otherwise = choice.otherwise === undefined
                ? undefined
                : parseChoiceValue(choice.otherwise, numbers);
            numbers.add(figureId);
            return Object.freeze({
                byFieldId: canonicalId(choice.byFieldId, 'choice byFieldId'),
                cases: Object.freeze(cases),
                figureId,
                ...(otherwise ? { otherwise } : {}),
            });
        });
    const totals = figures.totals === undefined
        ? undefined
        : list(figures.totals, 'totals', 1, 8).map((entry) => {
            const total = record(entry, 'total', ['figureId', 'minus', 'plus'], ['floor']);
            const figureId = declare(total.figureId);
            if (total.floor !== undefined && total.floor !== 'zero')
                throw malformed('list figures total floor is zero');
            const operands = (key, minimum) => Object.freeze(list(total[key], `total ${key}`, minimum, 6).map((operand) => {
                const parsed = parseOperand(operand);
                if ('figureId' in parsed && !numbers.has(parsed.figureId))
                    throw malformed('list figures total adds figures declared before it');
                return parsed;
            }));
            const plus = operands('plus', 1);
            const minus = operands('minus', 0);
            numbers.add(figureId);
            return Object.freeze({
                figureId,
                ...(total.floor === 'zero' ? { floor: 'zero' } : {}),
                minus,
                plus,
            });
        });
    const bandValues = new Map();
    const bands = figures.bands === undefined
        ? undefined
        : list(figures.bands, 'bands', 1, 2).map((entry) => {
            const band = record(entry, 'band', [
                'cases',
                'figureId',
                'of',
                'otherwise',
            ]);
            const figureId = declare(band.figureId);
            const of = canonicalId(band.of, 'band of');
            if (!numbers.has(of))
                throw malformed('list figures band names a sum or a total');
            const cases = list(band.cases, 'band cases', 1, 4).map((candidate) => {
                const entry = record(candidate, 'band case', ['value'], ['atMost', 'below', 'when']);
                if ([entry.below, entry.atMost, entry.when].filter((test) => test !== undefined).length !== 1)
                    throw malformed('list figures band case holds exactly one test');
                return Object.freeze({
                    value: canonicalId(entry.value, 'band case value'),
                    ...(entry.below === undefined
                        ? {}
                        : { below: parseThreshold(entry.below, numbers) }),
                    ...(entry.atMost === undefined
                        ? {}
                        : { atMost: parseThreshold(entry.atMost, numbers) }),
                    ...(entry.when === undefined
                        ? {}
                        : { when: parseWhen(entry.when) }),
                });
            });
            const otherwise = canonicalId(band.otherwise, 'band otherwise');
            const values = [...cases.map((entry) => entry.value), otherwise];
            if (new Set(values).size !== values.length)
                throw malformed('list figures band values must be unique');
            bandValues.set(figureId, new Set(values));
            return Object.freeze({
                cases: Object.freeze(cases),
                figureId,
                of,
                otherwise,
            });
        });
    const latest = figures.latest === undefined
        ? undefined
        : list(figures.latest, 'latest', 1, 2).map((entry) => {
            const latestFigure = record(entry, 'latest', [
                'byFieldId',
                'figureId',
                'label',
                'rows',
                'valueFieldId',
                'within',
            ]);
            const figureId = declare(latestFigure.figureId);
            const label = record(latestFigure.label, 'latest label', [
                'fieldId',
                'queryId',
            ]);
            const rows = record(latestFigure.rows, 'latest rows', [
                'matchFieldId',
                'queryId',
            ]);
            return Object.freeze({
                byFieldId: canonicalId(latestFigure.byFieldId, 'latest byFieldId'),
                figureId,
                label: Object.freeze({
                    fieldId: canonicalId(label.fieldId, 'label fieldId'),
                    queryId: canonicalId(label.queryId, 'label queryId'),
                }),
                rows: Object.freeze({
                    matchFieldId: canonicalId(rows.matchFieldId, 'rows matchFieldId'),
                    queryId: canonicalId(rows.queryId, 'rows queryId'),
                }),
                valueFieldId: canonicalId(latestFigure.valueFieldId, 'latest valueFieldId'),
                within: parseWithin(latestFigure.within),
            });
        });
    const keep = figures.keep === undefined
        ? undefined
        : (() => {
            const kept = record(figures.keep, 'keep', ['figureId', 'values']);
            const figureId = canonicalId(kept.figureId, 'keep figureId');
            const values = strings(kept.values, 'keep values', 4, true);
            const declared = bandValues.get(figureId);
            if (!declared || !values.every((entry) => declared.has(entry)))
                throw malformed('list figures keep holds values of one band');
            return Object.freeze({ figureId, values });
        })();
    return Object.freeze({
        ...(bands ? { bands: Object.freeze(bands) } : {}),
        ...(choices ? { choices: Object.freeze(choices) } : {}),
        ...(keep ? { keep } : {}),
        ...(latest ? { latest: Object.freeze(latest) } : {}),
        sums: Object.freeze(sums),
        ...(totals ? { totals: Object.freeze(totals) } : {}),
    });
}
