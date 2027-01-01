/**
 * BILL-TWICE-1: one delivery is billed once. What the issued bills that stand
 * say of a line that brought goods in, less what the supplier credited for
 * goods sent back, never goes beyond what came in on it less what went back.
 *
 * Asked at every Issue, in every company, whether its stock is in its books or
 * not: before the yes with the bills by name, and again in the transaction that
 * issues, with one turn for each arrival line. It keeps nothing: the bills'
 * own lines and the movements of stock are the only truth, so bills from before
 * this rule count as well. Only a bill that is in no books and cannot be made
 * void by this person is told instead: it
 * would close its delivery to the right bill for ever. A line is found by what the design declares of the
 * bill's lines (`stockLines`: the link to what arrived, and the quantity),
 * never by the name of a type.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  isOpenItemIssue,
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import type { BilledBeyondPage } from '../../canonical-model/src/billed-beyond.js';
import {
  billKey,
  type OlderBill,
} from '../../canonical-model/src/older-bills.js';
import { ruleByActor } from '../../runtime/src/request-context.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  mayReadWholeList,
  readRecordLabels,
  typeReadQuery,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestTransaction } from './request-context.js';

type View = Pick<RequestRuntimeView, 'projections'>;
type ReceiveBlock = Extract<
  NonNullable<
    StorageTargetPayloadV1['documentStock']
  >['operations'][number]['block'],
  { effect: 'receive' }
>;

/** A type of bill whose lines say which arrival line they bill. */
export interface GoodsBill {
  readonly item: OpenItemTypeBinding;
  readonly lines: NonNullable<OpenItemTypeBinding['lines']>;
  readonly receiptLink: string;
  readonly quantityFieldId: string;
}

const itemsOf = (view: View): readonly OpenItemTypeBinding[] => {
  const found = new Map<string, OpenItemTypeBinding>();
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const binding = 'openItem' in operation ? operation.openItem : undefined;
    const issue =
      binding && isOpenItemTargetIssue(binding) ? binding.issue : binding;
    if (issue && isOpenItemIssue(issue))
      found.set(issue.item.entityId, issue.item);
  }
  return [...found.values()];
};

const goodsBill = (item: OpenItemTypeBinding): readonly GoodsBill[] => {
  const stock = item.posting?.counterRole.stockLines;
  return stock &&
    item.lines &&
    item.direction === 'payable' &&
    item.side === 'debit'
    ? [
        {
          item,
          lines: item.lines,
          receiptLink: stock.receiptLink,
          quantityFieldId: stock.quantityFieldId,
        },
      ]
    : [];
};
export const goodsBillsOf = (view: View): readonly GoodsBill[] =>
  itemsOf(view).flatMap(goodsBill);

const standing = ({ states }: OpenItemTypeBinding) => [
  states.open,
  states.partiallySettled,
  states.settled,
];
const linkOf = (target: StorageTargetPayloadV1, relationId: string) =>
  target.relations.find((one) => one.relationId === relationId);

/** The arrival whose lines a link names, as the stock engine receives it. */
export function arrivalOf(target: StorageTargetPayloadV1, receiptLink: string) {
  const lineEntityId = linkOf(target, receiptLink)?.targetEntityId;
  const block = target.documentStock?.operations
    .flatMap((one): ReceiveBlock[] =>
      one.block.effect === 'receive' ? [one.block] : [],
    )
    .find(
      (one) =>
        linkOf(target, one.lines.relation)?.sourceEntityId === lineEntityId,
    );
  return lineEntityId && block ? { lineEntityId, block } : null;
}

/** One line of a bill that bills a line of an arrival. */
export interface BilledLine {
  readonly arrival: string;
  readonly entityId: string;
  readonly bill: string;
  /** Its place on that bill, as the bill's page counts it. */
  readonly place: number;
  readonly quantity: string;
  readonly unit: string | null;
  /** What stands on its paper; for its history, never told unasked. */
  readonly number?: string | null;
  /** A payment or credit is used on it: that comes off before its void. */
  readonly paid?: boolean;
}
const lineBillKey = ({ entityId, bill }: BilledLine) => billKey(entityId, bill);

/** All that is known of one arrival line and its bills. */
export interface ArrivalLine {
  readonly recordId: string;
  readonly header: { readonly entityId: string; readonly recordId: string };
  readonly place: number;
  readonly unit: string | null;
  /** What its paper says came, and what is there after what went back. */
  readonly arrived: string;
  readonly kept: string;
  /** Credited by the supplier for goods of it that went back. */
  readonly credited: string;
  readonly bills: readonly BilledLine[];
}

const sameUnit = (left: string | null, right: string | null) =>
  left === null ||
  right === null ||
  left.trim().toLowerCase() === right.trim().toLowerCase();
const sum = (lines: readonly BilledLine[]) =>
  lines.reduce((all, one) => {
    const billed = decimalUnits(one.quantity);
    // A line below nothing takes no goods off the bills of others.
    return billed > 0n ? all + billed : all;
  }, 0n);

/** Rows of this tenant alone, said beside the row security: it is also what the
 * indexes of the links begin with. */
export const ofTenant = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id() AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

/** Stored rows, in the caller's transaction, as the serving login. */
class Arrivals {
  readonly #storage: LineStockStorage;
  constructor(
    private readonly client: PoolClient,
    private readonly target: StorageTargetPayloadV1,
    private readonly view: View,
    private readonly company: string,
  ) {
    this.#storage = new LineStockStorage(target);
  }

  /** A line's place on its record: by its number, then by its own ID. */
  #lines(entityId: string, parentRelationId: string) {
    const s = this.#storage;
    const entity = s.entity(entityId);
    const parent = s.relation(entity, parentRelationId);
    const number = entity.columns.find(
      (one) =>
        one.canonicalFieldId ===
        `${entityId.replace(':entity.', ':field.')}_line_number`,
    );
    const by = number
      ? `CASE WHEN l.${s.column(entity, number.canonicalFieldId)}::text ~ '^[0-9]{1,9}$' THEN l.${s.column(entity, number.canonicalFieldId)}::text::bigint END NULLS LAST, `
      : '';
    return {
      entity,
      parent,
      /** The places of all lines of the records in `found`, counted once. */
      places: `(SELECT l.${s.id(entity)} AS id, row_number() OVER (PARTITION BY l.${parent}, l.${s.company(entity)} ORDER BY ${by}l.${s.id(entity)})::int AS at
             FROM ${s.table(entity)} l
            WHERE ${ofTenant('l')} AND l.${parent} IN (SELECT parent FROM found) AND l.${s.company(entity)} = $1::uuid
              AND l.${s.archived(entity)} IS NULL)`,
    };
  }
  #unit(entity: ReturnType<LineStockStorage['entity']>, fieldId: string) {
    return entity.columns.some((one) => one.canonicalFieldId === fieldId)
      ? `b.${this.#storage.column(entity, fieldId)}::text`
      : 'NULL::text';
  }

  /** The bill lines that `where` keeps, of bills that stand and of `own`. */
  async #billed(
    { item, lines, receiptLink, quantityFieldId }: GoodsBill,
    where: { readonly bill: string } | { readonly arrivals: readonly string[] },
    own: string | null,
  ): Promise<BilledLine[]> {
    const s = this.#storage;
    const { entity, parent, places } = this.#lines(
      lines.entityId,
      lines.relationId,
    );
    const head = s.entity(item.entityId);
    const link = `b.${s.relation(entity, receiptLink)}`;
    const { rows } = await this.client.query<Omit<BilledLine, 'entityId'>>(
      `WITH found AS MATERIALIZED (
       SELECT b.${s.id(entity)} AS id, b.${parent} AS parent, ${link}::text AS arrival, h.${s.id(head)}::text AS bill,
              trim_scale(coalesce(b.${s.column(entity, quantityFieldId)}, 0))::text AS quantity,
              ${this.#unit(entity, `${lines.entityId.replace(':entity.', ':field.')}_unit`)} AS unit,
              h.${s.column(head, item.numberFieldId)}::text AS number,
              coalesce(h.${s.column(head, item.appliedFieldId)}, 0) <> 0 AS paid
         FROM ${s.table(entity)} b JOIN ${s.table(head)} h
           ON h.${s.id(head)} = b.${parent} AND h.${s.company(head)} = b.${s.company(entity)}
        WHERE ${ofTenant('b')} AND ${ofTenant('h')}
          AND b.${s.company(entity)} = $1::uuid AND b.${s.archived(entity)} IS NULL
          AND ${link} IS NOT NULL
          AND (h.${s.column(head, item.stateFieldId)}::text = ANY($2::text[]) OR h.${s.id(head)} = $3::uuid)
          AND ${'bill' in where ? `h.${s.id(head)} = $4::uuid` : `${link} = ANY($4::uuid[])`})
       SELECT f.arrival, f.bill, p.at AS place, f.quantity, f.unit, f.number, f.paid
         FROM found f LEFT JOIN ${places} p ON p.id = f.id
        ORDER BY length(f.number), f.number, f.bill, p.at`,
      [
        this.company,
        standing(item),
        own,
        'bill' in where ? where.bill : where.arrivals,
      ],
    );
    return rows.map((one) => ({ ...one, entityId: item.entityId }));
  }

  /** BILL-TWICE-CURE: of these bills the ones in no books, issued before the
   * books began or before their type was booked at all, and whether this person
   * may make them void. */
  async outside(
    release: string,
    bills: readonly BilledLine[],
  ): Promise<
    ReadonlyMap<string, { entityId: string; id: string; mayVoid: boolean }>
  > {
    const found = new Map<
      string,
      { entityId: string; id: string; mayVoid: boolean }
    >();
    const types = new Map<string, Set<string>>();
    for (const { entityId, bill } of bills)
      types.set(entityId, (types.get(entityId) ?? new Set()).add(bill));
    for (const [entityId, ids] of types) {
      const { rows } = await this.client.query<{ id: string; may: boolean }>(
        'SELECT record::text AS id, may_void AS may FROM platform.open_item_outside_books($1,$2,$3,$4::uuid[])',
        [release, this.company, entityId, [...ids]],
      );
      for (const { id, may } of rows)
        found.set(billKey(entityId, id), { entityId, id, mayVoid: may });
    }
    return found;
  }

  /** What the supplier credited, by quantity, for goods that went back. */
  async #credited(lineEntityId: string, arrivals: readonly string[]) {
    const s = this.#storage;
    const credited = new Map<string, bigint>();
    for (const item of itemsOf(this.view)) {
      const { returned, lines } = item;
      if (!returned || !lines) continue;
      const { lineEntityId: back, originalLineRelationId } = returned.sendBack;
      if (
        linkOf(this.target, originalLineRelationId)?.targetEntityId !==
        lineEntityId
      )
        continue;
      const credit = s.entity(lines.entityId);
      const head = s.entity(item.entityId);
      const sent = s.entity(back);
      const { rows } = await this.client.query<{
        arrival: string;
        quantity: string;
      }>(
        `SELECT r.${s.relation(sent, originalLineRelationId)}::text AS arrival,
                trim_scale(sum(c.${s.column(credit, returned.quantityFieldId)}))::text AS quantity
           FROM ${s.table(sent)} r
           JOIN ${s.table(credit)} c ON c.${s.relation(credit, returned.lineRelationId)} = r.${s.id(sent)}
            AND c.${s.company(credit)} = r.${s.company(sent)} AND c.${s.archived(credit)} IS NULL
           JOIN ${s.table(head)} h ON h.${s.id(head)} = c.${s.relation(credit, lines.relationId)}
            AND h.${s.company(head)} = r.${s.company(sent)}
          WHERE ${ofTenant('r')} AND ${ofTenant('c')} AND ${ofTenant('h')}
            AND r.${s.company(sent)} = $1::uuid
            AND r.${s.relation(sent, originalLineRelationId)} = ANY($2::uuid[])
            AND h.${s.column(head, item.stateFieldId)}::text = ANY($3::text[])
            AND c.${s.column(credit, returned.quantityFieldId)} IS NOT NULL
          GROUP BY 1`,
        [this.company, arrivals, standing(item)],
      );
      for (const { arrival, quantity } of rows)
        credited.set(
          arrival,
          (credited.get(arrival) ?? 0n) + decimalUnits(quantity),
        );
    }
    return credited;
  }

  /** The arrival lines one bill names: its own lines are read under its lock. */
  async named(bill: GoodsBill, recordId: string): Promise<string[]> {
    const lines = await withModuleRuntimeRole(this.client, () =>
      this.#billed(bill, { bill: recordId }, recordId),
    );
    return [...new Set(lines.map(({ arrival }) => arrival))].sort();
  }

  /** The lines of one arrival. */
  async linesOf(
    arrival: NonNullable<ReturnType<typeof arrivalOf>>,
    id: string,
  ) {
    const s = this.#storage;
    const line = s.entity(arrival.lineEntityId);
    const { rows } = await withModuleRuntimeRole(this.client, () =>
      this.client.query<{ id: string }>(
        `SELECT l.${s.id(line)}::text AS id FROM ${s.table(line)} l
          WHERE ${ofTenant('l')} AND l.${s.relation(line, arrival.block.lines.relation)} = $1::uuid
            AND l.${s.company(line)} = $2::uuid AND l.${s.archived(line)} IS NULL ORDER BY 1`,
        [id, this.company],
      ),
    );
    return rows.map((one) => one.id);
  }

  /** Two bills of one arrival line take turns: the second counts the first. */
  async takeTurns(arrivals: readonly string[]): Promise<void> {
    // In one statement and always in this order, so nobody waits for ever.
    await withModuleRuntimeRole(this.client, () =>
      this.client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('north_star.billed_arrival:'
           || north_star_internal.trusted_tenant_id() || ':'
           || north_star_internal.trusted_environment_id() || ':' || t.arrival, 0))
           FROM (SELECT u.arrival FROM unnest($1::text[]) WITH ORDINALITY u(arrival, turn) ORDER BY u.turn OFFSET 0) t`,
        [[...arrivals].sort()],
      ),
    );
  }

  /** Each of these arrival lines with every bill of it, of whichever type. */
  async read(
    { lineEntityId, block }: NonNullable<ReturnType<typeof arrivalOf>>,
    arrivals: readonly string[],
    own: Pick<OlderBill, 'entityId' | 'recordId'> | null,
  ): Promise<ArrivalLine[]> {
    if (!arrivals.length) return [];
    const s = this.#storage;
    const { entity, parent, places } = this.#lines(
      lineEntityId,
      block.lines.relation,
    );
    const { rows, bills, credited } = await withModuleRuntimeRole(
      this.client,
      async () => {
        const { rows: found } = await this.client.query<{
          id: string;
          header: string;
          place: number | null;
          unit: string | null;
          arrived: string;
        }>(
          `WITH found AS MATERIALIZED (
           SELECT b.${s.id(entity)} AS id, b.${parent} AS parent,
                  ${block.roles.unit ? this.#unit(entity, block.roles.unit) : 'NULL::text'} AS unit,
                  trim_scale(coalesce(b.${s.column(entity, block.roles.quantity!)}, 0))::text AS arrived
             FROM ${s.table(entity)} b
            WHERE ${ofTenant('b')} AND b.${s.id(entity)} = ANY($2::uuid[]) AND b.${s.company(entity)} = $1::uuid)
           SELECT f.id::text AS id, f.parent::text AS header, p.at AS place, f.unit, f.arrived
             FROM found f LEFT JOIN ${places} p ON p.id = f.id
            ORDER BY 2, 3 NULLS LAST, 1`,
          [this.company, arrivals],
        );
        const all: BilledLine[] = [];
        for (const bill of goodsBillsOf(this.view))
          if (
            linkOf(this.target, bill.receiptLink)?.targetEntityId ===
            lineEntityId
          )
            all.push(
              ...(await this.#billed(
                bill,
                { arrivals },
                own?.entityId === bill.item.entityId ? own.recordId : null,
              )),
            );
        return {
          rows: found,
          bills: all,
          credited: await this.#credited(lineEntityId, arrivals),
        };
      },
    );
    // The database's own count by movements: in, less what went back, and what
    // was taken in again. A line that brought nothing in yet has none.
    const { rows: moved } = await this.client.query<{
      id: string;
      kept: string;
    }>(
      `SELECT line_id::text AS id, trim_scale(-quantity_out)::text AS kept
         FROM north_star_internal.stock_line_out($1::uuid,$2::text,$3::uuid[])`,
      [this.company, lineEntityId, arrivals],
    );
    const kept = new Map(moved.map((one) => [one.id, one.kept]));
    return rows.map((one) => ({
      recordId: one.id,
      header: { entityId: block.header.entity, recordId: one.header },
      place: one.place ?? 1,
      unit: one.unit,
      arrived: one.arrived,
      kept: kept.get(one.id) ?? '0',
      credited: unitsDecimal(credited.get(one.id) ?? 0n),
      bills: bills.filter(({ arrival }) => arrival === one.id),
    }));
  }
}

/** The void of a paper that is in no books is refused for that very reason. Any
 * other answer is one a person can act on. */
const NO_VOID = /^openItemPost\.void[A-Za-z]*BeforeBooks$/u;
type Outside = Awaited<ReturnType<Arrivals['outside']>>;

/**
 * Of these older bills the ones this person cannot make void today. Each is
 * asked in a transaction of its own that the database itself never lets commit
 * (`open_item_void_tried`), so what it says stays right when such bills can be
 * made void. Never beside an open transaction of this request.
 */
export async function cannotBeVoid(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  outside: Outside,
): Promise<ReadonlySet<string>> {
  const stuck = new Set<string>();
  for (const [key, { id, entityId, mayVoid }] of outside) {
    const said = mayVoid
      ? await withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query(
              'SELECT platform.open_item_void_tried($1,$2,$3,$4,$5)',
              [
                view.release.releaseId,
                view.pointer.fence,
                company,
                entityId,
                id,
              ],
            ),
          'read committed',
        ).then(
          () => '',
          (error: unknown) => {
            // A wait for somebody else is no answer about the bill.
            if ((error as { readonly code?: unknown }).code !== 'P0001')
              throw error;
            return (error as Error).message;
          },
        )
      : null;
    if (said === null || NO_VOID.test(said)) stuck.add(key);
  }
  return stuck;
}
/** Work that runs by itself and a program never go on past an older bill. */
const goesOn = (view: RequestRuntimeView) => {
  const person = () => true;
  const nobody = () => false;
  return ruleByActor(trustedContextForRequestRuntimeView(view), {
    person,
    aiEmployee: person,
    scheduledRun: nobody,
    program: nobody,
  });
};

/** An arrival line that this bill would bill beyond what there is to bill. */
export interface BilledBeyond {
  readonly line: ArrivalLine;
  readonly own: readonly BilledLine[];
  readonly others: readonly BilledLine[];
  /** Bills of it say their quantity in other units: that is not compared. */
  readonly otherUnits: boolean;
  /** How many more of this bill's arrival lines are beyond as well. */
  readonly more: number;
  /** Only bills in no books are in its way, and here nobody can be asked
   * whether to go on past them: on the bill's own page a person can. */
  readonly ownPage?: boolean;
}

/** The rule itself, over what was read. */
function allBeyond(lines: readonly ArrivalLine[], bill: string) {
  return lines.flatMap((line) => {
    const own = line.bills.filter((one) => lineBillKey(one) === bill);
    const others = line.bills.filter((one) => lineBillKey(one) !== bill);
    if (!own.length) return [];
    if (own.some(({ quantity }) => decimalUnits(quantity) <= 0n))
      return [{ line, own, others, otherUnits: false }];
    const kept = decimalUnits(line.kept);
    const otherUnits = line.bills.some(
      ({ unit }) => !sameUnit(unit, line.unit),
    );
    const over =
      kept <= 0n ||
      (otherUnits
        ? // Quantities in two units are never converted: one line alone may
          // say it its own way, a second one has to use the arrival's unit.
          line.bills.length > 1
        : sum(own) + sum(others) - decimalUnits(line.credited) > kept);
    return over ? [{ line, own, others, otherUnits }] : [];
  });
}
export function beyondArrived(
  lines: readonly ArrivalLine[],
  bill: string,
): BilledBeyond | null {
  const [first, ...rest] = allBeyond(lines, bill);
  return first ? { ...first, more: rest.length } : null;
}

/** The goods of a line that only older bills outside the books have already. */
export interface OlderBilled {
  readonly line: ArrivalLine;
  readonly own: readonly BilledLine[];
  readonly older: readonly BilledLine[];
}
/** The same where these bills are told and not counted. What was credited goes
 * off them first: whose goods it was for is not written anywhere. */
export function beyondOlder(
  lines: readonly ArrivalLine[],
  bill: string,
  stuck: ReadonlySet<string>,
): { readonly beyond: BilledBeyond | null; readonly told: OlderBilled[] } {
  const told: OlderBilled[] = [];
  const counted = lines.map((line): ArrivalLine => {
    const older = line.bills.filter((one) => stuck.has(lineBillKey(one)));
    if (!older.length || !allBeyond([line], bill).length) return line;
    const left = decimalUnits(line.credited) - sum(older);
    const without = {
      ...line,
      bills: line.bills.filter((one) => !stuck.has(lineBillKey(one))),
      credited: unitsDecimal(left > 0n ? left : 0n),
    };
    if (!allBeyond([without], bill).length)
      told.push({
        line,
        own: line.bills.filter((one) => lineBillKey(one) === bill),
        older,
      });
    return without;
  });
  const beyond = beyondArrived(counted, bill);
  return { beyond, told: beyond ? [] : told };
}

/** What this bill bills of arrivals, with every other bill of them, and which of
 * those that stand in its way are older ones outside the books. `hold`: the bill
 * is about to be issued under its own lock, so each arrival line's turn is
 * waited for. */
export async function billedLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  item: OpenItemTypeBinding,
  company: string,
  recordId: string,
  hold: boolean,
): Promise<{
  readonly lines: readonly ArrivalLine[];
  readonly outside: Outside;
  /** Whether who presses may go on past an older bill at all. */
  readonly mayGoOn: boolean;
}> {
  const [bill] = goodsBill(item);
  const arrival = bill && arrivalOf(target, bill.receiptLink);
  const mayGoOn = goesOn(view);
  if (!bill || !arrival) return { lines: [], outside: new Map(), mayGoOn };
  const read = new Arrivals(client, target, view, company);
  const named = await read.named(bill, recordId);
  if (hold) await read.takeTurns(named);
  const lines = await read.read(arrival, named, {
    entityId: item.entityId,
    recordId,
  });
  // Asked only where the bill would be refused: an honest one waits for nothing.
  const others = allBeyond(lines, billKey(item.entityId, recordId)).flatMap(
    (one) => one.others,
  );
  return {
    lines,
    outside: others.length
      ? await read.outside(view.release.releaseId, others)
      : new Map<string, never>(),
    mayGoOn,
  };
}

/** Every line of one arrival with its bills, for the arrival's own page. */
export async function arrivalBills(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: View,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<readonly ArrivalLine[]> {
  const arrivals = new Map(
    goodsBillsOf(view).flatMap((bill) => {
      const arrival = arrivalOf(target, bill.receiptLink);
      return arrival?.block.header.entity === record.entityId
        ? [[arrival.lineEntityId, arrival] as const]
        : [];
    }),
  );
  const read = new Arrivals(client, target, view, company);
  const found: ArrivalLine[] = [];
  for (const arrival of arrivals.values())
    found.push(
      ...(await read.read(
        arrival,
        await read.linesOf(arrival, record.recordId),
        null,
      )),
    );
  return found;
}

const amount = (quantity: bigint | string, unit: string | null) =>
  `${typeof quantity === 'string' ? unitsDecimal(decimalUnits(quantity)) : unitsDecimal(quantity)}${unit ? ` ${unit}` : ''}`;
const listed = (all: readonly string[]) =>
  all.length < 2
    ? all.join('')
    : `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`;
/** A name as it stands in a sentence that has to stay short enough to be told
 * (`plain-refusals.ts`). */
const shortName = (name: string) =>
  name.length > 30 ? `${name.slice(0, 29).trimEnd()}…` : name;
/** So many bills of one line are told by name. */
const NAMED = 3;
function placesTold(lines: readonly BilledLine[]): string[] {
  const places = lines.slice(0, NAMED).map(({ place }) => String(place));
  if (lines.length > NAMED) places.push(`${String(lines.length - NAMED)} more`);
  return places;
}
function groupedBills(lines: readonly BilledLine[]): BilledLine[][] {
  const bills = new Map<string, BilledLine[]>();
  for (const one of lines) {
    const key = lineBillKey(one);
    const of = bills.get(key);
    if (of) of.push(one);
    else bills.set(key, [one]);
  }
  return [...bills.values()];
}
/** A bill's name where the person may read it. */
export type NameOf = (entityId: string, recordId: string) => string | null;

/** "OB-3 for 10 EA", each bill once, three by name. */
export function billsNamed(
  lines: readonly BilledLine[],
  nameOf: NameOf,
): string {
  const all = groupedBills(lines).map((of) => {
    const quantities = new Map<string, bigint>();
    for (const one of of)
      quantities.set(
        one.unit ?? '',
        (quantities.get(one.unit ?? '') ?? 0n) + decimalUnits(one.quantity),
      );
    const [{ entityId, bill }] = of as [BilledLine];
    const name = nameOf(entityId, bill);
    return `${name === null ? 'another bill' : shortName(name)} for ${[...quantities].map(([unit, q]) => amount(q, unit || null)).join(' and ')}`;
  });
  return listed(
    all.length > NAMED
      ? [...all.slice(0, NAMED), `${String(all.length - NAMED)} more`]
      : all,
  );
}

/** "10 EA came in", and what went back of it. */
export function cameWords({ arrived, kept, unit }: ArrivalLine): string {
  const back = decimalUnits(arrived) - decimalUnits(kept);
  return `${amount(arrived, unit)} came in${back > 0n ? ` and ${amount(back, unit)} went back` : ''}`;
}

/** A longer refusal is not shown at all (`plain-refusals.ts`). */
const SAID_WHOLE = 600;
/** The refusal of an Issue: which bill has it, how much, and what to do. */
export function billedBeyondWords(
  beyond: BilledBeyond,
  nameOf: NameOf,
): string {
  const words = explainBeyond(beyond, nameOf);
  if (words.length <= SAID_WHOLE) return words;
  const places = listed(placesTold(beyond.own));
  const first = `${beyond.own.length > 1 ? 'Lines' : 'Line'} ${places} of this bill`;
  return `${first}: check the quantity, the unit and the other bills of this delivery. Correct these lines or take them off this bill.${beyond.ownPage ? ' If an older bill cannot be made void, issue this bill from its own page.' : ''} Nothing was issued.`;
}
function explainBeyond(
  { line, own, others, otherUnits, more, ownPage }: BilledBeyond,
  nameOf: NameOf,
): string {
  const places = placesTold(own);
  const lines = `${own.length > 1 ? 'Lines' : 'Line'} ${listed(places)}`;
  const arrival = nameOf(line.header.entityId, line.header.recordId);
  const from = `line ${String(line.place)} of ${arrival === null ? 'its delivery' : shortName(arrival)}`;
  const also = more
    ? ` ${String(more)} more ${more === 1 ? 'delivery line is' : 'delivery lines are'} billed too often here.`
    : '';
  const end = `${also} Nothing was issued.`;
  if (decimalUnits(line.kept) <= 0n && !others.length)
    return `${lines} of this bill ${own.length > 1 ? 'bill' : 'bills'} ${from}, and ${
      decimalUnits(line.arrived) > 0n
        ? 'none of its goods are here'
        : 'nothing came in on it'
    }: they were not received yet, or all went back. Receive the goods first, then issue this bill, or take the line off it. If the supplier is paid before the goods come, enter the payment alone now and use it on this bill once it is issued.${end}`;
  const none = own.filter(({ quantity }) => decimalUnits(quantity) <= 0n);
  if (none.length)
    return `${none.length > 1 ? 'Lines' : 'Line'} ${listed(placesTold(none))} of this bill ${none.length > 1 ? 'name' : 'names'} ${from} and ${none.length > 1 ? 'say' : 'says'} no quantity above 0. Write how much of it is billed, or take the line off this bill.${end}`;
  const billed = others.length
    ? `${billsNamed(others, nameOf)} ${new Set(others.map(lineBillKey)).size > 1 ? 'have' : 'has'} it already`
    : '';
  if (otherUnits)
    return `${lines} of this bill ${own.length > 1 ? 'bill' : 'bills'} ${from} in another unit than ${line.unit ?? 'it came in'}, so it cannot be told how much of it is billed${billed ? `: ${billed}` : ''}. Write every line of it in ${line.unit ?? 'the unit it came in'}; an issued bill is made void and written again.${ownPage ? ' If it cannot be made void, issue this bill from its own page.' : ''}${end}`;
  // Who may not open that bill is not told that it is paid.
  const paid = others.some(
    (one) => one.paid && nameOf(one.entityId, one.bill) !== null,
  );
  const credited = decimalUnits(line.credited);
  const left = decimalUnits(line.kept) + credited - sum(others);
  const facts = [
    cameWords(line),
    ...(billed ? [billed] : []),
    ...(credited > 0n
      ? [`${amount(credited, line.unit)} of it was credited`]
      : []),
  ];
  const said = `${lines} of this bill ${own.length > 1 ? 'bill' : 'bills'} ${amount(sum(own), line.unit)} of ${from}, but ${
    left > 0n
      ? `only ${amount(left, line.unit)} of it is left to bill`
      : 'nothing of it is left to bill'
  }: ${facts.join('; ')}. ${
    others.length
      ? `If ${new Set(others.map(lineBillKey)).size > 1 ? 'one of them' : 'that bill'} is wrong, ${paid ? 'take the payment or credit off it first, then make it void' : 'make it void first'}${ownPage ? ' (if it cannot be made void, issue this bill from its own page)' : ''}. If not, `
      : ''
  }${left > 0n ? `${others.length ? 'bill' : 'Bill'} at most ${amount(left, line.unit)} here` : `${others.length ? 'take' : 'Take'} the line off this bill`}.`;
  // The way on is always told whole; the rest as far as there is room.
  const all = `${said} Goods still to come are billed with their own delivery.${end}`;
  if (all.length <= SAID_WHOLE) return all;
  return `${said}${said.length + end.length <= SAID_WHOLE ? end : ' Nothing was issued.'}`;
}

/** So many lines are told one by one. */
const TOLD = 3;
/** Before the yes: these goods stand on an older bill too. */
export function olderBilledWords(
  told: readonly OlderBilled[],
  nameOf: NameOf,
): string {
  const lines = told.slice(0, TOLD).map(({ line, own, older }) => {
    const arrival = nameOf(line.header.entityId, line.header.recordId);
    return `${own.length > 1 ? 'Lines' : 'Line'} ${listed(placesTold(own))} of this bill ${own.length > 1 ? 'bill' : 'bills'} goods that an older bill has already: ${cameWords(line)} on line ${String(line.place)} of ${arrival === null ? 'their delivery' : shortName(arrival)}, and ${billsNamed(older, nameOf)}.`;
  });
  const more = told.length - lines.length;
  if (more > 0)
    lines.push(
      `The same holds for ${String(more)} more ${more === 1 ? 'delivery line' : 'delivery lines'}.`,
    );
  const many =
    new Set(told.flatMap(({ older }) => older.map(lineBillKey))).size > 1;
  return `${lines.join(' ')} ${many ? 'Those bills are' : 'That bill is'} in no books, and you cannot make ${many ? 'them' : 'it'} void. Make sure the supplier is not paid twice. The history of this bill will say that you went on.`;
}
/** What the history keeps of it: each older bill once, with its number. */
export const olderBillsOf = (
  told: readonly OlderBilled[],
): readonly OlderBill[] => {
  return groupedBills(told.flatMap(({ older }) => older)).map((of) => ({
    entityId: of[0]!.entityId,
    recordId: of[0]!.bill,
    number: of[0]!.number ?? null,
    quantity: billsNamed(of, () => '').replace(/^ for /u, ''),
  }));
};

/** One record as this person reads it; undefined where they may not. */
export async function readOne(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  recordId: string,
  company: string,
  relationTargets?: readonly string[],
): Promise<SemanticRecordDto | undefined> {
  try {
    const query = registeredQueryFromPinnedView(
      view,
      String(
        (
          recordReadQuery(
            {
              operations: (
                view.projections.operation.payload as {
                  operations?: readonly object[];
                }
              ).operations,
              queries: (
                view.projections.query.payload as {
                  queries?: readonly object[];
                }
              ).queries,
            },
            entityId,
          ) as { readonly queryId?: unknown } | undefined
        )?.queryId,
      ),
    );
    const scope = query?.legalEntityScope;
    const result = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query!.queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        ...(relationTargets && { relationTargets: [...relationTargets] }),
      },
    });
    return result.outcome === 'exact'
      ? result.records.find((row) => row.recordId === recordId)
      : undefined;
  } catch {
    // What this person may not read is counted as not compared, never as alike.
    return undefined;
  }
}

/** The names this person may read of what a refusal or a page tells: a bill by
 * its number, which is what stands on the paper, and by its name. */
export async function namesOfBills(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
  lines: readonly {
    readonly header: ArrivalLine['header'];
    readonly bills: readonly BilledLine[];
  }[],
): Promise<NameOf> {
  const wanted = new Map<string, Set<string>>();
  const want = (entityId: string, recordId: string) =>
    wanted.set(entityId, (wanted.get(entityId) ?? new Set()).add(recordId));
  for (const { header, bills } of lines) {
    want(header.entityId, header.recordId);
    const named = new Map(bills.map((one) => [lineBillKey(one), one]));
    for (const { bill, entityId } of [...named.values()].slice(0, NAMED))
      want(entityId, bill);
  }
  const numbers = new Map(
    itemsOf(view).map((item) => [item.entityId, item.numberFieldId]),
  );
  const names = new Map<string, string>();
  for (const [entityId, ids] of wanted) {
    const labels = await readRecordLabels(
      gateway,
      view,
      entityId,
      [...ids],
      company,
    );
    const numberFieldId = numbers.get(entityId);
    for (const recordId of ids) {
      const label = labels.get(recordId);
      const title =
        label && label !== UNOPENABLE_RECORD && label !== UNTITLED_RECORD
          ? label
          : null;
      const row = numberFieldId
        ? await readOne(gateway, view, entityId, recordId, company)
        : undefined;
      const number = row?.withheldFieldIds?.includes(numberFieldId!)
        ? undefined
        : row?.values[numberFieldId!];
      const name =
        typeof number === 'string' && number.trim()
          ? title && !title.includes(number)
            ? `${number} (${title})`
            : (title ?? number)
          : title;
      if (name) names.set(billKey(entityId, recordId), name);
    }
  }
  return (entityId, recordId) => names.get(billKey(entityId, recordId)) ?? null;
}

/**
 * What the page of an arrival says of it: each line of which more is billed
 * than is there. Null where there is nothing to say; `withheld` for a person
 * who may not read every bill of the company that can bill it, because then no
 * figure may be told that rests on them.
 */
export function billedBeyondRead(pool: Pool, gateway: SemanticQueryGateway) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<BilledBeyondPage | 'withheld' | null> => {
    const received = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).some((operation) => {
      const does = (operation as { readonly documentPosting?: unknown })
        .documentPosting as
        | {
            readonly effect?: string;
            readonly header?: { readonly entity?: string };
          }
        | undefined;
      return (
        does?.effect === 'receive' && does.header?.entity === record.entityId
      );
    });
    if (!received || !goodsBillsOf(view).length) return null;
    const target = await storageOf(pool, view);
    const bills = goodsBillsOf(view).filter(
      (one) =>
        arrivalOf(target, one.receiptLink)?.block.header.entity ===
        record.entityId,
    );
    if (!bills.length) return null;
    for (const { item } of bills)
      if (
        !(await mayReadWholeList(
          gateway,
          view,
          typeReadQuery(view, item.entityId),
          company,
        ))
      )
        return 'withheld';
    const lines = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => arrivalBills(client, target, view, company, record),
    );
    const over = lines.filter((line) => {
      if (!line.bills.length) return false;
      if (line.bills.some(({ unit }) => !sameUnit(unit, line.unit)))
        return line.bills.length > 1;
      return (
        sum(line.bills) - decimalUnits(line.credited) > decimalUnits(line.kept)
      );
    });
    if (!over.length) return null;
    const nameOf = await namesOfBills(gateway, view, company, over);
    return {
      rows: over.map((line) => {
        const otherUnits = line.bills.some(
          ({ unit }) => !sameUnit(unit, line.unit),
        );
        const net = sum(line.bills) - decimalUnits(line.credited);
        return {
          line: String(line.place),
          came: cameWords(line),
          billed: otherUnits ? 'In other units' : amount(net, line.unit),
          bills: billsNamed(line.bills, nameOf),
          why: otherUnits
            ? 'otherUnits'
            : net > decimalUnits(line.arrived)
              ? 'moreThanCame'
              : 'wentBack',
        };
      }),
    };
  };
}

/** Thrown inside the transaction that issues; it is put in words once that is
 * over, because a press never holds two connections. */
export class BilledBeyondError extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID';
  constructor(readonly beyond: BilledBeyond) {
    super(billedBeyondWords(beyond, () => null));
    this.name = 'Error';
  }
}
