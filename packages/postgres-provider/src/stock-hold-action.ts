/**
 * LOT-TRACE-1: the engine half of `holdStock`, `holdTraced` and `releaseStock`.
 * It says what will be held and reads the answers; the database (`stock_holds`) decides
 * who may, under the lock every posting shares, and a form does its work once.
 */
import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import type { Pool, PoolClient } from 'pg';

import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { heldThingKey, whoCountsOn } from './held-needed.js';
import { heldNumberKey } from './held-stock.js';
import { recordChoices } from './record-choices.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import type {
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { mayReadMovements, moduleRead } from './stock-numbers-read.js';
import {
  goodsLie,
  goodsOfMovement,
  goodsWereHere,
  isAllBack,
  traceGoods,
  cameBackSaid,
  goodsIn,
  namesOfSteps,
  TRACE_ROW,
  type Trace,
  type TracedGoods,
} from './stock-trace.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

/** Rows a review names one by one; the rest are counted. */
const NAMED = 50;
const REASON_IS_READ =
  'Everybody who tries to take the goods reads the reason. Do not write a customer’s name in it.';
/** The database's own refusals, by the catalogue's name for them. */
const REFUSED: Readonly<Record<string, string>> = {
  'stockHold.notOpen': 'notOpen',
  'stockHold.denied': 'notAllowed',
  'stockHold.changed': 'changed',
  'stockHold.reasonRequired': 'changed',
  'stockHold.busy': 'busy',
};
interface Standing {
  readonly hold_id: string;
  readonly item_id: string | null;
  readonly lot: string | null;
  readonly place_id: string | null;
  readonly to_supplier: boolean;
  readonly reason: string;
  readonly together: string;
  readonly held_by: string | null;
  readonly since: string;
}

const keyOf = ({ itemId, number }: TracedGoods) =>
  heldNumberKey(itemId, number);

export function stockHoldEngines({
  pool,
  queryGateway,
}: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
}): readonly StepEngine[] {
  const nsOf = (view: RequestRuntimeView) => {
    const { queries } = view.projections.query.payload as {
      readonly queries: readonly { readonly sourceEntityId: string }[];
    };
    return (
      queries.find(({ sourceEntityId }) => STOCK_PART.move.is(sourceEntityId))
        ?.sourceEntityId ?? 'northstar.app:'
    ).split(':')[0]!;
  };
  const typeOf = (
    view: RequestRuntimeView,
    local: 'item' | 'location' | 'legal_entity',
  ) => `${nsOf(view)}:entity.${local}`;

  /** The companies in which this person has the tick. */
  const companiesOf = async (
    view: RequestRuntimeView,
    act: 'hold' | 'release',
    asked: string | null,
  ): Promise<readonly string[]> => {
    const listed = asked
      ? []
      : await recordChoices(
          queryGateway,
          view,
          typeOf(view, 'legal_entity'),
          [],
          [],
        ).catch(() => []);
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ company: string; hold: boolean; release: boolean }>(
          'SELECT company::text AS company,hold,release FROM platform.stock_hold_may($1::uuid[])',
          [asked ? [asked] : listed.map(({ id }) => id)],
        ),
    );
    return rows.flatMap((row) =>
      row[act] && (!asked || row.company === asked) ? [row.company] : [],
    );
  };
  /** Whether what lies where is told to this person: the tick tells nothing. */
  const maySee = async (view: RequestRuntimeView, company: string) =>
    mayReadMovements(queryGateway, view, await storageOf(pool, view), company);
  const called = (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    company = '',
  ) =>
    readRecordLabels(
      queryGateway,
      view,
      entityId,
      [...new Set(ids)],
      company,
      true,
    );
  const standing = async (view: RequestRuntimeView, company: string) =>
    (
      await moduleRead(pool, view, (client) =>
        client.query<Standing>(
          `SELECT hold_id::text AS hold_id,item_id::text AS item_id,lot,place_id::text AS place_id,to_supplier,reason,
                  together::text AS together,held_by,
                  north_star_internal.inventory_business_period(north_star_internal.trusted_tenant_id(),held_at)::text AS since
             FROM north_star_internal.stock_holds_of($1::uuid,false)`,
          [company],
        ),
      )
    ).rows;

  const write = async (
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
    /** Asked behind the lock, in the same transaction: whether what is held is
     * still what was read. No posting is under way then. */
    still?: (client: PoolClient) => Promise<boolean>,
  ): Promise<number | StepRefused> => {
    try {
      const { rows } = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const written = await client.query<{ n: number }>(sql, [...values]);
          if (
            still &&
            !(await withModuleRuntimeRole(client, () => still(client)))
          )
            throw new Error('stockHold.changed');
          return written;
        },
        // What stands is read behind the lock, not as it was before it.
        'read committed',
      );
      return rows[0]!.n;
    } catch (error) {
      const reason = REFUSED[String((error as Error | undefined)?.message)];
      if (reason) return { kind: 'refused', reason };
      throw error;
    }
  };

  /** What of these goods lies where, and what is reserved there, in words. */
  const lies = async (
    view: RequestRuntimeView,
    company: string,
    goods: readonly TracedGoods[],
  ) => {
    const storage = await storageOf(pool, view);
    const rows = await moduleRead(pool, view, (client) =>
      goodsLie(client, storage, company, goods),
    );
    const places = await called(
      view,
      typeOf(view, 'location'),
      rows.map(({ place }) => place),
    );
    return (one: TracedGoods) =>
      rows
        .filter(
          ({ item, number }) =>
            heldNumberKey(item, number) ===
            heldNumberKey(one.itemId, one.number),
        )
        .map(
          ({ quantity, place }) => `${quantity} at ${places.get(place) ?? ''}`,
        )
        .join(', ') || 'nothing is here now';
  };

  /** What a yes to holding these goods, or this place, is given to. */
  const holding = async (
    view: RequestRuntimeView,
    company: string,
    what:
      | {
          readonly goods: readonly TracedGoods[];
          /** What the review says of them, and what is asked again. */
          readonly says?: readonly string[];
          readonly still?: (client: PoolClient) => Promise<boolean>;
        }
      | { readonly place: string },
    answers: StepAnswers,
  ): Promise<StepRefused | StepReading> => {
    const seen = await maySee(view, company);
    const supplier = answers.supplier === 'yes';
    const reason = (answers.reason ?? '').trim();
    const stands = await standing(view, company);
    // As the database compares: a hold that is stricter covers this one.
    const covered = ({ to_supplier }: Standing) => !to_supplier || supplier;
    const already = new Set(
      stands
        .filter(covered)
        .map(({ item_id, lot, place_id }) =>
          place_id ? place_id : heldNumberKey(item_id!, lot!),
        ),
    );
    const placeType = typeOf(view, 'location');
    const itemType = typeOf(view, 'item');
    const goods = 'goods' in what ? what.goods : [];
    const fresh = goods.filter(
      ({ itemId, number }) => !already.has(heldNumberKey(itemId, number)),
    );
    if ('place' in what ? already.has(what.place) : !fresh.length)
      return { kind: 'refused', reason: 'already' };
    const parts: StepPart[] = [];
    if ('place' in what) {
      const name = (await called(view, placeType, [what.place])).get(
        what.place,
      )!;
      parts.push({
        kind: 'facts',
        rows: [
          {
            label: 'Place',
            value: { entityId: placeType, recordId: what.place, label: name },
          },
        ],
      });
    } else {
      const names = await called(
        view,
        itemType,
        goods.map(({ itemId }) => itemId),
      );
      const where = seen
        ? await lies(view, company, goods.slice(0, NAMED))
        : () => 'not shown to you';
      parts.push({
        kind: 'table',
        columns: [
          { label: 'Item' },
          { label: 'Lot or serial number' },
          { label: 'Lies here' },
          { label: 'Now' },
        ],
        rows: goods.slice(0, NAMED).map((one) => [
          {
            entityId: itemType,
            recordId: one.itemId,
            label: names.get(one.itemId)!,
          },
          one.number,
          where(one),
          already.has(heldNumberKey(one.itemId, one.number))
            ? 'held already'
            : 'will be held',
        ]),
      });
    }
    const counts = seen
      ? await whoCountsOn(
          { pool, queryGateway },
          view,
          company,
          'place' in what ? [{ placeId: what.place }] : fresh.slice(0, NAMED),
        )
      : new Map<string, string>();
    parts.push({
      kind: 'follows',
      sentences: [
        'place' in what
          ? 'Nothing in this place, or in a place inside it, can leave by any way until it is released. What comes in may come in, and is held too.'
          : `${fresh.length === 1 ? 'It is' : `${String(fresh.length)} numbers are`} held wherever ${fresh.length === 1 ? 'it lies' : 'they lie'}. Nothing of ${fresh.length === 1 ? 'it' : 'them'} can be shipped, used, moved, counted off or handed over until it is released.`,
        ...('place' in what
          ? [
              'A booked unit that is not kept as stock has no place in stock, so it can still be handed over.',
            ]
          : (what.says ?? [])),
        'Somebody who may hold stock can still move it to another place where it stays held.',
        ...(goods.length > NAMED
          ? [`${String(goods.length - NAMED)} more numbers are not named here.`]
          : []),
        supplier
          ? 'It may go back to the supplier.'
          : 'It may not go back to the supplier either.',
        ...('place' in what
          ? [...counts.values()].map((who) => `Still counted on here: ${who}.`)
          : fresh.flatMap((one) => {
              const who = counts.get(heldThingKey(one));
              return who ? [`Still counted on, ${one.number}: ${who}.`] : [];
            })),
        ...(counts.size
          ? [
              'Reservations and bookings stay. What is held cannot be shipped, taken or handed over for them until it is released.',
            ]
          : []),
        'Your name and the reason stay to be read.',
      ],
    });
    return {
      kind: 'review',
      parts,
      agreed: {
        company,
        supplier,
        reason,
        ...('place' in what
          ? { place: what.place }
          : {
              goods: goods
                .map(({ itemId, number }) => heldNumberKey(itemId, number))
                .toSorted(),
            }),
      },
      locks: null,
      run: async ({ requestKey }) => {
        const held = await write(
          view,
          'SELECT platform.stock_hold_set($1::uuid,$2::jsonb,$3::uuid,$4,$5,$6::uuid) AS n',
          [
            company,
            JSON.stringify(
              goods.map(({ itemId, number }) => ({
                item: itemId,
                lot: number,
              })),
            ),
            'place' in what ? what.place : null,
            supplier,
            reason,
            requestKey,
          ],
          'goods' in what ? what.still : undefined,
        );
        if (typeof held !== 'number') return held;
        return {
          kind: 'done',
          says: [
            'place' in what
              ? 'The place is held, with everything in it.'
              : held === 0
                ? 'It was held already by somebody else just now. Nothing was changed.'
                : `${held === 1 ? 'One lot or number is' : `${String(held)} lots or numbers are`} held now.`,
          ],
        };
      },
    };
  };
  /** Rows of a trace that name a record this person may not open. */
  const hiddenIn = async (
    view: RequestRuntimeView,
    company: string,
    { steps }: Trace,
  ): Promise<number> => {
    const labels = await namesOfSteps(
      pool,
      await storageOf(pool, view),
      queryGateway,
      view,
      company,
      steps,
    );
    return steps.filter(({ move, party }) =>
      [move.paper, move.record, party].some(
        (one) => one !== null && labels(one) === UNOPENABLE_RECORD,
      ),
    ).length;
  };

  const did =
    (act: 'hold' | 'release') =>
    async (
      view: RequestRuntimeView,
      _thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ act: string; numbers: string[]; places: string }>(
            'SELECT act,numbers,places FROM platform.stock_hold_form_did($1::uuid)',
            [requestKey],
          ),
      );
      const row = rows.find((one) => one.act === act);
      if (!row) return null;
      const what = [
        ...(row.numbers.length
          ? [
              `${row.numbers.slice(0, 5).join(', ')}${row.numbers.length > 5 ? ` and ${String(row.numbers.length - 5)} more` : ''}`,
            ]
          : []),
        ...(Number(row.places) ? ['a place'] : []),
      ].join(' and ');
      return {
        kind: 'done',
        says: [act === 'hold' ? `Held: ${what}.` : `Released: ${what}.`],
      };
    };
  const mayOnRow =
    (act: 'hold' | 'release') =>
    async (view: RequestRuntimeView, { company }: StepThing) =>
      company !== null &&
      (await companiesOf(view, act, company)).includes(company);

  return [
    Object.freeze({
      kind: 'holdStock',
      companies: (view: RequestRuntimeView) => companiesOf(view, 'hold', null),
      may: async (
        view: RequestRuntimeView,
        _thing: StepThing,
        { company }: StepAnswers,
      ) => (await companiesOf(view, 'hold', company ?? null)).length > 0,
      read: async (
        view: RequestRuntimeView,
        thing: StepThing,
        answers: StepAnswers,
        { filled, search }: Parameters<StepEngine['read']>[3],
      ) => {
        const itemType = typeOf(view, 'item');
        const placeType = typeOf(view, 'location');
        const companies = await companiesOf(view, 'hold', null);
        const company =
          answers.company ??
          (companies.includes(thing.company ?? '')
            ? thing.company!
            : companies.length === 1
              ? companies[0]!
              : '');
        if (company && !companies.includes(company))
          return { kind: 'refused', reason: 'notAllowed' };
        const starts = {
          ...(company && { company }),
          ...(thing.entityId === itemType && { item: thing.recordId! }),
          ...(thing.entityId === placeType && { place: thing.recordId! }),
        };
        const { item, place } = filled ? answers : { ...starts, ...answers };
        const number = canonicalStockTrackingNumber(answers.number ?? '') ?? '';
        const problem = !filled
          ? null
          : !company
            ? 'Say in which company.'
            : place && (number || (item && thing.entityId !== itemType))
              ? 'Hold a lot or number of an item, or a whole place: not both in one press.'
              : !place && (!item || !number)
                ? 'Say which item and which lot or serial number, or which place.'
                : (answers.reason ?? '').trim().length < 3
                  ? 'Say why, in 3 to 300 characters.'
                  : null;
        if (!filled || problem) {
          const named = await called(
            view,
            typeOf(view, 'legal_entity'),
            companies,
          );
          const choices = (type: string, key: 'item' | 'place') =>
            recordChoices(
              queryGateway,
              view,
              type,
              search[key]?.trim() ? [search[key]] : [],
              [{ ...starts, ...answers }[key]].flatMap((one) => one || []),
            );
          return {
            kind: 'ask',
            parts: [],
            starts,
            choices: {
              company: companies.map((id) => ({
                id,
                label: named.get(id) ?? 'one of your companies',
              })),
              item: await choices(itemType, 'item'),
              place: await choices(placeType, 'place'),
            },
            hints: [
              'A lot or number is held wherever it lies. A place is held with everything in it, also goods without a number.',
              REASON_IS_READ,
            ],
            problem,
          };
        }
        // What was sent has to be a record this person could have been offered.
        const [type, chosen] = place ? [placeType, place] : [itemType, item!];
        if (
          !WHOLE_ID.test(chosen) ||
          !(await recordChoices(queryGateway, view, type, [], [chosen])).some(
            ({ id }) => id === chosen,
          )
        )
          return { kind: 'refused', reason: 'changed' };
        if (place) return holding(view, company, { place }, answers);
        const goods = [{ itemId: item!, number }];
        const storage = await storageOf(pool, view);
        // A recall can come before the goods do. Whether they ever were here is
        // told only to who may see the stock.
        const here =
          !(await maySee(view, company)) ||
          (await moduleRead(pool, view, (client) =>
            goodsWereHere(client, storage, company, goods[0]!),
          ));
        return holding(
          view,
          company,
          {
            goods,
            ...(!here && {
              says: [
                `Look at the number again: ${number} of this item was never in stock here. Held all the same, whatever comes in under it is held at once.`,
              ],
            }),
          },
          answers,
        );
      },
      did: did('hold'),
    } satisfies StepEngine),
    Object.freeze({
      kind: 'holdTraced',
      may: mayOnRow('hold'),
      read: async (
        view: RequestRuntimeView,
        thing: StepThing,
        answers: StepAnswers,
        { filled }: Parameters<StepEngine['read']>[3],
      ) => {
        const [, way, root, own] = TRACE_ROW.exec(thing.rowId ?? '') ?? [];
        const { company } = thing;
        if (!way || !root || !own || !company)
          return { kind: 'refused', reason: 'notFound' };
        const storage = await storageOf(pool, view);
        if (!(await maySee(view, company)))
          return { kind: 'refused', reason: 'notFound' };
        const which = answers.which ?? 'this';
        const ways = way === 'asked' ? undefined : [way as 'forward' | 'back'];
        // Worked out again from the one item and number the row belongs to,
        // never from the rows of a list, which a view or a filter leaves out.
        const all = (client: PoolClient, start: TracedGoods) =>
          traceGoods(client, storage, company, [start], ways);
        const seen = await moduleRead(pool, view, async (client) => {
          const start = await goodsOfMovement(client, storage, company, root);
          return {
            start,
            one: await goodsOfMovement(client, storage, company, own),
            trace: start && which !== 'this' ? await all(client, start) : null,
          };
        });
        if (!seen.start) return { kind: 'refused', reason: 'notFound' };
        const side =
          way === 'asked'
            ? 'Everything found, both ways'
            : way === 'forward'
              ? `${seen.start.number}, and everything it went into`
              : `${seen.start.number}, and everything that went into it`;
        const reason = (answers.reason ?? '').trim();
        const problem = !filled
          ? null
          : reason.length < 3
            ? 'Say why, in 3 to 300 characters.'
            : null;
        if (!filled || problem)
          return {
            kind: 'ask',
            parts: [],
            starts: { which: seen.one ? 'this' : 'all' },
            choices: {
              which: [
                ...(seen.one
                  ? [{ id: 'this', label: `Only ${seen.one.number}` }]
                  : []),
                { id: 'all', label: side },
              ],
            },
            hints: [
              'Everything found is worked out anew for this one item and number, whatever the list shows.',
              REASON_IS_READ,
            ],
            problem,
          };
        if (which === 'this')
          return seen.one
            ? holding(view, company, { goods: [seen.one] }, answers)
            : { kind: 'refused', reason: 'notFollowed' };
        if (which !== 'all') return { kind: 'refused', reason: 'changed' };
        // A part is never held as the whole.
        if (seen.trace!.cut) return { kind: 'refused', reason: 'cut' };
        const goods = goodsIn(seen.trace!);
        const keys = goods.map(keyOf);
        const items = new Set(goods.map(({ itemId }) => itemId)).size;
        const unsure = seen.trace!.steps.filter(
          ({ happened, move }) =>
            move.number !== null &&
            (happened === 'also_came' || happened === 'part_maybe'),
        ).length;
        const ends = seen.trace!.steps.filter(
          ({ happened, move }) => move.number === null && !isAllBack(happened),
        ).length;
        const elsewhere = seen.trace!.steps.filter(
          ({ move }) => move.toOwn,
        ).length;
        const hidden = await hiddenIn(view, company, seen.trace!);
        return holding(
          view,
          company,
          {
            goods,
            says: [
              `${side}: ${String(goods.length)} ${goods.length === 1 ? 'number' : 'numbers'} of ${String(items)} ${items === 1 ? 'item' : 'items'}.`,
              ...(unsure
                ? [
                    `${String(unsure)} of the rows are of goods that only came in, or were only taken, for the same record. It is not recorded whether they have to do with it; they are held too.`,
                  ]
                : []),
              ...(elsewhere
                ? [
                    `${String(elsewhere)} of the rows ${elsewhere === 1 ? 'is' : 'are'} of goods that went to another company of yours. They are not held there: follow the number on that company’s own list, and hold it there.`,
                  ]
                : []),
              ...cameBackSaid(seen.trace!.steps),
              ...(ends
                ? [
                    `${String(ends)} of the rows are of goods without a number. They are not held by this. Hold the place where they lie.`,
                  ]
                : []),
              ...(hidden
                ? [
                    `${String(hidden)} of the rows name a record you may not open.`,
                  ]
                : []),
            ],
            still: async (client) =>
              goodsIn(await all(client, seen.start!))
                .map(keyOf)
                .join('\n') === keys.join('\n'),
          },
          answers,
        );
      },
      did: did('hold'),
    } satisfies StepEngine),
    Object.freeze({
      kind: 'releaseStock',
      may: mayOnRow('release'),
      read: async (
        view: RequestRuntimeView,
        thing: StepThing,
        answers: StepAnswers,
        { filled }: Parameters<StepEngine['read']>[3],
      ) => {
        const { company, rowId } = thing;
        if (!company || !rowId || !WHOLE_ID.test(rowId))
          return { kind: 'refused', reason: 'notFound' };
        if (!(await maySee(view, company)))
          return { kind: 'refused', reason: 'notFound' };
        const stands = await standing(view, company);
        const one = stands.find(({ hold_id }) => hold_id === rowId);
        if (!one) return { kind: 'refused', reason: 'already' };
        const beside = stands.filter(
          ({ together }) => together === one.together,
        );
        const reason = (answers.reason ?? '').trim();
        const problem = !filled
          ? null
          : reason.length < 3
            ? 'Say why, in 3 to 300 characters.'
            : null;
        const names = new Map([
          ...(await called(
            view,
            typeOf(view, 'item'),
            beside.flatMap(({ item_id }) => item_id ?? []),
          )),
          ...(await called(
            view,
            typeOf(view, 'location'),
            beside.flatMap(({ place_id }) => place_id ?? []),
          )),
        ]);
        const whatOf = ({ item_id, lot, place_id }: Standing) =>
          place_id ? names.get(place_id)! : `${names.get(item_id!)!}, ${lot!}`;
        if (!filled || problem)
          return {
            kind: 'ask',
            parts: [],
            starts: { which: 'this' },
            choices: {
              which: [
                { id: 'this', label: `Only ${whatOf(one)}` },
                ...(beside.length > 1
                  ? [
                      {
                        id: 'all',
                        label: `All ${String(beside.length)} that were held in the same press`,
                      },
                    ]
                  : []),
              ],
            },
            problem,
          };
        const which = answers.which === 'all' ? beside : [one];
        return {
          kind: 'review',
          parts: [
            {
              kind: 'table',
              columns: [
                { label: 'What' },
                { label: 'Held since' },
                { label: 'By' },
                { label: 'Why' },
              ],
              rows: which
                .slice(0, NAMED)
                .map((hold) => [
                  whatOf(hold),
                  hold.since,
                  hold.held_by ?? 'somebody',
                  hold.reason,
                ]),
            },
            {
              kind: 'follows',
              sentences: [
                `${which.length === 1 ? 'This hold ends' : `These ${String(which.length)} holds end`}, and the stock can leave again unless another hold stands on it.`,
                'Who held it and why stays to be read, with your name and your reason.',
              ],
            },
          ],
          agreed: {
            company,
            reason,
            holds: which.map(({ hold_id }) => hold_id).toSorted(),
          },
          locks: null,
          run: async ({ requestKey }) => {
            const released = await write(
              view,
              'SELECT platform.stock_hold_release($1::uuid,$2::uuid[],$3,$4::uuid) AS n',
              [
                company,
                which.map(({ hold_id }) => hold_id),
                reason,
                requestKey,
              ],
            );
            return typeof released === 'number'
              ? {
                  kind: 'done',
                  says: [
                    `${which.length === 1 ? 'It is' : 'They are'} released. The stock can leave again.`,
                  ],
                }
              : released;
          },
        };
      },
      did: did('release'),
    } satisfies StepEngine),
  ];
}
