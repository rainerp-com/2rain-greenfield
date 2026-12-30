import { operandKey, } from '../../canonical-model/src/condition.js';
import { SharedListContractError } from '../../runtime/src/list-behavior/contract.js';
import { companyDays, conditionSql, needsDays, notComparedSql, } from './condition-sql.js';
import { dateTimeCheck } from './date-time-storage.js';
const refuse = (subject, message) => {
    throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', message, subject);
};
/** What a stored column is to a condition. */
export function storedConditionColumn(entity, stored, column) {
    const moment = dateTimeCheck(entity, stored.canonicalFieldId);
    if (moment)
        return { sql: column(moment.columns.instant), as: 'moment' };
    const sql = column(stored.physicalName);
    const contract = stored.fieldContract;
    switch (contract.fieldKind) {
        case 'dateFieldType':
            return { sql: `${sql}::date`, as: 'day' };
        case 'dateTimeFieldType':
            return contract.temporal.timezoneSemantics === 'utcInstant'
                ? { sql, as: 'moment' }
                : refuse(stored.canonicalFieldId, 'a condition reads a day or a UTC instant');
        case 'integerFieldType':
        case 'exactDecimalFieldType':
        case 'quantityFieldType':
            return { sql: `${sql}::numeric`, as: 'number' };
        case 'booleanFieldType':
            return { sql: `${sql}::boolean`, as: 'yesNo' };
        default:
            return { sql: `nullif(${sql}::text, '')`, as: 'text' };
    }
}
/** Reads each company's day once, for the page and for every count beside it. */
export async function listConditions(client, list, source) {
    const { entity, storage, selected, companies } = source;
    const stored = (fieldId) => {
        const found = selected.find((one) => one.canonicalFieldId === fieldId);
        return found
            ? storedConditionColumn(entity, found, source.column)
            : refuse(fieldId, 'a condition reads a field the list query selects');
    };
    const columnOf = ({ currencies = [], links = [] }, operands) => (operand) => {
        const by = currencies.find(({ of }) => of === operandKey(operand))?.by;
        if (operand.kind === 'engine') {
            const value = source.engine?.(operand.valueId);
            const currency = by === undefined ? undefined : source.engine?.(by);
            return value && (by === undefined || currency)
                ? { ...value, ...(currency && { currency: currency.sql }) }
                : refuse(operand.valueId, 'a list goes by a figure its engine declares');
        }
        const beside = by === undefined ? {} : { currency: stored(by).sql };
        switch (operand.kind) {
            case 'field':
                return operand.select === 'value'
                    ? { ...stored(operand.fieldId), ...beside }
                    : refuse(operand.fieldId, 'a condition compares a whole value');
            case 'link': {
                const link = storage?.relations.find((one) => one.relationId === operand.relationId &&
                    one.sourceEntityId === entity.entityId);
                return link
                    ? {
                        sql: source.column(link.relationColumn.physicalName),
                        as: 'link',
                    }
                    : refuse(operand.relationId, 'a condition reads a link of the list');
            }
            case 'path': {
                const [relationId, ...further] = operand.relationIds;
                const read = links.find((one) => one.relationId === relationId);
                if (!read || further.length)
                    return refuse(operand.fieldId, 'a condition reads the record one link of the list names');
                const linked = source.linked(read.relationId, list.linkedTargets?.[read.queryId], operand.fieldId, operands);
                return storedConditionColumn(linked.entity, linked.column, linked.value);
            }
        }
    };
    const asked = [list.query, ...(list.query.viewCounts ?? [])].flatMap(({ conditions }) => (conditions ? [conditions] : []));
    const dated = asked.some((one) => needsDays(one.where, columnOf(one, [])));
    const asOf = dated
        ? (list.query.asOf ??
            (await client.query('SELECT transaction_timestamp() AS now')).rows[0].now.toISOString())
        : null;
    const days = dated
        ? await companyDays(client, companies, list.query.asOf ?? null)
        : [];
    const company = entity.legalEntity
        ? source.column(entity.legalEntity.column)
        : undefined;
    return {
        predicate: (condition, operands) => conditionSql(condition.where, {
            column: columnOf(condition, operands),
            bind: (value) => `$${String(operands.push(value))}`,
            days,
            ...(company !== undefined && { company }),
            refuse: (message) => refuse(entity.entityId, message),
        }),
        notCompared: (condition, operands) => notComparedSql(condition.where, {
            column: columnOf(condition, operands),
            bind: (value) => `$${String(operands.push(value))}`,
        }),
        asOf,
    };
}
