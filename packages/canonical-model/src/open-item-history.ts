import { compareCodeUnits } from './diagnostics.js';
import { ageBand, ageDays, renderDecimal } from './grouped-aggregate-v2.js';
import {
  bindOpenItemDetail,
  type OpenItemDetailBinding,
} from './open-item-detail.js';
import { paidAheadTypes } from './open-item.js';
import type { OpenItemDeclaration } from './open-item-schema.js';
import type {
  ReportAgeBand,
  V6NormalizedApplicationPackage,
} from './schemas.js';

/**
 * AGEING-STATEMENTS-1: who owes what, and since when, at a chosen day.
 *
 * Everything here is derived from the open items a release declares. A record
 * type the owner gives that role in Customize counts from its release on, with
 * nothing more to declare. The figures are rebuilt from dated facts (the issue,
 * the withdrawal, each application and its withdrawal), never from today's
 * stored balance, so a later payment cannot change an earlier day.
 */
export type OpenItemDirection = OpenItemDeclaration['direction'];

export interface OpenItemLedgerApplication {
  readonly entityId: string;
  readonly queryId: string;
  readonly amountFieldId: string;
  readonly ends: readonly [
    { readonly relationId: string; readonly entityId: string },
    { readonly relationId: string; readonly entityId: string },
  ];
}

export interface OpenItemLedgerBinding {
  readonly direction: OpenItemDirection;
  /** One per counterparty record type; together they are the whole ledger. */
  readonly populations: readonly OpenItemDetailBinding[];
  readonly applications: readonly OpenItemLedgerApplication[];
  /** Labels of the types that never post: they cannot be in the ledger. */
  readonly unposted: readonly string[];
  /** BILL-CONTROL-1: the types that keep money paid before the bill. */
  readonly ahead: readonly string[];
}

/**
 * The whole receivable or payable ledger of a release. Null when it declares
 * none. Throws when a declared type has no ordinary, unfiltered list a person
 * could read it by: a total that silently left a type out would be wrong.
 */
export function bindOpenItemLedger(
  def: V6NormalizedApplicationPackage,
  direction: OpenItemDirection,
): OpenItemLedgerBinding | null {
  const items = (def.openItems ?? []).filter(
    (item) => item.direction === direction,
  );
  if (!items.length) return null;
  const listsOf = (entityId: string) =>
    def.queries
      .filter(
        (q) =>
          q.queryType === 'list' &&
          q.lifecycle === 'active' &&
          q.sourceEntity.targetId === entityId,
      )
      .map((q) => q.queryId);
  const targetOf = (relationId: string) => {
    const relation = def.relations.find((r) => r.relationId === relationId);
    if (!relation) throw new Error('Open-item link unavailable.');
    return relation.targetEntity.targetId;
  };
  const counterparties = [
    ...new Set(items.map((item) => targetOf(item.counterpartyRelationId))),
  ].sort(compareCodeUnits);
  const populations = counterparties.map((counterpartyEntityId) => {
    const own = items.filter(
      (item) => targetOf(item.counterpartyRelationId) === counterpartyEntityId,
    );
    const titles = def.fields
      .filter(
        (f) =>
          f.entity.targetId === counterpartyEntityId &&
          f.fieldType.kind === 'textFieldType' &&
          f.presence === 'required' &&
          f.lifecycle === 'active',
      )
      // A name reads better than a code; then the declared order decides.
      .sort(
        (a, b) =>
          Number(!a.fieldId.endsWith('_name')) -
          Number(!b.fieldId.endsWith('_name')),
      )
      .map((f) => f.fieldId);
    let failure: unknown;
    // Each source is chosen on its own, so the search stays linear.
    const bind = (partyQueryId: string, titleFieldId: string) => {
      const sourceQueryIds = own.map((item) => {
        const found = listsOf(item.entityId).find((queryId) => {
          try {
            bindOpenItemDetail(
              { ...def, openItems: [item] },
              {
                direction,
                counterpartyEntityId,
                titleFieldId,
                partyQueryId,
                sourceQueryIds: [queryId],
              },
            );
            return true;
          } catch (error) {
            failure = error;
            return false;
          }
        });
        if (!found) throw failure ?? new Error('Open-item list unavailable.');
        return found;
      });
      return bindOpenItemDetail(def, {
        direction,
        counterpartyEntityId,
        titleFieldId,
        partyQueryId,
        sourceQueryIds,
      });
    };
    for (const partyQueryId of listsOf(counterpartyEntityId))
      for (const titleFieldId of titles)
        try {
          return bind(partyQueryId, titleFieldId);
        } catch (error) {
          failure = error;
        }
    throw failure ?? new Error('Counterparty list unavailable.');
  });
  const owned = new Set<string>(items.map((item) => item.entityId));
  const applications = (def.openItemApplications ?? []).flatMap((a) => {
    const ends = [
      {
        relationId: a.sourceRelationId,
        entityId: targetOf(a.sourceRelationId),
      },
      {
        relationId: a.targetRelationId,
        entityId: targetOf(a.targetRelationId),
      },
    ] as const;
    if (!ends.some((end) => owned.has(end.entityId))) return [];
    const queryId = def.queries.find(
      (q) =>
        q.queryType === 'list' &&
        q.lifecycle === 'active' &&
        q.tier === 'q0' &&
        !q.readModel &&
        q.sourceEntity.targetId === a.entityId &&
        // An earlier day's balance reveals the amount, so the list must too.
        q.selections.some((s) => s.field.targetId === a.amountFieldId) &&
        q.legalEntityScope?.cardinality === 'exactlyOne',
    )?.queryId;
    if (!queryId) throw new Error('Open-item application list unavailable.');
    return [
      {
        entityId: a.entityId,
        queryId,
        amountFieldId: a.amountFieldId,
        ends,
      },
    ];
  });
  const posting = new Set<string>(
    (def.openItemPostings ?? []).map((p) => p.openItemEntityId),
  );
  const ahead = paidAheadTypes(def);
  return {
    direction,
    populations,
    applications,
    ahead: items
      .map((item) => item.entityId)
      .filter((entityId) => ahead.has(entityId)),
    unposted: items
      .filter((item) => !posting.has(item.entityId))
      .map(
        (item) => def.entities.find((e) => e.entityId === item.entityId)!.label,
      ),
  };
}

export interface DatedOpenItem {
  readonly key: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly partyId: string;
  readonly partyTitle: string;
  readonly label: string;
  readonly number: string;
  readonly side: 'debit' | 'credit';
  readonly currency: string | null;
  readonly dueDate: string | null;
  readonly total: bigint;
  /** The company day it began to be owed: its document date, else its issue. */
  readonly from: string;
  /** The company day it was withdrawn. */
  readonly withdrawn: string | null;
}

export interface DatedApplication {
  /** The keys of its two items, in either order. */
  readonly ends: readonly [string, string];
  readonly amount: bigint;
  readonly from: string;
  readonly withdrawn: string | null;
}

export interface OpenItemHistory {
  /** Decimal places of every amount here. */
  readonly scale: number;
  readonly items: readonly DatedOpenItem[];
  readonly applications: readonly DatedApplication[];
}

const later = (...days: string[]) =>
  days.reduce((a, b) => (compareCodeUnits(a, b) >= 0 ? a : b));
const live = (
  row: { from: string; withdrawn: string | null },
  day: string,
): boolean =>
  compareCodeUnits(row.from, day) <= 0 &&
  (row.withdrawn === null || compareCodeUnits(row.withdrawn, day) > 0);

/** What each live item still had open at the end of `day`. */
export function openItemsAt(history: OpenItemHistory, day: string) {
  const items = new Map(history.items.map((item) => [item.key, item]));
  const applied = new Map<string, bigint>();
  for (const application of history.applications) {
    const ends = application.ends.map((key) => items.get(key));
    // Money cannot settle a document before both of them exist.
    const from = later(
      application.from,
      ...ends.flatMap((end) => (end ? [end.from] : [])),
    );
    if (!live({ from, withdrawn: application.withdrawn }, day)) continue;
    // MOVE-IN-1: a bill of the old system ends on the day it came in on. What
    // was on it for a while stayed open on its other end.
    if (ends.some((end) => end?.withdrawn && end.withdrawn <= day)) continue;
    for (const key of application.ends)
      applied.set(key, (applied.get(key) ?? 0n) + application.amount);
  }
  return history.items.flatMap((item) => {
    if (!live(item, day)) return [];
    const open = item.total - (applied.get(item.key) ?? 0n);
    if (open < 0n) throw new RangeError('An open item is over-applied.');
    return [{ item, open }];
  });
}

export interface PaidAhead {
  readonly currency: string | null;
  readonly rows: readonly {
    readonly partyId: string;
    readonly partyTitle: string;
    readonly amount: string;
    /** What is owed to the same supplier in the same currency, that day. */
    readonly owed: string;
  }[];
  readonly amount: string;
}

/** BILL-CONTROL-1: money paid to each supplier before the bill, as it stood on
 * its own account at the end of `day`: until its paper is void it is not on the
 * payable account, so no other figure here holds it. */
export function paidAheadAt(
  history: OpenItemHistory,
  day: string,
  types: readonly string[],
): PaidAhead[] {
  const text = (value: bigint) => renderDecimal(value, history.scale);
  const currencies = new Map<
    string | null,
    Map<string, { title: string; amount: bigint; owed: bigint }>
  >();
  for (const { item, open } of openItemsAt(history, day)) {
    const parties = currencies.get(item.currency) ?? new Map();
    currencies.set(item.currency, parties);
    const party = parties.get(item.partyId) ?? {
      title: item.partyTitle,
      amount: 0n,
      owed: 0n,
    };
    parties.set(item.partyId, party);
    party.owed += item.side === 'credit' ? -open : open;
    if (types.includes(item.entityId)) party.amount += item.total;
  }
  return [...currencies]
    .sort(([a], [b]) => compareCodeUnits(a ?? '~', b ?? '~'))
    .flatMap(([currency, parties]) => {
      const rows = [...parties]
        .filter(([, party]) => party.amount > 0n)
        .map(([partyId, { title, amount, owed }]) => ({
          partyId,
          partyTitle: title,
          amount: text(amount),
          owed: text(owed),
        }))
        .sort(
          (a, b) =>
            compareCodeUnits(a.partyTitle, b.partyTitle) ||
            compareCodeUnits(a.partyId, b.partyId),
        );
      const total = [...parties.values()].reduce((a, p) => a + p.amount, 0n);
      return rows.length ? [{ currency, rows, amount: text(total) }] : [];
    });
}

/** TOGETHER-1: what these papers came to within some days, by currency: a paper
 * counts on its own day, and one that was withdrawn is taken off on that day. */
export function billedOf(
  history: OpenItemHistory,
  since: string,
  through: string,
  records: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const within = (day: string | null) =>
    day !== null && day >= since && day <= through;
  const sums = new Map<string, bigint>();
  for (const { recordId, currency, total, from, withdrawn } of history.items) {
    if (!records.has(recordId) || currency === null) continue;
    const net = (within(from) ? total : 0n) - (within(withdrawn) ? total : 0n);
    if (net) sums.set(currency, (sums.get(currency) ?? 0n) + net);
  }
  return new Map(
    [...sums].map(([currency, sum]) => [
      currency,
      renderDecimal(sum, history.scale),
    ]),
  );
}

/** TOGETHER-1: what each of these papers alone had open at the end of a day, by
 * its record; one that did not stand that day is not in it. */
export function openPapersOf(
  history: OpenItemHistory,
  day: string,
  records: ReadonlySet<string>,
): ReadonlyMap<
  string,
  {
    readonly number: string;
    readonly currency: string | null;
    readonly amount: string;
  }
> {
  return new Map(
    openItemsAt(history, day)
      .filter(({ item }) => records.has(item.recordId))
      .map(({ item, open }) => [
        item.recordId,
        {
          number: item.number,
          currency: item.currency,
          amount: renderDecimal(open, history.scale),
        },
      ]),
  );
}

/** INTERCO-BILL-1: what these papers still had open at the end of `day`, by
 * currency; one that names no currency is not one of them. A payment or a credit
 * of the same party that is not on a paper yet counts too: of what a party's
 * papers have open, never more stands than that party owes altogether. */
export function openOf(
  history: OpenItemHistory,
  day: string,
  records: ReadonlySet<string>,
): readonly { readonly currency: string; readonly amount: string }[] {
  const parties = new Map<string, { open: bigint; owes: bigint }>();
  for (const { item, open } of openItemsAt(history, day)) {
    if (item.currency === null) continue;
    const key = JSON.stringify([item.currency, item.partyId]);
    const party = parties.get(key) ?? { open: 0n, owes: 0n };
    party.owes += item.side === 'credit' ? -open : open;
    if (records.has(item.recordId)) party.open += open;
    parties.set(key, party);
  }
  const sums = new Map<string, bigint>();
  for (const [key, { open, owes }] of parties) {
    const [currency] = JSON.parse(key) as [string, string];
    const stands = owes < 0n ? 0n : owes < open ? owes : open;
    if (open > 0n) sums.set(currency, (sums.get(currency) ?? 0n) + stands);
  }
  return [...sums].map(([currency, open]) => ({
    currency,
    amount: renderDecimal(open, history.scale),
  }));
}

export interface AgeingRow {
  readonly partyId: string;
  readonly partyTitle: string;
  /** Open charges by band, in band order; the last entry has no due date. */
  readonly bands: readonly string[];
  readonly charges: string;
  readonly credits: string;
  readonly net: string;
}
export interface AgeingCurrency {
  readonly currency: string | null;
  readonly rows: readonly AgeingRow[];
  readonly total: Omit<AgeingRow, 'partyId' | 'partyTitle'>;
  readonly netUnits: bigint;
}

/** One table per currency; amounts of two currencies never meet. */
export function ageOpenItems(
  history: OpenItemHistory,
  day: string,
  bands: readonly ReportAgeBand[],
): AgeingCurrency[] {
  type Sum = { bands: bigint[]; credits: bigint };
  const blank = (): Sum => ({
    bands: Array.from({ length: bands.length + 1 }, () => 0n),
    credits: 0n,
  });
  const add = (sum: Sum, side: string, band: number, open: bigint) => {
    if (side === 'credit') sum.credits += open;
    else sum.bands[band]! += open;
  };
  const text = (value: bigint) => renderDecimal(value, history.scale);
  const figures = (sum: Sum) => {
    const charges = sum.bands.reduce((a, b) => a + b, 0n);
    return {
      bands: sum.bands.map(text),
      charges: text(charges),
      credits: text(sum.credits),
      net: text(charges - sum.credits),
    };
  };
  const currencies = new Map<
    string | null,
    { total: Sum; parties: Map<string, { title: string; sum: Sum }> }
  >();
  for (const { item, open } of openItemsAt(history, day)) {
    if (open === 0n) continue;
    let currency = currencies.get(item.currency);
    if (!currency)
      currencies.set(
        item.currency,
        (currency = { total: blank(), parties: new Map() }),
      );
    let party = currency.parties.get(item.partyId);
    if (!party)
      currency.parties.set(
        item.partyId,
        (party = { title: item.partyTitle, sum: blank() }),
      );
    const id =
      item.dueDate === null ? null : ageBand(bands, ageDays(day, item.dueDate));
    const band =
      id === null ? bands.length : bands.findIndex((b) => b.bandId === id);
    add(party.sum, item.side, band, open);
    add(currency.total, item.side, band, open);
  }
  return [...currencies]
    .sort(([a], [b]) => compareCodeUnits(a ?? '~', b ?? '~'))
    .map(([currency, { total, parties }]) => ({
      currency,
      rows: [...parties]
        .map(([partyId, party]) => ({
          partyId,
          partyTitle: party.title,
          ...figures(party.sum),
        }))
        .sort(
          (a, b) =>
            compareCodeUnits(a.partyTitle, b.partyTitle) ||
            compareCodeUnits(a.partyId, b.partyId),
        ),
      total: figures(total),
      netUnits: total.bands.reduce((a, b) => a + b, 0n) - total.credits,
    }));
}

export interface StatementLine {
  readonly day: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  readonly number: string;
  readonly dueDate: string | null;
  readonly kind: 'issued' | 'withdrawn';
  readonly charge: string | null;
  readonly credit: string | null;
  readonly balance: string;
}
export interface OpenItemStatement {
  readonly currency: string | null;
  readonly opening: string;
  readonly charges: string;
  readonly credits: string;
  readonly closing: string;
  readonly lines: readonly StatementLine[];
}

/**
 * One counterparty's account from `since` through `day`, one per currency.
 * Matching a payment to a document changes neither side of the account, so it
 * is not a line. The closing balance is read a second way (the open items at
 * `day`), and an account whose lines do not reach it is refused.
 */
export function stateOpenItems(
  history: OpenItemHistory,
  partyId: string,
  since: string,
  day: string,
): OpenItemStatement[] {
  const text = (value: bigint) => renderDecimal(value, history.scale);
  const mine = history.items.filter((item) => item.partyId === partyId);
  const closing = new Map<string | null, bigint>();
  for (const { item, open } of openItemsAt(history, day))
    if (item.partyId === partyId)
      closing.set(
        item.currency,
        (closing.get(item.currency) ?? 0n) +
          (item.side === 'debit' ? open : -open),
      );
  return [...new Set(mine.map((item) => item.currency))]
    .sort((a, b) => compareCodeUnits(a ?? '~', b ?? '~'))
    .flatMap((currency) => {
      const events = mine
        .filter((item) => item.currency === currency)
        .flatMap((item) => [
          { item, day: item.from, kind: 'issued' as const },
          ...(item.withdrawn === null
            ? []
            : [{ item, day: item.withdrawn, kind: 'withdrawn' as const }]),
        ])
        .filter((event) => compareCodeUnits(event.day, day) <= 0)
        .sort(
          (a, b) =>
            compareCodeUnits(a.day, b.day) ||
            compareCodeUnits(a.kind, b.kind) ||
            compareCodeUnits(a.item.number, b.item.number) ||
            compareCodeUnits(a.item.key, b.item.key),
        );
      if (!events.length) return [];
      let balance = 0n,
        charges = 0n,
        credits = 0n,
        opening = 0n;
      const lines: StatementLine[] = [];
      for (const { item, day: on, kind } of events) {
        // Withdrawing a charge takes it off the charge column, and so on.
        const amount = kind === 'issued' ? item.total : -item.total;
        balance += item.side === 'debit' ? amount : -amount;
        if (compareCodeUnits(on, since) < 0) {
          opening = balance;
          continue;
        }
        if (item.side === 'debit') charges += amount;
        else credits += amount;
        lines.push({
          day: on,
          entityId: item.entityId,
          recordId: item.recordId,
          label: item.label,
          number: item.number,
          dueDate: item.dueDate,
          kind,
          charge: item.side === 'debit' ? text(amount) : null,
          credit: item.side === 'credit' ? text(amount) : null,
          balance: text(balance),
        });
      }
      if (balance !== (closing.get(currency) ?? 0n))
        throw new RangeError('The statement does not reach its open items.');
      return [
        {
          currency,
          opening: text(opening),
          charges: text(charges),
          credits: text(credits),
          closing: text(balance),
          lines,
        },
      ];
    });
}

export interface ControlAccountTotal {
  readonly currency: string;
  /** The account's balance in minor units, in its natural sign. */
  readonly minor: bigint;
  readonly minorUnit: number;
}
export interface LedgerAgreement {
  readonly currency: string | null;
  readonly listed: string;
  /** Null when the ledger cannot hold the amount (it has no currency). */
  readonly ledger: string | null;
  readonly difference: string | null;
}

/** Every currency on either side is compared, also one only the ledger has. */
export function compareWithLedger(
  ageing: readonly Pick<AgeingCurrency, 'currency' | 'netUnits'>[],
  scale: number,
  control: readonly ControlAccountTotal[],
): LedgerAgreement[] {
  const wide = Math.max(scale, ...control.map((c) => c.minorUnit));
  const lift = (value: bigint, from: number) =>
    value * 10n ** BigInt(wide - from);
  const ledger = new Map<string, bigint>();
  for (const c of control)
    ledger.set(
      c.currency,
      (ledger.get(c.currency) ?? 0n) + lift(c.minor, c.minorUnit),
    );
  const listed = new Map(
    ageing.map((a) => [a.currency, lift(a.netUnits, scale)]),
  );
  return [...new Set<string | null>([...listed.keys(), ...ledger.keys()])]
    .sort((a, b) => compareCodeUnits(a ?? '~', b ?? '~'))
    .map((currency) => {
      const ours = listed.get(currency) ?? 0n;
      const books = currency === null ? null : (ledger.get(currency) ?? 0n);
      return {
        currency,
        listed: renderDecimal(ours, wide),
        ledger: books === null ? null : renderDecimal(books, wide),
        difference: books === null ? null : renderDecimal(ours - books, wide),
      };
    });
}

export const DEFAULT_AGEING_DAYS: readonly number[] = Object.freeze([
  30, 60, 90,
]);

/** "30, 60, 90": where each band ends. Null when it is not such a list. */
export function parseAgeingDays(value: string): readonly number[] | null {
  const parts = value.split(',').map((part) => part.trim());
  if (parts.length > 6 || !parts.every((part) => /^[1-9]\d{0,3}$/u.test(part)))
    return null;
  const days = parts.map(Number);
  return days.every((day, i) => i === 0 || day > days[i - 1]!) ? days : null;
}

/** Not yet due (through the due day itself), each band, and everything older. */
export function ageingBands(days: readonly number[]): ReportAgeBand[] {
  return [
    { bandId: 'not_due', label: 'Not yet due', from: null, through: 0 },
    ...days.map((through, i) => {
      const from = (days[i - 1] ?? 0) + 1;
      return {
        bandId: 'd' + String(through),
        label: `${String(from)}–${String(through)} days late`,
        from,
        through,
      };
    }),
    {
      bandId: 'older',
      label: `Over ${String(days.at(-1))} days late`,
      from: days.at(-1)! + 1,
      through: null,
    },
  ];
}

export type OpenAccountsAnswer =
  | {
      readonly kind:
        | 'undeclared'
        | 'unlisted'
        | 'unavailable'
        | 'narrow'
        | 'futureDay'
        | 'badDate'
        | 'wrongDays'
        | 'unproven'
        | 'failed';
    }
  | {
      readonly kind: 'accounts';
      readonly direction: OpenItemDirection;
      readonly company: string;
      readonly day: string;
      readonly today: string;
      readonly zone: string;
      readonly bands: readonly { bandId: string; label: string }[];
      readonly ageing: readonly Omit<AgeingCurrency, 'netUnits'>[];
      /** Null when one counterparty was asked for: it has no account of its own. */
      readonly ledger:
        | null
        | { readonly kind: 'notReadable' | 'notStarted' }
        | {
            readonly kind: 'compared';
            readonly rows: readonly LedgerAgreement[];
          };
      readonly unposted: readonly string[];
      /** BILL-CONTROL-1: only where a type keeps money paid before the bill. */
      readonly paidAhead?: readonly PaidAhead[];
      /** TOGETHER-1: each of the papers that were asked for, by its record. */
      readonly openPapers?: ReturnType<typeof openPapersOf>;
      /** What they came to since the day that was asked for. */
      readonly billed?: ReturnType<typeof billedOf>;
      /** INTERCO-BILL-1: of the papers that were asked for alone. */
      readonly open?: readonly {
        readonly currency: string;
        readonly amount: string;
      }[];
      readonly statement: null | {
        readonly partyId: string;
        readonly partyTitle: string;
        readonly since: string;
        readonly accounts: readonly OpenItemStatement[];
      };
    };
