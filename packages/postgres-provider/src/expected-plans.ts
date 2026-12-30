/**
 * DEMAND-1, what if: the plans numbers are only tried in, and the one act that
 * makes them real. A person reads each number a plan's takes the place of, and
 * whose it was; then the numbers become real ones of a person, once, and the
 * plan is archived. Archived without it, its numbers count nowhere.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';

import type { ExpectedNumbers } from '../../canonical-model/src/expected-design.js';
import {
  standingNumbers,
  TIMES_A_YEAR,
  type KeptNumber,
  type StandingNumber,
} from '../../canonical-model/src/expected-need.js';
import { EXPECTED_PLAN } from '../../canonical-model/src/expected-source.js';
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
  TickRowsLeft,
  type TickRun,
} from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import type { EngineRelation } from './engine-source-reads.js';
import {
  expectedNumbersIn,
  lockExpected,
  mayReadWhole,
  readKept,
  runningTime,
  startsFrom,
  thingsOf,
  whoseWords,
  type ExpectedQueries,
} from './expected-read.js';
import { recordLabelFields } from './record-labels.js';
import {
  withConfirmedStepRequest,
  withRecordWrite,
  writeTogether,
} from './record-writer-transaction.js';
import { tickedOnly, type StepEngine } from './step-engines.js';

/** Numbers one press makes real at most: each is a write of its own. */
const MOST_TAKEN = 500;
type Tried = ReadonlyMap<string, readonly KeptNumber[]>;

/** One row for each plan that is there, with how much it tries. */
export async function planRows(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
): Promise<EngineRelation> {
  const { planEntityId } = numbers;
  if (planEntityId === null) return { kind: 'rows', rows: [] };
  const running = await runningTime(pool, view, company, numbers, new Date());
  const plans = await thingsOf(pool, view, target, planEntityId, company);
  const rows = [];
  for (const [planId, { name }] of plans) {
    const tried = await readKept(
      pool,
      view,
      target,
      numbers,
      company,
      running.from,
      planId,
    );
    const count = [...tried.values()].reduce((sum, own) => sum + own.length, 0);
    rows.push({
      rowId: planId,
      values: {
        [EXPECTED_PLAN.plan]: `${planEntityId} ${planId}`,
        [EXPECTED_PLAN.name]: name,
        [EXPECTED_PLAN.things]: String(tried.size),
        [EXPECTED_PLAN.numbers]: String(count),
        [EXPECTED_PLAN.remark]: count
          ? null
          : 'It names no number from now on, so it changes nothing.',
        [EXPECTED_PLAN.can]: String(count > 0),
      },
    });
  }
  return { kind: 'rows', ownTime: true, rows };
}

const operationOf = (entityId: string, verb: string) =>
  `${entityId.replace(':entity.', ':operation.')}_${verb}`;

export function takeOverEngine(
  pool: Pool,
  queries: ExpectedQueries,
  operations: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueConfirmationGrant'
  >,
): StepEngine {
  /** One number of the plan, and the real ones it takes the place of. */
  interface Taken {
    readonly thing: string;
    readonly name: string;
    readonly unit: string;
    readonly number: KeptNumber;
    /** From the running week or month on: what is over is over. */
    readonly day: string;
    readonly replaces: readonly (readonly [string, StandingNumber])[];
  }
  interface Prepared {
    readonly company: string;
    readonly target: StorageTargetPayloadV1;
    readonly numbers: ExpectedNumbers;
    readonly planId: string;
    readonly planName: string;
    readonly revision: number;
    readonly taken: readonly Taken[];
    readonly mark: string;
  }
  const numbersOf = async ({
    view,
    company,
    action,
  }: Pick<TickRun, 'view' | 'company' | 'action'>) => {
    const target = await storageOf(pool, view);
    const numbers = expectedNumbersIn(view, target).find(
      ({ planEntityId }) =>
        planEntityId !== null &&
        action.on.some(({ entityId }) => entityId === planEntityId),
    );
    if (!numbers || !company)
      throw new TickRefusal('Numbers are not tried in these plans any more.');
    if (
      !(await mayReadWhole(
        queries,
        view,
        target,
        company,
        // The review says what each number is of.
        [numbers.entityId, numbers.planEntityId!, numbers.thingEntityId],
        [
          ...Object.values(
            recordLabelFields(view as never, numbers.thingEntityId),
          ),
          numbers.thing,
          numbers.day,
          numbers.likely,
          numbers.low,
          numbers.high,
          numbers.until,
          numbers.reason,
          numbers.madeBy,
          numbers.plan,
        ],
      ))
    )
      throw new TickRefusal(
        'You may not read all of the numbers this is about, or not what they are of, so it would take over a part. Ask an owner of the business.',
      );
    return { target, numbers, company };
  };
  const readTaken = async (
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    numbers: ExpectedNumbers,
    company: string,
    planId: string,
  ): Promise<{ readonly taken: readonly Taken[]; readonly mark: string }> => {
    const running = await runningTime(pool, view, company, numbers, new Date());
    const read = (plan: string | null): Promise<Tried> =>
      readKept(pool, view, target, numbers, company, running.from, plan);
    const [tried, real] = [await read(planId), await read(null)];
    const things = await thingsOf(
      pool,
      view,
      target,
      numbers.thingEntityId,
      company,
    );
    const starts = startsFrom(
      running.from,
      numbers,
      TIMES_A_YEAR[numbers.every],
    );
    const taken = [...tried].flatMap(([thing, own]) => {
      const stands = standingNumbers(
        real.get(thing) ?? [],
        numbers.every,
        starts,
      );
      // The oldest first, so that the newest of the plan stays the newest.
      return [...own]
        .sort((a, b) => (a.made < b.made ? -1 : a.made > b.made ? 1 : 0))
        .map((number): Taken => {
          const covers = standingNumbers([number], numbers.every, starts);
          return {
            thing,
            name: things.get(thing)?.name ?? 'One that is archived',
            unit: things.get(thing)?.unit ?? '',
            number,
            day: number.day < running.from ? running.from : number.day,
            replaces: [...covers.keys()].flatMap((from) => {
              const one = stands.get(from);
              return one ? [[from, one] as const] : [];
            }),
          };
        });
    });
    return {
      taken,
      mark: createHash('sha256')
        .update(
          JSON.stringify(
            taken.map(({ thing, number, replaces }) => [
              thing,
              number.recordId,
              number.day,
              number.until,
              number.likely,
              replaces.map(([from, { number: one }]) => [
                from,
                one.recordId,
                one.likely,
                one.made,
              ]),
            ]),
          ),
        )
        .digest('hex')
        .slice(0, 32),
    };
  };
  /** The plan as it stands, or null where it is not there any more. */
  const planNow = async (
    { target, numbers }: Pick<Prepared, 'target' | 'numbers'>,
    view: RequestRuntimeView,
    company: string,
    planId: string,
  ) =>
    (await thingsOf(pool, view, target, numbers.planEntityId!, company)).get(
      planId,
    ) ?? null;
  const replacedWords = ({ replaces }: Taken): string => {
    const said = new Map<string, string[]>();
    for (const [from, one] of replaces) {
      const words = `${one.number.likely} (${whoseWords(one)})`;
      said.set(words, [...(said.get(words) ?? []), from]);
    }
    return (
      [...said]
        .map(
          ([words, froms]) =>
            `${words}${froms.length > 1 ? `, ${String(froms.length)} times from ${froms[0]!}` : ` from ${froms[0]!}`}`,
        )
        .join('; ') || 'Nothing: none stood there'
    );
  };
  const keyOf = (key: string, at: number) =>
    openedRecordKey(key, `taken-over-${String(at)}`);
  const recordOf = (key: string, at: number) =>
    openedRecordKey(key, `taken-over-${String(at)}-record`);
  return tickedOnly('takeOver', {
    operationIds(_view, action, entityId) {
      const { operationIds = [] } =
        action.on.find((one) => one.entityId === entityId) ?? {};
      return Promise.resolve(operationIds.length ? operationIds : null);
    },
    async prepare(run): Promise<Prepared> {
      const { target, numbers, company } = await numbersOf(run);
      const [plan, ...more] = run.rows;
      if (more.length)
        throw new TickRefusal(
          'One plan is taken over at a time: two could say something else of the same week. Tick one.',
        );
      const planId = plan!.recordId;
      const now = await planNow({ target, numbers }, run.view, company, planId);
      if (!now) throw new TickRowsLeft([planId]);
      const { taken, mark } = await readTaken(
        run.view,
        target,
        numbers,
        company,
        planId,
      );
      if (!taken.length)
        throw new TickRefusal(
          'It names no number from now on, so there is nothing to take over.',
        );
      if (taken.length > MOST_TAKEN)
        throw new TickRefusal(
          `It has ${String(taken.length)} numbers, and one press makes at most ${String(MOST_TAKEN)} real.`,
        );
      return {
        company,
        target,
        numbers,
        planId,
        planName: now.name,
        revision: plan!.revision,
        taken,
        mark,
      };
    },
    async before({ view, action, key }, standing) {
      const first = keyOf(key, 0);
      if (!(await standing([first])).has(first)) return null;
      const target = await storageOf(pool, view);
      const numbers = expectedNumbersIn(view, target).find(({ planEntityId }) =>
        action.on.some(({ entityId }) => entityId === planEntityId),
      );
      return numbers
        ? [{ entityId: numbers.entityId, recordId: recordOf(key, 0) }]
        : null;
    },
    async run({ view, key }, prepared) {
      const all = prepared as Prepared;
      const { company, target, numbers, planId, planName, taken } = all;
      const context = trustedContextForRequestRuntimeView(view);
      const write = (
        operationId: string,
        part: string,
        idempotencyKey: string,
        input: Readonly<Record<string, unknown>>,
        archives = false,
      ) =>
        withConfirmedStepRequest(
          view,
          openedRecordKey(key, `${part} request`),
          async (step) => {
            const child = step as Parameters<typeof operations.invoke>[0];
            const done = await operations.invoke(
              child,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: input as ImmutableJsonValue,
                idempotencyKey,
                // The person read this very plan being archived, and said yes.
                confirmationGrant: archives
                  ? mediation.issueConfirmationGrant(
                      child,
                      operationId,
                      input as ImmutableJsonValue,
                    )
                  : null,
              },
              mediation.issueInvocation(child, 'UI', company),
            );
            if (done.outcome !== 'succeeded')
              throw new Error('a plan could not be taken over');
          },
        );
      await writeTogether(pool, context, async () => {
        await withRecordWrite(pool, context, (client) =>
          lockExpected(client, view, numbers, company, [
            planId,
            ...taken.map(({ thing }) => thing),
          ]),
        );
        const now = await readTaken(view, target, numbers, company, planId);
        if (
          now.mark !== all.mark ||
          !(await planNow(all, view, company, planId))
        )
          throw new TickFiguresChanged();
        for (const [at, { thing, name, number, day }] of taken.entries()) {
          const values: readonly (readonly [
            string | undefined,
            string | null | undefined,
          ])[] = [
            [numbers.name, `${name.slice(0, 200)} ${day}`],
            [numbers.day, day],
            [numbers.until, number.until],
            [numbers.likely, number.likely],
            [numbers.low, number.low],
            [numbers.high, number.high],
            [numbers.reason, number.reason ?? planName.slice(0, 200)],
            [numbers.madeBy, `Taken over from “${planName.slice(0, 150)}”`],
          ];
          await write(
            operationOf(numbers.entityId, 'create'),
            `taken-over-${String(at)}`,
            keyOf(key, at),
            {
              recordId: recordOf(key, at),
              legalEntityId: company,
              values: Object.fromEntries(
                values.flatMap(([id, value]) =>
                  id === undefined || value === null || value === undefined
                    ? []
                    : [[id, value]],
                ),
              ),
              // No link to the plan: it counts in earnest from now on.
              relations: { [numbers.thing]: thing },
            },
          );
        }
        await write(
          operationOf(numbers.planEntityId!, 'archive'),
          'plan-closed',
          openedRecordKey(key, 'plan-closed'),
          { recordId: planId, expectedRevision: all.revision },
          true,
        );
      });
      return [
        {
          recordIds: [planId],
          summary: `“${planName}” comes true: ${String(taken.length)} of its numbers become real ones, and the plan is archived. What must be ordered counts them from then on.`,
          columns: ['What', 'From', 'Up to', 'Expected', 'In place of'],
          rows: taken.map((one) => [
            one.name,
            one.day,
            one.number.until ?? '',
            `${one.number.likely}${one.unit ? ` ${one.unit}` : ''}`,
            replacedWords(one),
          ]),
          said: [
            'No number that stands there is changed: the newest of a person counts. Archive the new one, and the one before it counts again.',
          ],
          read: `${planId} ${all.mark}`,
          made: { entityId: numbers.entityId, recordId: recordOf(key, 0) },
        },
      ];
    },
  });
}
