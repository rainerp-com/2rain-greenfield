/**
 * BOOKS-HANDS-1: money put on its papers, and taken off them again, made ready
 * for a person's yes. Everything is read as that person, by what the operation's
 * own binding says of the two record types; no type is known here. What is
 * refused here is refused by the engine as well, under its locks: this only
 * says it before the yes, in words.
 */
import { randomUUID } from 'node:crypto';

import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import { openItemUnits } from '../../canonical-model/src/open-item-detail.js';
import type { OpenItemList } from '../../canonical-model/src/open-item-lists.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../runtime/src/semantic-query-gateway.js';

export interface MoneyUse {
  readonly arguments: ImmutableJsonValue;
  /** The first line it writes or takes back: what its read-back reads. */
  readonly reads: string;
  readonly sentence: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
export interface MoneyUseReads {
  /** A record this person may read now, with this one link named; else null. */
  readonly read: (
    entityId: string,
    recordId: string,
    relationId?: string,
  ) => Promise<SemanticRecordDto | null>;
  /** Whether a lookup of this session gave the record. */
  readonly lookedUp: (entityId: string, recordId: string) => Promise<boolean>;
  readonly named: (record: SemanticRecordDto) => string | null;
  readonly typeOf: (entityId: string) => string;
}

export class MoneyUseRefused extends Error {}
const refuse = (sentence: string): never => {
  throw new MoneyUseRefused(`${sentence} Nothing was planned.`);
};
const money = (currency: string, units: bigint, scale: number) => {
  const digits = units.toString().padStart(scale + 1, '0');
  const cut = digits.length - scale;
  // As a person reads money: two places at least, no idle ones beyond them.
  const places = digits
    .slice(cut)
    .replace(/0+$/u, '')
    .padEnd(Math.min(2, scale), '0');
  return `${currency} ${digits.slice(0, cut)}${places ? `.${places}` : ''}`;
};

interface Standing {
  readonly name: string;
  readonly currency: string;
  readonly party: string | null;
  readonly open: bigint;
}

/** What is open on a document, or left of money received or paid. */
async function standing(
  { read, named, typeOf }: MoneyUseReads,
  item: OpenItemTypeBinding,
  recordId: string,
): Promise<Standing> {
  const type = typeOf(item.entityId);
  const record = await read(
    item.entityId,
    recordId,
    item.counterpartyRelationId,
  );
  if (!record || record.archived)
    return refuse(`The person cannot see the ${type} ${recordId}.`);
  const name = named(record) ?? `the ${type} without a number`;
  const state = record.values[item.stateFieldId];
  if (state !== item.states.open && state !== item.states.partiallySettled)
    return refuse(
      state === item.states.draft
        ? `${name} is still a draft: issue it first.`
        : `Nothing is open on ${name} any more.`,
    );
  const currency = record.values[item.currencyFieldId];
  const balance = record.values[item.balanceFieldId];
  if (typeof currency !== 'string' || typeof balance !== 'string')
    return refuse(`The person cannot see what is open on ${name}.`);
  return {
    name,
    currency,
    party:
      record.relationLabels?.[item.counterpartyRelationId]?.recordId ?? null,
    open: openItemUnits(balance, item.scale),
  };
}

/** Uses money on documents: each one by name, what is open and what it gets. */
async function putOn(
  list: Extract<OpenItemList, { kind: 'use' }>,
  reads: MoneyUseReads,
  recordId: string,
  given: unknown,
): Promise<MoneyUse> {
  const parsed = list.schema.safeParse(given);
  if (!parsed.success)
    return refuse(`This step takes arguments ${list.shape}.`);
  const { source, target } = list.binding;
  const { scale } = target;
  const lines = parsed.data.lines.map(({ target: id, amount }) => ({
    id: id.toLowerCase(),
    amount,
  }));
  const from = await standing(reads, source, recordId);
  const rows: string[][] = [];
  let sum = 0n;
  const seen = new Set<string>();
  for (const { id, amount } of lines) {
    if (!(await reads.lookedUp(target.entityId, id)))
      return refuse(
        `The ${reads.typeOf(target.entityId)} ${id} did not come from a lookup. Find the right one first.`,
      );
    const to = await standing(reads, target, id);
    if (seen.has(id))
      return refuse(
        `${to.name} is named twice. Give it one line with the sum.`,
      );
    seen.add(id);
    if ((amount.split('.')[1] ?? '').length > scale || !/[1-9]/u.test(amount))
      return refuse(
        `The amount ${amount} for ${to.name} has to be more than nothing, with at most ${String(scale)} decimals.`,
      );
    const units = openItemUnits(amount, scale);
    if (to.currency !== from.currency)
      return refuse(
        `${to.name} is in ${to.currency} and ${from.name} in ${from.currency}. Nothing is converted.`,
      );
    if (to.party !== null && from.party !== null && to.party !== from.party)
      return refuse(
        `${to.name} and ${from.name} are not of the same customer or supplier.`,
      );
    if (units > to.open)
      return refuse(
        `Only ${money(to.currency, to.open, scale)} is open on ${to.name}, and ${money(to.currency, units, scale)} was named for it.`,
      );
    sum += units;
    rows.push([
      to.name,
      money(to.currency, to.open, scale),
      money(to.currency, units, scale),
    ]);
  }
  if (sum > from.open)
    return refuse(
      `Only ${money(from.currency, from.open, scale)} is left of ${from.name}, and the lines come to ${money(from.currency, sum, scale)}.`,
    );
  const written = lines.map(({ id, amount }) => ({
    applicationId: randomUUID(),
    target: id,
    amount,
  }));
  return {
    arguments: { lines: written },
    reads: written[0]!.applicationId,
    sentence: `Puts ${money(from.currency, sum, scale)} of ${from.name} on ${rows.length === 1 ? rows[0]![0]! : `${String(rows.length)} documents`}. ${money(from.currency, from.open - sum, scale)} is left of it then`,
    columns: ['Document', 'Open now', 'Put on it'],
    rows,
  };
}

/** Takes money off documents again: which, and how much. */
async function takeOff(
  list: Extract<OpenItemList, { kind: 'takeBack' }>,
  reads: MoneyUseReads,
  recordId: string,
  given: unknown,
): Promise<MoneyUse> {
  const parsed = list.schema.safeParse(given);
  if (!parsed.success)
    return refuse(`This step takes arguments ${list.shape}.`);
  const { source, target, application } = list.binding;
  const { scale } = target;
  const ids = parsed.data.applicationIds.map((id) => id.toLowerCase());
  if (new Set(ids).size !== ids.length)
    return refuse('One of these lines is named twice.');
  const paid = await reads.read(source.entityId, recordId);
  const currency = paid?.values[source.currencyFieldId];
  if (!paid || typeof currency !== 'string')
    return refuse('The person cannot see this money.');
  const rows: string[][] = [];
  let sum = 0n;
  for (const id of ids) {
    const [own, put] = (await reads.lookedUp(application.entityId, id))
      ? [
          await reads.read(
            application.entityId,
            id,
            application.sourceRelationId,
          ),
          await reads.read(
            application.entityId,
            id,
            application.targetRelationId,
          ),
        ]
      : [];
    const amount = put?.values[application.amountFieldId];
    const paper = put?.relationLabels?.[application.targetRelationId]?.recordId;
    const document = paper && (await reads.read(target.entityId, paper));
    if (
      own?.relationLabels?.[application.sourceRelationId]?.recordId !==
        recordId ||
      typeof amount !== 'string' ||
      !document
    )
      return refuse(
        `${id} is no line of this money that the person can see, or it was taken back before. Look up its lines first.`,
      );
    const units = openItemUnits(amount, scale);
    sum += units;
    rows.push([
      reads.named(document) ?? `a ${reads.typeOf(target.entityId)}`,
      money(currency, units, scale),
    ]);
  }
  return {
    arguments: { applicationIds: ids },
    reads: ids[0]!,
    sentence: `Takes ${money(currency, sum, scale)} of ${reads.named(paid) ?? 'this money'} off ${rows.length === 1 ? rows[0]![0]! : `${String(rows.length)} documents`} again; they are open for it then`,
    columns: ['Document', 'Taken off it'],
    rows,
  };
}

export const moneyUse = (
  list: OpenItemList,
  reads: MoneyUseReads,
  recordId: string,
  given: unknown,
): Promise<MoneyUse> =>
  list.kind === 'use'
    ? putOn(list, reads, recordId, given)
    : takeOff(list, reads, recordId, given);
