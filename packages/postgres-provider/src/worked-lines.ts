/**
 * TIME-PRICE-1: the lines of a draft bill that are worked out from its other
 * lines (`worked-line.ts`). Every press that bills a record settles them in its
 * own transaction, after its lines are written: what stands on each draft of
 * the record is counted, and a line that is no longer what the rule makes is
 * withdrawn and made again. Issue asks the same and changes nothing. A line
 * worked out is never counted itself, and only what stands on ONE draft is
 * added up, so it is always in one currency.
 */
import { randomUUID } from 'node:crypto';

import {
  inTaxCatalog,
  taxOfLine,
} from '../../canonical-model/src/document-tax.js';
import { taxedBy } from '../../canonical-model/src/document-tax-schema.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import {
  billedSeconds,
  timeSupplyKeyPrefix,
} from '../../canonical-model/src/time-billing.js';
import {
  WORKED_WORDS,
  isWorkedKey,
  workedCents,
  workedDigest,
  workedSupplyKey,
  workedSupplyPrefix,
  workedText,
  type CountedLine,
  type WorkedLine,
  type WorkedMade,
} from '../../canonical-model/src/worked-line.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { billButtonsOf } from '../../runtime/src/bill-stages.js';
import { agreedTotalOf } from './bill-rules-read.js';
import { columnOf, entityOf, HERE, type StandsScope } from './billed-stands.js';
import { clockedTimeOf } from './corrected-time-plan.js';
import { recordTable } from './record-table.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  suppliedClaims,
  suppliedLineStates,
  writeSuppliedDraft,
  type OpenItemIssueBinding,
  type recordSuppliedLines,
  type SaidByButton,
  type SuppliedHeaderCell,
  type SuppliedHold,
} from './open-item-capability-executor.js';
import { centsText } from '../../canonical-model/src/money-text.js';
import { fieldLabel, textLength } from './supplied-line-words.js';

/** One company of one environment, inside the transaction of the press. */
interface WorkedScope extends StandsScope {
  readonly view: Pick<
    RequestRuntimeView,
    'projections' | 'release' | 'tenantId' | 'environmentId'
  >;
}
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
interface TimeSourceRead {
  readonly entries?: Readonly<Record<string, { readonly seconds?: number }>>;
  readonly rounding?: 'exact' | 'quarterHourUp';
  readonly corrects?: string;
}
interface StoredRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly supply_key: string;
  readonly counterparty_id: string;
  readonly currency: string;
  readonly sources: readonly object[];
  readonly declaration_digest: string | null;
  readonly issued: boolean;
  readonly released: boolean;
  readonly earned: string | null;
}
type SuppliedRow = Parameters<typeof recordSuppliedLines>[1]['rows'][number];

interface Rule {
  readonly line: WorkedLine;
  /** The button that says it, by its label. */
  readonly button: string;
}
/** Of a line on a draft: which rule made it, by what it kept. */
const madeBy = (row: StoredRow): WorkedMade =>
  (row.sources[0] as { readonly worked: WorkedMade }).worked;
/** The rules of one record type on one type of bill. */
export const workedRulesOf = (
  view: StandsScope['view'],
  entityId: string,
  documentEntityId: string,
): readonly Rule[] =>
  billButtonsOf(view, entityId).flatMap(({ rules, target, label }) =>
    target.kind === 'bill' && target.documentEntityId === documentEntityId
      ? (rules?.workedOut ?? []).map((line) => ({ line, button: label }))
      : [],
  );

/** What has to change on one draft for one rule. */
interface Change {
  /** What it is called, and the button that says it; none: nobody does now. */
  readonly name: string;
  readonly button?: string;
  readonly line?: WorkedLine;
  readonly documentId: string;
  readonly counterpartyId: string;
  readonly currency: string;
  readonly withdraw: readonly StoredRow[];
  readonly make?: {
    readonly made: WorkedMade;
    readonly text: string;
    readonly digest: string;
    readonly tax: string | null;
    readonly earned: Pick<SuppliedRow, 'earnedThrough' | 'earnedPeriodEnd'>;
  };
}
interface Settled {
  readonly changes: readonly Change[];
  readonly notes: readonly string[];
}

const cents = (text: string | null | undefined): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u.exec(text?.trim() ?? '');
  if (!match) throw new Error('worked lines: not an amount in cents');
  const units =
    BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -units : units;
};
/** Hours as a line says them, in millionths of a second; null: none are said. */
const microsOf = (hours: string | null | undefined): bigint | null => {
  const match = /^(\d{1,12})(?:\.(\d+))?$/u.exec(hours?.trim() ?? '');
  if (!match) return null;
  const fraction = (match[2] ?? '').slice(0, 9);
  return (
    (BigInt(match[1]! + fraction) * 3_600_000_000n) /
    10n ** BigInt(fraction.length)
  );
};

/** What the worked-out lines on the live drafts of one record should be, and
 * what of it is not so. `added` are lines this press wrote already whose claims
 * it records with these; `gone` are the ones it took off. */
async function settle(
  scope: WorkedScope,
  issue: OpenItemIssueBinding,
  record: RecordKey,
  added: readonly SuppliedRow[] = [],
  gone: readonly string[] = [],
): Promise<Settled> {
  const { client, storage, view, company } = scope;
  const rules = workedRulesOf(view, record.entityId, issue.item.entityId);
  const docLines = issue.item.lines!;
  const time = clockedTimeOf(view, record.entityId);
  const relationKey = (relationId: string) =>
    `${JSON.stringify([record.entityId, relationId, issue.item.entityId, record.recordId]).slice(0, -1)},`;
  const takenKey = (relationId: string) =>
    `${JSON.stringify(['$taken', record.entityId, relationId, record.recordId]).slice(0, -1)},`;
  const timeKey =
    time && timeSupplyKeyPrefix(record.entityId, time.blockId, record.recordId);
  const prefixesOf = (one: WorkedLine['of'][number]): readonly string[] =>
    one.kind === 'time'
      ? timeKey
        ? [timeKey]
        : []
      : [relationKey(one.relationId), takenKey(one.relationId)];
  const read = async (prefix: string) =>
    (
      await client.query<StoredRow>(
        `SELECT line_id::text, item_id::text, line_revision::text, supply_key, counterparty_id::text, currency,
                sources, declaration_digest, issued, released, to_char(earned_through,'YYYY-MM-DD') AS earned
           FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
        [DOCGEN_CAPABILITY, company, prefix],
      )
    ).rows.filter(
      (row) => !row.released && !row.issued && !gone.includes(row.line_id),
    );
  const stored: StoredRow[] = [];
  // Without a rule only what an earlier one left is asked for.
  for (const prefix of new Set([
    workedSupplyPrefix(record.entityId, record.recordId),
    ...rules.flatMap(({ line }) => line.of.flatMap(prefixesOf)),
  ]))
    stored.push(...(await read(prefix)));
  const fresh = new Map(added.map((row) => [row.lineId, row]));
  const all: StoredRow[] = [
    ...stored,
    ...added.map((row): StoredRow => ({
      line_id: row.lineId,
      item_id: row.itemId,
      line_revision: String(row.lineRevision),
      supply_key: row.supplyKey,
      counterparty_id: row.counterpartyId,
      currency: row.currency,
      sources: row.sources,
      declaration_digest: row.declarationDigest ?? null,
      issued: false,
      released: false,
      earned: row.earnedThrough ?? null,
    })),
  ];
  if (rules.length ? !all.length : !stored.length)
    return { changes: [], notes: [] };
  const states = await suppliedLineStates(
    client,
    storage,
    issue,
    { tenantId: view.tenantId, environmentId: view.environmentId },
    all.map((row) => row.line_id),
    {
      ...suppliedClaims(view, all),
      written: added.map(({ lineId, itemId, legalEntityId }) => ({
        line_id: lineId,
        item_id: itemId,
        legal_entity_id: legalEntityId,
      })),
    },
  );
  const live = all.filter((row) => {
    const now = states.get(row.line_id);
    return now && now.documentDraft && !now.documentArchived && !now.archived;
  });
  const lineEntity = entityOf(storage, docLines.entityId);
  const owner = entityOf(storage, record.entityId);
  return withModuleRuntimeRole(client, async () => {
    const amounts = new Map(
      (
        await client.query<{ id: string; amount: string }>(
          `SELECT record_id::text AS id, ${columnOf(storage, lineEntity, docLines.amountFieldId)}::text AS amount
             FROM ${recordTable(lineEntity)} WHERE ${HERE} AND legal_entity_id = $1
             AND (record_id, ${columnOf(storage, lineEntity, docLines.relationId)})
                 IN (SELECT * FROM unnest($2::uuid[], $3::uuid[]))`,
          [
            company,
            live.map((row) => row.line_id),
            live.map((row) => row.item_id),
          ],
        )
      ).rows.map(({ id, amount }) => [id, cents(amount)]),
    );
    const cellOf = async (fieldId: string): Promise<string | null> => {
      const { rows } = await client.query<{ value: string | null }>(
        `SELECT ${columnOf(storage, owner, fieldId)}::text AS value FROM ${recordTable(owner)}
          WHERE ${HERE} AND record_id = $1 ${owner.legalEntity ? 'AND legal_entity_id=$2' : ''}`,
        [record.recordId, ...(owner.legalEntity ? [company] : [])],
      );
      return rows[0]?.value?.trim() || null;
    };
    const tableOf = (relationId: string) =>
      entityOf(
        storage,
        storage.relations.find((r) => r.relationId === relationId)!
          .sourceEntityId,
      );
    const changes: Change[] = [];
    const notes: string[] = [];
    const worked = live.filter((row) => isWorkedKey(row.supply_key));
    // STAGE-BILLS-1: beside an agreed total nothing else of the record is
    // billed, so nothing is worked out from it either.
    const total = rules.length ? await agreedTotalOf(scope, record) : null;
    for (const row of worked)
      if (!rules.some(({ line }) => line.id === madeBy(row).id))
        changes.push({
          name: madeBy(row).name,
          documentId: row.item_id,
          counterpartyId: row.counterparty_id,
          currency: row.currency,
          withdraw: [row],
        });
    for (const rule of rules) {
      const { line, button } = rule;
      const named = { name: line.name, button, line };
      const typed =
        !total &&
        line.unless &&
        (
          await client.query(
            `SELECT FROM ${recordTable(tableOf(line.unless.relationId))}
              WHERE ${HERE} AND archived_at IS NULL
                AND ${columnOf(storage, tableOf(line.unless.relationId), line.unless.relationId)} = $1
                AND ${columnOf(storage, tableOf(line.unless.relationId), line.unless.fieldId)}::text = ANY($2::text[])
                ${tableOf(line.unless.relationId).legalEntity ? 'AND legal_entity_id=$3' : ''} LIMIT 1`,
            [
              record.recordId,
              [...line.unless.optionIds],
              ...(tableOf(line.unless.relationId).legalEntity ? [company] : []),
            ],
          )
        ).rowCount;
      // The lines each kind counts, by the draft they stand on.
      const counted = new Map<string, (CountedLine & { row: StoredRow })[]>();
      let unsaid = false;
      for (const kind of line.of) {
        const prefixes = prefixesOf(kind);
        const own = live.filter((row) =>
          prefixes.some((prefix) => row.supply_key.startsWith(prefix)),
        );
        /** What each line of the record says, by its ID: the fifth of its key. */
        const cells = new Map<
          string,
          { readonly option: string | null; readonly hours: string | null }
        >();
        const from = (row: StoredRow) =>
          String((JSON.parse(row.supply_key) as unknown[])[4]);
        if (kind.kind === 'lines' && own.length) {
          const table = tableOf(kind.relationId);
          const { rows } = await client.query<{
            id: string;
            option: string | null;
            hours: string | null;
          }>(
            `SELECT record_id::text AS id,
                    ${kind.only ? `${columnOf(storage, table, kind.only.fieldId)}::text` : 'NULL'} AS option,
                    ${kind.hoursFieldId ? `${columnOf(storage, table, kind.hoursFieldId)}::text` : 'NULL'} AS hours
               FROM ${recordTable(table)} WHERE ${HERE} AND record_id = ANY($1::uuid[])
                 AND ${columnOf(storage, table, kind.relationId)}=$2
                 ${table.legalEntity ? 'AND legal_entity_id=$3' : ''}`,
            [
              own.map(from),
              record.recordId,
              ...(table.legalEntity ? [company] : []),
            ],
          );
          for (const { id, ...cell } of rows) cells.set(id, cell);
        }
        for (const row of own) {
          let micros: bigint | null = null;
          if (kind.kind === 'lines') {
            const cell = cells.get(from(row));
            if (kind.only && !kind.only.optionIds.includes(cell?.option ?? ''))
              continue;
            micros = kind.hoursFieldId ? microsOf(cell?.hours) : null;
          } else {
            const source = row.sources[0] as TimeSourceRead;
            // What a correction added is money for time that was billed: its
            // hours are not said apart.
            micros =
              source.corrects !== undefined || !source.rounding
                ? null
                : Object.values(source.entries ?? {}).reduce(
                    (sum, entry) =>
                      sum +
                      BigInt(
                        billedSeconds(entry.seconds ?? 0, source.rounding!),
                      ) *
                        1_000_000n,
                    0n,
                  );
          }
          if (line.amount.kind === 'perHour' && micros === null) {
            unsaid = true;
            continue;
          }
          counted.set(row.item_id, [
            ...(counted.get(row.item_id) ?? []),
            {
              lineId: row.line_id,
              cents: amounts.get(row.line_id) ?? 0n,
              micros,
              row,
            },
          ]);
        }
      }
      if (unsaid) notes.push(WORKED_WORDS.hours(line.name));
      const standing = worked.filter((row) => madeBy(row).id === line.id);
      const { value: said } = line.amount;
      const value = 'number' in said ? said.number : await cellOf(said.fieldId);
      const usable = value !== null && /^\d{1,18}(?:\.\d{1,18})?$/u.test(value);
      if (counted.size && !total && !typed && !usable)
        notes.push(
          WORKED_WORDS.value(
            line.name,
            fieldLabel(
              view.projections.surface.payload,
              (said as { fieldId: string }).fieldId,
            ),
          ),
        );
      const code = taxedBy(line);
      const tax =
        code === undefined || 'kind' in code
          ? null
          : 'code' in code
            ? code.code
            : await cellOf(code.fieldId);
      const taxed =
        code === undefined ||
        'kind' in code ||
        (tax !== null && inTaxCatalog(tax));
      if (counted.size && !total && !typed && !taxed)
        notes.push(WORKED_WORDS.noTax(line.name));
      if (counted.size && typed) notes.push(WORKED_WORDS.typed(line.name));
      for (const documentId of new Set([
        ...counted.keys(),
        ...standing.map((row) => row.item_id),
      ])) {
        const of = [...(counted.get(documentId) ?? [])].sort((a, b) =>
          a.lineId < b.lineId ? -1 : 1,
        );
        const here = standing.filter((row) => row.item_id === documentId);
        const comes =
          total || typed || !usable || !taxed || !of.length
            ? 0n
            : (workedCents(line.amount.kind, value, of) ?? 0n);
        if (comes <= 0n) {
          if (here.length)
            changes.push({
              ...named,
              documentId,
              counterpartyId: here[0]!.counterparty_id,
              currency: here[0]!.currency,
              withdraw: here,
            });
          continue;
        }
        const made: WorkedMade = {
          id: line.id,
          name: line.name,
          kind: line.amount.kind,
          value: value!,
          of: Object.fromEntries(
            of.map((one) => [
              one.lineId,
              String(line.amount.kind === 'percent' ? one.cents : one.micros),
            ]),
          ),
          cents: String(comes),
        };
        const text = workedText(
          line,
          value!,
          of,
          textLength(lineEntity, line.describeFieldId),
        );
        const digest = workedDigest(line, made, text, tax);
        const same = here.find(
          (row) =>
            row.declaration_digest === digest &&
            states.get(row.line_id)!.revision === Number(row.line_revision),
        );
        const withdraw = here.filter((row) => row !== same);
        if (same && !withdraw.length) continue;
        // Earned when the last of the lines is that it was made of.
        const ends = of.flatMap(
          ({ lineId }) => fresh.get(lineId)?.earnedPeriodEnd ?? [],
        );
        const days = of.flatMap(({ row }) => row.earned ?? []).sort();
        const { row } = of[0]!;
        changes.push({
          ...named,
          documentId,
          counterpartyId: row.counterparty_id,
          currency: row.currency,
          withdraw,
          ...(!same && {
            make: {
              made,
              text,
              digest,
              tax,
              earned: ends.length
                ? { earnedPeriodEnd: ends.sort().at(-1)! }
                : { earnedThrough: days.at(-1)! },
            },
          }),
        });
      }
    }
    return { changes, notes };
  });
}

/** What a person must be able to read to be told what such a line was made of,
 * beside the lines of the record and of the bill: its clocked time. */
export const workedReads = (
  view: StandsScope['view'],
  entityId: string,
  documentEntityId: string,
): readonly string[] => {
  const counts = workedRulesOf(view, entityId, documentEntityId).some(
    ({ line }) => line.of.some(({ kind }) => kind === 'time'),
  );
  const time = counts ? clockedTimeOf(view, entityId) : undefined;
  return time ? [time.queryId] : [];
};

/** Whether a worked-out line on a draft of the record is out of date: then a
 * press that has nothing else to bill still has something to do. */
export const workedMoved = async (
  scope: WorkedScope,
  issue: OpenItemIssueBinding,
  record: RecordKey,
): Promise<boolean> => (await settle(scope, issue, record)).changes.length > 0;

/** The claims of worked-out lines, for the press to record with its own. */
export interface WorkedWritten {
  readonly rows: readonly SuppliedRow[];
  readonly withdrawn: readonly string[];
  readonly said: SaidByButton;
  /** What the person who pressed is told. */
  readonly notes: readonly string[];
}
export const NOTHING_WORKED: WorkedWritten = {
  rows: [],
  withdrawn: [],
  said: new Map(),
  notes: [],
};

/** Writes them, after the lines of the press itself. */
export async function writeWorked(
  scope: WorkedScope,
  issue: OpenItemIssueBinding,
  record: RecordKey & { readonly revision: number },
  press: {
    readonly rows: readonly SuppliedRow[];
    readonly withdrawn: readonly string[];
    readonly headerFence: readonly SuppliedHeaderCell[];
    readonly hold?: SuppliedHold | undefined;
  },
): Promise<WorkedWritten> {
  const { client, storage, view, company } = scope;
  const { changes, notes } = await settle(
    scope,
    issue,
    record,
    press.rows,
    press.withdrawn,
  );
  if (!changes.length) return { ...NOTHING_WORKED, notes };
  const rows: SuppliedRow[] = [];
  const withdrawn: string[] = [];
  const said = new Map<string, Readonly<Record<string, string>>>();
  const told = [...notes];
  for (const change of changes) {
    const { name, line, make, documentId, withdraw } = change;
    const tax = taxedBy(line);
    const lineId = randomUUID();
    const [old] = withdraw;
    const written = await writeSuppliedDraft(client, {
      storage,
      catalog: view.projections.operation.payload,
      issue,
      tenantId: view.tenantId,
      environmentId: view.environmentId,
      company,
      counterpartyId: change.counterpartyId,
      currency: change.currency,
      ...(make && { documentId }),
      lines:
        make && line
          ? [
              {
                lineId,
                cents: make.made.cents,
                ...(line.role && { roleId: line.role.roleId }),
                ...taxOfLine(make.tax),
                ...(tax && 'kind' in tax && { taxKind: tax.kind }),
                cells: [{ fieldId: line.describeFieldId, value: make.text }],
                replaces: old && {
                  lineId: old.line_id,
                  record,
                  bills: 'another',
                  names: true,
                },
              },
            ]
          : [],
      withdraw: withdraw.map((row) => row.line_id),
      claims: suppliedClaims(view, withdraw),
    });
    for (const [id, words] of written.said) said.set(id, words);
    withdrawn.push(...withdraw.map((row) => row.line_id));
    if (!make || !line) {
      told.push(WORKED_WORDS.gone(name));
      continue;
    }
    told.push(
      WORKED_WORDS.made(
        make.text,
        `${change.currency} ${centsText(BigInt(make.made.cents))}`,
      ),
    );
    rows.push({
      legalEntityId: company,
      itemId: documentId,
      lineId,
      lineRevision: 1,
      ...make.earned,
      counterpartyId: change.counterpartyId,
      currency: change.currency,
      supplyKey: workedSupplyKey(
        record.entityId,
        record.recordId,
        line.id,
        documentId,
      ),
      sources: [
        {
          entityId: record.entityId,
          recordId: record.recordId,
          // It bills no work of its own: no entry, so no second bill of any.
          entries: {},
          worked: make.made,
        } as SuppliedRow['sources'][number],
      ],
      useFences: [],
      consumeOnce: true,
      headerFence: press.headerFence,
      ...(press.hold && { hold: press.hold }),
      declarationDigest: make.digest,
    });
  }
  return { rows, withdrawn, said, notes: told };
}

/** Issue: which worked-out line of this draft is not what it should be, in
 * words; null: all of them are. */
export async function staleWorked(
  scope: WorkedScope,
  issue: OpenItemIssueBinding,
  documentId: string,
  records: readonly RecordKey[],
): Promise<string | null> {
  const asked = new Map(records.map((one) => [one.recordId, one]));
  for (const record of asked.values()) {
    const { changes } = await settle(scope, issue, record);
    const moved = changes.find((change) => change.documentId === documentId);
    if (moved)
      return moved.button === undefined
        ? WORKED_WORDS.dropped(moved.name)
        : WORKED_WORDS.moved(moved.name, moved.button);
  }
  return null;
}
