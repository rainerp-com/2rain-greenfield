/**
 * DEMAND-1 behind the catalogue: the two lists of what is likely to come, and
 * the act that keeps the numbers of ticked things as ordinary records of the
 * company's own type. An estimate is worked out when it is asked for and stored
 * nowhere; a press compares what stands under a lock, changes no record that is
 * there and never touches a number of a person.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';

import {
  expectedFrom,
  methodWords,
  pastOf,
  standingNumbers,
  timeAfter,
  whyExpected,
  type ExpectedEstimate,
  type StandingNumber,
} from '../../canonical-model/src/expected-need.js';
import type { ExpectedNumbers } from '../../canonical-model/src/expected-design.js';
import {
  EXPECTED_PROVIDER,
  EXPECTED_THING,
  EXPECTED_TIME,
  EXPECTED_TIMES_LIMIT,
  expectedSourceIds,
} from '../../canonical-model/src/expected-source.js';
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
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  TickFiguresChanged,
  TickRefusal,
  type TickedHalf,
  type TickRun,
} from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
  type EngineRow,
} from './engine-source-reads.js';
import { judgedRows } from './expected-misses.js';
import { planRows } from './expected-plans.js';
import {
  expectedNumbersIn,
  keptRequestOf,
  lockExpected,
  mayReadWhole,
  readKept,
  readPast,
  runningTime,
  startsFrom,
  thingsOf,
  TooMuchPast,
  whoseWords,
} from './expected-read.js';
import {
  withConfirmedStepRequest,
  withRecordWrite,
  writeTogether,
} from './record-writer-transaction.js';
import { tickedOnly, type StepEngine } from './step-engines.js';

type Queries = Pick<
  SemanticQueryGateway,
  'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
>;
interface ThingRead {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly estimate: ExpectedEstimate;
  /** What counts in each week or month from this one on. */
  readonly standing: ReadonlyMap<string, StandingNumber>;
  readonly uncounted: string | null;
}
interface ExpectedRead {
  readonly numbers: ExpectedNumbers;
  readonly today: string;
  readonly starts: readonly string[];
  readonly things: ReadonlyMap<string, ThingRead>;
}
/** Records one press makes at most: each is a write of its own. */
const MOST_KEPT = 500;
const WITHHELD =
  'You may not read all of the records this is worked out from, so it would be another number. Ask an owner of the business.';
const typesOf = (numbers: ExpectedNumbers) => [
  numbers.entityId,
  numbers.pastEntityId,
  ...(numbers.pastParentId ? [numbers.pastParentId] : []),
];
const fieldsOf = (numbers: ExpectedNumbers) => [
  numbers.thing,
  numbers.day,
  numbers.likely,
  numbers.low,
  numbers.high,
  numbers.until,
  numbers.reason,
  numbers.madeBy,
  numbers.plan,
  numbers.past.thing,
  numbers.past.amount,
  numbers.past.day,
];
const placesOf = (target: StorageTargetPayloadV1, numbers: ExpectedNumbers) =>
  target.entities
    .find(({ entityId }) => entityId === numbers.entityId)!
    .columns.find(
      ({ canonicalFieldId }) => canonicalFieldId === numbers.likely,
    )!.fieldContract.bounds.scale ?? 0;

async function readAll(
  pool: Pool,
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  /** These things alone; null: every one. */
  only: ReadonlySet<string> | null = null,
): Promise<ExpectedRead> {
  const running = await runningTime(pool, view, company, numbers, new Date());
  const things = await thingsOf(
    pool,
    view,
    target,
    numbers.thingEntityId,
    company,
  );
  const past = await readPast(
    pool,
    queries,
    view,
    target,
    numbers,
    company,
    running.from,
    new Map([...things].map(([id, { unit }]) => [id, unit])),
    only,
  );
  const kept = await readKept(
    pool,
    view,
    target,
    numbers,
    company,
    running.from,
  );
  const starts = startsFrom(running.from, numbers, numbers.ahead);
  const places = placesOf(target, numbers);
  const found = new Map<string, ThingRead>();
  for (const [id, thing] of things) {
    if (only && !only.has(id)) continue;
    const came = past.get(id);
    const own = kept.get(id);
    if (!came && !own) continue;
    found.set(id, {
      id,
      ...thing,
      uncounted: came?.uncounted ?? null,
      estimate: expectedFrom(
        came ? pastOf(came.sums, numbers.every, running.from, came.began) : [],
        numbers.every,
        numbers.ahead,
        places,
      ),
      standing: standingNumbers(own ?? [], numbers.every, starts),
    });
  }
  return { numbers, today: running.today, starts, things: found };
}
/** Once for one page: its rows, its boxes and what they start with. */
const read = new WeakMap<
  RequestRuntimeView,
  Map<string, Promise<ExpectedRead>>
>();
function readOnce(
  ...[pool, queries, view, target, numbers, company, only = null]: Parameters<
    typeof readAll
  >
) {
  const own = read.get(view) ?? new Map<string, Promise<ExpectedRead>>();
  read.set(view, own);
  const key = [company, numbers.entityId, ...(only ?? [])].join(' ');
  const found =
    own.get(key) ??
    readAll(pool, queries, view, target, numbers, company, only);
  own.set(key, found);
  return found;
}

/** One record that a press makes. */
interface ToKeep {
  readonly from: string;
  /** The last day of the last week or month with the same number. */
  readonly until: string | null;
  readonly low: string;
  readonly likely: string;
  readonly high: string;
}
/** What would be kept of a thing: every week or month whose number is not there
 * yet, but for those where a person's stands. The same number for several in a
 * row is one record where the type has a last day. */
function toKeep({ numbers, starts }: ExpectedRead, thing: ThingRead): ToKeep[] {
  const { estimate, standing } = thing;
  if ('short' in estimate || thing.uncounted !== null) return [];
  const made: (ToKeep & { readonly next: string })[] = [];
  for (const [index, from] of starts.entries()) {
    const one = estimate.ahead[index]!;
    const stands = standing.get(from)?.number;
    if (
      stands &&
      (stands.method === null ||
        exactUnits(stands.likely) === exactUnits(one.likely))
    )
      continue;
    const next = timeAfter(from, numbers.every);
    const last = made.at(-1);
    const lastDay = new Date(Date.parse(next) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (
      last &&
      numbers.until &&
      last.next === from &&
      last.likely === one.likely &&
      last.low === one.low &&
      last.high === one.high
    )
      made[made.length - 1] = { ...last, until: lastDay, next };
    else made.push({ from, until: null, ...one, next });
  }
  return made.map(({ next: _next, ...one }) => (void _next, one));
}
const total = (all: readonly string[]) =>
  exactDecimal(all.reduce((sum, one) => sum + exactUnits(one), 0n));
/** Why nothing is kept of a thing, or null. */
function whyNot(all: ExpectedRead, thing: ThingRead): string | null {
  const { every } = all.numbers;
  if (thing.uncounted !== null)
    return `${thing.uncounted} of its past cannot be counted in ${thing.unit || 'its own unit'}. Change that row, or add a Unit conversion where your business keeps them.`;
  if ('short' in thing.estimate) return whyExpected(thing.estimate, every);
  if (toKeep(all, thing).length) return null;
  const persons = [...thing.standing.values()].find(
    ({ number }) => number.method === null,
  );
  return persons
    ? `A person’s number stands: ${persons.number.likely}${persons.number.until ? ` until ${persons.number.until}` : ''}.${persons.number.reason ? ` Reason: ${persons.number.reason}.` : ''}`
    : 'Kept already.';
}
/** What counts now, a line for each run of the same number. */
function countsWords(thing: ThingRead): string {
  const runs: { likely: string; whose: string; from: string; times: number }[] =
    [];
  for (const [from, standing] of thing.standing) {
    const { likely } = standing.number;
    const whose = whoseWords(standing);
    const last = runs.at(-1);
    if (last && last.likely === likely && last.whose === whose) last.times += 1;
    else runs.push({ likely, whose, from, times: 1 });
  }
  const named = runs
    .slice(0, 5)
    .map(
      ({ likely, whose, from, times }) =>
        `${likely} from ${from}${times > 1 ? `, ${String(times)} times` : ''} (${whose})`,
    );
  return runs.length
    ? `${named.join('; ')}${runs.length > 5 ? ` and ${String(runs.length - 5)} more` : ''}`
    : '';
}
/** Everything about a thing a press goes by, as one word. */
const markOf = (all: ExpectedRead, thing: ThingRead) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        toKeep(all, thing),
        [...thing.standing].map(([from, { number, others }]) => [
          from,
          number.recordId,
          number.likely,
          number.method,
          number.made,
          others.length,
        ]),
      ]),
    )
    .digest('hex')
    .slice(0, 32);

const thingRows = (all: ExpectedRead) => {
  const type = all.numbers.thingEntityId;
  return [...all.things.values()].map((thing) => {
    const ahead = 'short' in thing.estimate ? null : thing.estimate.ahead;
    const shown = thing.uncounted === null ? ahead : null;
    const why = whyNot(all, thing);
    const values: EngineRow = {
      [EXPECTED_THING.thing]: `${type} ${thing.id}`,
      [EXPECTED_THING.title]: thing.name,
      [EXPECTED_THING.unit]: thing.unit || null,
      [EXPECTED_THING.now]: shown?.[0]?.likely ?? null,
      [EXPECTED_THING.next]: shown?.[1]?.likely ?? null,
      [EXPECTED_THING.all]: shown
        ? total(shown.map(({ likely }) => likely))
        : null,
      [EXPECTED_THING.why]: shown
        ? whyExpected(thing.estimate, all.numbers.every)
        : null,
      [EXPECTED_THING.counts]: countsWords(thing) || null,
      [EXPECTED_THING.remark]: why,
      [EXPECTED_THING.can]: String(why === null),
    };
    return { rowId: thing.id, values };
  });
};
const timeRows = (all: ExpectedRead) => {
  const type = all.numbers.thingEntityId;
  const most = all.things.size * all.starts.length;
  // One row that says so, before the others are made.
  if (most > EXPECTED_TIMES_LIMIT)
    return [
      {
        rowId: 'refused',
        values: {
          [EXPECTED_TIME.title]: 'More than one list shows',
          [EXPECTED_TIME.why]: `${String(all.things.size)} things by ${String(all.starts.length)} ${all.numbers.every}s are ${String(most)} rows, and this list shows at most ${String(EXPECTED_TIMES_LIMIT)}. Open it from one thing, or look fewer ${all.numbers.every}s ahead.`,
        },
      },
    ];
  return [...all.things.values()].flatMap((thing) => {
    const { estimate, standing } = thing;
    // The same for all of its rows, and long: said once, on the first.
    let why: string | null = whyExpected(estimate, all.numbers.every);
    return all.starts.flatMap((from, index) => {
      const one =
        'short' in estimate || thing.uncounted !== null
          ? null
          : estimate.ahead[index]!;
      const stands = standing.get(from);
      if (!one && !stands) return [];
      const values: EngineRow = {
        [EXPECTED_TIME.thing]: `${type} ${thing.id}`,
        [EXPECTED_TIME.title]: thing.name,
        [EXPECTED_TIME.unit]: thing.unit || null,
        [EXPECTED_TIME.from]: from,
        [EXPECTED_TIME.low]: one?.low ?? null,
        [EXPECTED_TIME.likely]: one?.likely ?? null,
        [EXPECTED_TIME.high]: one?.high ?? null,
        [EXPECTED_TIME.why]: why,
        [EXPECTED_TIME.counts]: stands?.number.likely ?? null,
        [EXPECTED_TIME.whose]: stands ? whoseWords(stands) : null,
      };
      why = null;
      return [{ rowId: `${thing.id}.${from}`, values }];
    });
  });
};

registerEngineSourceReader({
  provider: EXPECTED_PROVIDER,
  prepare: async ({
    view,
    company,
    pool,
    queryGateway,
    sourceId,
    only,
  }): Promise<EngineRelation> => {
    const target = await storageOf(pool, view);
    const numbers = expectedNumbersIn(view, target).find((one) =>
      Object.values(expectedSourceIds(one.entityId)).includes(sourceId),
    );
    if (!numbers) return { kind: 'rows', rows: [] };
    const ids = expectedSourceIds(numbers.entityId);
    if (sourceId === ids.plans)
      return planRows(pool, view, target, numbers, company);
    const by =
      only?.by?.columnId === EXPECTED_TIME.thing
        ? new Set(only.by.values.map((one) => one.split(' ').at(-1)!))
        : null;
    let all: ExpectedRead;
    try {
      if (sourceId === ids.judged || sourceId === ids.misses)
        return await judgedRows(
          pool,
          queryGateway,
          view,
          target,
          numbers,
          company,
          sourceId,
        );
      all = await readOnce(
        pool,
        queryGateway,
        view,
        target,
        numbers,
        company,
        by,
      );
    } catch (error) {
      if (error instanceof TooMuchPast) return { kind: 'tooMany' };
      throw error;
    }
    return {
      kind: 'rows',
      ownTime: true,
      rows: sourceId === ids.times ? timeRows(all) : thingRows(all),
    };
  },
});

/** The act over ticked things: their numbers become records. */
export function expectedEngine(
  pool: Pool,
  queries: Queries,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
): StepEngine {
  type Asked = Pick<TickRun, 'view' | 'company' | 'action'>;
  /** Rights before every other answer: nobody is told "too little history" of
   * records they may not read. */
  const numbersOf = async ({ view, company, action }: Asked) => {
    const target = await storageOf(pool, view);
    const numbers = expectedNumbersIn(view, target).find(({ entityId }) =>
      action.on.some(({ operationId }) => operationId === createOf(entityId)),
    );
    if (!numbers || !company)
      throw new TickRefusal('Expected numbers are not kept here any more.');
    if (
      !(await mayReadWhole(
        queries,
        view,
        target,
        company,
        typesOf(numbers),
        fieldsOf(numbers),
      ))
    )
      throw new TickRefusal(WITHHELD);
    return { target, numbers, company };
  };
  interface Kept {
    readonly thing: ThingRead;
    readonly make: readonly ToKeep[];
    readonly mark: string;
  }
  interface Prepared {
    readonly company: string;
    readonly target: StorageTargetPayloadV1;
    readonly numbers: ExpectedNumbers;
    readonly kept: readonly Kept[];
  }
  const partOf = (thing: string, at: number) =>
    `expected-${thing}-${String(at)}`;
  const recordOf = (key: string, thing: string, at: number) =>
    openedRecordKey(key, `${partOf(thing, at)}-record`);
  const resultsOf = ({ numbers, kept }: Prepared, key: string) => [
    {
      recordIds: kept.map(({ thing }) => thing.id),
      summary: `${String(kept.reduce((sum, { make }) => sum + make.length, 0))} expected numbers, for each ${numbers.every}. A plan counts them from then on.`,
      columns: [
        'What',
        numbers.every === 'week' ? 'Week from' : 'Month from',
        'Up to',
        'Low',
        'Likely',
        'High',
        'Stood there',
      ],
      rows: kept.flatMap(({ thing, make }) =>
        make.map((one) => {
          const before = thing.standing.get(one.from)?.number;
          return [
            thing.name,
            one.from,
            one.until ?? '',
            one.low,
            `${one.likely}${thing.unit ? ` ${thing.unit}` : ''}`,
            one.high,
            before ? before.likely : '',
          ];
        }),
      ),
      said: [
        ...kept.map(
          ({ thing }) =>
            `${thing.name}: ${whyExpected(thing.estimate, numbers.every)}`,
        ),
        ...(kept.some(({ thing }) => thing.standing.size)
          ? [
              'The number that stood there is not changed: the newest counts. Archive the new one, and the older one counts again.',
            ]
          : []),
        ...kept.flatMap(({ thing }) =>
          [...thing.standing.values()].some(
            ({ number }) => number.method === null,
          )
            ? [
                `${thing.name}: where a person’s number stands, nothing is made and that number goes on counting.`,
              ]
            : [],
        ),
      ],
      read: kept.map(({ thing, mark }) => `${thing.id} ${mark}`).join('|'),
      made: {
        entityId: numbers.entityId,
        recordId: recordOf(key, kept[0]!.thing.id, 0),
      },
    },
  ];
  const half: TickedHalf = {
    operationIds(_view, action, entityId) {
      const { operationIds = [] } =
        action.on.find((one) => one.entityId === entityId) ?? {};
      return Promise.resolve(operationIds.length ? operationIds : null);
    },
    async starts(run, rows) {
      let all: ExpectedRead;
      try {
        const { target, numbers, company } = await numbersOf(run);
        all = await readOnce(pool, queries, run.view, target, numbers, company);
      } catch (error) {
        if (!(error instanceof TickRefusal)) throw error;
        return new Map(rows.map(({ recordId }) => [recordId, error]));
      }
      return new Map(
        rows.map(({ recordId }) => {
          const thing = all.things.get(recordId);
          const why = thing
            ? whyNot(all, thing)
            : 'Nothing of it stands in the past this is worked out from.';
          return [
            recordId,
            why === null ? { starts: {} } : new TickRefusal(why),
          ] as const;
        }),
      );
    },
    async prepare(run): Promise<Prepared> {
      const { target, numbers, company } = await numbersOf(run);
      const all = await readAll(
        pool,
        queries,
        run.view,
        target,
        numbers,
        company,
      );
      const kept = run.rows.map(({ recordId }): Kept => {
        const thing = all.things.get(recordId);
        const why = thing
          ? whyNot(all, thing)
          : 'Nothing of it stands in the past this is worked out from.';
        if (why !== null) throw new TickRefusal(why);
        return {
          thing: thing!,
          make: toKeep(all, thing!),
          mark: markOf(all, thing!),
        };
      });
      const records = kept.reduce((sum, { make }) => sum + make.length, 0);
      if (records > MOST_KEPT)
        throw new TickRefusal(
          `These are ${String(records)} numbers, and one press keeps at most ${String(MOST_KEPT)}. Tick fewer rows.`,
        );
      return { company, target, numbers, kept };
    },
    async before({ view, action, key, rows }, standing) {
      const target = await storageOf(pool, view);
      const numbers = expectedNumbersIn(view, target).find(({ entityId }) =>
        action.on.some(({ operationId }) => operationId === createOf(entityId)),
      );
      if (!numbers) return null;
      const keys = rows.map(({ recordId }) => ({
        recordId,
        id: openedRecordKey(key, partOf(recordId, 0)),
      }));
      const found = await standing(keys.map(({ id }) => id));
      const first = keys.find(({ id }) => found.has(id));
      return first
        ? [
            {
              entityId: numbers.entityId,
              recordId: recordOf(key, first.recordId, 0),
            },
          ]
        : null;
    },
    async run({ view, key }, prepared) {
      const all = prepared as Prepared;
      const { company, target, numbers, kept } = all;
      const context = trustedContextForRequestRuntimeView(view);
      await writeTogether(pool, context, async () => {
        await withRecordWrite(pool, context, (client) =>
          lockExpected(
            client,
            view,
            numbers,
            company,
            kept.map(({ thing }) => thing.id),
          ),
        );
        // Under the lock, and in a snapshot of its own: what the one before
        // kept is seen, and then nothing of this press is done.
        const now = await readAll(
          pool,
          queries,
          view,
          target,
          numbers,
          company,
        );
        for (const { thing, mark } of kept) {
          const one = now.things.get(thing.id);
          if (!one || markOf(now, one) !== mark) throw new TickFiguresChanged();
        }
        for (const { thing, make } of kept) {
          const { estimate } = thing;
          const method =
            'short' in estimate
              ? ''
              : methodWords(estimate.method, numbers.every);
          for (const [at, one] of make.entries()) {
            const recordId = recordOf(key, thing.id, at);
            const values: readonly (readonly [
              string | undefined,
              string | null,
            ])[] = [
              [numbers.name, `${thing.name.slice(0, 200)} ${one.from}`],
              [numbers.day, one.from],
              [numbers.until, one.until],
              [numbers.likely, one.likely],
              [numbers.low, one.low],
              [numbers.high, one.high],
              [numbers.madeBy, method],
            ];
            await withConfirmedStepRequest(
              view,
              keptRequestOf(recordId),
              async (step) => {
                const child = step as Parameters<typeof operations.invoke>[0];
                const done = await operations.invoke(
                  child,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: createOf(numbers.entityId),
                    input: {
                      recordId,
                      legalEntityId: company,
                      values: Object.fromEntries(
                        values.flatMap(([id, value]) =>
                          id === undefined || value === null
                            ? []
                            : [[id, value]],
                        ),
                      ),
                      relations: { [numbers.thing]: thing.id },
                    } as ImmutableJsonValue,
                    idempotencyKey: openedRecordKey(key, partOf(thing.id, at)),
                    confirmationGrant: null,
                  },
                  mediation.issueInvocation(child, 'UI', company),
                );
                if (done.outcome !== 'succeeded')
                  throw new Error('an expected number could not be kept');
              },
            );
          }
        }
      });
      return resultsOf(all, key);
    },
  };
  return tickedOnly('keepExpected', half);
}
const createOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':operation.')}_create`;
