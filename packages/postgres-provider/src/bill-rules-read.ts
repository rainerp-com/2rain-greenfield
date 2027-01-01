/**
 * STAGE-BILLS-1: the facts behind a bill button's rules (`bill-rules.ts`): what
 * the agreed total of a record covers, whether what a line waits for has
 * happened, and which part of a deposit belongs to a line. Asked by every bill
 * button, by Issue and by "Ready to bill", so all of them say the same. Reads
 * only, in the transaction of whoever asks, under the module role.
 */
import {
  agreedMinor,
  agreedOptions,
  BILL_RULE_WORDS,
  depositParts,
  lineMark,
  type BillMarks,
  type BillWait,
  type DepositLine,
  type LineMark,
} from '../../canonical-model/src/bill-rules.js';
import { listOr } from '../../canonical-model/src/bill-stages.js';
import type {
  DocumentGenerationBillTarget,
  DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation-schema.js';
import { billButtonsOf, stageFieldOf } from '../../runtime/src/bill-stages.js';
import {
  agreedPriceOf,
  billedLines,
  billedRowsIn,
  columnOf,
  entityOf,
  HERE,
  nameColumnOf,
  stageBook,
  type StandsScope,
} from './billed-stands.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import { liveStagesIn } from './first-stage.js';
import { fulfillmentTable } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { typeLabel } from './pick-list-read.js';
import { stageLabel } from './press-steps.js';
import { asRuntime } from './record-facts.js';

interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** The agreed total of a record that is marked as one, not billed in shares. */
export type AgreedTotal = NonNullable<
  Awaited<ReturnType<typeof agreedPriceOf>>
>;

/** Whether records of this type can have an agreed total at all. */
export const mayAgreeATotal = (
  view: StandsScope['view'],
  entityId: string,
): boolean =>
  billButtonsOf(view, entityId).some(
    ({ rules }) => agreedOptions(rules).length,
  );
/** Null for a record of a type without such a mark, without a read. */
export async function agreedTotalOf(
  scope: StandsScope,
  record: RecordKey,
): Promise<AgreedTotal | null> {
  if (!mayAgreeATotal(scope.view, record.entityId)) return null;
  const found = await agreedPriceOf(scope, record, null, true);
  return found?.total ? found : null;
}

/** One line of a table whose lines say what they are. */
export interface LineStanding {
  readonly name: string;
  readonly mark: LineMark['kind'];
  /** Work the agreed total stands for. */
  readonly covered: boolean;
  /** What it waits for, in the words after "it is billed once"; else null. */
  readonly waits: string | null;
  /** It was to wait for what is booked, and nothing ever was. */
  readonly neverBooked: boolean;
  readonly amount: string | null;
}
/** LINES-FOLLOW-1: a line in words alone is billed once its item is chosen, but
 * an agreed total is no part, and nothing is owed for what it stands for. */
export const needsNoItem = (line: LineStanding | undefined): boolean =>
  line !== undefined &&
  (line.mark === 'agreed' || line.mark === 'never' || line.covered);
export interface RecordStanding {
  /** Its lines that are marked as the agreed total: one, or it is refused. */
  readonly totals: readonly {
    readonly id: string;
    readonly entityId: string;
    readonly name: string;
  }[];
  /** Every live line of the tables that say what a line is. */
  readonly line: (entityId: string, id: string) => LineStanding | undefined;
}

/** The tables of a record type whose lines say what they are, each once. */
const markedTables = (view: StandsScope['view'], entityId: string) => {
  const tables = new Map<
    string,
    { readonly marks: BillMarks; readonly amountFieldId: string | null }
  >();
  for (const { rules, target } of billButtonsOf(view, entityId))
    if (rules?.marks && target.kind === 'bill' && target.lines.kind !== 'time')
      tables.set(target.lines.relationId, {
        marks: rules.marks,
        amountFieldId:
          target.lines.kind === 'relation' ? target.lines.amountFieldId : null,
      });
  return tables;
};
export const marksLines = (
  view: StandsScope['view'],
  entityId: string,
): boolean => markedTables(view, entityId).size > 0;

/**
 * The one answer to "what is this line": the agreed total, an extra, never
 * billed, covered by the total, or waiting. Every reader asks it here.
 */
export async function standingOf(
  scope: StandsScope,
  record: RecordKey,
): Promise<RecordStanding> {
  const { client, storage, view } = scope;
  const totals: { id: string; entityId: string; name: string }[] = [];
  const found: {
    id: string;
    name: string;
    amount: string | null;
    entityId: string;
    mark: LineMark;
  }[] = [];
  for (const [relationId, { marks, amountFieldId }] of markedTables(
    view,
    record.entityId,
  )) {
    const lines = entityOf(
      storage,
      storage.relations.find((r) => r.relationId === relationId)!
        .sourceEntityId,
    );
    const text = nameColumnOf(lines);
    const here = billedRowsIn(lines, scope.company, record.recordId);
    const { rows } = await client.query<{
      id: string;
      name: string | null;
      mark: string | null;
      amount: string | null;
    }>(
      `SELECT record_id::text AS id, ${text ? `${text}::text` : 'NULL::text'} AS name,
              ${columnOf(storage, lines, marks.fieldId)}::text AS mark,
              ${amountFieldId ? `${columnOf(storage, lines, amountFieldId)}::text` : 'NULL::text'} AS amount
         FROM ${fulfillmentTable(lines)}
        WHERE ${here.where} AND ${columnOf(storage, lines, relationId)} = $1 AND archived_at IS NULL
        ORDER BY record_id`,
      here.values,
    );
    for (const row of rows) {
      const mark = lineMark(marks, row.mark);
      const name = row.name?.trim() || 'a line of it';
      if (mark.kind === 'agreed')
        totals.push({ id: row.id, entityId: lines.entityId, name });
      found.push({
        id: row.id,
        name,
        amount: row.amount,
        entityId: lines.entityId,
        mark,
      });
    }
  }
  const lines = new Map<string, LineStanding>();
  const key = (entityId: string, id: string) => `${entityId} ${id}`;
  for (const { id, name, amount, entityId, mark } of found) {
    const covered = totals.length > 0 && mark.kind === 'ordinary';
    const waits =
      mark.until && !covered
        ? await stillWaits(
            scope,
            record,
            { entityId, recordId: id },
            mark.until,
          )
        : null;
    lines.set(key(entityId, id), {
      name,
      mark: mark.kind,
      covered,
      waits: waits === 'neverBooked' ? null : waits,
      neverBooked: waits === 'neverBooked',
      amount,
    });
  }
  return { totals, line: (entityId, id) => lines.get(key(entityId, id)) };
}

/** Of the billed records (a line, or the record itself), the work that the
 * agreed total of the record covers. A line that is gone counts as covered. */
export async function coveredSources(scope: StandsScope, record: RecordKey) {
  const standing = await standingOf(scope, record);
  return {
    has({ entityId, recordId }: RecordKey) {
      const line = standing.line(entityId, recordId);
      return !line || line.covered || line.mark === 'never';
    },
  };
}

/**
 * One record has one agreed total: a second one is refused when it is written,
 * by whichever door, and both are named. Under the lock of their record, which
 * every write of a line takes. The press asks it again.
 */
export async function requireOneTotal(
  client: StandsScope['client'],
  view: StandsScope['view'],
  storage: StandsScope['storage'],
  write: {
    readonly company: () => Promise<string>;
    readonly effectKind: string;
    readonly entityId: string;
    readonly recordId: string;
    /** What the write stores; undefined where it leaves a field as it is. */
    readonly values: Readonly<Record<string, unknown>>;
    readonly relations: Readonly<Record<string, unknown>>;
    /** LINES-MOVE-1: the record this line goes to: there it is a second one. */
    readonly movedTo?: string | undefined;
  },
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (
    ![
      'createRecordEffect',
      'updateRecordEffect',
      'restoreRecordEffect',
    ].includes(write.effectKind)
  )
    return;
  for (const link of storage.relations) {
    if (link.sourceEntityId !== write.entityId) continue;
    const marks = markedTables(view, link.targetEntityId).get(
      link.relationId,
    )?.marks;
    if (!marks?.agreed) continue;
    const lines = entityOf(storage, write.entityId);
    const given = write.values[marks.fieldId];
    if (
      write.effectKind === 'updateRecordEffect' &&
      given === undefined &&
      write.movedTo === undefined
    )
      continue;
    const text = lines.columns.find(
      (c) =>
        columnOf(storage, lines, c.canonicalFieldId) === nameColumnOf(lines),
    )?.canonicalFieldId;
    const name = text ? `${nameColumnOf(lines)!}::text` : 'NULL::text';
    const company = await write.company();
    const own = (
      await client.query<{
        mark: string | null;
        name: string | null;
        parent: string;
      }>(
        `SELECT ${columnOf(storage, lines, marks.fieldId)}::text AS mark, ${name} AS name,
                ${columnOf(storage, lines, link.relationId)}::text AS parent
           FROM ${fulfillmentTable(lines)} WHERE ${HERE} AND record_id = $1 AND legal_entity_id=$2`,
        [write.recordId, company],
      )
    ).rows[0];
    const mark = given === undefined ? own?.mark : given;
    const parent =
      write.movedTo ?? own?.parent ?? write.relations[link.relationId];
    if (
      typeof mark !== 'string' ||
      !marks.agreed.includes(mark) ||
      typeof parent !== 'string'
    )
      continue;
    const { rows } = await client.query<{ name: string | null }>(
      `SELECT ${name} AS name FROM ${fulfillmentTable(lines)}
        WHERE ${HERE} AND ${columnOf(storage, lines, link.relationId)} = $1 AND record_id <> $2 AND legal_entity_id=$4
          AND archived_at IS NULL AND ${columnOf(storage, lines, marks.fieldId)}::text = ANY($3::text[])
        ORDER BY record_id LIMIT 1`,
      [parent, write.recordId, marks.agreed, company],
    );
    if (!rows[0]) continue;
    const typed = text === undefined ? undefined : write.values[text];
    throw refuse(
      'DOCGEN_SECOND_TOTAL',
      BILL_RULE_WORDS.twoTotals(
        [rows[0].name, typeof typed === 'string' ? typed : own?.name].map(
          (one) => one?.trim() || 'a line of it',
        ),
      ),
    );
  }
}

/** The key of a record whose lines may hold an agreed total. */
export const coversKey = (
  scope: readonly string[],
  entityId: string,
  recordId: string,
): string =>
  `northstar.docgen.covers:${JSON.stringify([...scope, entityId, recordId])}`;
/** Taken before every other key, by a bill button, Generate charges and the
 * undo of a press alike (`billKeyOrder`). Nothing for a type without a total. */
export async function lockCovers(
  client: StandsScope['client'],
  view: StandsScope['view'],
  scope: readonly string[],
  entityId: string,
  recordId: string,
): Promise<void> {
  if (
    billButtonsOf(view, entityId).some(
      ({ rules }) => agreedOptions(rules).length,
    )
  )
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [coversKey(scope, entityId, recordId)],
    );
}
/** STAGE-BILLS-1 (ADR-0094 point 9): the one order of the keys that bill, for a
 * button, a list of steps, Generate charges and an undo: that of the agreed
 * total, then of the lines or the clocked time, the record's draft, the draft
 * that shares join; the coverage of charges and the rows come after them all. */
const BILL_KEYS = [
  'northstar.docgen.covers:',
  'northstar.docgen.bill:',
  'northstar.docgen.time:',
  'northstar.docgen.draft:',
  'northstar.docgen.shares:',
] as const;
const orderText = (key: string): string => {
  const rank = BILL_KEYS.findIndex((prefix) => key.startsWith(prefix));
  return rank < 0
    ? key
    : `northstar.docgen.${String(rank)}:${key.slice(BILL_KEYS[rank]!.length)}`;
};
export const billKeyOrder = (a: string, b: string): number => {
  const [one, other] = [orderText(a), orderText(b)];
  return one < other ? -1 : one > other ? 1 : 0;
};

/** The draft bill lines made from this record or from any line of it. */
export async function draftLinesOf(
  {
    client,
    storage,
    company,
  }: Pick<StandsScope, 'client' | 'storage' | 'company'>,
  record: RecordKey,
): Promise<readonly { readonly line: string; readonly item: string }[]> {
  const found = (
    await client.query<{ line: string; item: string }>(
      `SELECT s.line_id::text AS line, s.item_id::text AS item
         FROM platform.open_item_supplied_by_source($1::text, $2::uuid) s
         JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.legal_entity_id=$3
        WHERE NOT s.issued`,
      [record.entityId, record.recordId, company],
    )
  ).rows;
  for (const link of storage.relations) {
    if (
      link.targetEntityId !== record.entityId ||
      !link.relationId.endsWith('_parent')
    )
      continue;
    const lines = entityOf(storage, link.sourceEntityId);
    const here = billedRowsIn(lines, company, record.recordId);
    const ids = (
      await withModuleRuntimeRole(client, () =>
        client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${fulfillmentTable(lines)}
            WHERE ${here.where} AND ${columnOf(storage, lines, link.relationId)} = $1`,
          here.values,
        ),
      )
    ).rows.map(({ id }) => id);
    const drafts = await client.query<{ line: string; item: string }>(
      `SELECT s.line_id::text AS line, s.item_id::text AS item FROM unnest($2::uuid[]) l(id)
        CROSS JOIN LATERAL platform.open_item_supplied_by_source($1, l.id) s
        JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.legal_entity_id=$3
        WHERE NOT s.issued`,
      [link.sourceEntityId, ids, company],
    );
    found.push(...drafts.rows);
  }
  return found;
}
/** Holds the draft bills that any line of this record stands on, before it is
 * asked what is issued: whoever issues one of them now is waited for. */
export async function holdDraftsOf(
  client: StandsScope['client'],
  { storage, view, company }: StandsScope,
  record: RecordKey,
): Promise<void> {
  const items = new Set(
    (await draftLinesOf({ client, storage, company }, record)).map(
      ({ item }) => item,
    ),
  );
  if (!items.size) return;
  await withModuleRuntimeRole(client, async () => {
    for (const { item } of invoiceTypesOf(
      view.projections.operation.payload,
      '',
    ))
      await client.query(
        `SELECT 1 FROM ${fulfillmentTable(entityOf(storage, item.entityId))}
          WHERE ${HERE} AND record_id = ANY($1::uuid[]) AND legal_entity_id=$2 ORDER BY record_id FOR SHARE`,
        [[...items], company],
      );
  });
}

/** The numbers of the issued bills that charge for work the total covers;
 * empty when none stands. */
export async function billedBeforeTotal(
  scope: StandsScope,
  record: RecordKey,
): Promise<readonly { readonly itemId: string; readonly number: string }[]> {
  const { client, storage, view } = scope;
  const standing = (
    await billedLines(scope, [
      { entityId: record.entityId, ids: [record.recordId] },
    ])
  ).filter((line) => line.stands);
  if (!standing.length) return [];
  const { rows } = await asRuntime(client, () =>
    client.query<{ line_id: string; source: RecordKey | null }>(
      `SELECT line_id::text, sources->0 AS source
         FROM platform.open_item_supplied_state($1::uuid[]) WHERE legal_entity_id=$2`,
      [standing.map(({ lineId }) => lineId), scope.company],
    ),
  );
  const covered = await coveredSources(scope, record);
  const source = new Map(rows.map((row) => [row.line_id, row.source]));
  const bills = new Map<string, { itemId: string; typeId: string | null }>();
  for (const { lineId, itemId, typeId } of standing) {
    const of = source.get(lineId);
    if (!of || covered.has(of))
      bills.set(`${typeId ?? ''} ${itemId}`, { itemId, typeId });
  }
  const found: { itemId: string; number: string }[] = [];
  for (const { itemId, typeId } of bills.values()) {
    const item = invoiceTypesOf(view.projections.operation.payload, '').find(
      (one) => one.item.entityId === typeId,
    )?.item;
    const type = item && entityOf(storage, item.entityId);
    const number = item
      ? (
          await client.query<{ number: string | null }>(
            `SELECT ${columnOf(storage, type!, item.numberFieldId)}::text AS number
               FROM ${fulfillmentTable(type!)} WHERE ${HERE} AND record_id = $1 AND legal_entity_id=$2`,
            [itemId, scope.company],
          )
        ).rows[0]?.number
      : null;
    found.push({ itemId, number: number ?? 'another bill' });
  }
  return found;
}

/** Why a line still waits, in the words that follow "it is billed once"; null
 * when it does not, and `neverBooked` where there was nothing to wait for. */
async function stillWaits(
  { client, storage, view, company }: StandsScope,
  record: RecordKey,
  line: RecordKey,
  until: BillWait,
): Promise<string | null> {
  if (until.kind === 'back') {
    const owners: RecordKey[] = [record];
    for (const link of storage.relations)
      if (
        link.targetEntityId === record.entityId &&
        link.relationId.endsWith('_parent')
      ) {
        const lines = entityOf(storage, link.sourceEntityId);
        const here = billedRowsIn(lines, company, record.recordId);
        const { rows } = await client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${fulfillmentTable(lines)}
            WHERE ${here.where} AND ${columnOf(storage, lines, link.relationId)} = $1`,
          here.values,
        );
        owners.push(
          ...rows.map(({ id }) => ({ entityId: lines.entityId, recordId: id })),
        );
      }
    const { rows } = await asRuntime(client, () =>
      client.query<{ now: 'none' | 'open' | 'over' }>(
        'SELECT platform.bookings_of_records($1,$2,$3) AS now',
        [
          owners.map(({ recordId }) => recordId),
          owners.map(({ entityId }) => entityId),
          owners.map(({ entityId }) =>
            entityOf(storage, entityId).legalEntity ? company : null,
          ),
        ],
      ),
    );
    return rows[0]!.now === 'over'
      ? null
      : rows[0]!.now === 'none'
        ? 'neverBooked'
        : BILL_RULE_WORDS.back;
  }
  const link = storage.relations.find(
    (r) => r.relationId === until.relationId,
  )!;
  const from = [record, line].find(
    (one) => one.entityId === link.sourceEntityId,
  );
  // A link of the record or of the line leads to one; otherwise every one that
  // names this record and was not called off counts, and there has to be one.
  const otherId = from ? link.targetEntityId : link.sourceEntityId;
  const other = entityOf(storage, otherId);
  const source = from && entityOf(storage, from.entityId);
  const owned = source?.legalEntity || other.legalEntity;
  const stage = stageFieldOf(view, otherId);
  const { rows } = stage
    ? await client.query<{ state: string | null }>(
        from
          ? `SELECT o.${columnOf(storage, other, stage)}::text AS state
               FROM ${fulfillmentTable(other)} o
              WHERE o.tenant_id = north_star_internal.trusted_tenant_id()
                AND o.environment_id = north_star_internal.trusted_environment_id()
                ${other.legalEntity ? 'AND o.legal_entity_id=$2' : ''}
                AND o.record_id = (SELECT ${columnOf(storage, source!, link.relationId)}
                       FROM ${fulfillmentTable(source!)} WHERE ${HERE} AND record_id = $1
                         ${source!.legalEntity ? 'AND legal_entity_id=$2' : ''})`
          : `SELECT ${columnOf(storage, other, stage)}::text AS state FROM ${fulfillmentTable(other)}
              WHERE ${HERE} AND ${columnOf(storage, other, link.relationId)} = $1 AND archived_at IS NULL
                ${other.legalEntity ? 'AND legal_entity_id=$2' : ''}`,
        [from?.recordId ?? record.recordId, ...(owned ? [company] : [])],
      )
    : { rows: [] };
  const live = liveStagesIn(view, storage, otherId);
  const counts = rows.filter(
    ({ state }) =>
      state !== null &&
      (until.stateIds.includes(state) || !live || live.includes(state)),
  );
  if (
    counts.length &&
    counts.every(({ state }) => until.stateIds.includes(state!))
  )
    return null;
  const words = [
    typeLabel(view, otherId),
    listOr(until.stateIds.map((id) => stageLabel(view, id))),
  ] as const;
  return counts.length
    ? BILL_RULE_WORDS.linked(...words)
    : BILL_RULE_WORDS.linkedNone(...words);
}

/**
 * By line: which part of the deposit belongs to it, over all lines that share
 * it: those of this record, or of every record of the type that belongs to the
 * same one and was taken up. A part that a bill of the line was made with stays. `ownDrafts`
 * are drafted again by the press that asks. Null for a button without such a deposit.
 */
export async function followingDeposit(
  scope: StandsScope,
  record: RecordKey,
  button: Pick<DocumentGenerationDeclaration, 'rules'>,
  bill: DocumentGenerationBillTarget,
  ownDrafts: ReadonlySet<string>,
  currency: string | null,
): Promise<
  (ReturnType<typeof depositParts> & { otherCurrency?: string }) | null
> {
  const { client, storage, view, company } = scope;
  const deposit = button.rules?.deposit;
  if (!deposit || bill.lines.kind !== 'relation') return null;
  const { relationId, amountFieldId } = bill.lines;
  const source = entityOf(storage, record.entityId);
  const parent = deposit.relationId;
  const holder = parent
    ? entityOf(
        storage,
        storage.relations.find((r) => r.relationId === parent)!.targetEntityId,
      )
    : source;
  const above = parent
    ? (
        await client.query<{ id: string | null }>(
          `SELECT ${columnOf(storage, source, parent)}::text AS id FROM ${fulfillmentTable(source)}
            WHERE ${HERE} AND record_id = $1 AND legal_entity_id=$2`,
          [record.recordId, company],
        )
      ).rows[0]?.id
    : record.recordId;
  if (!above) return null;
  const here = billedRowsIn(holder, company, above);
  const kept = (
    await client.query<{ amount: string | null; currency: string | null }>(
      `SELECT ${columnOf(storage, holder, deposit.fieldId)}::text AS amount,
              ${deposit.currencyFieldId ? `${columnOf(storage, holder, deposit.currencyFieldId)}::text` : 'NULL::text'} AS currency
         FROM ${fulfillmentTable(holder)} WHERE ${here.where} AND record_id = $1`,
      here.values,
    )
  ).rows[0];
  if (kept?.currency && kept.currency !== currency)
    return { parts: new Map(), left: 0n, otherCurrency: kept.currency };
  const agreed = agreedMinor(kept?.amount);
  const stage = stageFieldOf(view, record.entityId);
  // Beside the one that is billed now, only what the design says was taken up
  // takes a part, as for the rest of an agreed price (`restOf`): a stage that a
  // button in shares names, or one marked Success; never one called off.
  const live = stage ? liveStagesIn(view, storage, record.entityId) : null;
  const book = stageBook(view, storage, record.entityId);
  const takenUp = (state: string | null) =>
    state !== null &&
    (!live || live.includes(state)) &&
    !!book &&
    (book.agreed.some((at) => at?.includes(state)) ||
      book.means(state, 'success'));
  const lines = entityOf(
    storage,
    storage.relations.find((r) => r.relationId === relationId)!.sourceEntityId,
  );
  const { rows } = await client.query<{
    id: string;
    of: string;
    state: string | null;
    amount: string | null;
  }>(
    `SELECT l.record_id::text AS id, r.record_id::text AS of,
            ${stage ? `r.${columnOf(storage, source, stage)}::text` : 'NULL::text'} AS state, l.${columnOf(storage, lines, amountFieldId)}::text AS amount
       FROM ${fulfillmentTable(lines)} l
       JOIN ${fulfillmentTable(source)} r
         ON (r.tenant_id, r.environment_id, r.record_id)
          = (l.tenant_id, l.environment_id, l.${columnOf(storage, lines, relationId)})
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.archived_at IS NULL AND r.archived_at IS NULL
        AND l.legal_entity_id=$3 AND r.legal_entity_id=$3
        AND ${parent ? `r.${columnOf(storage, source, parent)}` : 'r.record_id'} = $1
      ORDER BY (r.record_id = $2) DESC, l.record_id`,
    [above, record.recordId, company],
  );
  const shares = await asRuntime(client, () =>
    client.query<{ line: string; of: string; agreed: string | null }>(
      `SELECT line_id::text AS line, share_line_id::text AS of, share_deposit_agreed_minor::text AS agreed
         FROM platform.open_item_shares_of($1,$2::uuid[])`,
      [company, rows.map(({ id }) => id)],
    ),
  );
  const fixed = new Map<string, bigint>();
  for (const share of shares.rows)
    if (!ownDrafts.has(share.line))
      fixed.set(share.of, BigInt(share.agreed ?? '0'));
  return depositParts(
    agreed,
    rows
      .filter(
        ({ id, of, state }) =>
          of === record.recordId || fixed.has(id) || takenUp(state),
      )
      .map(({ id, amount }): DepositLine => ({
        id,
        agreedMinor: agreedMinor(amount),
        fixedMinor: fixed.get(id) ?? null,
      })),
  );
}
