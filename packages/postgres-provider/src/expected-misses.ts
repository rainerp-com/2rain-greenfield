/**
 * DEMAND-1, was it right: the two lists over what `expected-judged.ts` reads,
 * and the act that takes what was most short as the spare amount. The act writes
 * the company's own field by its ordinary edit, after a person read what stood
 * there and what takes its place.
 */
import type { Pool, PoolClient } from 'pg';

import type { ExpectedNumbers } from '../../canonical-model/src/expected-design.js';
import { enoughDeclared } from '../../canonical-model/src/enough.js';
import {
  EXPECTED_TIMES_LIMIT,
  expectedSourceIds,
  JUDGED_THING,
  JUDGED_TIME,
  MAKERS,
} from '../../canonical-model/src/expected-source.js';
import type { NumberMaker } from '../../canonical-model/src/expected-need.js';
import {
  exactDecimal,
  exactUnits,
} from '../../canonical-model/src/buying-orders.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  TickFiguresChanged,
  TickRefusal,
  type TickRun,
} from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import type { EngineRelation, EngineRow } from './engine-source-reads.js';
import { readJudged, type JudgedThing } from './expected-judged.js';
import {
  eatenFields,
  eatenTypes,
  expectedNumbersIn,
  mayReadWhole,
  type ExpectedQueries,
} from './expected-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withConfirmedStepRequest,
  withRecordWrite,
  writeTogether,
} from './record-writer-transaction.js';
import { tickedOnly, type StepEngine } from './step-engines.js';
import { moduleRead } from './stock-numbers-read.js';

/** Fewer than this many say nothing of what must be kept spare. */
const LEAST_JUDGED = 4;
const QUANTITY = /^\d{1,20}(?:\.\d{1,9})?$/u;
const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The number one record keeps spare of a thing. */
interface SpareRow {
  readonly recordId: string;
  readonly revision: number;
  readonly spare: string;
}
/** Where the spare amount stands: on the thing, or on a record that links to
 * it. Null: the company keeps none of what these numbers are about. */
function spareAt(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
) {
  const spare = enoughDeclared(view.projections.surface.payload)?.spare;
  const entity = target.entities.find((one) =>
    one.columns.some((c) => c.canonicalFieldId === spare?.field),
  );
  const link = target.relations.find((one) => one.relationId === spare?.item);
  const about = link ? link.targetEntityId : entity?.entityId;
  return spare && entity && about === numbers.thingEntityId
    ? {
        entity,
        field: entity.columns.find((c) => c.canonicalFieldId === spare.field)!,
        thing: link
          ? link.relationColumn.physicalName
          : entity.recordIdentity.column,
      }
    : null;
}
type SpareAt = NonNullable<ReturnType<typeof spareAt>>;
async function sparesOf(
  client: PoolClient,
  { entity, field, thing }: SpareAt,
  company: string,
  things: readonly string[] | null,
): Promise<ReadonlyMap<string, readonly SpareRow[]>> {
  const { rows } = await client.query<SpareRow & { readonly thing: string }>(
    `SELECT r.${q(entity.recordIdentity.column)}::text AS "recordId", r.${q(thing)}::text AS thing,
            r.${q(entity.optimisticRevision.column)}::int AS revision,
            trim_scale(greatest(coalesce(r.${q(field.physicalName)}::numeric, 0), 0))::text AS spare
       FROM north_star_module.${q(entity.physicalTableName)} r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND ${entity.legalEntity ? `r.${q(entity.legalEntity.column)} = $1::uuid` : '$1::uuid IS NOT NULL'}
        AND r.${q(entity.archive.archivedAtColumn)} IS NULL
        AND ($2::uuid[] IS NULL OR r.${q(thing)} = ANY($2::uuid[]))
      ORDER BY 1`,
    [company, things],
  );
  return Map.groupBy(rows, (row) => row.thing);
}

const average = (all: readonly bigint[]) => {
  if (!all.length) return null;
  const n = BigInt(all.length);
  const sum = all.reduce((total, one) => total + (one < 0n ? -one : one), 0n);
  // Two places say enough of an average.
  const step = 10n ** 28n;
  return exactDecimal(((2n * sum + n * step) / (2n * n * step)) * step);
};
const missBy = ({ numbers }: JudgedThing, maker?: NumberMaker) =>
  average(
    numbers
      .filter((one) => maker === undefined || one.maker === maker)
      .map(({ miss }) => miss),
  );
/** Why no other spare amount is proposed, or null. */
function whyNoSpare(
  thing: JudgedThing,
  every: string,
  rows: readonly SpareRow[] | null,
): string | null {
  if (rows === null) return 'No spare amount is kept of it.';
  if (rows.length !== 1)
    return rows.length
      ? 'Its spare amount stands on more than one record. Keep it on one.'
      : 'No record says what is kept spare of it. Make one first.';
  if (thing.numbers.length < LEAST_JUDGED)
    return `Only ${String(thing.numbers.length)} of its ${every}s are over with a number: ${String(LEAST_JUDGED)} are needed to go by.`;
  return exactUnits(rows[0]!.spare) === exactUnits(thing.short)
    ? 'The spare amount is just that.'
    : null;
}

export const judgedRows = async (
  pool: Pool,
  queries: ExpectedQueries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  sourceId: string,
): Promise<EngineRelation> => {
  const judged = await readJudged(
    pool,
    queries,
    view,
    target,
    numbers,
    company,
    new Date(),
  );
  if (sourceId === expectedSourceIds(numbers.entityId).judged) {
    const count = [...judged.values()].reduce(
      (sum, thing) => sum + thing.numbers.length,
      0,
    );
    if (count > EXPECTED_TIMES_LIMIT) return { kind: 'tooMany' };
    return {
      kind: 'rows',
      ownTime: true,
      rows: [...judged.values()].flatMap((thing) =>
        thing.numbers.map((one) => {
          const values: EngineRow = {
            [JUDGED_TIME.number]: `${numbers.entityId} ${one.recordId}`,
            [JUDGED_TIME.title]: thing.name,
            [JUDGED_TIME.unit]: thing.unit || null,
            [JUDGED_TIME.from]: one.from,
            [JUDGED_TIME.likely]: one.likely,
            [JUDGED_TIME.came]: one.came,
            [JUDGED_TIME.miss]: exactDecimal(one.miss),
            [JUDGED_TIME.maker]: MAKERS[one.maker],
            [JUDGED_TIME.how]: one.method,
          };
          return { rowId: `${thing.id}.${one.from}`, values };
        }),
      ),
    };
  }
  const at = spareAt(view, target, numbers);
  const spares =
    at &&
    (await moduleRead(pool, view, (client) =>
      sparesOf(client, at, company, null),
    ));
  return {
    kind: 'rows',
    ownTime: true,
    rows: [...judged.values()].map((thing) => {
      const own = spares && (spares.get(thing.id) ?? []);
      const why = whyNoSpare(thing, numbers.every, own);
      const values: EngineRow = {
        [JUDGED_THING.thing]: `${numbers.thingEntityId} ${thing.id}`,
        [JUDGED_THING.title]: thing.name,
        [JUDGED_THING.unit]: thing.unit || null,
        [JUDGED_THING.times]: String(thing.numbers.length),
        [JUDGED_THING.all]: missBy(thing),
        [JUDGED_THING.method]: missBy(thing, 'method'),
        [JUDGED_THING.person]: missBy(thing, 'person'),
        [JUDGED_THING.assistant]: missBy(thing, 'assistant'),
        [JUDGED_THING.short]: thing.short,
        ...(own && {
          [JUDGED_THING.spare]: own.length === 1 ? own[0]!.spare : null,
        }),
        [JUDGED_THING.remark]: why,
        [JUDGED_THING.can]: String(why === null),
      };
      return { rowId: thing.id, values };
    }),
  };
};

const WITHHELD =
  'You may not read all of the records this is worked out from, so it would be another number. Ask an owner of the business.';

/** The spare amount of ticked things becomes what was most short. */
export function spareEngine(
  pool: Pool,
  queries: ExpectedQueries,
  operations: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
): StepEngine {
  interface Change {
    readonly thing: JudgedThing;
    readonly row: SpareRow;
    readonly becomes: string;
  }
  interface Prepared {
    readonly company: string;
    readonly entityId: string;
    readonly at: SpareAt;
    readonly changes: readonly Change[];
    readonly every: string;
  }
  const read = async ({ view, company }: Pick<TickRun, 'view' | 'company'>) => {
    const target = await storageOf(pool, view);
    const numbers = expectedNumbersIn(view, target).find(
      (one) => spareAt(view, target, one) !== null,
    );
    const at = numbers && spareAt(view, target, numbers);
    if (!numbers || !at || !company)
      throw new TickRefusal('No spare amount is kept of these any more.');
    const eaten = eatenTypes(view, target, numbers);
    if (
      !(await mayReadWhole(
        queries,
        view,
        target,
        company,
        [
          numbers.entityId,
          at.entity.entityId,
          ...(eaten.length
            ? eaten
            : [
                numbers.pastEntityId,
                ...(numbers.pastParentId ? [numbers.pastParentId] : []),
              ]),
        ],
        [
          numbers.thing,
          numbers.day,
          numbers.likely,
          numbers.until,
          numbers.madeBy,
          numbers.plan,
          at.field.canonicalFieldId ?? undefined,
          ...(eaten.length
            ? eatenFields(view, target, numbers)
            : [numbers.past.amount, numbers.past.day]),
        ],
      ))
    )
      throw new TickRefusal(WITHHELD);
    const judged = await readJudged(
      pool,
      queries,
      view,
      target,
      numbers,
      company,
      new Date(),
    );
    const spares = await moduleRead(pool, view, (client) =>
      sparesOf(client, at, company, null),
    );
    return { numbers, at, company, judged, spares };
  };
  const places = ({ field }: SpareAt) => field.fieldContract.bounds.scale ?? 0;
  /** What was most short, as the field can hold it: never less. */
  const proposed = (short: string, scale: number) => {
    const step = 10n ** BigInt(30 - scale);
    return exactDecimal(((exactUnits(short) + step - 1n) / step) * step);
  };
  const keyOf = (key: string, thing: string) =>
    openedRecordKey(key, `spare-${thing}`);
  return tickedOnly('takeSpare', {
    operationIds(_view, action, entityId) {
      const { operationIds = [] } =
        action.on.find((one) => one.entityId === entityId) ?? {};
      return Promise.resolve(operationIds.length ? operationIds : null);
    },
    async starts(run, rows) {
      let all: Awaited<ReturnType<typeof read>>;
      try {
        all = await read(run);
      } catch (error) {
        if (!(error instanceof TickRefusal)) throw error;
        return new Map(rows.map(({ recordId }) => [recordId, error]));
      }
      return new Map(
        rows.map(({ recordId }) => {
          const thing = all.judged.get(recordId);
          const why = thing
            ? whyNoSpare(
                thing,
                all.numbers.every,
                all.spares.get(recordId) ?? [],
              )
            : 'No expected number of it is over yet.';
          return [
            recordId,
            why === null
              ? {
                  starts: { spare: proposed(thing!.short, places(all.at)) },
                  facts: [
                    `Most short: ${thing!.short}${thing!.unit ? ` ${thing!.unit}` : ''}. Kept spare now: ${all.spares.get(recordId)![0]!.spare}.`,
                  ],
                }
              : new TickRefusal(why),
          ] as const;
        }),
      );
    },
    async prepare(run): Promise<Prepared> {
      const all = await read(run);
      const ask = run.action.asks.find(({ own }) => own?.id === 'spare');
      return {
        company: all.company,
        entityId: all.at.entity.entityId,
        at: all.at,
        every: all.numbers.every,
        changes: run.rows.map(({ recordId, answers }) => {
          const thing = all.judged.get(recordId);
          const rows = all.spares.get(recordId) ?? [];
          const why = thing
            ? whyNoSpare(thing, all.numbers.every, rows)
            : 'No expected number of it is over yet.';
          if (why !== null) throw new TickRefusal(why);
          const typed = ask && answers[ask.fieldId];
          const becomes =
            typeof typed === 'string' && typed.trim()
              ? typed.trim()
              : proposed(thing!.short, places(all.at));
          if (
            !QUANTITY.test(becomes) ||
            (becomes.split('.')[1] ?? '').replace(/0+$/u, '').length >
              places(all.at)
          )
            throw new TickRefusal(
              `${thing!.name}: type how many to keep spare${places(all.at) ? `, with at most ${String(places(all.at))} places after the point` : ', as a whole number'}.`,
            );
          return {
            thing: thing!,
            row: rows[0]!,
            becomes: exactDecimal(exactUnits(becomes)),
          };
        }),
      };
    },
    async before({ view, key, rows }, standing) {
      const keys = rows.map(({ recordId }) => keyOf(key, recordId));
      const found = await standing(keys);
      const at = keys.findIndex((one) => found.has(one));
      if (at < 0) return null;
      const target = await storageOf(pool, view);
      const [numbers] = expectedNumbersIn(view, target);
      return [
        { entityId: numbers!.thingEntityId, recordId: rows[at]!.recordId },
      ];
    },
    async run({ view, key }, prepared) {
      const { company, entityId, at, changes, every } = prepared as Prepared;
      const context = trustedContextForRequestRuntimeView(view);
      await writeTogether(pool, context, async () => {
        await withRecordWrite(pool, context, async (client) => {
          for (const id of changes.map(({ thing }) => thing.id).sort())
            await client.query(
              "SELECT pg_advisory_xact_lock(hashtextextended('northstar.expected-spare:' || $1, 0))",
              [
                JSON.stringify([
                  view.tenantId,
                  view.environmentId,
                  company,
                  id,
                ]),
              ],
            );
          const now = await withModuleRuntimeRole(client, () =>
            sparesOf(
              client,
              at,
              company,
              changes.map(({ thing }) => thing.id),
            ),
          );
          for (const { thing, row } of changes) {
            const [one, ...more] = now.get(thing.id) ?? [];
            if (
              !one ||
              more.length ||
              one.recordId !== row.recordId ||
              one.revision !== row.revision ||
              one.spare !== row.spare
            )
              throw new TickFiguresChanged();
          }
        });
        for (const { thing, row, becomes } of changes)
          await withConfirmedStepRequest(
            view,
            openedRecordKey(key, `spare-${thing.id} request`),
            async (step) => {
              const child = step as Parameters<typeof operations.invoke>[0];
              const done = await operations.invoke(
                child,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: `${entityId.replace(':entity.', ':operation.')}_update`,
                  input: {
                    recordId: row.recordId,
                    expectedRevision: row.revision,
                    patch: { [at.field.canonicalFieldId!]: becomes },
                  } as ImmutableJsonValue,
                  idempotencyKey: keyOf(key, thing.id),
                  confirmationGrant: null,
                },
                mediation.issueInvocation(
                  child,
                  'UI',
                  at.entity.legalEntity ? company : null,
                ),
              );
              if (done.outcome !== 'succeeded')
                throw new Error('a spare amount could not be written');
            },
          );
      });
      return [
        {
          recordIds: changes.map(({ thing }) => thing.id),
          summary: `${String(changes.length)} spare amounts change. What must be ordered counts them from then on.`,
          columns: ['What', 'Judged over', 'Most short', 'Now', 'Becomes'],
          rows: changes.map(({ thing, row, becomes }) => [
            thing.name,
            `${String(thing.numbers.length)} ${every}s`,
            thing.short,
            row.spare,
            `${becomes}${thing.unit ? ` ${thing.unit}` : ''}`,
          ]),
          said: [],
          read: changes
            .map(({ thing, row, becomes }) =>
              [thing.id, thing.short, row.recordId, row.spare, becomes].join(
                ' ',
              ),
            )
            .join('|'),
          made: { entityId, recordId: changes[0]!.row.recordId },
        },
      ];
    },
  });
}
