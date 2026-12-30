import { creditAmountText, creditHoldBeside, } from '../../canonical-model/src/credit-limit.js';
import { collectSupplyKey, DOCGEN_CAPABILITY, } from '../../canonical-model/src/document-generation.js';
import { parseExact } from './commercial-amounts.js';
import { ownRecordsFor } from '../../runtime/src/role-reads.js';
/** More open lines of agreed work than this are not added up in one action. */
export const MAX_AGREED_LINES = 5000;
export const CREDIT_BUSY = 'Somebody is working on this customer at this moment. Nothing was changed. Try again.';
/** The one lock for a customer's credit: a transaction that decides by the
 * limit holds it to its end, so two never use the same room. */
export const customerCreditKey = (scope, capabilityId, customer) => `${scope[0]}:${scope[1]}:${capabilityId}:credit:${customer}`;
/** The rules of the company's own record types, one for each customer type. */
export function creditLimitRules(catalog) {
    const { operations } = catalog;
    const rules = new Map();
    for (const operation of operations ?? [])
        if (operation.lifecycle !== 'retired')
            for (const condition of operation.effect?.conditions ?? [])
                if (condition.kind === 'creditLimit' &&
                    !rules.has(condition.customerEntityId))
                    rules.set(condition.customerEntityId, condition);
    return [...rules.values()];
}
export const companyCreditLimit = (view, customerEntityId) => creditLimitRules(view.projections.operation.payload).find((rule) => rule.customerEntityId === customerEntityId) ?? null;
/**
 * CREDIT-LIMIT-2 with READ-SCOPE-1: the figures add up every record that
 * counts for the customer, whoever's it is. Who sees only their own records of
 * one of those types, or of the customers, is told no amount and no name.
 */
export async function countsOthersRecords(policy, view, rules, company) {
    const own = await ownRecordsFor(policy, view, company ? [company] : []);
    return rules.some((rule) => [
        rule.customerEntityId,
        ...rule.works.flatMap((work) => [
            work.entityId,
            ...work.lines.map((line) => line.entityId),
        ]),
        ...rule.charges.flatMap((charge) => [
            charge.entityId,
            ...('lines' in charge && charge.lines ? [charge.lines.entityId] : []),
        ]),
    ].some((entityId) => own.has(entityId)));
}
/** Amounts are added up exactly, at the scale an amount is stored with. */
const SCALE = 18;
const FACTOR = 10n ** BigInt(SCALE);
export const CREDIT_CENT = FACTOR / 100n;
export function amountUnits(value) {
    const parsed = parseExact(value);
    if (!parsed || parsed.scale > SCALE)
        throw new Error('an amount that counts is not an exact decimal');
    return parsed.units * 10n ** BigInt(SCALE - parsed.scale);
}
/** 1,234.50: cents always, and further digits only where there are any. */
export function amountText(units) {
    const abs = units < 0n ? -units : units;
    const fraction = String(abs % FACTOR)
        .padStart(SCALE, '0')
        .replace(/0+$/u, '');
    return creditAmountText(`${units < 0n ? '-' : ''}${String(abs / FACTOR)}${fraction ? `.${fraction}` : ''}`);
}
/** Empty is no limit; zero is nothing on credit. */
export const limitUnits = (value) => value === null || value === undefined || value === ''
    ? null
    : amountUnits(String(value));
/** Whole cents, never less than the amount. */
export const centsUp = (units) => units / CREDIT_CENT + (units % CREDIT_CENT > 0n ? 1n : 0n);
export const ownLimitCents = (value) => {
    const units = limitUnits(value);
    // A part of a cent gives no room.
    return units === null ? null : units / CREDIT_CENT;
};
const q = (name) => {
    if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
        throw new Error('credit limit storage name is not an identifier');
    return `"${name}"`;
};
function at(storage, entityId) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity)
        throw new Error(`credit limit ${entityId} has no storage`);
    const column = (id) => {
        const name = entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
            entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
            storage.relations.find((r) => r.relationId === id && r.sourceEntityId === entityId)?.relationColumn.physicalName;
        if (!name)
            throw new Error(`credit limit ${id} has no storage`);
        return `t.${q(name)}`;
    };
    return {
        owned: entity.legalEntity !== undefined,
        table: `north_star_module.${q(entity.physicalTableName)}`,
        column,
        id: `t.${q(entity.recordIdentity.column)}`,
        live: `t.${q(entity.archive.archivedAtColumn)} IS NULL`,
        company: entity.legalEntity
            ? `t.${q(entity.legalEntity.column)}::text`
            : 'NULL::text',
        here: `t.tenant_id = north_star_internal.trusted_tenant_id()
          AND t.environment_id = north_star_internal.trusted_environment_id()`,
    };
}
const currencySql = (of, currency, next) => 'code' in currency
    ? `${next(currency.code)}::text`
    : `${of.column(currency.fieldId)}::text`;
/** The customer as stored now, whatever its state: an archived one's limit
 * still stands. */
export async function readCustomerLimit(client, storage, rule, customer, company) {
    const of = at(storage, rule.customerEntityId);
    const values = [customer];
    const next = (value) => {
        values.push(value);
        return `$${String(values.length)}`;
    };
    const currency = currencySql(of, rule.limitCurrency, next);
    const mine = of.owned ? `AND ${of.company} = ${next(company)}` : '';
    const holdFieldId = creditHoldBeside(rule.limitFieldId);
    const { rows } = await client.query(`SELECT ${of.column(rule.limitFieldId)}::text AS limit, ${currency} AS currency,
            ${rule.customerNameFieldId ? of.column(rule.customerNameFieldId) : 'NULL'}::text AS name,
            ${holdFieldId ? `coalesce(${of.column(holdFieldId)}, false)` : 'false'} AS held
       FROM ${of.table} t WHERE ${of.here} AND ${of.id} = $1::uuid ${mine}`, values);
    const row = rows[0];
    // The built-in customer keeps its currency as a choice named by its code.
    const code = /(?:^|_)([a-z]{3})$/iu.exec(row?.currency ?? '')?.[1];
    return {
        limit: limitUnits(row?.limit),
        currency: code ? code.toUpperCase() : null,
        name: row?.name?.trim() || null,
        onHold: row?.held === true,
    };
}
const keyOf = ({ id, company }) => `${company ?? ''}/${id}`;
/** STAGE-BILLS-1: the lines the customer owes. Not one that is never billed,
 * nor, beside an agreed total, one that this total stands for. */
function owedParts({ marks }, lines) {
    const is = (kind, { mark }) => mark !== null && !!marks?.[kind].includes(mark);
    const total = lines.some((line) => is('agreed', line));
    return lines
        .filter((line) => !is('never', line) &&
        (!total || is('agreed', line) || is('extra', line)))
        .map(({ id, amount }) => ({ id, amount }));
}
/** The live records of one type, each with the amounts it consists of. */
async function readRecords(client, storage, work, which) {
    const of = at(storage, work.entityId);
    const values = [];
    const next = (value) => {
        values.push(value);
        return `$${String(values.length)}`;
    };
    const customer = of.column(work.customerRelationId);
    const wanted = 'record' in which
        ? `${of.id} = ${next(which.record.id)}::uuid AND ${of.company} IS NOT DISTINCT FROM ${next(which.record.company)}`
        : `${customer} = ${next(which.customer)}::uuid AND ${of.live}
          AND ${of.column(work.stateFieldId)}::text = ANY(${next(work.stateIds)}::text[])
          AND (${of.id} IS DISTINCT FROM ${next(which.except?.id ?? null)}::uuid
            OR ${of.company} IS DISTINCT FROM ${next(which.except?.company ?? null)})
          ${which.company === null ? '' : `AND ${of.company} = ${next(which.company)}`}`;
    const { relationId, lineEntityId, fieldId } = work.amount;
    const lines = relationId && lineEntityId ? at(storage, lineEntityId) : undefined;
    const line = (column) => column.replace(/^t\./u, 'l.');
    const { rows } = await client.query(`SELECT ${of.id}::text AS id, ${of.company} AS company, ${customer}::text AS customer,
            ${currencySql(of, work.currency, next)} AS currency,
            ${of.column(work.stateFieldId)}::text AS state, ${of.live} AS live,
            ${lines ? `${line(lines.id)}::text` : `${of.id}::text`} AS part,
            ${lines ? line(lines.column(fieldId)) : of.column(fieldId)}::text AS amount,
            ${lines && work.marks ? `${line(lines.column(work.marks.fieldId))}::text` : 'NULL::text'} AS mark
       FROM ${of.table} t
       ${lines
        ? `LEFT JOIN ${lines.table} l ON l.tenant_id = t.tenant_id AND l.environment_id = t.environment_id
            AND ${line(lines.column(relationId))} = ${of.id} AND ${line(lines.live)}
            AND ${line(lines.company)} IS NOT DISTINCT FROM ${of.company}`
        : ''}
      WHERE ${of.here} AND ${wanted}
      ORDER BY id, company, part
      LIMIT ${String(MAX_AGREED_LINES + 1)}`, values);
    if (rows.length > MAX_AGREED_LINES)
        return null;
    const records = new Map();
    for (const { part, amount, mark, ...row } of rows) {
        const record = records.get(keyOf(row)) ?? { ...row, lines: [] };
        if (part !== null)
            record.lines.push({ id: part, amount, mark });
        records.set(keyOf(row), record);
    }
    return [...records.values()].map((record) => ({
        ...record,
        parts: owedParts(work, record.lines),
    }));
}
/**
 * What issued invoices took from each part (a line, or the whole record): the
 * amount before tax of every line that was made from it and is on an issued
 * invoice that is not void. A draft takes nothing. A supplier's bill made from
 * the same line is no invoice to this customer and is not found among them.
 */
async function billedOf(client, storage, rule, work, records) {
    const wanted = [];
    const { lineEntityId } = work.amount;
    if (lineEntityId)
        for (const record of records)
            for (const { id } of record.parts)
                wanted.push({
                    part: keyOf({ id, company: record.company }),
                    entityId: lineEntityId,
                    id,
                });
    else {
        for (const record of records)
            wanted.push({
                part: keyOf(record),
                entityId: work.entityId,
                id: record.id,
            });
        // An amount of the whole record is billed through any of its lines.
        for (const { relationId, entityId } of work.lines) {
            if (!records.length)
                break;
            const lines = at(storage, entityId);
            const { rows } = await client.query(`SELECT ${lines.id}::text AS id, ${lines.column(relationId)}::text AS parent,
                ${lines.company} AS company
           FROM ${lines.table} t
          WHERE ${lines.here} AND ${lines.column(relationId)} = ANY($1::uuid[])`, [records.map(({ id }) => id)]);
            const known = new Set(records.map(keyOf));
            for (const { id, parent, company } of rows) {
                const part = keyOf({ id: parent, company });
                if (known.has(part))
                    wanted.push({ part, entityId, id });
            }
        }
    }
    const parts = new Map();
    const whole = new Map();
    if (!wanted.length && !records.length)
        return { parts, whole };
    // The stored link is read by the runtime's own login, not by the role a
    // record is written in; that role is taken up again before the next read.
    const { rows: roles } = await client.query('SELECT current_user AS role');
    await client.query('RESET ROLE');
    const { rows: made } = await client.query(`SELECT DISTINCT w.part, s.line_id::text AS line
       FROM unnest($1::text[], $2::text[], $3::uuid[]) w(part, entity, id)
      CROSS JOIN LATERAL platform.open_item_supplied_by_source(w.entity, w.id) s
      WHERE s.issued`, [
        wanted.map((one) => one.part),
        wanted.map((one) => one.entityId),
        wanted.map((one) => one.id),
    ]);
    // Under an amount of the lines, an invoice may have taken the whole record:
    // its line names the record and no line. Time that is billed beside the
    // agreed lines names the record too, by another key, and takes nothing off.
    const { rows: collected } = lineEntityId
        ? await client.query(`SELECT DISTINCT w.company::text || '/' || w.id::text AS part, s.line_id::text AS line
           FROM unnest($2::uuid[], $3::uuid[], $4::text[]) w(id, company, prefix)
          CROSS JOIN LATERAL platform.open_item_supplied_by_key_prefix($1, w.company, w.prefix) s
          WHERE s.issued AND NOT s.released`, [
            DOCGEN_CAPABILITY,
            records.map(({ id }) => id),
            records.map(({ company }) => company),
            records.map(({ id }) => collectSupplyKey(work.entityId, id)),
        ])
        : { rows: [] };
    if (roles[0].role === 'north_star_module_runtime')
        await client.query('SET LOCAL ROLE north_star_module_runtime');
    const lines = [...new Set([...made, ...collected].map((one) => one.line))];
    if (!lines.length)
        return { parts, whole };
    const amounts = new Map();
    for (const { lines: billed, side } of rule.charges) {
        if (!billed || side !== 'debit')
            continue;
        const of = at(storage, billed.entityId);
        const { rows } = await client.query(`SELECT ${of.id}::text AS id, ${of.company} AS company,
              ${of.column(billed.amountFieldId)}::text AS amount
         FROM ${of.table} t
        WHERE ${of.here} AND ${of.live} AND ${of.id} = ANY($1::uuid[])`, [lines]);
        for (const row of rows)
            if (row.amount !== null)
                amounts.set(keyOf(row), amountUnits(row.amount));
    }
    for (const [found, sums] of [
        [made, parts],
        [collected, whole],
    ])
        for (const { part, line } of found)
            // An invoice stands in the company of the record it was made from.
            sums.set(part, (sums.get(part) ?? 0n) +
                (amounts.get(`${part.slice(0, part.indexOf('/'))}/${line}`) ?? 0n));
    return { parts, whole };
}
/** What is left to bill of one part: never past nothing, in either sign. */
const left = (amount, billed) => {
    const rest = amount - billed;
    return amount < 0n ? (rest < 0n ? rest : 0n) : rest > 0n ? rest : 0n;
};
/** What one record still brings to the limit. */
export async function ownAmount(client, storage, rule, entityId, recordOf, after = {}) {
    const work = rule.works.find((one) => one.entityId === entityId);
    if (!work)
        throw new Error('credit limit asked of another record type');
    const records = await readRecords(client, storage, work, {
        record: recordOf,
    });
    const stored = records?.[0];
    // What is owed is worked out from the lines as they will stand: a mark that
    // changes, or a total that goes, changes what the others count for.
    const lines = new Map(stored?.lines.map((one) => [one.id, one]));
    for (const [id, amount] of after.parts ?? [])
        if (amount === undefined)
            lines.delete(id);
        else
            lines.set(id, {
                id,
                amount,
                mark: after.marks?.has(id)
                    ? after.marks.get(id)
                    : (lines.get(id)?.mark ?? null),
            });
    const partKey = (id) => keyOf({ id, company: recordOf.company });
    const rests = new Map();
    let amount = null;
    if (stored) {
        const record = {
            ...stored,
            parts: owedParts(work, [...lines.values()]),
        };
        const { parts: billed, whole } = await billedOf(client, storage, rule, work, [record]);
        amount = 0n;
        for (const part of record.parts) {
            const rest = part.amount === null
                ? null
                : left(amountUnits(part.amount), billed.get(partKey(part.id)) ?? 0n);
            rests.set(part.id, rest);
            amount = amount === null || rest === null ? null : amount + rest;
        }
        if (amount !== null)
            amount = left(amount, whole.get(keyOf(recordOf)) ?? 0n);
    }
    const customer = after.customer === undefined ? (stored?.customer ?? null) : after.customer;
    const currency = after.currency === undefined ? stored?.currency : after.currency;
    return {
        customer,
        currency: currency || null,
        amount,
        field: work.amount.label,
        tooMany: records === null,
        counts: work.stateIds.includes(stored?.state ?? ''),
        agreed: !!stored?.live && work.stateIds.includes(stored.state ?? ''),
        rests,
    };
}
/** What counts for this customer besides `record`. */
export async function ownCredit(client, storage, rule, of) {
    let open = 0n;
    let agreed = 0n;
    let unknown = null;
    const elsewhere = [];
    const companies = new Set();
    const abroad = (name, currency, units) => elsewhere.push({
        name,
        amount: `${currency ?? 'no currency'} ${amountText(units)}`,
    });
    // A customer that belongs to one company has nothing in another.
    const only = at(storage, rule.customerEntityId).owned ? of.company : null;
    for (const charge of rule.charges) {
        const item = at(storage, charge.entityId);
        const { rows } = await client.query(`SELECT ${item.company} AS company, ${item.column(charge.numberFieldId)}::text AS number,
              ${item.column(charge.currencyFieldId)}::text AS currency,
              ${item.column(charge.balanceFieldId)}::text AS balance
         FROM ${item.table} t
        WHERE ${item.here} AND ${item.live}
          AND ${item.column(charge.customerRelationId)} = $1::uuid
          AND ${item.column(charge.stateFieldId)}::text <> ALL($2::text[])
          AND ${item.column(charge.balanceFieldId)} <> 0
          AND ($3::text IS NULL OR ${item.company} = $3)
        ORDER BY 2`, [of.customer, [charge.draft, charge.void], only]);
        for (const row of rows) {
            const units = amountUnits(row.balance) * (charge.side === 'credit' ? -1n : 1n);
            if (row.company)
                companies.add(row.company);
            if (row.currency === of.currency)
                open += units;
            else
                abroad(`${charge.label} ${row.number ?? 'without a number'}`, row.currency, units);
        }
    }
    for (const work of rule.works) {
        const records = await readRecords(client, storage, work, {
            customer: of.customer,
            company: only,
            except: of.record,
        });
        if (!records)
            return {
                open,
                agreed,
                elsewhere,
                companies: [...companies],
                unknown,
                tooMany: true,
            };
        const { parts: billed, whole } = await billedOf(client, storage, rule, work, records);
        const foreign = new Map();
        for (const record of records) {
            if (record.company)
                companies.add(record.company);
            let rest = 0n;
            for (const { id, amount } of record.parts)
                rest =
                    amount === null || rest === null
                        ? null
                        : rest +
                            left(amountUnits(amount), billed.get(keyOf({ id, company: record.company })) ?? 0n);
            if (rest === null) {
                unknown ??= {
                    entityId: work.entityId,
                    recordId: record.id,
                    field: work.amount.label,
                };
                continue;
            }
            rest = left(rest, whole.get(keyOf(record)) ?? 0n);
            if (record.currency === of.currency)
                agreed += rest;
            else if (rest !== 0n)
                foreign.set(record.currency, (foreign.get(record.currency) ?? 0n) + rest);
        }
        for (const [currency, units] of foreign)
            abroad(`agreed ${work.label}`, currency, units);
    }
    return {
        open,
        agreed,
        elsewhere,
        companies: [...companies].sort(),
        unknown,
        tooMany: false,
    };
}
/**
 * Reads until two answers in a row are the same. The figures come from several
 * reads; an invoice issued between them would leave its amount in neither (or
 * a void in neither), and that would look like room.
 */
export async function settled(read, key, busy) {
    let before = await read();
    for (let turn = 0; turn < 4; turn += 1) {
        const now = await read();
        if (key(now) === key(before))
            return now;
        before = now;
    }
    throw busy();
}
