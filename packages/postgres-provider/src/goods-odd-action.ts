/**
 * GOODS-ODD-1: the engine half of `useBeyond`, `settleBeyond` and `sayWorkCost`.
 *
 * What the list of stock has is taken by the record type's own Take, on an
 * ordinary slip that a person confirms; this file moves nothing. What the list
 * does not have is written down beside the stock (`goods_beyond`) in the same
 * transaction, under the lock of the record that every slip and every edit of
 * its lines takes. The database asks every right again where it writes.
 */
import { stockedTypeBeside } from './inventory-write-invariants.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  decimalUnits,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { lineStockStepRefusal } from '../../runtime/src/line-stock-step-words.js';
import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import { storageOf } from './charge-so-far.js';
import { cancelledStagesIn } from './first-stage.js';
import { itemFollowed } from './item-followed.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
  lineStockMachines,
  waitingSlipNames,
} from './line-stock-guard.js';
import {
  LineStockDraftRefusal,
  notedOfLines,
  readTakePosition,
  whileSettling,
} from './line-stock-draft.js';
import {
  freeOnShelves,
  heldForLines,
  holdColumns,
  lineStockHoldIdentityKey,
} from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withRecordWrite, writeTogether } from './record-writer-transaction.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepRecord,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { moduleRead } from './stock-numbers-read.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const QUANTITY = /^\d{1,20}(?:\.\d{1,9})?$/u;
const COST = /^\d{1,12}(?:\.\d{1,6})?$/u;
const REFUSED: Readonly<Record<string, string>> = {
  'goodsOdd.notOpen': 'notOpen',
  'goodsOdd.denied': 'notAllowed',
  'goodsOdd.costDenied': 'notAllowed',
  'goodsOdd.changed': 'changed',
  'goodsOdd.reasonRequired': 'changed',
  'goodsOdd.noOneCost': 'noOneCost',
};
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence !== undefined && { sentence }),
});
/** Thrown inside the transaction, so that nothing of it stays. */
class Refuses extends Error {
  constructor(readonly with_: StepRefused) {
    super(with_.reason);
  }
}
const inWords = (error: unknown): StepRefused => {
  if (error instanceof Refuses) return error.with_;
  for (
    let at: unknown = error;
    at instanceof Error;
    at = (at as { cause?: unknown }).cause
  ) {
    if (at instanceof LineStockDraftRefusal)
      return refused('said', `${at.message} Nothing was written down.`);
    const reason = REFUSED[at.message];
    if (reason) return refused(reason);
  }
  throw error;
};
const reasonProblem = (reason: string | undefined) =>
  (reason ?? '').trim().length < 3 ? 'Say why, in 3 to 300 characters.' : null;

interface May {
  readonly beyond: boolean;
  readonly settle: boolean;
  readonly cost: boolean;
  readonly sees: boolean;
}
/** One line of the record as it stands now. */
interface LineNow {
  readonly id: string;
  readonly number: string;
  readonly item: string;
  readonly sku: string;
  readonly unit: string;
  readonly otherUnit: string | null;
  readonly followed: boolean;
  readonly place: string | null;
  /** Still to be taken, less what is noted already. */
  readonly owed: string;
  /** Noted already and not settled. */
  readonly noted: string;
  /** On the list and free for this line. */
  readonly there: string;
  readonly take: string;
  readonly lineEntity: string;
}
interface RecordNow {
  readonly label: string;
  /** Why nothing can be taken for it now. */
  readonly closed: string | null;
  readonly waits: string | null;
  readonly lines: readonly LineNow[];
}

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

export function goodsOddEngines({
  pool,
  queryGateway,
  operationGateway,
  mediation,
}: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
  readonly mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation'
  >;
}): readonly StepEngine[] {
  const may = async (
    view: RequestRuntimeView,
    company: string | null,
  ): Promise<May> => {
    if (!company)
      return { beyond: false, settle: false, cost: false, sees: false };
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<May>(
          'SELECT beyond,settle,cost,sees FROM platform.goods_odd_may($1::uuid,$2::uuid)',
          [company, view.release.releaseId],
        ),
    );
    return rows[0]!;
  };
  const bindingsOf = (view: RequestRuntimeView, entityId: string | null) =>
    frozenLineStockBindings(view.projections.operation.payload).filter(
      ({ binding }) => binding.host.entity === entityId,
    );

  /** What lies free for these lines: free on the shelf and held for them. */
  const thereFor = async (
    client: PoolClient,
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    company: string,
    lines: readonly {
      readonly lineId: string;
      readonly item: string;
      readonly location: string;
    }[],
  ): Promise<ReadonlyMap<string, bigint>> => {
    if (!lines.length) return new Map();
    if (holdColumns(target)) {
      const scope = {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
      };
      const free = await freeOnShelves(client, target, scope, company, lines);
      const held = await heldForLines(
        client,
        target,
        scope,
        company,
        lines.map(({ lineId }) => lineId),
      );
      return new Map(
        lines.map(({ lineId, item, location }) => {
          const shelf =
            free.get(lineStockHoldIdentityKey(item, location)) ?? '0';
          return [
            lineId,
            (held.get(lineId) ?? []).reduce(
              (sum, { quantity }) => sum + decimalUnits(quantity),
              shelf.startsWith('-') ? 0n : decimalUnits(shelf),
            ),
          ];
        }),
      );
    }
    const movement = target.entities.find((e) => e.factStorage);
    const columns = movement?.factStorage?.fieldColumns;
    if (!movement || !columns) return new Map();
    const { rows } = await client.query<{ line: string; quantity: string }>(
      `SELECT l.line,trim_scale(greatest(coalesce(sum(m.${quote(columns.quantityDelta!)}),0),0))::text AS quantity
         FROM unnest($4::text[],$5::text[],$6::text[]) l(line,item,location)
         LEFT JOIN north_star_module.${quote(movement.physicalTableName)} m
           ON m.tenant_id=$1 AND m.environment_id=$2 AND m.${quote(movement.legalEntity!.column)}=$3::uuid AND m.archived_at IS NULL
          AND m.${quote(columns.itemId!)}::text=l.item AND m.${quote(columns.locationId!)}::text=l.location
        GROUP BY l.line`,
      [
        view.tenantId,
        view.environmentId,
        company,
        lines.map(({ lineId }) => lineId),
        lines.map(({ item }) => item),
        lines.map(({ location }) => location),
      ],
    );
    return new Map(rows.map((row) => [row.line, decimalUnits(row.quantity)]));
  };

  /** The record as its own Take would read it. `alone`: under its lock. */
  const recordNow = async (
    client: PoolClient,
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    company: string,
    entityId: string,
    recordId: string,
    alone: boolean,
  ): Promise<RecordNow | null> => {
    const storage = new LineStockStorage(target);
    const catalog = view.projections.operation.payload;
    const bindings = bindingsOf(view, entityId);
    if (!bindings.length) return null;
    const host = storage.entity(entityId);
    const stage = (binding: LineStockBinding) =>
      binding.host.takeIn?.field ?? stageFieldOf(view, entityId);
    const field = stage(bindings[0]!.binding);
    const place = bindings.map(({ binding }) =>
      binding.host.location.on === 'header'
        ? `${storage.relation(host, binding.host.location.relation)}::text`
        : 'NULL::text',
    );
    const { rows } = await client.query<{
      label: string | null;
      state: string | null;
      places: (string | null)[];
    }>(
      `SELECT ${storage.column(host, `${entityId.replace(':entity.', ':field.')}_name`)}::text AS label,
              ${field ? `${storage.column(host, field)}::text` : 'NULL::text'} AS state,
              ARRAY[${place.join(',')}]::text[] AS places
         FROM ${storage.table(host)}
        WHERE ${storage.id(host)}=$1 AND ${storage.company(host)}=$2::uuid AND ${storage.archived(host)} IS NULL
        ${alone ? 'FOR UPDATE' : ''}`,
      [recordId, company],
    );
    const head = rows[0];
    if (!head) return null;
    const { binding: first } = bindings[0]!;
    const closed =
      first.host.takeIn &&
      !first.host.takeIn.states.includes(String(head.state))
        ? lineStockStepRefusal(view, first, 'taken')
        : cancelledStagesIn(view, target, entityId).includes(String(head.state))
          ? `${head.label || 'This record'} is cancelled, so nothing more is taken for it.`
          : null;
    const lines: LineNow[] = [];
    let waits: string | null = null;
    for (const [k, { operationId, binding }] of bindings.entries()) {
      const machines = lineStockMachines(catalog, operationId, binding);
      waits ??=
        (
          await waitingSlipNames(
            client,
            storage,
            machines,
            binding,
            recordId,
            company,
          )
        )[0] ?? null;
      const { lines: stored, position } = await readTakePosition(client, {
        storage,
        binding,
        machines,
        company,
        hostId: recordId,
        view,
        target,
      });
      const wanted = position.lines.flatMap((one) => {
        const row = stored.rows.find(({ id }) => id === one.lineId)!;
        return one.status.kind === 'toTake' && row.item && row.base_unit
          ? [
              {
                row,
                owed: decimalUnits(one.status.quantity),
                place: row.location ?? head.places[k] ?? null,
              },
            ]
          : [];
      });
      const noted = await notedOfLines(
        client,
        company,
        wanted.map(({ row }) => row.id),
      );
      const there = await thereFor(
        client,
        view,
        target,
        company,
        wanted.flatMap(({ row, place: location }) =>
          location ? [{ lineId: row.id, item: row.item!, location }] : [],
        ),
      );
      const followed = await itemFollowed(
        client,
        target,
        company,
        wanted.map(({ row }) => row.item),
      );
      for (const { row, owed, place: location } of wanted) {
        const already = noted.get(row.id) ?? 0n;
        lines.push({
          id: row.id,
          number: row.number,
          item: row.item!,
          sku: row.sku ?? 'an item',
          unit: row.base_unit!,
          otherUnit:
            binding.host.unit && row.unit !== null && row.unit !== row.base_unit
              ? row.unit
              : null,
          followed: followed(row.item).mode !== 'none',
          place: location,
          owed: unitsDecimal(owed > already ? owed - already : 0n),
          noted: unitsDecimal(already),
          there: unitsDecimal(there.get(row.id) ?? 0n),
          take: operationId,
          lineEntity: binding.host.lineEntity,
        });
      }
    }
    return { label: head.label || 'This record', closed, waits, lines };
  };

  /** The record's own Take, inside the transaction that is open. */
  const takeOf = async (
    view: RequestRuntimeView,
    company: string,
    take: string,
    recordId: string,
    line: {
      readonly id: string;
      readonly quantity: string;
      readonly number: string | null;
    },
  ): Promise<StepRecord> => {
    const done = await operationGateway.invoke(
      view as never,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: take,
        input: {
          recordId,
          quantities: [
            {
              lineId: line.id,
              quantity: line.quantity,
              ...(line.number && { trackingNumber: line.number }),
            },
          ],
        },
        idempotencyKey: randomUUID(),
        confirmationGrant: null,
      },
      mediation.issueInvocation(view as never, 'UI', company),
    );
    const slip = done.readBack;
    if (done.outcome !== 'succeeded' || !slip)
      throw new Refuses(
        refused(
          'said',
          'The slip for these goods could not be prepared, or you may not open it. Nothing was written down and nothing was taken.',
        ),
      );
    return {
      entityId: slip.entityId,
      recordId: slip.recordId,
      label: 'The stock slip',
    };
  };

  const opens = async (
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
    company: string,
  ): Promise<StepRecord | null> => {
    const label = (
      await readRecordLabels(queryGateway, view, entityId, [recordId], company)
    ).get(recordId);
    return label === undefined || label === UNOPENABLE_RECORD
      ? null
      : { entityId, recordId, label };
  };
  const itemsOf = (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    company: string,
  ) =>
    readRecordLabels(
      queryGateway,
      view,
      stockedTypeBeside(entityId),
      [...new Set(ids)],
      company,
      true,
    );

  const did =
    (act: 'note' | 'settle' | 'cost') =>
    async (
      view: RequestRuntimeView,
      _thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            act: string;
            quantity: string | null;
            slip_entity_id: string | null;
            slip_id: string | null;
          }>(
            'SELECT act,quantity,slip_entity_id,slip_id::text AS slip_id FROM platform.goods_odd_form_did($1::uuid)',
            [requestKey],
          ),
      );
      const row = rows.find((one) => one.act === act);
      if (!row) return null;
      return {
        kind: 'done',
        says: [
          act === 'note'
            ? `${row.quantity!} are written down as used and not on the list.`
            : act === 'settle'
              ? `${row.quantity!} were settled${row.slip_id ? ', once their slip is confirmed' : ''}.`
              : 'The other cost was said.',
        ],
        ...(row.slip_id && {
          made: [
            {
              entityId: row.slip_entity_id!,
              recordId: row.slip_id,
              label: 'The stock slip',
            },
          ],
        }),
      };
    };

  /** What one is estimated to cost now, for who may see it. */
  const estimate = async (
    view: RequestRuntimeView,
    company: string,
    item: string,
  ) => {
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          told: {
            readonly unit?: string;
            readonly currency?: string;
            readonly from?: 'average' | 'last';
          } | null;
        }>('SELECT platform.goods_beyond_cost($1,$2,$3) AS told', [
          company,
          view.release.releaseId,
          item,
        ]),
    );
    const told = rows[0]!.told;
    return told?.unit === undefined || told.currency === undefined
      ? null
      : { unit: told.unit, currency: told.currency, from: told.from! };
  };
  /** Six places are enough for a person; the rest is what the database keeps. */
  const short = (unit: string) => {
    const [whole, part = ''] = unit.split('.');
    const kept = part.slice(0, 6).replace(/0+$/u, '');
    return kept ? `${whole!}.${kept}` : whole!;
  };

  const useBeyond: StepEngine = {
    kind: 'useBeyond',
    may: async (view, { company }) => (await may(view, company)).beyond,
    read: async (view, thing, answers, { filled }) => {
      const { company, recordId, entityId } = thing;
      if (!company || !recordId || !entityId) return refused('notFound');
      const rights = await may(view, company);
      if (!rights.beyond) return refused('notAllowed');
      const record = await opens(view, entityId, recordId, company);
      if (!record) return refused('notFound');
      const target = await storageOf(pool, view);
      const now = await moduleRead(pool, view, (client) =>
        recordNow(client, view, target, company, entityId, recordId, false),
      );
      if (!now) return refused('notFound');
      if (now.closed)
        return refused('said', `${now.closed} Nothing was written down.`);
      if (now.waits) return refused('waits');
      const open = now.lines.filter(({ owed }) => owed !== '0');
      if (!open.length)
        return {
          kind: 'nothing',
          says: 'No line of this record still asks for goods. If more were used than a line says, raise its quantity first.',
        };
      const names = await itemsOf(
        view,
        entityId,
        open.map(({ item }) => item),
        company,
      );
      const called = (line: LineNow) =>
        `Line ${line.number} · ${names.get(line.item) ?? line.sku}`;
      const chosen =
        open.find(({ id }) => id === answers.line) ??
        (open.length === 1 && !answers.line ? open[0]! : undefined);
      if (answers.line && !chosen) return refused('changed');
      const known =
        chosen && rights.sees
          ? await estimate(view, company, chosen.item)
          : null;
      const used = QUANTITY.test(answers.used ?? '')
        ? decimalUnits(answers.used!)
        : 0n;
      const typed = rights.sees ? (answers.cost ?? '').trim() : '';
      const there = chosen ? decimalUnits(chosen.there) : 0n;
      const beyond = used - there;
      const problem = !filled
        ? null
        : !chosen
          ? { at: 'line', says: 'Choose the line.' }
          : used <= 0n
            ? { at: 'used', says: 'Say how many were used, above zero.' }
            : used > decimalUnits(chosen.owed)
              ? {
                  at: 'used',
                  says: `Line ${chosen.number} asks for ${chosen.owed} more. Raise its quantity first if more were used.`,
                }
              : chosen.otherUnit !== null
                ? {
                    at: 'line',
                    says: `Line ${chosen.number} is in ${chosen.otherUnit}, but its item is counted in ${chosen.unit}. Change the line to ${chosen.unit}.`,
                  }
                : beyond <= 0n
                  ? {
                      at: 'used',
                      says: `The list of stock has ${chosen.there} for this line, so nothing is missing. Take them as always.`,
                    }
                  : chosen.followed && there > 0n
                    ? {
                        at: 'used',
                        says: `${chosen.there} of it are on the list, each under its lot or serial number. Take those by their number first, and then say what else was used.`,
                      }
                    : typed && !COST.test(typed)
                      ? {
                          at: 'cost',
                          says: 'Write what one costs as an amount, such as 4.00.',
                        }
                      : typed && !known
                        ? {
                            at: 'cost',
                            says: 'Nothing of this item ever had a cost here, so there is no currency for an estimate. Leave it empty.',
                          }
                        : reasonProblem(answers.reason)
                          ? {
                              at: 'reason',
                              says: reasonProblem(answers.reason)!,
                            }
                          : null;
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [
            {
              kind: 'facts',
              rows: [{ label: 'Record', value: record }],
            },
          ],
          starts: {
            ...(chosen && { line: chosen.id }),
            ...(known && { cost: short(known.unit) }),
          },
          choices: {
            line: open.map((line) => ({
              id: line.id,
              label: called(line),
              detail: `asks for ${line.owed} ${line.unit}; on the list: ${line.there}${line.noted === '0' ? '' : `; used and not on the list already: ${line.noted}`}`,
            })),
          },
          hints: [
            'What is on the list goes on an ordinary stock slip, and you confirm it as always. Only the rest is written down.',
          ],
          ...(!rights.sees && { closed: { cost: '' } }),
          problem: problem?.says ?? null,
          ...(problem && { problemAt: problem.at }),
        };
      const line = chosen!;
      const own = typed !== '' && (!known || typed !== short(known.unit));
      const agreedOf = (one: LineNow) => ({
        record: [entityId, recordId],
        line: [one.id, one.item, one.unit, one.place],
        owed: one.owed,
        there: one.there,
        used: unitsDecimal(used),
        cost: own ? typed : (known?.unit ?? null),
        reason: answers.reason!.trim(),
      });
      const missing = unitsDecimal(beyond);
      const unitCost = own ? typed : known ? short(known.unit) : null;
      const parts: StepPart[] = [
        {
          kind: 'facts',
          rows: [
            { label: 'Record', value: record },
            { label: 'Line', value: called(line) },
            { label: 'Used', value: `${unitsDecimal(used)} ${line.unit}` },
            {
              label: 'On the list, on a slip now',
              value: `${line.there} ${line.unit}`,
            },
            {
              label: 'Used, not on the list',
              value: `${missing} ${line.unit}`,
            },
            ...(rights.sees
              ? [
                  {
                    label: 'What one of those costs, estimated',
                    value:
                      unitCost === null
                        ? 'not known: nothing of it ever had a cost here'
                        : `${known!.currency} ${unitCost}${own ? '' : known!.from === 'average' ? ', the average of what lies here' : ', what the last of it cost'}`,
                  },
                ]
              : []),
          ],
        },
        {
          kind: 'follows',
          sentences: [
            ...(there > 0n
              ? [
                  `A slip for ${line.there} is prepared. The stock changes when it is confirmed, as always.`,
                ]
              : ['The list has nothing of it, so no slip is prepared.']),
            `“${missing} used, not on the list” stands on this record until somebody settles it. It moves no stock and is in no books: only the record counts its estimated cost.`,
            'An ordinary slip of this record leaves them out.',
          ],
        },
      ];
      return {
        kind: 'review',
        parts,
        agreed: agreedOf(line),
        locks: null,
        run: async ({ requestKey, stillAgreed }) => {
          const context = trustedContextForRequestRuntimeView(view);
          try {
            const slip = await writeTogether(pool, context, async () => {
              await withRecordWrite(pool, context, async (client) => {
                const again = await withModuleRuntimeRole(client, () =>
                  recordNow(
                    client,
                    view,
                    target,
                    company,
                    entityId,
                    recordId,
                    true,
                  ),
                );
                const same = again?.lines.find(({ id }) => id === line.id);
                if (again?.waits) throw new Refuses(refused('waits'));
                if (
                  !again ||
                  again.closed ||
                  !same ||
                  !stillAgreed(agreedOf(same))
                )
                  throw new Refuses(refused('changed'));
                await client.query(
                  'SELECT platform.goods_beyond_note($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
                  [
                    company,
                    view.release.releaseId,
                    entityId,
                    recordId,
                    line.lineEntity,
                    line.id,
                    line.item,
                    line.unit,
                    missing,
                    own ? typed : null,
                    own ? known!.currency : null,
                    answers.reason!.trim(),
                    requestKey,
                  ],
                );
              });
              return there > 0n
                ? takeOf(view, company, line.take, recordId, {
                    id: line.id,
                    quantity: line.there,
                    number: null,
                  })
                : null;
            });
            return {
              kind: 'done',
              says: [
                ...(slip
                  ? [
                      `The slip for ${line.there} is prepared. Confirm it: until then they are still in stock.`,
                    ]
                  : []),
                `${missing} ${line.unit} are written down as used and not on the list.`,
              ],
              ...(slip && { made: [slip] }),
            };
          } catch (error) {
            return inWords(error);
          }
        },
      };
    },
    did: did('note'),
  };

  interface Note {
    readonly entity_id: string;
    readonly record_id: string;
    readonly line_id: string;
    readonly item_id: string;
    readonly unit: string;
    readonly quantity: string;
    readonly reason: string;
  }
  const noteOf = async (
    client: PoolClient,
    company: string,
    note: string,
  ): Promise<Note | null> =>
    (
      await client.query<Note>(
        `SELECT entity_id,record_id::text AS record_id,line_id::text AS line_id,item_id::text AS item_id,unit,quantity,reason
           FROM north_star_internal.goods_beyond_one($1::uuid,$2::uuid)`,
        [company, note],
      )
    ).rows[0] ?? null;
  const ANSWERS: Readonly<Record<string, string>> = {
    received: 'They came in after all, and are on the list now',
    miscounted: 'The list was counted wrong, and is corrected now',
    notUsed: 'They were not used',
  };

  const settleBeyond: StepEngine = {
    kind: 'settleBeyond',
    may: async (view, { company }) => (await may(view, company)).settle,
    read: async (view, { company, rowId }, answers, { filled }) => {
      if (!company || !rowId) return refused('notFound');
      if (!(await may(view, company)).settle) return refused('notAllowed');
      if (rowId.startsWith('s:')) return refused('fromStock');
      const noteId = rowId.slice(2);
      if (!rowId.startsWith('b:') || !UUID.test(noteId))
        return refused('notFound');
      const note = await moduleRead(pool, view, (client) =>
        noteOf(client, company, noteId),
      );
      const record =
        note && (await opens(view, note.entity_id, note.record_id, company));
      if (!note || !record) return refused('notFound');
      if (note.quantity === '0') return refused('already');
      const target = await storageOf(pool, view);
      const now = await moduleRead(pool, view, (client) =>
        recordNow(
          client,
          view,
          target,
          company,
          note.entity_id,
          note.record_id,
          false,
        ),
      );
      const item = (
        await itemsOf(view, note.entity_id, [note.item_id], company)
      ).get(note.item_id);
      const quantity = (answers.quantity ?? '').trim();
      const many = QUANTITY.test(quantity) ? decimalUnits(quantity) : 0n;
      const answer = answers.answer ?? '';
      const takes = answer === 'received' || answer === 'miscounted';
      const line = now?.lines.find(
        (one) => one.id === note.line_id && one.item === note.item_id,
      );
      const number = (answers.number ?? '').trim() || null;
      const problem = !filled
        ? null
        : !Object.hasOwn(ANSWERS, answer)
          ? { at: 'answer', says: 'Say what became of it.' }
          : many <= 0n || many > decimalUnits(note.quantity)
            ? {
                at: 'quantity',
                says: `Say how many: above zero, and at most ${note.quantity}.`,
              }
            : takes && !line
              ? {
                  at: 'answer',
                  says: 'The line does not ask for this item any more, so no slip can take it. Put the line right first, or say that they were not used.',
                }
              : takes && decimalUnits(line!.there) < many
                ? {
                    at: 'answer',
                    says: `The list has ${line!.there} of it where this line takes from. ${answer === 'received' ? 'Receive the goods first, and then settle this.' : 'Correct the count of the stock first, and then settle this.'}`,
                  }
                : takes && line!.followed && !number
                  ? {
                      at: 'number',
                      says: 'This item is followed by lot or serial number. Say which one was used.',
                    }
                  : reasonProblem(answers.reason)
                    ? { at: 'reason', says: reasonProblem(answers.reason)! }
                    : null;
      const facts: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Record', value: record },
          { label: 'Item', value: item ?? 'an item' },
          {
            label: 'Used, not on the list',
            value: `${note.quantity} ${note.unit}`,
          },
          { label: 'Why', value: note.reason },
          ...(line
            ? [
                {
                  label: 'On the list now, where the line takes from',
                  value: `${line.there} ${note.unit}`,
                },
              ]
            : []),
        ],
      };
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [facts],
          starts: { quantity: note.quantity },
          choices: {
            answer: Object.entries(ANSWERS).map(([id, label]) => ({
              id,
              label,
            })),
          },
          ...(line?.followed ? {} : { closed: { number: '' } }),
          problem: problem?.says ?? null,
          ...(problem && { problemAt: problem.at }),
        };
      if (now?.waits) return refused('waits');
      if (takes && now!.closed)
        return refused('said', `${now!.closed} Nothing was settled.`);
      const said = unitsDecimal(many);
      const agreedOf = (one: Note, at: LineNow | undefined) => ({
        note: noteId,
        left: one.quantity,
        answer,
        said,
        ...(takes && { there: at?.there ?? null, take: at?.take, number }),
        reason: answers.reason!.trim(),
      });
      return {
        kind: 'review',
        parts: [
          facts,
          {
            kind: 'follows',
            sentences: takes
              ? [
                  `An ordinary slip takes ${said} ${note.unit} from stock for the record. When it is confirmed, they are in the books at what they really cost, and the estimate for them ends.`,
                  'Until then nothing changes. A slip that is discarded settles nothing.',
                ]
              : [
                  `${said} ${note.unit} are not counted on the record any more. No stock moves.`,
                ],
          },
        ],
        agreed: agreedOf(note, line),
        locks: null,
        run: async ({ requestKey, stillAgreed }) => {
          const context = trustedContextForRequestRuntimeView(view);
          try {
            const slip = await writeTogether(pool, context, async () => {
              await withRecordWrite(pool, context, (client) =>
                withModuleRuntimeRole(client, async () => {
                  const again = await recordNow(
                    client,
                    view,
                    target,
                    company,
                    note.entity_id,
                    note.record_id,
                    true,
                  );
                  if (again?.waits) throw new Refuses(refused('waits'));
                  const same = await noteOf(client, company, noteId);
                  if (
                    !same ||
                    !stillAgreed(
                      agreedOf(
                        same,
                        again?.lines.find((one) => one.id === note.line_id),
                      ),
                    )
                  )
                    throw new Refuses(refused('changed'));
                }),
              );
              const taken = takes
                ? await whileSettling(new Map([[note.line_id, many]]), () =>
                    takeOf(view, company, line!.take, note.record_id, {
                      id: note.line_id,
                      quantity: said,
                      number,
                    }),
                  )
                : null;
              await withRecordWrite(pool, context, (client) =>
                client.query(
                  'SELECT platform.goods_beyond_settle($1,$2,$3,$4,$5,$6,$7,$8)',
                  [
                    company,
                    noteId,
                    answer,
                    said,
                    taken?.entityId ?? null,
                    taken?.recordId ?? null,
                    answers.reason!.trim(),
                    requestKey,
                  ],
                ),
              );
              return taken;
            });
            return {
              kind: 'done',
              says: [
                slip
                  ? `The slip for ${said} is prepared. Confirm it, and they are settled.`
                  : `${said} are settled: they were not used.`,
              ],
              ...(slip && { made: [slip] }),
            };
          } catch (error) {
            return inWords(error);
          }
        },
      };
    },
    did: did('settle'),
  };

  interface Used {
    readonly entity_id: string;
    readonly record_id: string;
    readonly item_id: string;
    readonly unit: string;
    readonly quantity: string;
    readonly currency: string | null;
    readonly scale: number | null;
    readonly books: string | null;
    readonly counts: string | null;
    readonly unit_counts: string | null;
    readonly reason: string | null;
  }
  const sayWorkCost: StepEngine = {
    kind: 'sayWorkCost',
    may: async (view, { company }) => (await may(view, company)).cost,
    read: async (view, { company, rowId }, answers, { filled }) => {
      if (!company || !rowId) return refused('notFound');
      if (!(await may(view, company)).cost) return refused('notAllowed');
      if (rowId.startsWith('b:')) return refused('notTaken');
      const [mark, movement = '', currency = ''] = rowId.split(':');
      if (mark !== 's' || !UUID.test(movement)) return refused('notFound');
      const found = await moduleRead(pool, view, async (client) => {
        const { rows } = await client.query<Used>(
          `SELECT entity_id,record_id::text AS record_id,item_id::text AS item_id,unit,trim_scale(quantity)::text AS quantity,currency,scale,
                  books::text AS books,counts::text AS counts,trim_scale(unit_counts)::text AS unit_counts,reason
             FROM north_star_internal.goods_used_of($1::uuid,$2::uuid,NULL,$3::uuid)`,
          [company, view.release.releaseId, movement],
        );
        return rows;
      });
      const used = found.find((one) => (one.currency ?? '') === currency);
      const record =
        used && (await opens(view, used.entity_id, used.record_id, company));
      if (!used || !record) return refused('notFound');
      if (found.length !== 1 || used.books === null || used.scale === null)
        return refused('noOneCost');
      const item = (
        await itemsOf(view, used.entity_id, [used.item_id], company)
      ).get(used.item_id);
      const booked = used.books;
      const typed = (answers.cost ?? '').trim();
      const money = (amount: string) => `${used.currency!} ${amount}`;
      const problem = !filled
        ? null
        : typed && !COST.test(typed)
          ? {
              at: 'cost',
              says: 'Write what one counts as an amount, such as 60.00, or leave it empty.',
            }
          : reasonProblem(answers.reason)
            ? { at: 'reason', says: reasonProblem(answers.reason)! }
            : null;
      const facts: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Record', value: record },
          { label: 'Item', value: item ?? 'an item' },
          { label: 'Taken for it', value: `${used.quantity} ${used.unit}` },
          { label: 'Cost in the books', value: money(used.books) },
          { label: 'Cost on this record now', value: money(used.counts!) },
          ...(used.unit_counts === null
            ? []
            : [{ label: 'Why it was changed', value: used.reason ?? '' }]),
        ],
      };
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [facts],
          starts: used.unit_counts === null ? {} : { cost: used.unit_counts },
          problem: problem?.says ?? null,
          ...(problem && { problemAt: problem.at }),
        };
      const said = typed ? plain(typed) : null;
      if (said === used.unit_counts) return refused('already');
      const becomes =
        said === null ? used.books : times(said, used.quantity, used.scale);
      return {
        kind: 'review',
        parts: [
          facts,
          {
            kind: 'changes',
            rows: [
              {
                label: 'Cost on this record',
                now: money(used.counts!),
                becomes: money(becomes),
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              `The books keep ${money(used.books)}, and the value of the stock does not change. Only this record counts another cost.`,
              ...(said === null
                ? []
                : [
                    'Goods of it that are put back later take their part of it along.',
                  ]),
            ],
          },
        ],
        agreed: { ...used, movement, said, reason: answers.reason!.trim() },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            await withTrustedRequestTransaction(
              pool,
              trustedContextForRequestRuntimeView(view),
              (client) =>
                client.query(
                  'SELECT platform.goods_work_cost_say($1,$2,$3,$4,$5,$6,$7)',
                  [
                    company,
                    view.release.releaseId,
                    movement,
                    used.unit_counts,
                    said,
                    answers.reason!.trim(),
                    requestKey,
                  ],
                ),
              // What was said meanwhile is read behind the lock.
              'read committed',
            );
          } catch (error) {
            return inWords(error);
          }
          return {
            kind: 'done',
            says: [
              said === null
                ? `It counts ${money(becomes)} again, as in the books.`
                : `It counts ${money(becomes)} on this record. The books keep ${money(booked)}.`,
            ],
          };
        },
      };
    },
    did: did('cost'),
  };
  return [
    Object.freeze(useBeyond),
    Object.freeze(settleBeyond),
    Object.freeze(sayWorkCost),
  ];
}

/** A decimal without closing zeros, as the database trims one. */
const plain = (value: string): string => {
  const [whole = '0', part = ''] = value.split('.');
  const kept = part.replace(/0+$/u, '');
  const front = whole.replace(/^0+(?=\d)/u, '');
  return kept ? `${front}.${kept}` : front;
};
/** `unit` x `quantity`, half away from zero to so many places, exactly. */
const times = (unit: string, quantity: string, scale: number): string => {
  const read = (value: string) => {
    const [whole = '0', part = ''] = value.split('.');
    return { n: BigInt(whole + part), places: part.length };
  };
  const [a, b] = [read(unit), read(quantity)];
  const from = 10n ** BigInt(a.places + b.places);
  const minor = (2n * a.n * b.n * 10n ** BigInt(scale) + from) / (2n * from);
  const digits = String(minor).padStart(scale + 1, '0');
  return scale === 0
    ? digits
    : `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
};
