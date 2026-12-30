/**
 * BOOKS-REPORT-1: the one language of conditions (`condition.ts`) asked of the
 * columns of a source, for the report block: which rows count, and which stand
 * in a line. Nothing of a language is here, only what a report does with one.
 */
import { conditionReads, conditionWords, } from './condition.js';
import { engineColumnValues, listConditionProblem } from './list-conditions.js';
import { knownForAll } from './source-list.js';
const YES_NO = [
    { optionId: 'yes', label: 'Yes' },
    { optionId: 'no', label: 'No' },
];
export const answersThereAre = ({ value, }) => value.kind === 'choice'
    ? value.options
    : value.kind === 'yesNo'
        ? YES_NO
        : undefined;
/** What a condition can be asked of. */
export const sourceValues = (source) => engineColumnValues(source.columns.filter(knownForAll));
/** Why it cannot be asked of this source, in words; null when it can. */
export function sourceConditionProblem(source, condition) {
    const there = new Set(source.columns.map((c) => c.columnId));
    if (conditionColumns(condition).some((id) => !there.has(id)))
        return `“${source.label}” no longer has a column this report asks about.`;
    return listConditionProblem(sourceValues(source), condition, {
        rowLabel: `“${source.label}”`,
        ofCompany: true,
    });
}
/** Every column it reads, and those its amounts are known by. */
export const conditionColumns = (condition) => condition === undefined
    ? []
    : [
        ...conditionReads(condition.where).map((operand) => operand.kind === 'engine' ? operand.valueId : ''),
        ...(condition.currencies ?? []).map(({ by }) => by),
    ];
export const sourceConditionWords = (source, { where }) => conditionWords(where, sourceValues(source));
const isDaysFromToday = (operand) => operand.kind === 'today' && operand.of === 'day' && operand.add !== 0;
/** The first number of days from today that it counts: a reader may ask for
 * others. */
export function daysOf(condition) {
    let found = null;
    if (condition)
        eachOperand(condition.where, (operand) => {
            if (found === null && isDaysFromToday(operand))
                found = Math.abs(operand.add);
            return operand;
        });
    return found;
}
/** The same condition with other days there. */
export function withDays(condition, days) {
    let done = false;
    return {
        ...condition,
        where: eachOperand(condition.where, (operand) => {
            if (done || !isDaysFromToday(operand))
                return operand;
            done = true;
            return { ...operand, add: Math.sign(operand.add) * days };
        }),
    };
}
function eachOperand(one, change) {
    switch (one.kind) {
        case 'required':
            return { ...one, operand: change(one.operand) };
        case 'comparison':
            return { ...one, left: change(one.left), right: change(one.right) };
        case 'not':
            return { ...one, term: eachOperand(one.term, change) };
        default:
            return {
                ...one,
                terms: one.terms.map((term) => eachOperand(term, change)),
            };
    }
}
const schemaVersion = 'v6';
/** "Kind is this one or that one": how a person says it in one breath. */
export function isOneOf(columnId, answers) {
    const equals = answers.map((value) => ({
        kind: 'comparison',
        schemaVersion,
        operator: 'equal',
        left: { kind: 'engine', schemaVersion, valueId: columnId },
        right: {
            kind: 'literal',
            schemaVersion,
            scalar: { kind: 'text', value },
        },
    }));
    return equals.length === 1
        ? equals[0]
        : { kind: 'any', schemaVersion, terms: equals };
}
/** A day that is over, or comes within so many days. */
export const isDueWithin = (columnId, days) => ({
    kind: 'comparison',
    schemaVersion,
    operator: 'lessThanOrEqual',
    left: { kind: 'engine', schemaVersion, valueId: columnId },
    right: { kind: 'today', schemaVersion, of: 'day', add: days },
});
