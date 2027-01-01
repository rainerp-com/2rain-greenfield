/**
 * GOING-OUT-1: whether what was billed from a record is paid, asked by the
 * action the company chose and again when something of the record goes out.
 *
 * Its bills are the live lines a button or a price rule made from it, as its
 * page finds them (`storedInvoiceLinesSql`), of its own company alone. What was
 * paid is what every bill's own balance says, so a payment that was taken back
 * is owed again. Money held for the record counts as far as its payment still
 * funds it, and only of the kinds the rule names. One currency never pays another.
 *
 * Who refuses holds the bills and the money held still first: taking a payment
 * back writes both, so of two at once one goes first. It never waits, as no
 * fact does.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { amountReads } from '../../canonical-model/src/paid-amount.js';
import {
  BILLS_PAID_SENTENCES as SAYS,
  type PaidFigures,
} from '../../canonical-model/src/bills-paid.js';
import { percentUnits } from '../../canonical-model/src/bill-share.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import {
  heldForRelationId,
  isHeldMoney,
  isMoneyReceived,
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { billsACustomer } from '../../canonical-model/src/open-item-void.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { billedRowsIn, columnOf, entityOf, HERE } from './billed-stands.js';
import type { CreditAnswer } from './credit-limit-fact.js';
import { invoiceTypesOf, suppliedBills } from './docgen-open-drafts.js';
import { paidAmountAnswer, readAmount } from './paid-amount-fact.js';
import { recordTable, quotedIdentifier as identifier } from './record-table.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  asRuntime,
  hidden,
  holdsStill,
  tells,
  type Asked,
  type FactAnswer,
} from './record-facts.js';
import { storedInvoiceLinesSql } from './record-invoiced-read.js';
import { trimmedText } from '../../canonical-model/src/money-text.js';

export type CompiledBillsPaid = Extract<
  CompiledMoveCondition,
  { kind: 'billsPaid' }
>;

const SCALE = 18;
export const units = (value: string | null): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value ?? '0');
  if (!match || (match[3]?.length ?? 0) > SCALE)
    throw new Error('bills paid: an amount is not an exact decimal');
  const all = BigInt(match[2]! + (match[3] ?? '').padEnd(SCALE, '0'));
  return match[1] ? -all : all;
};
export const text = (value: bigint): string => trimmedText(value, SCALE);
export const least = (...of: readonly [bigint, ...bigint[]]): bigint =>
  of.reduce((a, b) => (b < a ? b : a));
/** So many percent of an amount, to the cent, half a cent up. */
const shareOf = (value: bigint, percent: bigint): bigint => {
  const cent = 10n ** BigInt(SCALE - 2);
  const whole = 1_000_000n * cent;
  return ((2n * value * percent + whole) / (2n * whole)) * cent;
};

/** What is held for the record by one payment, as far as it is still funded. */
export interface HeldFunds {
  readonly itemId: string;
  readonly customer: string | null;
  readonly currency: string;
  readonly funds: bigint;
  /** Of that, what is money that came in, and no credit note. */
  readonly money: bigint;
}
export interface Bill {
  readonly entityId: string;
  readonly id: string;
  readonly number: string | null;
  readonly draft: boolean;
  readonly currency: string;
  readonly total: bigint;
  readonly owes: bigint;
  /** What credits of its own lines that are used on it took off. */
  readonly credited: bigint;
  /** What money that came in paid on it; a write-off and a credit note are none. */
  readonly received: bigint;
  /** What a write-off, or a credit that names none of its lines, took off: a
   * credit of the lines of another bill too. */
  readonly loose: bigint;
  /** Its lines that were made from the record, and what kind they are. */
  readonly own: readonly string[];
  /** All the active supplies of this same type of bill in its company. */
  readonly supplied: readonly { readonly line: string }[];
  readonly customer: string | null;
  readonly lines: OpenItemTypeBinding['lines'];
}
/** What a bill comes to and what was paid on it: what any credit note or a
 * write-off took off is not owed any more, and was not paid either. */
const billedOn = (one: Bill): bigint => one.total - one.credited - one.loose;
const paidOn = (one: Bill): bigint => billedOn(one) - one.owes;

/** The bills of the record, and what is held for it: by kind, then currency. */
export async function readPaid(
  {
    client,
    storage: stored,
    given,
  }: Pick<Asked<CompiledBillsPaid>, 'client' | 'storage' | 'given'>,
  hold: boolean,
): Promise<{
  readonly bills: readonly Bill[];
  readonly held: ReadonlyMap<string, ReadonlyMap<string, bigint>>;
  /** The same, each by itself. */
  readonly funds: readonly HeldFunds[];
}> {
  const storage = stored as unknown as StorageTargetPayloadV1;
  const { company, entityId, recordId } = given;
  const catalog = given.view.projections.operation.payload;
  if (company === null)
    throw new Error('a record that is billed has a company');
  // By the record and by each of its lines, removed ones too.
  const sources = [{ entityId, recordId }];
  for (const link of storage.relations) {
    if (
      link.targetEntityId !== entityId ||
      !link.relationId.endsWith('_parent')
    )
      continue;
    const child = entityOf(storage, link.sourceEntityId);
    const scope = billedRowsIn(child, company, recordId);
    const { rows } = await client.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${recordTable(child)}
        WHERE ${scope.where} AND ${identifier(link.relationColumn.physicalName)} = $1`,
      scope.values,
    );
    for (const { id } of rows)
      sources.push({ entityId: link.sourceEntityId, recordId: id });
  }
  const candidates = await asRuntime(client, async () => {
    const found = new Map<string, Set<string>>();
    for (const source of sources) {
      const { rows } = await client.query<{ itemId: string; lineId: string }>(
        storedInvoiceLinesSql(company, source),
      );
      for (const { itemId, lineId } of rows)
        found.set(itemId, (found.get(itemId) ?? new Set()).add(lineId));
    }
    return found;
  });
  // An old supply has a line and a header but no type. Its source lookup
  // predates company selection too. Resolve the pair before naming a bill
  // and keep all its other lines on exactly that same paper.
  const types = candidates.size ? invoiceTypesOf(catalog, '') : [];
  const supplies = candidates.size
    ? await asRuntime(
        client,
        async () =>
          (
            await client.query<{ id: string; line: string; issued: boolean }>(
              `SELECT b.id::text AS id, s.line_id::text AS line, s.issued
               FROM unnest($1::uuid[]) b(id)
              CROSS JOIN LATERAL platform.open_item_supplied_of(b.id) s
              WHERE s.legal_entity_id=$2 AND NOT s.released`,
              [[...candidates.keys()], company],
            )
          ).rows,
      )
    : [];
  const local = new Set(
    supplies
      .filter(({ id, line }) => candidates.get(id)?.has(line))
      .map(({ id }) => id),
  );
  const relevant = supplies.filter(({ id }) => local.has(id));
  const resolved = await suppliedBills(
    client,
    storage,
    types,
    company,
    relevant.map(({ line }) => line),
  );
  type Lines = { own: string[]; supplied: { line: string }[] };
  const items = new Map<string, Map<string, Lines>>();
  for (const { id, line, issued } of relevant) {
    const paper = resolved.get(line);
    if (!paper || !paper.live || paper.itemId !== id) {
      // A removed draft is not a bill. Never guess the owner of an issued
      // supply or choose between two types with the same pair of IDs.
      if (!issued && paper !== null) continue;
      throw new ModuleRuntimeInterpreterError(
        'MODULE_TRANSITION_GUARD_REFUSED',
        'A bill for this record could not be identified. Check its lines before trying again. Nothing was changed.',
      );
    }
    const type = paper.binding.item.entityId;
    const inType = items.get(type) ?? new Map<string, Lines>();
    const lines: Lines = inType.get(id) ?? { own: [], supplied: [] };
    lines.supplied.push({ line });
    if (candidates.get(id)?.has(line)) lines.own.push(line);
    inType.set(id, lines);
    items.set(type, inType);
  }
  const lock = hold ? ' FOR SHARE NOWAIT' : '';
  const rowsOf = async (
    item: OpenItemTypeBinding,
    where: string,
    values: readonly unknown[],
  ) => {
    const entity = entityOf(storage, item.entityId);
    const at = (id: string) => columnOf(storage, entity, id);
    return (
      await client.query<{
        id: string;
        state: string | null;
        number: string | null;
        currency: string | null;
        customer: string | null;
        total: string | null;
        balance: string | null;
      }>(
        `SELECT record_id::text AS id, ${at(item.stateFieldId)}::text AS state,
                ${at(item.numberFieldId)}::text AS number,
                ${at(item.currencyFieldId)}::text AS currency,
                ${at(item.counterpartyRelationId)}::text AS customer,
                ${at(item.totalFieldId)}::text AS total, ${at(item.balanceFieldId)}::text AS balance
           FROM ${recordTable(entity)}
          WHERE ${HERE} AND legal_entity_id = $1 AND archived_at IS NULL AND ${where}
          ORDER BY record_id${lock}`,
        [company, ...values],
      )
    ).rows;
  };
  const operations = parsePinnedOperationCatalog(catalog).flatMap((one) =>
    'openItem' in one && one.openItem ? [one.openItem] : [],
  );
  /** What stands used on some documents of a type: money that came in, credits
   * of the lines of that very document, and everything else. A credit of lines
   * may be used on another bill of the customer; no line of that one is less. */
  const usesOn = async (item: OpenItemTypeBinding, ids: readonly string[]) => {
    const found = new Map<string, bigint>();
    const applies = new Map(
      operations.flatMap((one) => {
        const apply = isOpenItemTargetIssue(one) ? one.apply : one;
        return apply.bindingVersion === 'openItem.apply/v1' &&
          apply.target.entityId === item.entityId
          ? [[apply.application.entityId, apply] as const]
          : [];
      }),
    );
    for (const { application, source } of applies.values()) {
      const kind = isMoneyReceived(source) ? 'money' : 'loose';
      const used = entityOf(storage, application.entityId);
      const link = (entity: string, relation: string, target: string) => {
        const [one, more] = storage.relations.filter(
          (r) =>
            r.sourceEntityId === entity &&
            r.relationId === relation &&
            r.targetEntityId === target,
        );
        if (!one || more)
          throw new Error('bills paid: a payment has no matching link');
        return identifier(one.relationColumn.physicalName);
      };
      const to = link(
        used.entityId,
        application.targetRelationId,
        item.entityId,
      );
      const from = link(
        used.entityId,
        application.sourceRelationId,
        source.entityId,
      );
      const note = entityOf(storage, source.entityId);
      // A settled payment can no longer be spent, but its applications
      // still count. Read the three issued states of this source's type.
      const { open, partiallySettled, settled } = source.states;
      const state = columnOf(storage, note, source.stateFieldId);
      const active = `FROM ${recordTable(note)} note
          WHERE ${HERE} AND note.legal_entity_id=$2 AND note.archived_at IS NULL
            AND note.${state}::text = ANY($3::text[])
            AND note.record_id = used.${from}`;
      let ofItsLines = 'false';
      if (source.credits?.invoice.entityId === item.entityId) {
        const bill = link(
          note.entityId,
          source.credits.invoiceRelationId,
          item.entityId,
        );
        ofItsLines = `EXISTS (SELECT 1 ${active} AND note.${bill} = used.${to})`;
      }
      const { rows: uses } = await client.query<{
        id: string;
        own: boolean;
        sum: string;
      }>(
        `SELECT ${to}::text AS id, ${ofItsLines} AS own,
                sum(${columnOf(storage, used, application.amountFieldId)})::text AS sum
           FROM ${recordTable(used)} used
          WHERE ${HERE} AND archived_at IS NULL AND ${to} = ANY($1::uuid[])
            AND used.legal_entity_id=$2 AND EXISTS (SELECT 1 ${active})
          GROUP BY 1, 2`,
        [ids, company, [open, partiallySettled, settled]],
      );
      for (const { id, own, sum } of uses) {
        const key = `${own ? 'byLine' : kind} ${id}`;
        found.set(key, (found.get(key) ?? 0n) + units(sum));
      }
    }
    return (kind: 'money' | 'byLine' | 'loose', id: string) =>
      found.get(`${kind} ${id}`) ?? 0n;
  };
  const bills: Bill[] = [];
  for (const { item } of types) {
    if (!billsACustomer(item) || item.credits) continue;
    const byId = items.get(item.entityId);
    if (!byId) continue;
    const ids = [...byId].flatMap(([id, lines]) =>
      lines.own.length ? [id] : [],
    );
    if (!ids.length) continue;
    const rows = (
      await rowsOf(item, 'record_id = ANY($2::uuid[])', [ids])
    ).filter(({ state }) => state !== item.states.void);
    if (!rows.length) continue;
    const uses = await usesOn(
      item,
      rows.map(({ id }) => id),
    );
    for (const row of rows)
      bills.push({
        entityId: item.entityId,
        id: row.id,
        number: row.number,
        draft: row.state === item.states.draft,
        currency: row.currency ?? '',
        total: units(row.total),
        owes: units(row.balance),
        credited: uses('byLine', row.id),
        received: uses('money', row.id),
        loose: uses('loose', row.id),
        customer: row.customer,
        ...byId.get(row.id)!,
        lines: item.lines,
      });
  }
  const kinds = operations.flatMap((one) =>
    isOpenItemTargetIssue(one) &&
    // A customer's money alone: what a supplier was paid ahead pays nothing
    // here, also where the company links it by the same words (BATCH-285).
    isHeldMoney(one.issue.item) &&
    storage.relations.some(
      (r) =>
        r.sourceEntityId === one.issue.item.entityId &&
        r.relationId === heldForRelationId(one.issue.item.entityId) &&
        r.targetEntityId === entityId,
    )
      ? [one.issue.item]
      : [],
  );
  const held = new Map<string, Map<string, bigint>>();
  const each: HeldFunds[] = [];
  for (const item of new Map(
    kinds.map((one) => [one.entityId, one]),
  ).values()) {
    const of = new Map<string, bigint>();
    held.set(item.entityId, of);
    const entity = entityOf(storage, item.entityId);
    const link = columnOf(storage, entity, heldForRelationId(item.entityId));
    const rows = await rowsOf(item, `${link} = $2`, [recordId]);
    if (!rows.length) continue;
    const uses = await usesOn(
      item,
      rows.map(({ id }) => id),
    );
    for (const row of rows) {
      if (row.state === item.states.draft || row.state === item.states.void)
        continue;
      // What its balance says was released, or its payment was taken back.
      const funds = units(row.total) - units(row.balance);
      if (funds > 0n && row.currency) {
        of.set(row.currency, (of.get(row.currency) ?? 0n) + funds);
        each.push({
          itemId: item.entityId,
          customer: row.customer,
          currency: row.currency,
          funds,
          money: least(funds, uses('money', row.id)),
        });
      }
    }
  }
  return { bills, held, funds: each };
}

export const heldSaid = (one: {
  readonly label: string;
  readonly funds: bigint;
}) => ({
  label: one.label,
  amount: text(one.funds),
});

/** The answer; `within` asks for the figures of a record that is paid too. */
export async function billsPaidAnswer(
  asked: Asked<CompiledBillsPaid>,
  within = false,
  hold = holdsStill(asked),
): Promise<CreditAnswer | null> {
  const { given, condition: rule, names } = asked;
  const { subject } = given;
  const books = await readPaid(asked, hold).catch((error: unknown) => {
    if ((error as { code?: unknown }).code === '55P03')
      throw new ModuleRuntimeInterpreterError(
        'MODULE_TRANSITION_GUARD_REFUSED',
        SAYS.busy(subject),
      );
    throw error;
  });
  const { bills, held } = books;
  // OWN-NAMES-1: these are figures of every bill, so of nobody's own alone.
  const mayRead =
    [
      ...rule.billReadQueryIds,
      ...rule.heldReadQueryIds,
      ...amountReads(rule),
    ].every(names.mayRead) &&
    ![
      ...bills.map(({ entityId }) => entityId),
      ...rule.held.map(({ itemId }) => itemId),
    ].some(names.onlyTheirs);
  // OUTSIDE-1-A7: so much, whatever its bills come to and before there is one.
  if (rule.amount)
    return paidAmountAnswer(
      asked,
      await readAmount(asked, rule.amount),
      books,
      mayRead,
      within,
    );
  const stop = (sentence: string, about: readonly Bill[] = []): CreditAnswer =>
    mayRead
      ? {
          over: true,
          fact: tells(sentence, about[0]?.entityId ?? null, about.length),
        }
      : { over: true, fact: hidden(SAYS.hidden(subject)), unseen: true };
  // By its number, as a customer reads it; a draft has none yet.
  const name = async (one: Bill) =>
    one.number?.trim() || (await names.title(one.entityId, one.id));
  const issued = bills.filter((one) => !one.draft);
  const drafts = bills.filter((one) => one.draft);
  if (drafts.length)
    return stop(
      SAYS.draft(subject, mayRead ? await Promise.all(drafts.map(name)) : []),
      drafts,
    );
  if (!issued.length) return stop(SAYS.none(subject));
  const percent = rule.share === undefined ? null : percentUnits(rule.share);
  const said: string[] = [];
  const open: Bill[] = [];
  let over = false;
  for (const currency of [
    ...new Set(issued.map((one) => one.currency)),
  ].sort()) {
    const own = issued.filter((one) => one.currency === currency);
    const sum = (of: (one: Bill) => bigint) =>
      own.reduce((all, one) => all + of(one), 0n);
    const billed = sum(billedOn);
    const paid = sum(paidOn);
    const needed = percent === null ? billed : shareOf(billed, percent);
    const kinds = rule.held.map((kind) => ({
      ...kind,
      funds: held.get(kind.itemId)?.get(currency) ?? 0n,
    }));
    const kept = kinds.reduce(
      (all, kind) => all + (kind.counts ? kind.funds : 0n),
      0n,
    );
    const missing = needed - paid - kept;
    if (missing > 0n) over = true;
    else if (!within) continue;
    const owing = own.filter((one) => one.owes > 0n);
    if (missing > 0n) open.push(...owing);
    if (!mayRead) continue;
    const figures: PaidFigures = {
      currency,
      billed: text(billed),
      paid: text(paid),
      held: kinds.filter((one) => one.counts && one.funds > 0n).map(heldSaid),
      apart: kinds.filter((one) => !one.counts && one.funds > 0n).map(heldSaid),
      counting: rule.held.flatMap((one) => (one.counts ? [one.label] : [])),
      needed: text(needed),
      missing: missing > 0n ? text(missing) : null,
      open: await Promise.all(
        owing.slice(0, 4).map(async (one) => ({
          name: await name(one),
          owes: text(one.owes),
        })),
      ),
    };
    said.push(SAYS.figures(subject, rule.share, figures));
  }
  if (!over && !within) return null;
  if (!mayRead) return over ? stop('') : null;
  return { ...stop(said.join(' '), open), over };
}

/** Null while the bills are paid as far as they have to be. */
export async function billsPaidFact(
  asked: Asked<CompiledBillsPaid>,
): Promise<FactAnswer | null> {
  const answer = await billsPaidAnswer(asked);
  return answer?.over ? answer.fact : null;
}
